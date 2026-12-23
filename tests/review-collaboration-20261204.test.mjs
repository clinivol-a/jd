import {doctorCaseHistory} from '../server/doctor/caseHistory.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {UnifiedBusinessService} from '../server/unified/service.mjs';import {AuthService} from '../server/auth/service.mjs';import {configureDoctorAccess} from '../server/doctor/service.mjs';import {reviewResult} from '../server/unified/professionalReview.mjs';import {uploadBusinessFile} from '../server/unified/files.mjs';import {reviewCollaboration,reviewCommentCommand} from '../server/unified/reviewCollaboration.mjs';
const now=Date.parse('2026-12-04T05:00:00Z'),stl=Buffer.from('solid test\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid test\n');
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

const anchor={kind:'model',face:0,barycentric:[.2,.3,.5],point:[999,999,999],camera:[10,-10,20],target:[0,0,0]};
test('draft points remain doctor-only; returned points support actual author, chat and persisted read receipts',t=>{
 const x=setup(t,{persist:true}),a=x.submit(),send=(actor,input)=>reviewCommentCommand(x.service,actor,{resultId:a.id,version:a.version,...input});
 const formalBefore=structuredClone([x.service.state.orders,x.service.state.tasks,x.service.state.artifacts]);
 const added=send(x.doctor,{action:'create',requestId:'create-1',content:'请检查此处边界。',anchor,author:'伪造医生',status:'审核通过'}),id=added.id;
 assert.deepEqual(added.comments[0].anchor.point,[6,10,0]);assert.equal(added.comments[0].author,x.doctor.name);assert.equal(added.comments[0].status,'待修改');assert.deepEqual(added.comments[0].replies,[],'creating a spatial issue is not a chat message');
 assert.equal(send(x.doctor,{action:'create',requestId:'create-1',content:'重试',anchor}).comments.length,1);
 const hidden=reviewCollaboration(x.service,x.engineer,{resultId:a.id,version:a.version});assert.equal(hidden.canView,false);assert.deepEqual(hidden.comments,[]);
 rejects(()=>send(x.engineer,{action:'reply',id,requestId:'early',content:'不得提前回复'}),403);rejects(()=>send(x.engineer,{action:'read',id}),403);
 rejects(()=>send(x.engineer,{action:'create',requestId:'illegal',content:'非法',anchor}),403);
 for(const foreign of [x.sales,x.other,{...x.engineer,id:'foreign'}])rejects(()=>reviewCollaboration(x.service,foreign,{resultId:a.id,version:a.version}),403);
 assert.deepEqual([x.service.state.orders,x.service.state.tasks,x.service.state.artifacts],formalBefore);
 reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请按本轮定位意见修改。'},x.authentication);const after=structuredClone([x.service.state.orders,x.service.state.tasks,x.service.state.artifacts]);
 assert.deepEqual(reviewCollaboration(x.service,x.engineer,{resultId:a.id,version:a.version}).comments.find(c=>c.id===id).replies,[],'returning the issue does not send its content as a message');
 const msg={action:'reply',id,requestId:'reply-1',content:'已收到，准备检查。',role:'doctor',author:'伪造作者'};send(x.engineer,msg);send(x.engineer,msg);
 const snapshot=reviewCollaboration(x.service,x.doctor,{resultId:a.id,version:a.version});assert.equal(snapshot.comments[0].replies.length,1);assert.equal(snapshot.comments[0].replies[0].author,x.engineer.name);assert.equal(snapshot.comments[0].replies[0].role,'designer');
 assert.equal(snapshot.comments[0].canMarkModified,false);rejects(()=>send(x.engineer,{action:'modified',id,revision:1}),409);
 send(x.doctor,{action:'read',id});assert.equal(reviewCollaboration(x.service,x.doctor,{resultId:a.id,version:a.version}).comments[0].unread,false);
 x.service.reload();assert.equal(x.service.state.reviewComments.length,1);assert.deepEqual([x.service.state.orders,x.service.state.tasks,x.service.state.artifacts],after);
});
test('return and resubmit retain original point and discussions on original file; completion locks chat',t=>{
 const x=setup(t),a=x.submit(),command=(actor,action,id,extra={})=>reviewCommentCommand(x.service,actor,{resultId:a.id,version:a.version,action,id,...extra});
 const added=command(x.doctor,'create',undefined,{requestId:'create',content:'请复核此处。',anchor}),id=added.id;
 reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请按定位建议修改。'},x.authentication);
 rejects(()=>command(x.engineer,'modified',id,{revision:1}),403);
 resumeDesign(x);
 command(x.engineer,'modified',id,{revision:1});rejects(()=>command(x.engineer,'modified',id,{revision:1}),409);
 const b=x.submit('a2'),next=reviewCollaboration(x.service,x.doctor,{resultId:b.id,version:b.version});assert.equal(next.comments.find(c=>c.id===id).resultId,a.id);assert.equal(next.comments.find(c=>c.id===id).version,'V01');assert.equal(next.comments.find(c=>c.id===id).status,'已修改 · 待复核');
 command(x.doctor,'resolve',id,{revision:2});assert.equal(reviewCollaboration(x.service,x.doctor,{resultId:b.id,version:b.version}).comments.find(c=>c.id===id).status,'审核通过');
 rejects(()=>command(x.doctor,'create',undefined,{requestId:'old',content:'旧版本',anchor}),403);
 reviewResult(x.service,x.doctor,{id:b.id,resultVersion:b.version,version:b.revision,result:'approved',reason:'同意通过。'},x.authentication);
 rejects(()=>command(x.engineer,'reply',id,{requestId:'locked',content:'不能写入'}),403);assert.equal(reviewCollaboration(x.service,x.engineer,{resultId:b.id,version:b.version}).canView,true);assert.equal(reviewCollaboration(x.service,x.engineer,{resultId:b.id,version:b.version}).comments.find(c=>c.id===id).canReply,false);
});
test('invalid or foreign anchors fail atomically and slice anchors validate against actual indexed dimensions',t=>{
 const x=setup(t),a=x.submit(),send=anchor=>reviewCommentCommand(x.service,x.doctor,{resultId:a.id,version:a.version,action:'create',requestId:crypto.randomUUID(),content:'请核对。',anchor});
 for(const invalid of [{...anchor,face:99},{...anchor,barycentric:[2,-1,0]},{...anchor,barycentric:[.2,.2,.2]},{...anchor,camera:[NaN,0,0]},{}])rejects(()=>send(invalid),422);
 assert.equal(x.service.state.reviewComments?.length||0,0);
 x.service.imaging={snapshot:()=>({id:'asset',series:[{id:'series',x:20,y:30,z:40,usable:true}]})};
 const slice={kind:'slice',assetId:'asset',seriesId:'series',axis:1,voxel:[2,3,4],center:300,width:1000};const r=send(slice);assert.deepEqual(r.comments[0].anchor,slice);
 for(const invalid of [{...slice,assetId:'foreign'},{...slice,voxel:[20,3,4]},{...slice,voxel:[2.5,3,4]},{...slice,width:0}])rejects(()=>send(invalid),422);
 assert.equal(x.service.state.reviewComments.length,1);
});
test('historical text and persisted legacy decision threads stay out of current spatial opinions without losing audit records',t=>{
 const x=setup(t,{persist:true}),a=x.submit();reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请复核左侧边界。'},x.authentication);
 const audit=structuredClone(x.service.state.events.find(e=>e.resultId===a.id&&e.type==='review-return')),id='decision:'+audit.id;
 x.service.transaction(()=>{x.service.state.reviewComments=[{id,reviewEventId:audit.id,orderId:'o1',projectId:'p1',taskId:'t1',resultId:a.id,resultVersion:a.version,fileHash:a.fileHash,round:1,authorId:x.doctor.id,author:x.doctor.name,at:audit.at,updatedAt:audit.at,title:audit.reason,content:audit.reason,status:'审核退回',revision:1,replies:[],reads:{}}]});
 resumeDesign(x);
 const b=x.submit('new-spatial-submission');for(const n of[1,2,3])reviewCommentCommand(x.service,x.doctor,{resultId:b.id,version:b.version,action:'create',requestId:'current-'+n,content:'本次打点'+n,anchor});
 const before=structuredClone(x.service.state),doctorView=reviewCollaboration(x.service,x.doctor,{resultId:b.id,version:b.version});assert.equal(doctorView.comments.length,3);assert(doctorView.comments.every(c=>c.anchor&&c.resultId===b.id&&!c.reviewEventId));assert.deepEqual(reviewCollaboration(x.service,x.engineer,{resultId:b.id,version:b.version}).comments,[]);
 const history=doctorCaseHistory(x.service.state,[x.service.state.orders[0]],x.service.state.artifacts);assert.equal(history.find(e=>e.id===audit.id).reason,audit.reason);assert.deepEqual(x.service.state,before);
 reviewResult(x.service,x.doctor,{id:b.id,resultVersion:b.version,version:b.revision,result:'returned',reason:'请按本轮定位意见修改。'},x.authentication);
 const designerView=reviewCollaboration(x.service,x.engineer,{resultId:b.id,version:b.version});assert.equal(designerView.comments.length,3);assert(designerView.comments.every(c=>c.anchor&&!c.reviewEventId));
 const after=structuredClone(x.service.state);rejects(()=>reviewCommentCommand(x.service,x.engineer,{resultId:a.id,version:a.version,id,action:'read'}),404);assert.deepEqual(x.service.state,after);assert.deepEqual(x.service.state.events.find(e=>e.id===audit.id),audit);assert.equal(x.service.state.reviewComments.find(c=>c.id===id).content,audit.reason);
});
test('CAD orthographic camera state is validated and retained on the exact STL anchor',t=>{
 const x=setup(t),a=x.submit(),cameraView={projection:'orthographic',zoom:2,frustumHeight:90,up:[0,1,0]},send=cameraView=>reviewCommentCommand(x.service,x.doctor,{resultId:a.id,version:a.version,action:'create',requestId:crypto.randomUUID(),content:'检查CAD标记。',anchor:{...anchor,cameraView}});
 assert.deepEqual(send(cameraView).comments[0].anchor.cameraView,cameraView);for(const value of [{...cameraView,zoom:0},{...cameraView,projection:'invalid'},{...cameraView,frustumHeight:-1}])rejects(()=>send(value),422);
});
test('formal return and pass notes appear in history without creating spatial opinions',t=>{
 const x=setup(t),a=x.submit();reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'历史退回意见。'},x.authentication);
 const returned=structuredClone(x.service.state.events.find(e=>e.resultId===a.id&&e.type==='review-return'));assert.equal(reviewCollaboration(x.service,x.engineer,{resultId:a.id,version:a.version}).canView,true);assert.deepEqual(reviewCollaboration(x.service,x.engineer,{resultId:a.id,version:a.version}).comments,[]);
 resumeDesign(x);
 const b=x.submit('approved-file');reviewResult(x.service,x.doctor,{id:b.id,resultVersion:b.version,version:b.revision,result:'approved',reason:'已核对设计成果，同意通过。'},x.authentication);
 const before=structuredClone(x.service.state),history=doctorCaseHistory(x.service.state,[x.service.state.orders[0]],x.service.state.artifacts);assert.equal(history.length,2);assert.equal(history.find(e=>e.id===returned.id).reason,returned.reason);assert(history.some(e=>e.type==='review-pass'&&e.reason==='已核对设计成果，同意通过。'));assert.deepEqual(reviewCollaboration(x.service,x.doctor,{resultId:b.id,version:b.version}).comments,[]);assert.deepEqual(x.service.state,before);
});

