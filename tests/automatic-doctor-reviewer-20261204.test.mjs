import {prepareFeaOrder,solveAnalysis} from './helpers/feaFixture.mjs';
import{cadFixture}from'./helpers/cadDeliveryFixture.mjs';
import test from'node:test';import assert from'node:assert/strict';import{UnifiedBusinessService}from'../server/unified/service.mjs';import{doctorSnapshot}from'../server/doctor/service.mjs';import{reviewResult,submissionReviewer}from'../server/unified/professionalReview.mjs';import{uploadBusinessFile}from'../server/unified/files.mjs';import{loadTsModule}from'./helpers/loadTsModule.mjs';
const{doctorCaseRows,defaultDoctorCaseFilter}=await loadTsModule('src/doctor/model.ts');const now=Date.parse('2026-12-04T09:40:00Z'),stages=['三维重建','CAD设计','有限元分析','3D打印'],stl=Buffer.from('solid result\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid result\n');
function setup(stage=0){const doctor={id:'doctor-account',name:'林知远',role:'doctor',status:'approved',permissions:['professional:review'],reviewStages:[0,1,2,3]},designer={id:'designer',name:'设计师',role:'designer',status:'approved',permissions:['projects:own','reconstruction','cad','fea','print3d']},directory={hospitals:[{id:'h',name:'医院',status:'已启用'}],doctors:[{id:'doctor-record',hospitalId:'h',status:'审核通过'}],people:[{...doctor,status:'已启用',role:'医生'}]},service=new UnifiedBusinessService({directoryProvider:()=>directory,now:()=>now});service.transaction(()=>{service.state.orders=[{id:'order',businessNo:'CV-2026-0078',projectId:'project',doctorId:'doctor-record',hospitalId:'h',status:'处理中',plannedStages:[stages[stage]],version:1,created:new Date(now).toISOString(),materials:[]}];service.state.projects=[{id:'project',orderId:'order',taskIds:['task']}];service.state.tasks=[{id:'task',orderId:'order',projectId:'project',stage,status:'进行中',assignee:designer.id,version:1,review:[]}];service.state.doctorBindings=[{id:'binding',accountId:doctor.id,doctorId:'doctor-record',hospitalId:'h',status:'verified',verifiedBy:'admin',verifiedAt:new Date(now).toISOString()}]});const submit=id=>{const f=uploadBusinessFile(service,designer,{taskId:'task',file:{name:id+'.stl',content:stl.toString('base64')}});const body={id:'task',action:'submit',version:service.state.tasks[0].version,artifact:{id,version:'server',...(stage===1?cadFixture(service,designer,service.state.tasks.find(t=>t.id==='task')):{fileId:f.id})}};service.taskCommand(designer,body,{requireFile:true});return{artifact:service.state.artifacts.at(-1),body}};return{service,directory,doctor,designer,submit}}
test('a standalone STL cannot bypass the print project or upstream approval',()=>{
 const x=setup(3);
 assert.throws(()=>x.submit('result'),{status:422});
 assert.equal(x.service.state.artifacts.length,0);
});
for(const stage of [0,1])test(stages[stage]+' submission automatically reaches its qualified order doctor without an admin assignment',()=>{const x=setup(stage),{artifact,body}=x.submit('result'),view=doctorSnapshot(x.service,x.doctor),rows=doctorCaseRows(view,{...defaultDoctorCaseFilter(),myPendingOnly:true},x.doctor.id);assert.equal(artifact.reviewerId,x.doctor.id);assert.equal(x.service.state.tasks[0].reviewerId,x.doctor.id);assert.deepEqual(rows.map(o=>o.id),['order']);assert.equal(view.artifacts.find(a=>a.id===artifact.id).canReview,true);assert.equal(rows[0].stageSummaries[0].currentResult.id,artifact.id);const before=structuredClone(x.service.state);x.service.taskCommand(x.designer,body,{requireFile:true});assert.deepEqual(x.service.state,before);assert(!x.service.state.events.some(e=>['review-pass','review-return','reviewer-assigned'].includes(e.type)))});

