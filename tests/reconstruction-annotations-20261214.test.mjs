import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {createArtifactManager} from '../scripts/local-artifacts.mjs';
import {UnifiedBusinessService} from '../server/unified/service.mjs';
import {storedFile,uploadBusinessFile} from '../server/unified/files.mjs';
import {generateReconstruction,reconstructionStatus} from '../server/unified/reconstructionJobs.mjs';
import {reconstructionModel,saveReconstructionAnnotations,submitReconstruction} from '../server/unified/reconstruction.mjs';
import {resultPreview,reviewResult} from '../server/unified/professionalReview.mjs';
import {taskInputPreview} from '../server/unified/taskInput.mjs';
import {cadFixture} from './helpers/cadDeliveryFixture.mjs';

const designer=(id,permission)=>({id,name:id,role:'designer',status:'approved',permissions:['projects:own',permission]});
const recon=designer('recon','reconstruction'),cad=designer('cad','cad'),fea=designer('fea','fea');
const reviewer={id:'reviewer',name:'doctor',role:'doctor',status:'approved',permissions:['professional:review'],reviewStages:[0,1]};
const directoryProvider=()=>({salesScopes:{sales:['h']},hospitals:[{id:'h',status:'已启用'}],doctors:[{id:'d',hospitalId:'h',status:'审核通过'}],people:[{...reviewer,role:'医生',status:'已启用'}]});
const sales={role:'sales',id:'sales',status:'approved',permissions:['sales:landing']};
const taskId='recon';
const selected=({fileId,annotationRevision})=>({fileId,annotationRevision});
const save=(s,m,annotations,actor=recon)=>saveReconstructionAnnotations(s,actor,{taskId,...selected(m),annotations}).model;
const submit=(s,id,models)=>({id:taskId,version:s.state.tasks[0].version,artifact:{id,version:'server',...selected(models[0]),models:models.map(selected)}});
const approve=(s,a,result='approved')=>reviewResult(s,reviewer,{id:a.id,resultVersion:a.version,version:a.revision,result,reason:result==='returned'?'请核对边缘定位。':''},{authenticationEventId:'isolated-login'});

async function generate(service,seriesId,extra={}){
 generateReconstruction(service,recon,{taskId,seriesId,...extra});
 const deadline=Date.now()+30000;
 while(service.imaging.reconstructionJobs.size&&Date.now()<deadline)await delay(40);
 assert.equal(service.imaging.reconstructionJobs.size,0);
 return reconstructionStatus(service,recon,taskId,seriesId);
}

function runPython(service,args){
 const run=spawnSync(service.imaging.python,args,{encoding:'utf8'});
 assert.equal(run.status,0,run.error?.message||run.stderr);
}

// Small synthetic acquisition exercises the real indexer, physical surface
// extraction and storage. It is independent of the designated patient CT run.
async function fixture(run,source='pair.zip'){
 const options={directory:join(run.directory,'service'),directoryProvider};
 const service=new UnifiedBusinessService(options);
 runPython(service,['tests/helpers/imaging-fixtures.py',run.directory,'8']);
 if(source==='pair.zip')runPython(service,['-c',`
from pathlib import Path
import pydicom, sys, zipfile
d=Path(sys.argv[1])
with zipfile.ZipFile(d/'pair.zip','w') as out:
 for i,path in enumerate(sorted(d.glob('*.dcm'))):
  ds=pydicom.dcmread(path)
  ds.ImagePositionPatient=[-30,62,float(ds.ImagePositionPatient[2])]
  ds.save_as(path)
  out.write(path,'a/'+path.name)
  ds.SeriesInstanceUID='2.25.188400000077'
  ds.SOPInstanceUID='2.25.18840000880'+str(i)
  ds.file_meta.MediaStorageSOPInstanceUID=ds.SOPInstanceUID
  ds.save_as(path)
  out.write(path,'b/'+path.name)
`,run.directory]);
 const file=uploadBusinessFile(service,sales,{orderId:'order',file:{name:source,content:readFileSync(join(run.directory,source)).toString('base64')}});
 service.transaction(()=>{
  service.state.orders=[{id:'order',businessNo:'CV-2026-9001',projectId:'p',hospitalId:'h',doctorId:'d',version:1,status:'处理中',materials:[file]}];
  service.state.projects=[{id:'p',orderId:'order',taskIds:['recon','cad','fea']}];
  service.state.tasks=[recon,cad,fea].map((actor,stage)=>({id:actor.id,projectId:'p',orderId:'order',assignee:actor.id,stage,version:1,
   status:stage?'未开始':'进行中',upstreamId:[null,'recon','cad'][stage],review:[],imagingAssetId:service.imaging.fingerprint('order')}));
  service.state.doctorBindings=[{accountId:reviewer.id,doctorId:'d',hospitalId:'h',status:'verified',verifiedBy:'admin',verifiedAt:new Date().toISOString()}];
 });
 await service.imaging.run('order');
 const manifest=service.imaging.view('order');
 assert.equal(manifest.status,'completed',manifest.error);
 return {service,manifest,options};
}