test('only actual positioned opinions receive letters; historical return text remains in audit history',t=>{
 const x=setup(t),a=x.submit();reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'此轮原文字意见。'},x.authentication);
 resumeDesign(x);
 const old=structuredClone(x.service.state.events.find(e=>e.resultId===a.id&&e.type==='review-return')),b=x.submit('new-spatial-version');
 for(const[id,content]of[['point-a','第一处定位。'],['point-b','第二处定位。']])reviewCommentCommand(x.service,x.doctor,{resultId:b.id,version:b.version,action:'create',requestId:id,content,anchor});
 const before=structuredClone(x.service.state),view=reviewCollaboration(x.service,x.doctor,{resultId:b.id,version:b.version});
 assert.equal(view.comments.length,2);assert(view.comments.every(c=>c.anchor&&!c.reviewEventId));assert.equal(doctorCaseHistory(x.service.state,[x.service.state.orders[0]],x.service.state.artifacts).find(e=>e.id===old.id).reason,old.reason);
 assert.deepEqual(x.service.state,before);assert.deepEqual(x.service.state.events.find(e=>e.id===old.id),old);
});

test('each submission round releases all feedback only after its exact successful return; drafts do not leak in designer events',t=>{
 const x=setup(t),a=x.submit();for(const n of [1,2,3])reviewCommentCommand(x.service,x.doctor,{resultId:a.id,version:a.version,action:'create',requestId:'draft-'+n,content:'定位意见'+n,anchor});
 const view=()=>reviewCollaboration(x.service,x.engineer,{resultId:a.id,version:a.version});
 assert.equal(view().canView,false);assert.deepEqual(view().comments,[]);assert.equal(x.service.designerSnapshot(x.engineer).events.some(e=>e.type==='review-comment-added'),false);
 rejects(()=>reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:99,result:'returned',reason:'请按本轮定位意见修改。'},x.authentication),409);assert.equal(view().canView,false);
 reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请按本轮定位意见修改。'},x.authentication);assert.equal(view().canView,true);assert.equal(view().comments.length,3);assert.equal(x.service.designerSnapshot(x.engineer).events.filter(e=>e.type==='review-comment-added').length,3);
 resumeDesign(x);
 const b=x.submit('round-two');reviewCommentCommand(x.service,x.doctor,{resultId:b.id,version:b.version,action:'create',requestId:'new-draft',content:'下一轮私有意见',anchor});
 const continued=reviewCollaboration(x.service,x.engineer,{resultId:b.id,version:b.version});assert.equal(continued.canView,true);assert.equal(continued.comments.length,3);assert(continued.comments.every(c=>c.resultId===a.id&&c.canReply));assert.equal(x.service.designerSnapshot(x.engineer).events.filter(e=>e.type==='review-comment-added').length,3);
 const first=x.service.state.reviewComments[0],draft=x.service.state.reviewComments.at(-1);reviewCommentCommand(x.service,x.engineer,{resultId:a.id,version:a.version,action:'read',id:first.id});const privateBefore=structuredClone(x.service.state);for(const [actor,action]of[[x.engineer,'read'],[x.engineer,'reply'],[x.engineer,'modified'],[x.doctor,'reply']])rejects(()=>reviewCommentCommand(x.service,actor,{resultId:b.id,version:b.version,id:draft.id,action,requestId:'private-'+actor.id+action,content:'不可提前读取',revision:draft.revision}),403);assert.deepEqual(x.service.state,privateBefore);
 reviewResult(x.service,x.doctor,{id:b.id,resultVersion:b.version,version:b.revision,result:'approved'},x.authentication);assert.equal(view().canView,true);assert.equal(view().comments.length,3);assert(view().comments.every(c=>c.resultId===a.id&&!c.canReply));assert.equal(x.service.state.reviewComments.length,4);
});

