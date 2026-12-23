import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {UnifiedBusinessService} from '../server/unified/service.mjs';
import {AuthService} from '../server/auth/service.mjs';
import {doctorOrder,doctorIdentity} from '../server/doctor/access.mjs';
import {configureDoctorAccess,configureCaseGrant,doctorSnapshot,createAssistance,confirmAssistance,assistanceFile,reportPreview,resultDocumentPreview} from '../server/doctor/service.mjs';
import {reviewerSnapshot,reviewResult,resultAccess} from '../server/unified/professionalReview.mjs';
import {uploadBusinessFile,orderFile,sourceAttachment} from '../server/unified/files.mjs';
import {fixtureBytes} from '../src/sales/orderFixtures.mjs';

const now=Date.parse('2026-12-02T05:00:00Z');
const stl=Buffer.from('solid test\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid test\n');
function setup(t,{persist=false}={}){
 const directory=persist?mkdtempSync(join(tmpdir(),'clinivol-doctor-')):undefined;
 if(directory)t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const doctor={id:'account-doc',name:'同名医生',phone:'13800000005',role:'doctor',status:'approved',permissions:['professional:review'],reviewStages:[0,1],source:'isolated-doctor-v38-20261202'},viewer={id:'account-viewer',name:'同名医生',role:'doctor',status:'approved',permissions:[]},other={...doctor,id:'account-other',phone:'13800000006'},engineer={id:'engineer',name:'工程师',role:'designer',status:'approved',permissions:['projects:own']},sales={id:'sales',name:'销售',role:'sales',status:'approved',permissions:['sales:landing']},operator={id:'admin',name:'管理员',role:'super_admin',status:'approved',permissions:['people:manage','tasks:assign','orders:read','assets:read']};
 const professional={id:'professional',name:'内部专业审核人',role:'member',status:'approved',permissions:['professional:review'],reviewStages:[0,1]};
 const data={hospitals:[{id:'h1',name:'同名医院',status:'已启用'},{id:'h2',name:'同名医院',status:'已启用'}],doctors:[{id:'d1',name:doctor.name,hospitalId:'h1',status:'审核通过'},{id:'d2',name:doctor.name,hospitalId:'h2',status:'审核通过'},{id:'d3',name:doctor.name,hospitalId:'h1',status:'审核通过'}],people:[doctor,viewer,other,professional].map(a=>({...a,status:'已启用',role:a.role==='doctor'?'医生':a.role})),engineers:[{...engineer,status:'已启用',stages:[0,1]}],salesScopes:{sales:['h1','h2']}};
 const service=new UnifiedBusinessService({directory,directoryProvider:()=>data,now:()=>now});
 const auth=new AuthService({mode:'local',demoMode:true,now:()=>now});auth.accounts=[doctor,viewer,other,engineer,sales,operator,professional];
 const admin={shared:service,authService:auth};
 service.transaction(()=>{
  service.state.orders=[{id:'o1',businessNo:'CV-2026-0001',name:'病例一',doctorId:'d1',hospitalId:'h1',ownerSalesId:'sales',projectId:'p1',status:'处理中',plannedStages:['三维重建','CAD设计'],created:'2026-01-01T05:00:00Z',updated:'2026-12-02T05:00:00Z',version:1,materials:[]},{id:'o2',businessNo:'CV-2026-0002',name:'病例二',doctorId:'d2',hospitalId:'h2',ownerSalesId:'sales',status:'处理中',plannedStages:['三维重建'],created:'2026-12-01T05:00:00Z',updated:'2026-12-02T05:00:00Z',version:1,materials:[]},{id:'o3',businessNo:'CV-2026-0003',name:'同院未授权病例',doctorId:'d3',hospitalId:'h1',ownerSalesId:'sales',status:'处理中',plannedStages:['三维重建'],created:'2026-12-01T05:00:00Z',version:1,materials:[]}];
  service.state.projects=[{id:'p1',orderId:'o1',taskIds:['t1','t2']}];
  service.state.tasks=[{id:'t1',orderId:'o1',projectId:'p1',stage:0,status:'进行中',assignee:'engineer',version:1,review:[]},{id:'t2',orderId:'o1',projectId:'p1',stage:1,upstreamId:'t1',status:'未开始',assignee:'engineer',version:1,review:[]}];
 });
 configureDoctorAccess(admin,operator,{accountId:doctor.id,doctorId:'d1',reason:'隔离测试的明确身份关联'});
 configureDoctorAccess(admin,operator,{accountId:viewer.id,doctorId:'d2',reason:'隔离测试的只读医生身份'});
 const device=auth.device('doctor-test-device');auth.login(device,doctor,'credentials');
 const authentication={authenticationEventId:auth.audit.at(-1).id,sessionReference:device.id};
 const submit=(id='a1')=>{const file=uploadBusinessFile(service,engineer,{taskId:'t1',file:{name:id+'.stl',content:stl.toString('base64')}});service.taskCommand(engineer,{id:'t1',action:'submit',version:service.state.tasks[0].version,artifact:{id,version:'server',fileId:file.id}},{requireFile:true});service.transaction(()=>{const a=service.state.artifacts.at(-1);a.reviewerId=doctor.id;service.state.tasks[0].reviewerId=doctor.id;});return service.state.artifacts.at(-1);};
 return {service,admin,auth,data,doctor,viewer,other,operator,engineer,sales,professional,authentication,submit,directory};
}
const rejects=(fn,status)=>assert.throws(fn,e=>e.status===status);
function resumeDesign({service,engineer}){
 const task=service.state.tasks.find(t=>t.id==='t1')
 assert.equal(task.status,'审核退回')
 service.taskCommand(engineer,{id:task.id,action:'start',version:task.version})
 assert.equal(service.state.tasks.find(t=>t.id===task.id).status,'进行中')
}

