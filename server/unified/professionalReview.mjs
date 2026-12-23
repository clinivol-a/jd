import {assertPrintSnapshot} from './printArchive.mjs';
import {assertFeaSnapshot} from './feaArchive.mjs';
import {simulationEnabled} from './simulation.mjs';
import {storedFile,stlModel} from './files.mjs';
import {doctorIdentity,doctorOrder,reviewResponsibility} from '../doctor/access.mjs';
import {assertReconstructionSnapshot,formalArtifact,taskArtifact} from './formalResults.mjs';
import {taskDesignAllowed} from './designAccess.mjs';
import {activateDownstreamTasks} from './taskActivation.mjs';
import {cadPreview} from './cadResults.mjs';
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const clone=structuredClone;
export function eligibleReviewers(service,stage){return (service.directoryProvider().people||[]).filter(p=>p.status==='已启用'&&p.permissions?.includes('professional:review')&&p.reviewStages?.includes(stage));}
/** Submission defaults to the order's verified doctor account, never a name or hospital-wide match. */
export function submissionReviewer(service,task,order){
 const eligible=eligibleReviewers(service,task.stage).filter(p=>p.id!==task.assignee);
 const identities=p=>{try{return doctorIdentity(service,{...p,role:'doctor',status:'approved'})}catch{return []}};
 const existing=eligible.find(p=>p.id===task.reviewerId);
 if(existing&&(!['医生','doctor'].includes(existing.role)&&existing.positionId!=='doctor'||identities(existing).length))return existing;
 const matches=eligible.filter(p=>identities(p).some(b=>b.doctorId===order.doctorId&&b.hospitalId===order.hospitalId));
 return matches.length===1?matches[0]:undefined;
}
export function assignReviewer(service,actor,{id,resultVersion,version,reviewerId,reason}){
 return service.transaction(()=>{
  if(actor.status!=='approved'||actor.role!=='super_admin'||!actor.permissions?.includes('tasks:assign'))fail('请由具备权限的管理员指定专业审核人。',403);
  const a=service.state.artifacts.find(a=>a.id===id&&a.version===resultVersion);if(!a)fail('成果不存在。',404);
  const o=service.order(actor,a.orderId),t=service.state.tasks.find(t=>t.id===a.taskId);if(!t)fail('成果任务关联不完整。',409);
  if(a.reviewStatus!=='待审核'||t.status!=='待审核'||a.locked)fail('当前成果不能变更审核人。',409);
  service.version({version:a.revision||1},version);
  const person=eligibleReviewers(service,t.stage).find(p=>p.id===reviewerId&&p.id!==t.assignee);if(!person)fail('请选择具备本阶段资格且非提交人的专业审核人。',403);
  if(['医生','doctor'].includes(person.role)||person.positionId==='doctor')doctorIdentity(service,{...person,role:'doctor',status:'approved'});
  if(typeof reason!=='string'||!reason.trim()||reason.length>1000)fail('请填写指定审核人的原因。');
  if(a.reviewerId===person.id&&!a.reviewerIssue)fail('审核人未发生变化。',409);
  const before=clone(a);delete a.reviewerIssue;a.reviewerId=person.id;a.reviewerName=person.name;a.revision=(a.revision||1)+1;t.reviewerId=person.id;t.version++;t.updatedAt=new Date(service.now()).toISOString();
  service.event(actor,o,'专业审核人已指定','reviewer-assigned',{taskId:t.id,resultId:a.id,resultVersion:a.version,reason:reason.trim(),before,after:clone(a)});
  return {ok:true};
 });
}
function requireReviewer(service,actor,a){
 if(a?.reviewStatus==='待审核'&&a.reviewerIssue)fail('该成果需由管理员重新核对并指定专业审核人。',409);
 if(actor?.role==='doctor')doctorIdentity(service,actor);
 const t=service.state.tasks.find(t=>t.id===a?.taskId);
 if(!t||actor.status!=='approved'||!actor.permissions?.includes('professional:review')||a.reviewerId!==actor.id||!eligibleReviewers(service,t.stage).some(p=>p.id===actor.id)||t.assignee===actor.id)fail('无此成果审核权限。',403);
 return t;
}
export function reviewerSnapshot(service,actor){
 service.reload();if(actor.status!=='approved'||!actor.permissions?.includes('professional:review'))fail('无专业审核权限。',403);
 const directory=service.directoryProvider(),artifacts=service.state.artifacts.filter(a=>a.reviewerId===actor.id).filter(a=>{try{requireReviewer(service,actor,a);return true}catch{return false}}),ids=new Set(artifacts.map(a=>a.orderId));
 return {artifacts:artifacts.map(a=>{const t=service.state.tasks.find(t=>t.id===a.taskId),o=service.state.orders.find(o=>o.id===a.orderId);return {...clone(a),revision:a.revision||1,stage:t.stage,taskStatus:t.status,businessNo:o.businessNo,orderName:o.name,patientName:o.patientName,hospital:directory.hospitals.find(h=>h.id===o.hospitalId)?.name||'',orderDueDate:o.confirmedDeliveryDate,taskDueDate:t.plannedDate,requirements:o.designRequirements||o.clinicalRequirements||o.requirements||'',materials:clone(o.materials||[]),workNotes:t.workNotes||''};}),events:clone(service.state.events.filter(e=>ids.has(e.orderId)&&artifacts.some(a=>a.id===e.resultId&&a.version===e.resultVersion))),asOf:new Date(service.now()).toISOString()};
}
// A reassigned reviewer may read a returned FEA or print snapshot only while reviewing
// a later submission of this exact task. Decisions still require the original
// artifact's own assignment and pending status.
export function pendingReviewRevision(state,t,a){
 if(!(a.fea&&t.stage===2||a.print&&t.stage===3)||t.status!=='待审核'||a.reviewStatus!=='审核退回'||a.locked||
   a.taskId!==t.id||a.orderId!==t.orderId||a.projectId!==t.projectId)return;
 const ref=t.review.at(-1);
 const latest=ref&&taskArtifact(state,t,{id:ref.submissionId,version:ref.version});
 if(!(a.fea?latest?.fea:latest?.print)||latest.locked||latest.reviewStatus!=='待审核'||latest.reviewerIssue||
   latest.reviewerId!==t.reviewerId||latest.id===a.id||latest.version===a.version)return;
 if(state.events.some(e=>e.type==='review-return'&&e.orderId===t.orderId&&e.taskId===t.id&&e.resultId===a.id&&e.resultVersion===a.version))return latest;
}
function authorizedResult(service,actor,id,version){
 service.reload();const a=service.state.artifacts.find(a=>a.id===id&&a.version===version),t=service.state.tasks.find(t=>t.id===a?.taskId);if(!a||!t)fail('成果不存在。',404);
 const pending=pendingReviewRevision(service.state,t,a);
 const grant=pending?.reviewerId===actor.id?pending:a;
 if(actor.role==='doctor'){
  doctorOrder(service,actor,a.orderId);
  const ownHistory=service.state.events.some(e=>e.actorId===actor.id&&e.resultId===a.id&&e.resultVersion===a.version&&['review-pass','review-return'].includes(e.type));
  if(!(a.locked&&a.reviewStatus==='审核通过')&&!ownHistory)requireReviewer(service,actor,grant);
 }
 else if(actor.permissions?.includes('professional:review')&&!(actor.role==='designer'&&actor.id===t.assignee))requireReviewer(service,actor,grant);
 else if(actor.role==='designer'){
  service.actor(actor,'designer','projects:own');const owns=service.state.tasks.some(own=>own.projectId===t.projectId&&own.orderId===t.orderId&&own.assignee===actor.id&&
   (own.status==='已完成'||taskDesignAllowed(service,actor,own))&&
   (own.id===t.id||own.upstreamId===t.id&&t.status==='已完成'&&formalArtifact(service.state,t)===a&&
    (!own.inputArtifact||own.inputArtifact.id===a.id&&own.inputArtifact.version===a.version)));if(!owns)fail('无成果查看权限。',403);
 }else{const o=service.order(actor,a.orderId);if(actor.role==='sales'&&(!a.locked||a.reviewStatus!=='审核通过'))fail('该成果尚未审核通过。',403);if(actor.role!=='sales'&&!actor.permissions?.includes('assets:read'))fail('无成果查看权限。',403);if(!o)fail('无成果查看权限。',403);}
 return {a,t};
}
export function resultAccess(service,actor,id,version){
 const {a,t}=authorizedResult(service,actor,id,version);
 if(!a.fileId)fail('该历史提交尚无可读取的成果文件。',404);
 assertReconstructionSnapshot(a);
 const stored=storedFile(service,a.fileId);if(stored.row.taskId!==t.id||stored.row.orderId!==t.orderId||t.orderId!==a.orderId||t.projectId!==a.projectId||stored.row.sha256!==a.fileHash)fail('成果文件关联校验失败。',409);
 return {...stored,artifact:clone(a)};
}
export function resultPreview(service,actor,id,version){
 const r=resultAccess(service,actor,id,version);
 // A CAD preview alone never grants upstream annotation access to a downstream assignee.
 const canReadUpstream=ref=>{
  if(actor.role!=='doctor'&&actor.role!=='designer'&&!actor.permissions?.includes('professional:review'))return false;
  try{authorizedResult(service,actor,ref.id,ref.version);return true}
  catch(error){if(error.status===403||error.status===404)return false;throw error}
 };
 return {artifact:r.artifact,file:{...r.file,sha256:r.row.sha256},...(r.type==='model/stl'?{model:stlModel(r.bytes)}:{}),...(r.artifact.cad?{cad:cadPreview(service,r.artifact,canReadUpstream)}:{})};}