test('pending review accepts problems but denies both roles premature chat atomically; return opens real discussion',t=>{
 const x=setup(t),a=x.submit(),command=(actor,input)=>reviewCommentCommand(x.service,actor,{resultId:a.id,version:a.version,...input});
 const added=command(x.doctor,{action:'create',requestId:'problem-only',content:'请核对定位处的边界。',anchor}),id=added.id;
 assert.equal(added.comments[0].released,false);assert.equal(added.comments[0].canReply,false);assert.deepEqual(added.comments[0].replies,[]);
 const before=structuredClone(x.service.state);
 for(const actor of[x.doctor,x.engineer])rejects(()=>command(actor,{action:'reply',id,requestId:actor.id+'-premature',content:'此时不应出现讨论。'}),403);
 assert.deepEqual(x.service.state,before);
 // Old invalid draft replies cannot leak through the doctor DTO, either.
 x.service.state.reviewComments[0].replies.push({id:'legacy-premature',authorId:x.engineer.id,author:x.engineer.name,role:'designer',time:new Date(now).toISOString(),content:'旧演示提前留言'});
 assert.deepEqual(reviewCollaboration(x.service,x.doctor,{resultId:a.id,version:a.version}).comments[0].replies,[]);
 x.service.state.reviewComments[0].replies=[];
 reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请按本轮定位意见修改。'},x.authentication);
 const released=reviewCollaboration(x.service,x.doctor,{resultId:a.id,version:a.version}).comments[0];assert.equal(released.released,true);assert.equal(released.canReply,true);
 command(x.engineer,{action:'reply',id,requestId:'real-discussion',content:'已看到定位意见，将检查。'});
 assert.equal(reviewCollaboration(x.service,x.doctor,{resultId:a.id,version:a.version}).comments[0].replies[0].content,'已看到定位意见，将检查。');
 resumeDesign(x);
 const b=x.submit('next-private-round'),next=reviewCollaboration(x.service,x.doctor,{resultId:b.id,version:b.version}).comments.find(c=>c.id===id);
 assert.equal(next.released,true);assert.equal(next.canReply,true);assert.equal(next.replies.length,1);
 command(x.doctor,{action:'reply',id,requestId:'published-old-round',content:'这条已发布意见可继续讨论。'});const published=reviewCollaboration(x.service,x.engineer,{resultId:b.id,version:b.version});assert.equal(published.canView,true);assert.equal(published.comments.find(c=>c.id===id).replies.length,2);assert.equal(x.service.state.tasks[0].status,'待审核');
});