test('doctor identity and order scope use stable verified IDs; same names and same hospital confer no access',t=>{
 const x=setup(t),{service,doctor,viewer,other,admin,operator}=x;
 assert.equal(doctorOrder(service,doctor,'o1').id,'o1');
 rejects(()=>doctorOrder(service,doctor,'o2'),403);rejects(()=>doctorOrder(service,doctor,'o3'),403);rejects(()=>doctorIdentity(service,other),403);
 assert.equal(doctorSnapshot(service,other).access,'restricted');
 assert.equal(doctorSnapshot(service,viewer).cases[0].id,'o2');assert.equal(doctorSnapshot(service,viewer).canReview,false);
 rejects(()=>configureCaseGrant(admin,doctor,{accountId:doctor.id,doctorId:'d1',orderId:'o2',reason:'越权'}),403);
 const grant=configureCaseGrant(admin,operator,{accountId:doctor.id,doctorId:'d1',orderId:'o2',reason:'单笔会诊授权'}).grant;
 assert.equal(doctorOrder(service,doctor,'o2').id,'o2');
 configureCaseGrant(admin,operator,{...grant,status:'revoked',reason:'会诊结束'});rejects(()=>doctorOrder(service,doctor,'o2'),403);
 const binding=service.state.doctorBindings.find(b=>b.accountId===doctor.id);
 configureDoctorAccess(admin,operator,{accountId:doctor.id,doctorId:'d1',status:'revoked',version:binding.version,reason:'核验关联失效'});
 assert.equal(doctorSnapshot(service,doctor).access,'restricted');rejects(()=>doctorOrder(service,doctor,'o1'),403);
});

test('case view never grants review; exact assignment, stage qualification, self-review and identity are checked on the service',t=>{
 const x=setup(t),a=x.submit(),payload={id:a.id,resultVersion:a.version,version:a.revision,result:'approved'};
 rejects(()=>reviewResult(x.service,x.viewer,payload,x.authentication),403);
 rejects(()=>reviewResult(x.service,x.sales,payload,x.authentication),403);
 rejects(()=>reviewResult(x.service,x.operator,payload,x.authentication),403);
 rejects(()=>reviewResult(x.service,x.other,payload,x.authentication),403);
 x.data.people.find(p=>p.id===x.doctor.id).reviewStages=[];
 rejects(()=>reviewResult(x.service,x.doctor,payload,x.authentication),403);
 x.data.people.find(p=>p.id===x.doctor.id).reviewStages=[0];
 x.service.state.tasks[0].assignee=x.doctor.id;rejects(()=>reviewResult(x.service,x.doctor,payload,x.authentication),403);
 x.service.state.tasks[0].assignee=x.engineer.id;
 rejects(()=>reviewResult(x.service,x.doctor,payload),403);
});