test('LPS-mm surface annotations survive save, reopen, failure, return, resubmission, CAD review and FEA activation',async t=>{
 await createArtifactManager().withRun('annotation-handoff',async run=>{
  const {service,manifest,options}=await fixture(run);
  const [first,second]=manifest.series;
  assert.equal(manifest.series.length,2);
  assert.equal(first.affineCoordinateSystem,'RAS');
  assert.equal(first.frameOfReferenceId,second.frameOfReferenceId);
  const status=await generate(service,first.id);
  assert.equal(status.job.status,'completed',status.job.error);
  const m=status.model;
  assert.equal(m.objectName,'基础重建模型');
  assert.deepEqual(m.reconstruction.affine,[[.75,0,0,-30],[0,.75,0,62],[0,0,1.25,0],[0,0,0,1]]);
  assert.equal(m.reconstruction.coordinateSystem,'LPS');
  assert.equal(m.reconstruction.units,'mm');
  assert.equal(service.state.artifacts.length,0);
  const mesh=reconstructionModel(service,recon,taskId,m.fileId).model;
  assert.equal(mesh.resultKey,m.key);
  assert.equal(mesh.indices.length,m.reconstruction.triangles*3);
  const [a,b,c]=[0,3,6].map(i=>mesh.positions.slice(i,i+3));
  const marks=[['point',[a]],['distance',[a,b]],['angle',[a,b,c]],['boundary',[a,b,c]],['line',[b,c]]]
   .map(([type,points])=>({id:type,type,name:type,points,deliver:type!=='line',value:99999,createdBy:'other'}));
  const draft=save(service,m,marks);
  assert(Math.abs(draft.annotations[1].value-Math.hypot(...a.map((v,i)=>v-b[i])))<1e-9);
  assert.equal(draft.annotations[1].unit,'mm');
  assert.equal(draft.annotations[2].unit,'°');
  assert(draft.annotations[2].value>0&&draft.annotations[2].value<180);
  assert(draft.annotations.every(mark=>mark.createdBy===recon.id&&mark.fileHash===m.key&&mark.seriesId===first.id));
  service.imaging.close();
  const s=new UnifiedBusinessService(options);
  try{
   assert.deepEqual(reconstructionStatus(s,recon,taskId,first.id).model,draft);
   assert.equal(reconstructionStatus(s,recon,taskId,second.id).model,undefined);
   assert.throws(()=>generateReconstruction(s,recon,{taskId,seriesId:'unknown'}),/源影像/);
   assert.throws(()=>save(s,m,marks),/已有更新/);
   assert.throws(()=>save(s,draft,[],cad),/权限/);
   assert.throws(()=>save(s,draft,[marks[0],marks[0]]),/标识/);
   assert.throws(()=>save(s,draft,[{...marks[0],fileId:'wrong'}]),/不匹配/);
   assert.throws(()=>save(s,draft,[{...marks[0],points:[[55,999,-99]]}]),/表面/);
   assert.throws(()=>submitReconstruction(s,recon,submit(s,'stale',[m])),/标注已有更新/);
   const failure=await generate(s,first.id,{threshold:9000});
   assert.equal(failure.job.status,'failed');
   assert.deepEqual(failure.model,draft);
   assert.deepEqual((await generate(s,first.id)).model,draft);
   const request=submit(s,'r1',[draft]);
   request.artifact.annotations=[{name:'forged annotation'}];
   submitReconstruction(s,recon,request);
   const v1=s.state.artifacts[0];
   assert.equal(v1.version,'V01');
   assert.deepEqual(v1.annotations.map(a=>a.id),['point','distance','angle','boundary']);
   assert.throws(()=>resultPreview(s,cad,v1.id,v1.version),/权限/);
   assert.throws(()=>save(s,draft,[]),/不能修改/);
   assert.throws(()=>s.transaction(()=>s.state.artifacts[0].annotations.pop()),/不可覆盖/);
   approve(s,v1,'returned');
   const history=structuredClone(s.state.artifacts[0]);
   assert.throws(()=>save(s,draft,[]),/不能修改/);
   s.taskCommand(recon,{id:taskId,action:'start',version:s.state.tasks[0].version});
   const changed=save(s,draft,[{...marks[0],name:'核对位置',points:[b]},marks[1]]);
   assert.equal(changed.annotationRevision,2);
   assert.equal(changed.annotations[0].createdAt,draft.annotations[0].createdAt);
   const updated=(await generate(s,first.id,{threshold:430})).model;
   assert.notEqual(updated.fileId,draft.fileId);
   assert.deepEqual(updated.annotations,[]);
   assert.throws(()=>save(s,changed,marks),/已有更新/);
   const restored=(await generate(s,first.id)).model;
   assert.deepEqual(restored,changed);
   // Simulate a saved, pre-selection workspace with only one active file.
   s.transaction(()=>{delete s.state.tasks[0].reconstructionModelIds});
   const pair=await generate(s,second.id);
   assert.equal(pair.models.length,2);
   assert.equal(pair.model.key,restored.key);
   assert.notEqual(pair.model.fileId,restored.fileId,'identical bytes from two series cannot alias annotations');
   assert.deepEqual(pair.model.annotations,[]);
   const other=save(s,pair.model,[{...marks[0],id:'second'}]);
   const multi=submit(s,'r2',[restored,other]);
   const accepted=submitReconstruction(s,recon,multi);
   assert.deepEqual(submitReconstruction(s,recon,multi),accepted);
   const v2=s.state.artifacts[1];
   assert.equal(v2.version,'V02');
   assert.notEqual(v2.fileHash,v1.fileHash);
   assert.equal(v2.models.length,2);
   assert.equal(v2.annotations.length,3);
   assert(v2.annotations.every(a=>a.resultVersion==='V02'&&a.fileHash===v2.fileHash&&a.fileId===v2.fileId));
   assert.equal(v2.annotations[2].sourceFileId,other.fileId);
   assert.equal(resultPreview(s,reviewer,v2.id,v2.version).model.indices.length,mesh.indices.length*2);
   approve(s,v2);
   assert.deepEqual(s.state.artifacts[0],history);
   assert.deepEqual(resultPreview(s,reviewer,v1.id,v1.version).artifact,history);
   assert.throws(()=>resultPreview(s,cad,v1.id,v1.version),/权限/);
   assert.throws(()=>s.transaction(()=>s.state.artifacts[1].annotations.pop()),/锁定/);
   assert.throws(()=>save(s,restored,[]),/不能修改/);
   const upstream=resultPreview(s,cad,v2.id,v2.version);
   assert(upstream.artifact.locked);
   assert.deepEqual(upstream.artifact.annotations[0].points,[b]);
   assert.deepEqual(upstream.model.positions.slice(3,6),b);
   assert.equal(s.state.tasks[1].inputArtifact.fileHash,v2.fileHash);
   const assigned=s.state.tasks[1];
   assert.equal(assigned.status,'未开始');
   s.taskCommand(cad,{id:assigned.id,version:assigned.version,action:'start'});
   const cadTask=s.state.tasks[1];
   s.taskCommand(cad,{id:cadTask.id,version:cadTask.version,action:'submit',
    artifact:{id:'c1',version:'server',...cadFixture(s,cad,cadTask)}},{requireFile:true});
   const output=s.state.artifacts.at(-1);
   const preview=resultPreview(s,reviewer,output.id,output.version);
   assert.deepEqual(preview.cad.reference.annotations,upstream.artifact.annotations);
   assert.equal(output.cad.reference.annotations,undefined);
   assert.equal(output.annotations,undefined);
   approve(s,output);
   assert.deepEqual(resultPreview(s,cad,output.id,output.version).cad.reference.annotations,v2.annotations);
   const downstream=resultPreview(s,fea,output.id,output.version);
   assert.equal(downstream.cad.reference.annotations,undefined);
   assert.equal(downstream.cad.reference.models,undefined);
   assert.equal(downstream.cad.reference.reconstruction,undefined);
   assert.equal(s.state.tasks[2].status,'未开始');
   s.taskCommand(fea,{id:'fea',action:'start',version:s.state.tasks[2].version});
   const input=taskInputPreview(s,fea,'fea');
   assert.equal(input.source.fileHash,output.fileHash);
   assert.equal(input.models.length,1);
   assert(!JSON.stringify(input).includes('核对位置'));
   t.diagnostic('Synthetic DICOM two-series V01 → V02, '+mesh.indices.length/3+' triangles per series, 3 delivered annotations, 1 FEA object');
  }finally{s.imaging.close()}
 });
});