test('empty text cannot be replaced by spatial marks; rejection is atomic and valid text-only returns stay readable across versions',t=>{
 for(const spatial of [false,true])for(const reason of ['', '  ', '\n \t']){
  const x=setup(t),a=x.submit();if(spatial)for(const n of [1,2,3])reviewCommentCommand(x.service,x.doctor,{resultId:a.id,version:a.version,action:'create',requestId:'point-'+n,content:'修改定位'+n,anchor});
  const before=structuredClone(x.service.state);assert.throws(()=>reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason},x.authentication),e=>e.status===422&&e.message==='请填写审核意见');assert.deepEqual(x.service.state,before);
 }
 for(const count of [0,3]){
  const x=setup(t,{persist:true}),a=x.submit();for(let n=0;n<count;n++)reviewCommentCommand(x.service,x.doctor,{resultId:a.id,version:a.version,action:'create',requestId:'point-'+n,content:'修改定位'+n,anchor});
  reviewResult(x.service,x.doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'  请修改边界并检查连接。\n保留完整说明。  '},x.authentication);
  const view=reviewCollaboration(x.service,x.engineer,{resultId:a.id,version:a.version}),text=view.textReviews[0];assert(view.canView);assert.equal(view.comments.length,count);assert.equal(text.note,'请修改边界并检查连接。\n保留完整说明。');
  assert.equal(text.orderId,'o1');assert.equal(text.taskId,'t1');assert.equal(text.submissionId,a.id);assert.equal(text.version,'V01');assert.equal(text.reviewerIdentity.id,x.doctor.id);assert.equal(text.reviewId,x.service.state.events.find(e=>e.type==='review-return').id);assert.equal(x.service.state.tasks[0].review.at(-1).reviewId,text.reviewId);
  resumeDesign(x);
  for(const c of view.comments)reviewCommentCommand(x.service,x.engineer,{resultId:a.id,version:a.version,id:c.id,revision:c.revision,action:'modified'});
  const before=structuredClone(text),b=x.submit('resubmitted');assert.equal(b.version,'V02');const pending=reviewCollaboration(x.service,x.engineer,{resultId:b.id,version:b.version});assert(pending.canView);assert.deepEqual(pending.textReviews[0],before);
  reviewResult(x.service,x.doctor,{id:b.id,resultVersion:b.version,version:b.revision,result:'approved'},x.authentication);x.service.reload();assert.equal(x.service.state.tasks[0].status,'已完成');assert.equal(x.service.state.tasks[1].inputArtifact.id,b.id);assert.deepEqual(reviewCollaboration(x.service,x.engineer,{resultId:b.id,version:b.version}).textReviews[0],before);
 }
});