test('return, real notes, resubmit, approval, exact immutable formal version and idempotence share the existing workflow',t=>{
 const x=setup(t),a=x.submit();
 reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请复核缺损边界。\n补充定位区域说明。'},x.authentication);
 assert.equal(x.service.designerSnapshot(x.engineer).tasks.find(t=>t.id==='t1').review.at(-1).note,'请复核缺损边界。\n补充定位区域说明。');
 assert.equal(x.service.state.tasks[1].status,'未开始');
 resumeDesign(x);
 const first=structuredClone(x.service.state.artifacts[0]),b=x.submit('a2');assert.equal(b.version,'V02');assert.deepEqual(x.service.state.artifacts[0],first);
 rejects(()=>reviewResult(x.service,x.doctor,{id:first.id,resultVersion:first.version,version:first.revision,result:'approved'},x.authentication),409);
 rejects(()=>reviewResult(x.service,x.doctor,{id:b.id,resultVersion:'V01',version:b.revision,result:'approved'},x.authentication),403);
 const payload={id:b.id,resultVersion:b.version,version:b.revision,result:'approved',reason:'已核对当前版本。'};
 reviewResult(x.service,x.doctor,payload,x.authentication);const after=structuredClone(x.service.state);
 reviewResult(x.service,x.doctor,payload,x.authentication);assert.deepEqual(x.service.state,after);
 const formal=x.service.state.artifacts.find(r=>r.id===b.id);assert.equal(formal.locked,true);assert.equal(formal.reviewResponsibility.doctorId,'d1');assert.equal(formal.reviewResponsibility.reviewerAccountId,x.doctor.id);assert.equal(formal.reviewResponsibility.authenticationEventId,x.authentication.authenticationEventId);
 const next=x.service.designerSnapshot(x.engineer).tasks.find(t=>t.id==='t2');assert.equal(next.upstreamApproved,true);assert.equal(next.status,'未开始');assert.equal(next.taskAvailable,true);assert.equal(next.projectStatus,'进行中');assert.equal(next.inputArtifact.id,b.id);assert.equal(next.inputArtifact.version,b.version);assert.equal(next.workOpenedAt,undefined);
 rejects(()=>x.service.transaction(()=>{x.service.state.artifacts.find(r=>r.id===b.id).name='覆盖正式版本';}),409);
});

test('formal files and reports require current case authorization; a pending version never masquerades as the formal version',t=>{
 const x=setup(t),a=x.submit();
 rejects(()=>resultAccess(x.service,x.sales,a.id,a.version),403);
 const oldOwner=x.service.state.orders[0].doctorId;x.service.state.orders[0].doctorId='d2';
 rejects(()=>resultAccess(x.service,x.viewer,a.id,a.version),403);
 x.service.state.orders[0].doctorId=oldOwner;
 assert.equal(resultAccess(x.service,x.doctor,a.id,a.version).bytes.length,stl.length);
 x.data.doctors.find(d=>d.id==='d1').status='已停用';rejects(()=>resultAccess(x.service,x.doctor,a.id,a.version),403);
});

test('sales assistance confirms an authenticated doctor and the exact artifact; sales cannot write a physician decision',t=>{
 const x=setup(t),a=x.submit();
 const link=createAssistance(x.service,x.sales,{id:a.id,resultVersion:a.version,version:a.revision});
 rejects(()=>confirmAssistance(x.service,x.sales,link,x.authentication),403);
 rejects(()=>confirmAssistance(x.service,x.doctor,{...link,token:'wrong'},x.authentication),403);
 const confirmed=confirmAssistance(x.service,x.doctor,link,x.authentication);assert.equal(confirmed.doctorId,'d1');
 const payload={id:a.id,resultVersion:a.version,version:a.revision,result:'approved',reason:'核对当前合成版本。',assistanceId:link.id};
 rejects(()=>reviewResult(x.service,x.sales,payload,x.authentication),403);
 rejects(()=>reviewResult(x.service,x.doctor,payload,{...x.authentication,sessionReference:'another-device'}),409);
 reviewResult(x.service,x.doctor,payload,x.authentication);
 const event=x.service.state.events.find(e=>e.type==='review-pass');assert.equal(event.actorId,x.doctor.id);assert.equal(event.doctorId,'d1');assert.equal(event.assistingSalesId,x.sales.id);assert.equal(event.resultId,a.id);assert.equal(event.reviewMethod,'controlled-local-assistance');assert(event.confirmationEventId);
 const before=structuredClone(x.service.state);reviewResult(x.service,x.doctor,payload,x.authentication);assert.deepEqual(x.service.state,before);
});

test('invalid files, stale versions and unauthorized non-doctor accounts fail without success events; professional reviewers retain the original service',t=>{
 const x=setup(t),a=x.submit();
 x.service.state.artifacts[0].reviewerId=x.professional.id;
 assert.equal(reviewerSnapshot(x.service,x.professional).artifacts.length,1);
 rejects(()=>reviewResult(x.service,x.professional,{id:a.id,resultVersion:a.version,version:99,result:'approved'}),409);
 x.service.fileBytes.delete(a.fileId);
 rejects(()=>reviewResult(x.service,x.professional,{id:a.id,resultVersion:a.version,version:a.revision,result:'approved'}),409);
 assert.equal(x.service.state.events.filter(e=>e.type==='review-pass').length,0);
});

