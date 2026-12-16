import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createArtifactManager} from '../scripts/local-artifacts.mjs';
import {UnifiedBusinessService} from '../server/unified/service.mjs';
import {generateReconstruction,reconstructionStatus,taskDir} from '../server/unified/reconstructionJobs.mjs';
import {reconstructionMask} from '../server/unified/reconstructionMasks.mjs';

function setup(directory){
 const service=new UnifiedBusinessService(),actor={id:'designer',name:'工程师',role:'designer',status:'approved',permissions:['projects:own','reconstruction']};
 const task={id:'task',orderId:'order',projectId:'project',stage:0,assignee:actor.id,version:1,status:'进行中',review:[]};
 service.state.tasks=[task];
 service.state.orders=[{id:'order',projectId:'project',status:'处理中',version:1,materials:[],plannedStages:['三维重建']}];
 service.state.projects=[{id:'project',orderId:'order',taskIds:['task']}];
 const series={id:'s',file:'s.f32',usable:true,x:32,y:32,z:8,modality:'CT',min:-1000,max:1200,affine:[[1,0,0,0],[0,1,0,0],[0,0,2,0],[0,0,0,1]]};
 const index={id:'vol',status:'completed',orderId:'order',usable:true,attachments:[{id:'source',sha256:'verified'}],series:[series]};
 service.imaging={scope(){},view:()=>index,directory,orderDirectory:()=>directory,python:process.env.CV_IMAGING_PYTHON||resolve('.local/imaging-python/bin/python3')};
 const dir=join(directory,index.id),source=join(dir,series.file),voxels=new Float32Array(series.x*series.y*series.z);
 for(let i=0;i<voxels.length;i++){
  const x=i%32,y=Math.floor(i/32)%32;
  const inside=x>=4&&x<28&&y>=4&&y<28;
  const hole=x>=14&&x<18&&y>=14&&y<18;
  voxels[i]=inside&&!hole?1200:-1000;
 }
 mkdirSync(dir);
 writeFileSync(source,voxels);
 writeFileSync(join(dir,'manifest.json'),JSON.stringify(index));
 const request={taskId:'task',assetId:index.id,seriesId:series.id};
 const status=()=>reconstructionStatus(service,actor,'task','s');
 const ref=()=>({fileId:status().model?.fileId,annotationRevision:status().model?.annotationRevision});
 const call=body=>reconstructionMask(service,actor,{...request,...ref(),...body});
 return {service,actor,request,ref,call,status,source};
}
const fixture=(name,fn)=>test(name,()=>createArtifactManager().withRun('voxel-masks',({directory})=>fn(setup(directory))));

fixture('real sampled mask, closed fill preview, atomic application, readback and previous surface restoration',async x=>{
 const {service,request,actor,status,call,ref,source}=x;
 const original=readFileSync(source);
 generateReconstruction(service,actor,request);
 while(service.imaging.reconstructionJobs.size)await new Promise(resolve=>setTimeout(resolve,50));
 const before=status().model;
 assert.ok(before,status().job?.error);
 const mask=await call({mode:'read'});
 assert.equal(mask.mask.voxels,4480);
 const fill={tool:'fill',point:[16,16,4]};
 const preview=await call({...fill,mode:'preview'});
 assert.equal(preview.added,16);
 assert.equal(preview.mask.voxels,4496);
 assert.notEqual(preview.triangles,before.reconstruction.triangles);
 assert.equal(status().model.fileId,before.fileId);
 await assert.rejects(call({...fill,mode:'preview',point:[0,0,4]}),/未封闭/);
 await assert.rejects(call({...fill,mode:'apply',previewId:'stale'}),/预览不一致/);
 const prev=ref();
 const saved=await call({...fill,mode:'apply',previewId:preview.previewId});
 assert.equal(status().model.fileId,saved.fileId);
 assert.equal(status().job.fileId,saved.fileId);
 assert.notEqual(status().model.key,before.key);
 assert.deepEqual((await call({mode:'read'})).data,preview.data);
 await assert.rejects(call({...prev,mode:'restore'}),/已更新/);
 await assert.rejects(call({...fill,mode:'preview'}),/已有蒙版/);
 await call({mode:'restore'});
 assert.equal(status().model.fileId,before.fileId);
 assert.deepEqual(readFileSync(source),original);
 assert.ok(!readdirSync(taskDir(service,'task')).some(name=>name.startsWith('.mask-')));
 const row=service.state.files.find(f=>f.id===before.fileId);
 delete row.reconstruction.mask;
 assert.equal((await call({mode:'read'})).data,mask.data);
});

fixture('Gaussian classifiers fit real volume samples and create editable, source-bound STL outputs',async x=>{
 const {status,call,service,actor,request}=x;
 const assist={tool:'assist',foreground:[[8,8,4]],background:[[0,0,4]]};
 const ai={tool:'ai',target:'bright'};
 for(const params of [assist,ai]){
  const preview=await call({...params,mode:'preview'});
  assert.ok(preview.samples>=2);
  if(params.tool==='ai')assert.ok(preview.iterations>=2);
  assert.ok(preview.mask.voxels>0&&preview.mask.voxels<8192);
  const saved=await call({...params,mode:'apply',previewId:preview.previewId});
  assert.equal(status().model.fileId,saved.fileId);
 assert.equal(status().job.fileId,saved.fileId);
  assert.equal(status().model.reconstruction.algorithm,preview.algorithm);
  assert.deepEqual((await call({mode:'read'})).data,preview.data);
 }
 const before=status().model;
 await assert.rejects(call({...assist,mode:'preview',background:[[8,8,4]]}),/同一个/);
 await assert.rejects(call({...assist,mode:'preview',foreground:[[32,0,0]]}),/有效/);
 await assert.rejects(reconstructionMask(service,{...actor,id:'other'},{...request,mode:'read'}),e=>e.status===403);
 service.state.tasks[0].status='待审核';
 await assert.rejects(call({mode:'restore'}),e=>e.status===409);
 assert.equal(status().model.fileId,before.fileId);
});