test('有限元分析 submission automatically reaches its qualified order doctor without an admin assignment',async()=>{
 const {service,doctor,designer,submit}=setup(2);
 assert.throws(()=>submit('unrelated-stl'),e=>e.status===422);
 const {taskId,orderId}=prepareFeaOrder(service,{designer,doctor,engineer:designer});
 const project=await solveAnalysis(service,designer,taskId);
 const task=service.state.tasks.find(t=>t.id===taskId),events=service.state.events.length;
 const body={id:taskId,action:'submit',version:task.version,artifact:{id:'result',version:'server'}};
 const opts={requireFile:true,feaRevision:project.revision};
 service.taskCommand(designer,body,opts);
 const artifact=service.state.artifacts.at(-1),view=doctorSnapshot(service,doctor);
 const rows=doctorCaseRows(view,{...defaultDoctorCaseFilter(),myPendingOnly:true},doctor.id);
 assert.equal(artifact.reviewerId,doctor.id);
 assert.equal(task.reviewerId,doctor.id);
 assert.deepEqual(rows.map(o=>o.id),[orderId]);
 assert.equal(view.artifacts.find(a=>a.id===artifact.id).canReview,true);
 assert.equal(rows[0].stageSummaries.find(r=>r.stage===2).currentResult.id,artifact.id);
 const before=structuredClone(service.state);
 service.taskCommand(designer,body,opts);
 assert.deepEqual(service.state,before);
 assert(!service.state.events.slice(events).some(e=>['review-pass','review-return','reviewer-assigned'].includes(e.type)));
});
test('return and resubmit keeps the doctor, exact new version and old decision without manual assignment',()=>{const x=setup(),a=x.submit('v1').artifact;reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请修改边界。'},{authenticationEventId:'authenticated-login'});const old=structuredClone(x.service.state.artifacts[0]);
 assert.equal(x.service.state.tasks[0].status,'审核退回');
 assert.throws(()=>x.submit('v2'),{status:409});
 x.service.taskCommand(x.designer,{id:'task',version:x.service.state.tasks[0].version,action:'start'});
 const next=x.submit('v2').artifact;assert.equal(next.version,'V02');assert.equal(next.reviewerId,x.doctor.id);assert.equal(doctorSnapshot(x.service,x.doctor).artifacts.find(r=>r.id===next.id).canReview,true);assert.deepEqual(x.service.state.artifacts[0],old);assert.equal(x.service.state.events.filter(e=>e.type==='review-return').length,1)});
test('default reviewer never joins by name, hospital alone, unverified identity, qualification or an ambiguous account',()=>{for(const mutate of[x=>x.service.state.doctorBindings[0].status='revoked',x=>x.service.state.doctorBindings[0].doctorId='same-name-other-record',x=>x.service.state.doctorBindings[0].hospitalId='other-hospital',x=>x.directory.people[0].permissions=[],x=>x.directory.people[0].reviewStages=[1],x=>x.directory.people[0].status='已停用',x=>x.service.state.tasks[0].assignee=x.doctor.id,x=>{x.directory.people.push({...x.directory.people[0],id:'duplicate-account'});x.service.state.doctorBindings.push({...x.service.state.doctorBindings[0],accountId:'duplicate-account'})}]){const x=setup();mutate(x);assert.equal(submissionReviewer(x.service,x.service.state.tasks[0],x.service.state.orders[0]),undefined)}});
test('valid explicitly assigned professional reviewer remains in place on subsequent submissions',()=>{const x=setup(),p={id:'explicit-professional',name:'专业审核人',role:'member',status:'已启用',permissions:['professional:review'],reviewStages:[0]};x.directory.people.push(p);x.service.state.tasks[0].reviewerId=p.id;assert.equal(x.submit('result').artifact.reviewerId,p.id)});