test('doctor identity, case grants, exact review responsibility and file hashes survive service restart',t=>{
 const x=setup(t,{persist:true}),a=x.submit();
 reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'approved'},x.authentication);
 const before=structuredClone(x.service.state),restarted=new UnifiedBusinessService({directory:x.directory,directoryProvider:()=>x.data,now:()=>now});
 t.after(()=>{x.service.imaging.close();restarted.imaging.close()});assert.deepEqual(restarted.state,before);assert.equal(doctorSnapshot(restarted,x.doctor).cases.length,1);assert.equal(resultAccess(restarted,x.doctor,a.id,a.version).bytes.toString(),stl.toString());
});

test('valid large archived STL base64 does not overflow the JavaScript regular expression stack',t=>{
 const x=setup(t),bytes=readFileSync(new URL('../public/assets/cad/HumanSkull_Jaw.stl',import.meta.url));
 assert(bytes.length>1_000_000);const f=uploadBusinessFile(x.service,x.engineer,{taskId:'t1',file:{name:'large-model.stl',content:bytes.toString('base64')}});assert.equal(f.size,bytes.length);
});

test('assistance expiry, changed artifact revision and lost stage qualification reject confirmation without creating medical decisions',t=>{
 const x=setup(t),a=x.submit(),link=createAssistance(x.service,x.sales,{id:a.id,resultVersion:a.version,version:a.revision});
 x.data.people.find(p=>p.id===x.doctor.id).reviewStages=[];rejects(()=>confirmAssistance(x.service,x.doctor,link,x.authentication),403);
 x.data.people.find(p=>p.id===x.doctor.id).reviewStages=[0];
 x.service.state.artifacts[0].revision++;rejects(()=>confirmAssistance(x.service,x.doctor,link,x.authentication),409);x.service.state.artifacts[0].revision--;
 x.service.now=()=>now+16*60000;rejects(()=>confirmAssistance(x.service,x.doctor,link,x.authentication),403);rejects(()=>assistanceFile(x.service,x.sales,link.id),403);
 assert.equal(x.service.state.events.filter(e=>['review-pass','review-return','review-assistance-confirmed'].includes(e.type)).length,0);
});

test('patient reports and submitted PDF versions use the existing raster renderer and preserve exact authorization',async t=>{
 const x=setup(t),order=x.service.state.orders[0];order.status='草稿';
 const report=uploadBusinessFile(x.service,x.sales,{orderId:order.id,file:{name:'synthetic-report.pdf',content:Buffer.from(fixtureBytes(1)).toString('base64')}});order.materials.push(report);order.status='处理中';
 const rendered=await reportPreview(x.service,x.doctor,'o1',report.id,1);assert.equal(rendered.bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(rendered.pages,1);
 await assert.rejects(reportPreview(x.service,x.viewer,'o1',report.id,1),e=>e.status===403);
 await assert.rejects(reportPreview(x.service,x.doctor,'o1',report.id,2),e=>e.status===422);
 const file=uploadBusinessFile(x.service,x.engineer,{taskId:'t1',file:{name:'actual-submission.pdf',content:Buffer.from(fixtureBytes(1)).toString('base64')}});
 x.service.taskCommand(x.engineer,{id:'t1',action:'submit',version:x.service.state.tasks[0].version,artifact:{id:'pdf-artifact',version:'server',fileId:file.id}});
 x.service.state.artifacts[0].reviewerId=x.doctor.id;
 const params=new URLSearchParams({resultId:'pdf-artifact',version:'V01',page:'1'});
 assert.equal((await resultDocumentPreview(x.service,x.doctor,params)).pages,1);
 await assert.rejects(resultDocumentPreview(x.service,x.sales,params),e=>e.status===403);
});


test('single requested task completes its order only through actual professional approval',t=>{
 const x=setup(t);x.service.transaction(()=>{x.service.state.tasks=x.service.state.tasks.filter(t=>t.id==='t1');x.service.state.projects[0].taskIds=['t1'];x.service.state.orders[0].plannedStages=['三维重建'];});
 const a=x.submit();assert.equal(x.service.state.orders[0].status,'处理中');reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'approved'},x.authentication);assert.equal(x.service.state.orders[0].status,'已完成');assert.equal(doctorSnapshot(x.service,x.doctor).cases[0].stageSummaries.length,1);
});