export function reviewResult(service,actor,input,authentication){
 const {id,resultVersion,version,result,reason=''}=input;
 return service.transaction(()=>{
  const a=service.state.artifacts.find(a=>a.id===id&&a.version===resultVersion),t=requireReviewer(service,actor,a),o=service.state.orders.find(o=>o.id===t.orderId);
  if(!['approved','returned'].includes(result)||typeof reason!=='string'||reason.length>1000)fail('请确认审核结果并填写1000字以内的审核意见。');
  if(result==='returned'&&!reason.trim())fail('请填写审核意见',422);
  const note=reason.trim()||(actor.role==='doctor'&&result==='approved'?'已核对设计成果，同意通过。':'');
  const prior=service.state.events.find(e=>e.taskId===t.id&&e.resultId===a.id&&e.resultVersion===a.version&&['review-pass','review-return'].includes(e.type));
  const type=result==='approved'?'review-pass':'review-return';
  if(prior){if(prior.actorId===actor.id&&prior.type===type&&prior.reason===note)return {ok:true};fail('此版本已审核，不能改写原决定。',409);}
  service.version({version:a.revision||1},version);
  if(a.locked||a.reviewStatus!=='待审核'||t.status!=='待审核'||t.review.at(-1)?.submissionId!==a.id)fail('成果已更新，请刷新后审核。',409);
  if(a.simulated&&!simulationEnabled(service))fail('模拟成果仅供联调环境审核。',403);
  if(result==='approved'){assertReconstructionSnapshot(a);if(!a.fileId)fail('请先补充可核验的成果文件。',422);const file=storedFile(service,a.fileId);if(t.stage===0&&file.row.type!=='model/stl')fail('三维重建成果不是可用于下游设计的STL模型，请退回设计师重新提交。',422);if(file.row.taskId!==t.id||file.row.orderId!==t.orderId||t.orderId!==a.orderId||t.projectId!==a.projectId||file.row.sha256!==a.fileHash)fail('成果文件校验失败。',409);if(a.cad)cadPreview(service,a);if(a.fea)assertFeaSnapshot(service,a);if(a.print)assertPrintSnapshot(service,a);if((a.cad||a.fea||a.print)&&(service.state.reviewComments||[]).some(c=>c.taskId===t.id&&c.anchor&&['待修改','审核退回','已修改 · 待复核'].includes(c.status)))fail('请先复核并确认当前任务尚未完成的空间意见。',409);}
  const responsibility=reviewResponsibility(service,actor,a,input,authentication);
  const at=new Date(service.now()).toISOString(),before=clone(a);
  a.reviewResponsibility=clone(responsibility);
  a.reviewStatus=result==='approved'?'审核通过':'审核退回';a.reviewedAt=at;a.reviewerId=actor.id;a.reviewerName=actor.name;a.revision=(a.revision||1)+1;
  if(result==='approved'){a.locked=true;a.lockedAt=at;a.lockedBy=actor.id;a.lockOrigin='professional-review';t.approvedModel={id:a.id,name:a.name||'专业成果',version:a.version,format:a.format,...(a.print?{isPrint:true}:{}),approvedAt:at,approvedBy:actor.id,...(a.simulated?{simulated:true,submissionKind:'simulation'}:{}),approver:{id:actor.id,name:actor.name,role:actor.role==='doctor'?'医生':'专业审核人'}};}
  t.status=result==='approved'?'已完成':'审核退回';t.version++;t.updatedAt=at;t.review.push({time:at,actor:actor.name,status:a.reviewStatus,note:note||(result==='approved'?'审核通过':''),version:a.version,submissionId:a.id,reviewerIdentity:{id:actor.id,name:actor.name,role:actor.role==='doctor'?'医生':'专业审核人',...responsibility}});
  if(result==='returned'&&a.fea){
    const p=service.state.feaProjects?.find(p=>p.taskId===t.id);
    if(p){p.revision++;p.updatedAt=at}
  }
  if(result==='returned'&&a.print){
    const p=service.state.printProjects?.find(p=>p.taskId===t.id);
    if(p)p.revision++;
  }
  const unlocked=result==='approved'?activateDownstreamTasks(service.state,t,at):[];
  if(result==='approved'&&a.print){
    // A digital plan approval says nothing about manufacturing, QA or delivery.
    o.production={status:'awaiting-production',planApproval:{taskId:t.id,resultId:a.id,version:a.version,
      approvedAt:at,approvedBy:actor.id},testFile:clone(a.print.result.gcode)};
  }
  const awaitingManufacture = !!o.production || t.stage===3&&!a.simulated;
  const stagesPassed = service.state.tasks.filter(row=>row.orderId===o.id).every(row=>row.status==='已完成');
  o.status=stagesPassed&&!awaitingManufacture?'已完成':'处理中';o.version++;o.updated=at;
  const event=service.event(actor,o,result==='approved'?'专业成果审核通过':'专业成果审核退回',type,{taskId:t.id,resultId:a.id,resultVersion:a.version,submissionId:a.id,version:a.version,reason:note,...responsibility,before,after:clone(a)});
  t.review.at(-1).reviewId=event.id;
  const stages=['三维重建','CAD 设计','有限元分析','3D 打印'];
  for(const taskId of unlocked){
    const next=service.state.tasks.find(row=>row.id===taskId);
    if(!next.assignee||!taskDesignAllowed(service,{id:next.assignee},next))continue;
    service.event(actor,o,stages[next.stage]+'任务已解锁','task-unlocked',{taskId,assignee:next.assignee,at,
      reason:'订单 '+o.businessNo+' 的'+stages[t.stage]+'成果已审核通过，您可以开始'+stages[next.stage]+'。'});
  }
  return {ok:true};
 });
}
