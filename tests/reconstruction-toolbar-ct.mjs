import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {statSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createArtifactManager} from '../scripts/local-artifacts.mjs';
import {UnifiedBusinessService} from '../server/unified/service.mjs';
import {generateReconstruction,reconstructionStatus} from '../server/unified/reconstructionJobs.mjs';
import {deriveImages} from '../server/unified/deriveImages.mjs';
import {reconstructionMask} from '../server/unified/reconstructionMasks.mjs';
import {reconstructionModel,saveReconstructionAnnotations,submitReconstruction} from '../server/unified/reconstruction.mjs';
import {resultPreview,reviewResult} from '../server/unified/professionalReview.mjs';
const designer=(id,permission)=>({id,name:id,role:'designer',status:'approved',permissions:['projects:own',permission]});
const recon=designer('recon','reconstruction'),cad=designer('cad','cad'),fea=designer('fea','fea');
const reviewer={id:'reviewer',name:'doctor',role:'doctor',status:'approved',permissions:['professional:review'],reviewStages:[0,1]};
const directoryProvider=()=>({salesScopes:{sales:['h']},hospitals:[{id:'h',status:'已启用'}],doctors:[{id:'d',hospitalId:'h',status:'审核通过'}],people:[{...reviewer,role:'医生',status:'已启用'}]});
const taskId='recon';
const selected=({fileId,annotationRevision})=>({fileId,annotationRevision});
const save=(s,m,annotations,actor=recon)=>saveReconstructionAnnotations(s,actor,{taskId,...selected(m),annotations}).model;
const submit=(s,id,models)=>({id:taskId,version:s.state.tasks[0].version,artifact:{id,version:'server',...selected(models[0]),models:models.map(selected)}});
const approve=(s,a,result='approved')=>reviewResult(s,reviewer,{id:a.id,resultVersion:a.version,version:a.revision,result,reason:result==='returned'?'请核对边缘定位。':''},{authenticationEventId:'isolated-login'});
// Optional acceptance with the designated CT. Never copy a live runtime or print metadata.
const source=process.env.CV_TOOLBAR_CT_ZIP;
test('CT reconstruction, classifier previews, mask persistence, reviewer return and CAD handoff',
 {skip:source?false:'Set CV_TOOLBAR_CT_ZIP to the private CT fixture'},async()=>{
 const manager=createArtifactManager();
 await manager.withRun('private-ct-mask',async run=>{
 const options={directory:join(run.directory,'service'),directoryProvider};
 const s=new UnifiedBusinessService(options);
 try{
 const path=run.copyFrom(source,'service/files/source.bin');
 const file={id:'source',ownerId:'sales',orderId:'order',sha256:createHash('sha256').update(readFileSync(path)).digest('hex'),name:'qa.zip',type:'application/zip',category:'imaging',purpose:'order',linked:true,size:statSync(path).size};
 s.transaction(()=>{
  s.state.files=[file];
  s.state.orders=[{id:'order',businessNo:'CV-2026-9001',name:'验收任务',patientIdentityRef:'测试',patientName:'测试',projectId:'p',hospitalId:'h',doctorId:'d',version:1,status:'处理中',materials:[file]}];
  s.state.projects=[{id:'p',orderId:'order',taskIds:['recon','cad','fea']}];
  s.state.tasks=[recon,cad,fea].map((actor,stage)=>({id:actor.id,projectId:'p',orderId:'order',assignee:actor.id,stage,version:1,
   status:stage?'未开始':'进行中',upstreamId:[null,'recon','cad'][stage],review:[],imagingAssetId:s.imaging.fingerprint('order')}));
  s.state.doctorBindings=[{accountId:reviewer.id,doctorId:'d',hospitalId:'h',status:'verified',verifiedBy:'admin',verifiedAt:new Date().toISOString()}];
 });
 await s.imaging.run('order');
 const index=s.imaging.view('order');
 assert.equal(index.status,'completed');
 const seriesId=index.defaultSeriesId;
 const series=index.series.find(s=>s.id===seriesId);
 console.log('indexed',series.x,series.y,series.z);
 const status=()=>reconstructionStatus(s,recon,taskId,seriesId);
 generateReconstruction(s,recon,{taskId,seriesId});
 while(s.imaging.reconstructionJobs.size)await delay(50);
 const m=status().model;
 assert.ok(m,status().job?.error);
 console.log('automatic',m.reconstruction.mask.voxels,m.reconstruction.triangles);
 const mask=body=>reconstructionMask(s,recon,{taskId,assetId:index.id,seriesId,...selected(status().model),...body});
 const current=await mask({mode:'read'});
 const bits=Buffer.from(current.data,'base64');
 const [w,h,d]=current.mask.shape;
 const inside=i=>(bits[i>>3]&(1<<(i&7)))!==0;
 const position=i=>[i%w,Math.floor(i/w)%h,Math.floor(i/(w*h))].map(v=>v*current.step);
 const center=Math.floor(d/2)*w*h;
 let hit=-1;
 for(let i=center;i<center+w*h;i++){if(inside(i)){hit=i;break}}
 if(hit<0)for(let i=0;i<w*h*d;i++)if(inside(i)){hit=i;break}
 assert.ok(hit>=0);
 let bg=0;
 while(bg<w*h*d&&inside(bg))bg++;
 assert.ok(bg<w*h*d);
 const assist={tool:'assist',foreground:[position(hit)],background:[position(bg)],mode:'preview'};
 const assisted=await mask(assist);
 assert.ok(assisted.samples===2&&assisted.mask.voxels>0&&assisted.triangles>0);
 const confirmed=await mask({...assist,mode:'apply',previewId:assisted.previewId});
 assert.equal(status().model.fileId,confirmed.fileId);
 assert.equal((await mask({mode:'read'})).data,assisted.data);
 await mask({mode:'restore'});
 assert.equal(status().model.fileId,m.fileId);
 console.log('assist applied, reloaded and restored',assisted.samples,assisted.mask.voxels,assisted.triangles);
 const filter={tool:'maskFilter',filter:'median'};
 const filtered=await mask({...filter,mode:'preview'});
 assert.ok(filtered.added+filtered.removed>0&&filtered.triangles>0);
 await mask({...filter,mode:'apply',previewId:filtered.previewId});
 assert.ok((await mask({mode:'read'})).data===filtered.data);
 await mask({mode:'restore'});
 assert.equal(status().model.fileId,m.fileId);
 console.log('median filter, reload, restore',filtered.added,filtered.removed,filtered.mask.voxels,filtered.triangles);
 // On the original mask find a closed axial cavity without guessing a patient coordinate.
 // Flood the exterior from the edge, then pick the first remaining interior voxel.
 let cavity=-1;
 for(let z=0;z<d&&cavity<0;z++){
  const offset=z*w*h,visited=new Uint8Array(w*h),queue=new Uint32Array(w*h);
  let head=0,tail=0;
  const enqueue=(x,y)=>{
   if(x<0||y<0||x>=w||y>=h)return;
   const i=x+y*w;
   if(!visited[i]&&!inside(offset+i)){visited[i]=1;queue[tail++]=i}
  };
  for(let x=0;x<w;x++){enqueue(x,0);enqueue(x,h-1)}
  for(let y=0;y<h;y++){enqueue(0,y);enqueue(w-1,y)}
  while(head<tail){
   const i=queue[head++];
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)enqueue(i%w+dx,Math.floor(i/w)+dy);
  }
  for(let i=0;i<w*h;i++)if(!visited[i]&&!inside(offset+i)){cavity=offset+i;break}
 }
 if(cavity>=0){
  const fill={tool:'fill',point:position(cavity)};
  const preview=await mask({...fill,mode:'preview'});
  const applied=await mask({...fill,mode:'apply',previewId:preview.previewId});
  assert.equal(applied.mask.voxels,current.mask.voxels+preview.added);
  assert.ok(preview.added>0&&applied.triangles>0);
  console.log('enclosed axial fill',preview.added,applied.mask.voxels,applied.triangles);
  await mask({mode:'restore'});
  assert.equal(status().model.fileId,m.fileId);
 }else console.log('No enclosed cavity in automatic CT mask, fill not exercised');
 const point=position(hit),radius=[48,48,20],size=[series.x,series.y,series.z];
 const min=point.map((n,i)=>Math.max(0,n-radius[i]));
 const max=point.map((n,i)=>Math.min(size[i]-1,n+radius[i]));
 const derive=async(id,operation)=>(await deriveImages(s,recon,{taskId,assetId:index.id,seriesId:id,operation})).series;
 const cropped=await derive(seriesId,{tool:'crop',min,max});
 const flipped=await derive(cropped.id,{tool:'orient',flip:[true,false,false]});
 const organized=await derive(flipped.id,{tool:'organize',start:0,end:flipped.z-1,stride:2,reverse:true});
 assert.deepEqual([organized.x,organized.y,organized.z],[cropped.x,cropped.y,Math.ceil(cropped.z/2)]);
 generateReconstruction(s,recon,{taskId,seriesId:organized.id});
 while(s.imaging.reconstructionJobs.size)await delay(50);
 const derived=reconstructionStatus(s,recon,taskId,organized.id);
 assert.ok(derived.model?.reconstruction.triangles>0,derived.job?.error);
 assert.equal(derived.model.reconstruction.seriesId,organized.id);
 console.log('crop, flip, organize, reconstruct',organized.x,organized.y,organized.z,derived.model.reconstruction.triangles);
 generateReconstruction(s,recon,{taskId,seriesId,method:'bone',threshold:350});
 while(s.imaging.reconstructionJobs.size)await delay(50);
 assert.equal(status().model.reconstruction.threshold,350);
 console.log('threshold 350',status().model.reconstruction.triangles);
 generateReconstruction(s,recon,{taskId,seriesId});
 while(s.imaging.reconstructionJobs.size)await delay(50);
 assert.equal(status().model.fileId,m.fileId);
 const annotation=(model,text)=>{
 const mesh=reconstructionModel(s,recon,taskId,model.fileId).model;
 const point=mesh.positions.slice(0,3);
 return save(s,model,[{id:'point',name:text,type:'point',points:[point],deliver:true}]);
 };
 const first=annotation(m,'原始模型');
 submitReconstruction(s,recon,submit(s,'r1',[first]));
 const v1=s.state.artifacts[0];
 assert.equal(v1.version,'V01');
 await assert.rejects(mask({mode:'read'}),e=>e.status===409);
 approve(s,v1,'returned');
 s.taskCommand(recon,{id:taskId,action:'start',version:s.state.tasks[0].version});
 const history=structuredClone(s.state.artifacts[0]);
 const operation={tool:'ai',target:'bright'};
 const preview=await mask({...operation,mode:'preview'});
 assert.ok(preview.iterations>0&&preview.samples>0&&preview.mask.voxels>0&&preview.triangles>0);
 console.log('fitted',preview.algorithm,preview.samples,preview.iterations,preview.mask.voxels,preview.triangles);
 const edited=await mask({...operation,mode:'apply',previewId:preview.previewId});
 assert.equal(edited.fileId,status().model.fileId);
 assert.notEqual(status().model.key,m.key);
 const reloaded=new UnifiedBusinessService(options);
 const result=reconstructionStatus(reloaded,recon,taskId,seriesId).model;
 assert.equal(result.fileId,edited.fileId);
 const recovered=await reconstructionMask(reloaded,recon,{taskId,assetId:index.id,seriesId,...selected(result),mode:'read'});
 assert.ok(recovered.data===preview.data);
 reloaded.imaging.close();
 const second=annotation(result,'分割后模型');
 submitReconstruction(s,recon,submit(s,'r2',[second]));
 const v2=s.state.artifacts[1];
 assert.equal(v2.version,'V02');
 assert.notEqual(v2.fileHash,v1.fileHash);
 const handoff=process.env.CV_TOOLBAR_HANDOFF_UI==='1'?(await import('./helpers/reconstructionToolbarHandoff.mjs')).checkHandoff:null;
 const ref={id:v2.id,version:v2.version};
 assert.ok(s.imaging.snapshot(reviewer,'order',taskId).series.every(row=>!row.derived));
 if(handoff)await handoff(s,reviewer,s.designerSnapshot(recon).tasks[0],ref);
 approve(s,v2);
 assert.ok(JSON.stringify(s.state.artifacts[0])===JSON.stringify(history));
 const upstream=resultPreview(s,cad,v2.id,v2.version);
 assert.ok(upstream.artifact.locked);
 if(handoff)await handoff(s,cad,s.designerSnapshot(cad).tasks[0],ref);
 assert.equal(upstream.artifact.annotations.length,1);
 assert.deepEqual(upstream.artifact.annotations[0].points,second.annotations[0].points);
 assert.ok(s.state.tasks[1].inputArtifact.fileHash===v2.fileHash);
 assert.equal(upstream.model.indices.length/3,preview.triangles);
 console.log('verified returned, reloaded, resubmitted, approved, CAD handoff',upstream.model.indices.length/3,upstream.artifact.annotations.length,'total MB',Math.round(manager.estimateBytes(run.directory)/1024**2));
 }finally{s.imaging.close()}
},{allowLargeFixture:true,maxBytes:960*1024**2});
});