test('read-only doctor stage context does not grant access to another reviewers pending file or review opinion',t=>{
 const x=setup(t),a=x.submit();x.service.transaction(()=>{const result=x.service.state.artifacts.find(r=>r.id===a.id);result.reviewerId=x.professional.id;x.service.state.tasks[0].reviewerId=x.professional.id;});
 const snapshot=doctorSnapshot(x.service,x.doctor),stage=snapshot.cases.find(o=>o.id==='o1').stageSummaries[0];assert.equal(stage.reviewStatus,'待审核');assert.equal(stage.currentResult,null);assert.equal(stage.reviewNote,null);assert(!snapshot.artifacts.some(r=>r.id===a.id));rejects(()=>resultAccess(x.service,x.doctor,a.id,a.version),403);
});


test('case history projects exact actual rounds only, preserves opinions and excludes inaccessible results',t=>{
 const x=setup(t),a=x.submit();
 reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请检查边界。\n保留此轮意见。'},x.authentication);
 resumeDesign(x);
 const b=x.submit('round-two');reviewResult(x.service,x.doctor,{id:b.id,resultVersion:b.version,version:b.revision,result:'approved',reason:'边界已确认，同意通过。'},x.authentication);
 const before=structuredClone(x.service.state),snapshot=doctorSnapshot(x.service,x.doctor),history=snapshot.caseReviewHistory;
 assert.equal(history.length,2);assert.equal(new Set(history.map(e=>e.id)).size,2);assert(history.every(e=>e.taskId==='t1'&&e.orderId==='o1'&&e.actorId===x.doctor.id&&!('before'in e)&&!('after'in e)&&!('fileHash'in e)));
 assert.equal(history.find(e=>e.resultId===a.id).reason,'请检查边界。\n保留此轮意见。');assert.equal(history.find(e=>e.resultId===b.id).resultVersion,'V02');assert.deepEqual(x.service.state,before);
 configureCaseGrant(x.admin,x.operator,{accountId:x.viewer.id,doctorId:'d2',orderId:'o1',reason:'只授权病例查看'});
 const readonly=doctorSnapshot(x.service,x.viewer);assert.equal(readonly.caseReviewHistory.length,1);assert.equal(readonly.caseReviewHistory[0].resultId,b.id);assert(!JSON.stringify(readonly).includes('保留此轮意见'));
 rejects(()=>resultAccess(x.service,x.viewer,a.id,a.version),403);assert(resultAccess(x.service,x.viewer,b.id,b.version).bytes.length>0);
 x.data.doctors.find(d=>d.id==='d2').status='已停用';assert.equal(doctorSnapshot(x.service,x.viewer).access,'restricted');
});


test('doctor return requires text; blank approval writes the agreed note once and preserves controls',t=>{
 const x=setup(t),a=x.submit();
 const returned={id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'  请修改边界。  '};
 reviewResult(x.service,x.doctor,returned,x.authentication);
 assert.equal(x.service.state.tasks[0].status,'审核退回');
 assert.equal(x.service.state.tasks[0].review.at(-1).note,'请修改边界。');
 assert.equal(x.service.state.events.find(e=>e.resultId===a.id&&e.type==='review-return').reason,'请修改边界。');
 const afterReturn=structuredClone(x.service.state);reviewResult(x.service,x.doctor,returned,x.authentication);assert.deepEqual(x.service.state,afterReturn);
 resumeDesign(x);
 const b=x.submit('approval-default'),payload={id:b.id,resultVersion:b.version,version:b.revision,result:'approved',reason:''};
 reviewResult(x.service,x.doctor,payload,x.authentication);const after=structuredClone(x.service.state);
 assert.equal(x.service.state.tasks[0].review.at(-1).note,'已核对设计成果，同意通过。');
 const events=x.service.state.events.filter(e=>e.resultId===b.id&&e.type==='review-pass');
 assert.equal(events.length,1);assert.equal(events[0].reason,'已核对设计成果，同意通过。');assert.equal(events[0].actorId,x.doctor.id);
 assert.equal(x.service.state.artifacts.find(v=>v.id===b.id).locked,true);
 assert.equal(x.service.designerSnapshot(x.engineer).tasks.find(t=>t.id==='t2').upstreamApproved,true);
 reviewResult(x.service,x.doctor,payload,x.authentication);assert.deepEqual(x.service.state,after);
});
test('other assigned professional reviewers retain their required return note',t=>{
 const x=setup(t),a=x.submit();x.service.transaction(()=>{x.service.state.artifacts[0].reviewerId=x.professional.id;x.service.state.tasks[0].reviewerId=x.professional.id});
 rejects(()=>reviewResult(x.service,x.professional,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'  '}),422);
 assert.equal(x.service.state.tasks[0].status,'待审核');
});