fixture('median mask filter previews added and removed voxels, commits only a matching result, and restores',async x=>{
 const {service,request,actor,status,call,source}=x;
 const original=readFileSync(source);
 const median={tool:'maskFilter',filter:'median'};
 await assert.rejects(call({...median,mode:'preview'}),/有效蒙版/);
 generateReconstruction(service,actor,request);
 while(service.imaging.reconstructionJobs.size)await new Promise(resolve=>setTimeout(resolve,50));
 const before=status().model,mask=await call({mode:'read'});
 // Both the rectangular outside and the central hole lose their four sharp corners per slice.
 const preview=await call({...median,mode:'preview'});
 assert.equal(preview.added,32);
 assert.equal(preview.removed,32);
 assert.equal(preview.mask.voxels,mask.mask.voxels);
 assert.equal(preview.step,mask.step);
 assert.notEqual(preview.data,mask.data);
 assert.equal(status().model.fileId,before.fileId);
 const bytes=Buffer.from(preview.data,'base64');
 const at=(x,y,z)=>{const i=x+y*32+z*1024;return !!(bytes[i>>3]&(1<<(i%8)))};
 assert.equal(at(4,4,0),false);
 assert.equal(at(14,14,7),true);
 assert.equal(at(15,15,5),false);
 assert.equal(at(8,8,5),true);
 await assert.rejects(call({...median,mode:'apply',previewId:'stale'}),/预览不一致/);
 const saved=await call({...median,mode:'apply',previewId:preview.previewId});
 assert.equal(status().model.fileId,saved.fileId);
 assert.notEqual(status().model.key,before.key);
 assert.equal(status().model.reconstruction.method,'maskFilter');
 assert.equal(status().model.reconstruction.triangles,preview.triangles);
 assert.deepEqual(status().model.reconstruction.affine,before.reconstruction.affine);
 assert.equal((await call({mode:'read'})).data,preview.data);
 await call({mode:'restore'});
 assert.equal(status().model.fileId,before.fileId);
 assert.equal((await call({mode:'read'})).data,mask.data);
 assert.deepEqual(readFileSync(source),original);
});

fixture('3D component filters remove only connected regions below the requested size and skip unchanged results',async x=>{
 const {service,request,actor,status,call,ref,source}=x;
 // Seed a separate 2 × 2 × 4 foreground island inside the 4 × 4 hole.
 const data=readFileSync(source);
 for(let z=2;z<6;z++)for(let y=15;y<17;y++)for(let x=15;x<17;x++)
  data.writeFloatLE(1200,4*(x+y*32+z*1024));
 writeFileSync(source,data);
 const assist={tool:'assist',foreground:[[8,8,4],[15,15,4]],background:[[0,0,4]]};
 const draft=await call({...assist,mode:'preview'});
 const before=await call({...assist,mode:'apply',previewId:draft.previewId});
 assert.equal(before.mask.voxels,4496);
 const largest={tool:'maskFilter',filter:'largest'};
 const minimum={tool:'maskFilter',filter:'minimum',minVoxels:17};
 const unchanged=await call({...minimum,minVoxels:16,mode:'preview'});
 assert.deepEqual(unchanged,{unchanged:true});
 await assert.rejects(call({...minimum,minVoxels:16,mode:'apply'}),/未发生变化/);
 await assert.rejects(call({...minimum,minVoxels:5000,mode:'preview'}),/无法生成有效表面/);
 for(const minVoxels of [null,0,1,2.5,'32',192**3+1])
  await assert.rejects(call({...minimum,minVoxels,mode:'preview'}),/最小体素数/);
 await assert.rejects(call({...minimum,filter:'other',mode:'preview'}),/过滤方式/);
 const a=await call({...largest,mode:'preview'}),b=await call({...minimum,mode:'preview'});
 assert.equal(a.removed,16);
 assert.equal(a.added,0);
 assert.equal(a.mask.voxels,4480);
 assert.equal(a.data,b.data);
 assert.notEqual(a.previewId,b.previewId);
 await assert.rejects(call({...minimum,mode:'apply',previewId:a.previewId}),/预览不一致/);
 assert.equal(status().model.fileId,before.fileId);
 const saved=await call({...minimum,mode:'apply',previewId:b.previewId});
 assert.equal(status().model.fileId,saved.fileId);
 assert.deepEqual(status().model.reconstruction.operation,minimum);
 assert.equal((await call({mode:'read'})).data,b.data);
 assert.deepEqual(await call({...largest,mode:'preview'}),{unchanged:true});
 await call({mode:'restore'});
 assert.equal((await call({mode:'read'})).data,draft.data);
 await assert.rejects(reconstructionMask(service,{...actor,id:'other'},{...request,...ref(),...largest,mode:'preview'}),e=>e.status===403);
 service.state.tasks[0].status='待审核';
 await assert.rejects(call({...largest,mode:'apply',previewId:a.previewId}),e=>e.status===409);
 assert.equal(status().model.fileId,before.fileId);
 assert.deepEqual(readFileSync(source),data);
});
