import test from 'node:test';
import assert from 'node:assert/strict';
import {UnifiedBusinessService} from '../server/unified/service.mjs';
import {uploadBusinessFile} from '../server/unified/files.mjs';
import {currentReconstructionModel,reconstructionModel,submitReconstruction} from '../server/unified/reconstruction.mjs';
import {doctorSnapshot} from '../server/doctor/service.mjs';
const stl=n=>Buffer.from(`solid result\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex ${n} 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid result\n`);
function setup(){
 const doctor={id:'doctor',name:'医生',role:'doctor',status:'approved',permissions:['professional:review'],reviewStages:[0]},designer={id:'designer',name:'设计师',role:'designer',status:'approved',permissions:['projects:own','reconstruction','cad','fea','print3d']};
 const directory={people:[{...doctor,role:'医生',status:'已启用'}],hospitals:[{id:'h',status:'已启用'}],doctors:[{id:'d',hospitalId:'h',status:'审核通过'}]};
 const service=new UnifiedBusinessService({directoryProvider:()=>directory});service.state.orders=[{id:'order',businessNo:'CV-QA',projectId:'project',doctorId:'d',hospitalId:'h',status:'处理中',version:1,materials:[],plannedStages:['三维重建']}];service.state.projects=[{id:'project',orderId:'order',taskIds:['task']}];service.state.tasks=[{id:'task',orderId:'order',projectId:'project',stage:0,status:'进行中',assignee:designer.id,version:1,review:[]}];service.state.doctorBindings=[{id:'verified-binding',accountId:doctor.id,doctorId:'d',hospitalId:'h',status:'verified',verifiedBy:'admin',verifiedAt:new Date().toISOString()}];
 const save=n=>uploadBusinessFile(service,designer,{taskId:'task',file:{name:'工程模型-'+n+'.stl',content:stl(n).toString('base64')}});
 const request=file=>({id:'task',version:1,artifact:{id:'submission',version:'server',fileId:file.id}});
 return {service,designer,doctor,save,request};
}
test('source preview with no model cannot create a fake submission or ask for an upload',()=>{
 const x=setup(),before=structuredClone(x.service.state);assert.equal(currentReconstructionModel(x.service.state,x.service.state.tasks[0]),undefined);assert.throws(()=>submitReconstruction(x.service,x.designer,x.request({id:'missing'})),/尚未生成可提交/);assert.deepEqual(x.service.state,before);
});
test('right-hand workspace model and doctor submission refer to the same actual file and hash',()=>{
 const x=setup(),file=x.save(20),ref=currentReconstructionModel(x.service.state,x.service.state.tasks[0]),preview=reconstructionModel(x.service,x.designer,'task',ref.fileId);
 assert.equal(ref.fileId,file.id);assert.equal(preview.model.resultKey,ref.key);assert.equal(x.service.designerSnapshot(x.designer).tasks[0].workspaceModel.fileId,file.id);
 submitReconstruction(x.service,x.designer,x.request(file));const a=x.service.state.artifacts.at(-1);assert.equal(a.fileId,file.id);assert.equal(a.fileHash,preview.model.resultKey);assert.equal(a.reviewStatus,'待审核');assert.equal(doctorSnapshot(x.service,x.doctor).artifacts.find(row=>row.id===a.id).canReview,true);
});
test('a new saved model changes the visible reference and rejects submission of the stale model atomically',()=>{
 const x=setup(),old=x.save(20),fresh=x.save(21),before=structuredClone(x.service.state);assert.equal(currentReconstructionModel(x.service.state,x.service.state.tasks[0]).fileId,fresh.id);assert.throws(()=>submitReconstruction(x.service,x.designer,x.request(old)),e=>e.status===409);assert.deepEqual(x.service.state,before);submitReconstruction(x.service,x.designer,x.request(fresh));assert.equal(x.service.state.artifacts.at(-1).fileId,fresh.id);
});
test('double-click or retry reuses the exact submission without duplicating a version or event',()=>{
 const x=setup(),file=x.save(20),body=x.request(file);submitReconstruction(x.service,x.designer,body);const before=structuredClone(x.service.state);submitReconstruction(x.service,x.designer,body);assert.deepEqual(x.service.state,before);
});
test('foreign task, actor, stale version, non-model file and damaged bytes cannot be submitted as workspace models',()=>{
 for(const mutate of [x=>x.designer={...x.designer,id:'foreign'},x=>x.body.version=0,x=>x.service.state.tasks[0].stage=1,x=>x.service.fileBytes.set(x.file.id,Buffer.from('damaged'))]){const x=setup();x.file=x.save(20);x.body=x.request(x.file);mutate(x);const before=structuredClone(x.service.state);assert.throws(()=>submitReconstruction(x.service,x.designer,x.body));assert.deepEqual(x.service.state,before)}
 const x=setup(),file=uploadBusinessFile(x.service,x.designer,{taskId:'task',file:{name:'说明.txt',content:Buffer.from('说明不是三维成果').toString('base64')}});assert.throws(()=>submitReconstruction(x.service,x.designer,x.request(file)),/尚未生成可提交/);
});

test('generic HTTP submission cannot bypass reconstruction model validation',()=>{
 const x=setup(),file=uploadBusinessFile(x.service,x.designer,{taskId:'task',file:{name:'说明.txt',content:Buffer.from('not a model').toString('base64')}}),before=structuredClone(x.service.state);assert.throws(()=>x.service.taskCommand(x.designer,{...x.request(file),action:'submit'},{requireFile:true}),e=>e.status===422);assert.deepEqual(x.service.state,before);
});