test('same-name reply authors use only trusted account-ID avatars, retain message-time roles and preserve unknown history',t=>{
 const x=setup(t),{service:s,doctor,engineer,data,authentication}=x;engineer.name=doctor.name;
 data.reviewIdentities=[{id:doctor.id,name:doctor.name,role:'doctor',avatar:'/assets/doctor-account.png'},{id:engineer.id,name:engineer.name,role:'doctor',avatar:'/assets/engineer-account.png'}];
 const a=x.submit(),c=reviewCommentCommand(s,doctor,{action:'create',resultId:a.id,version:a.version,requestId:'same-name-opinion',content:'按实际位置核对',anchor});
 reviewResult(s,doctor,{id:a.id,resultVersion:a.version,version:a.revision,result:'returned',reason:'请修改实际边界。'},authentication);
 reviewCommentCommand(s,engineer,{action:'reply',resultId:a.id,version:a.version,id:c.id,requestId:'engineer-send',content:'设计师实际回复'});
 reviewCommentCommand(s,doctor,{action:'reply',resultId:a.id,version:a.version,id:c.id,requestId:'doctor-send',content:'医生实际回复'});
 const stored=s.state.reviewComments.find(row=>row.id===c.id);stored.replies[0].avatar='/untrusted-by-name.png';stored.replies.push({id:'unknown-history',author:doctor.name,role:'doctor',time:new Date(now).toISOString(),content:'未知账号的历史原文',avatar:'/untrusted-old.png'});const before=structuredClone(stored);
 const projected=reviewCollaboration(s,engineer,{resultId:a.id,version:a.version}).comments.find(row=>row.id===c.id).replies;
 assert.deepEqual(projected.map(m=>m.content),['设计师实际回复','医生实际回复','未知账号的历史原文']);assert.equal(projected[0].authorId,engineer.id);assert.equal(projected[0].role,'designer');assert.equal(projected[0].avatar,'/assets/engineer-account.png');assert.equal(projected[1].avatar,'/assets/doctor-account.png');assert.equal(projected[2].authorId,undefined);assert.equal(projected[2].avatar,undefined);assert.deepEqual(stored,before);
});