test('NIfTI affine and anonymous work state, source/mesh integrity, order isolation, delivery without annotations',async()=>{
 await createArtifactManager().withRun('annotation-integrity',async run=>{
  const {service:s,manifest}=await fixture(run,'volume.nii');
  try{
   const [series]=manifest.series;
   const {model:m}=await generate(s,series.id);
   assert.equal(m.objectName,'组织外形');
   assert.equal(m.reconstruction.coordinateSystem,'LPS');
   assert.deepEqual(m.reconstruction.affine,[[1,0,0,0],[0,1,0,0],[0,0,1.25,0],[0,0,0,1]]);
   s.transaction(()=>{
    s.state.orders.push({id:'other',businessNo:'CV-2026-9002',projectId:'other-project',version:1,status:'处理中',materials:[]});
    s.state.projects.push({id:'other-project',orderId:'other',taskIds:['other-task']});
    s.state.tasks.push({id:'other-task',stage:0,orderId:'other',projectId:'other-project',assignee:'other-recon',status:'进行中',review:[],version:1});
   });
   const other=designer('other-recon','reconstruction');
   assert.throws(()=>reconstructionStatus(s,other,taskId),/权限/);
   assert.throws(()=>reconstructionModel(s,other,taskId,m.fileId),/权限/);
   assert.throws(()=>reconstructionModel(s,other,'other-task',m.fileId),/尚未生成/);
   assert.throws(()=>save(s,m,[],other),/权限/);
   assert.throws(()=>save(s,m,[],{...recon,designPermissions:[]}),/权限/);
   const raw=storedFile(s,m.fileId).bytes;
   const manual=uploadBusinessFile(s,recon,{taskId,file:{name:'manual.stl',content:raw.toString('base64')}});
   const request=submit(s,'result',[m]);
   assert.throws(()=>s.taskCommand(recon,{...submit(s,'manual',[{fileId:manual.id}]),action:'submit'},{requireFile:true}),/已有更新/);
   const dir=join(s.imaging.orderDirectory('order'),manifest.id);
   const manifestFile=join(dir,'manifest.json');
   writeFileSync(manifestFile,JSON.stringify({...manifest,status:'failed'}));
   assert.throws(()=>submitReconstruction(s,recon,request),/源影像/);
   writeFileSync(manifestFile,JSON.stringify(manifest));
   const voxels=join(dir,series.file),original=readFileSync(voxels);
   writeFileSync(voxels,original.subarray(0,16));
   assert.throws(()=>submitReconstruction(s,recon,request),/体数据/);
   writeFileSync(voxels,original);
   const archive=join(s.directory,'files',m.fileId+'.bin');
   writeFileSync(archive,Buffer.from('broken'));
   assert.equal(reconstructionStatus(s,recon,taskId).models.length,0);
   assert.throws(()=>submitReconstruction(s,recon,request),/校验失败/);
   const rebuilt=(await generate(s,series.id)).model;
   assert.notEqual(rebuilt.fileId,m.fileId);
   assert.equal(rebuilt.key,m.key);
   assert.equal(s.state.artifacts.length,0);
   submitReconstruction(s,recon,submit(s,'verified',[rebuilt]));
   const a=s.state.artifacts[0];
   approve(s,a);
   assert.throws(()=>resultPreview(s,other,a.id,a.version),/权限/);
   const preview=resultPreview(s,cad,a.id,a.version);
   assert.deepEqual(preview.artifact.annotations,[]);
   assert.equal(preview.model.resultKey,rebuilt.key);
  }finally{s.imaging.close()}
 });
});
