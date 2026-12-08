import {requestedOrderDate} from '../../src/business/orderTimes.mjs';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {doctorIdentity,doctorOrder,doctorIdFor} from './access.mjs';
import {storedFile,stlModel,sourceAttachment} from '../unified/files.mjs';
import {renderDoctorPreview} from '../doctor-preview.mjs';
import {reviewerSnapshot,eligibleReviewers,resultAccess} from '../unified/professionalReview.mjs';
import {hasManagementPermission,isAdministrator} from '../../src/auth/memberAccess.mjs';
import {doctorCaseHistory} from './caseHistory.mjs';
import {doctorStageSummaries} from './stageSummaries.mjs';

const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const copy=structuredClone;
const digest=value=>createHash('sha256').update(value).digest('hex');

export function configureDoctorAccess(admin,actor,input){
 if(actor.status!=='approved'||!isAdministrator(actor)||!hasManagementPermission(actor,'people:manage'))fail('请由具备成员管理权限的管理员核验医生关联。',403);
 const service=admin.shared,account=admin.authService.accounts.find(a=>a.id===input.accountId&&a.role==='doctor'&&a.status==='approved');
 const doctor=service.directoryProvider().doctors.find(d=>d.id===input.doctorId&&d.status==='审核通过');
 if(!account||!doctor)fail('请选择有效医生账号及已审核医生档案。',422);
 if(!input.reason?.trim())fail('请填写身份核验依据。',422);
 return service.transaction(()=>{
  const now=new Date(service.now()).toISOString();
  const bindings=service.state.doctorBindings||=[];
  const existing=bindings.find(b=>b.accountId===account.id&&b.doctorId===doctor.id);
  if(bindings.some(b=>b.doctorId===doctor.id&&b.accountId!==account.id&&b.status==='verified')&&input.status!=='revoked')fail('该医生档案已关联其他账号，请先核验并撤销旧关联。',409);
  if(existing&&input.version!==existing.version)fail('身份关联已更新，请刷新核对。',409);
  const binding={id:existing?.id||randomUUID(),accountId:account.id,doctorId:doctor.id,hospitalId:doctor.hospitalId,status:input.status==='revoked'?'revoked':'verified',verifiedBy:actor.id,verifiedAt:now,reason:input.reason.trim(),version:(existing?.version||0)+1};
  if(existing)Object.assign(existing,binding);else bindings.push(binding);
  (service.state.doctorAccessHistory||=[]).push({id:randomUUID(),actorId:actor.id,at:now,type:'doctor-identity-verified',binding:copy(binding)});
  return {ok:true,binding};
 });
}

export function configureCaseGrant(admin,actor,input){
 if(actor.status!=='approved'||!isAdministrator(actor)||!hasManagementPermission(actor,'people:manage'))fail('无病例授权配置权限。',403);
 const account=admin.authService.accounts.find(a=>a.id===input.accountId),service=admin.shared;service.reload();
 const identity=doctorIdentity(service,account).find(b=>b.doctorId===input.doctorId),order=service.state.orders.find(o=>o.id===input.orderId&&o.businessNo&&o.status!=='草稿');
 if(!identity||!order||!input.reason?.trim()||input.expiresAt&&(!Number.isFinite(Date.parse(input.expiresAt))||Date.parse(input.expiresAt)<=service.now()))fail('请核对医生、订单、授权依据及有效期。',422);
 return service.transaction(()=>{
  const grants=service.state.doctorCaseGrants||=[],old=grants.find(g=>g.id===input.id);
  if(input.id&&(!old||old.version!==input.version))fail('病例授权已更新，请刷新。',409);
  const row={id:old?.id||randomUUID(),accountId:account.id,doctorId:identity.doctorId,orderId:order.id,status:input.status==='revoked'?'revoked':'active',expiresAt:input.expiresAt||null,grantedBy:actor.id,at:new Date(service.now()).toISOString(),reason:input.reason.trim(),version:(old?.version||0)+1};
  if(old)Object.assign(old,row);else grants.push(row);
  (service.state.doctorAccessHistory||=[]).push({id:randomUUID(),actorId:actor.id,at:row.at,type:'doctor-case-grant',grant:copy(row)});return {ok:true,grant:row};
 });
}

export function doctorSnapshot(service,actor){
 service.reload();let identities;
 try{identities=doctorIdentity(service,actor);}catch(error){if(actor?.role!=='doctor'||actor.status!=='approved')throw error;return {access:'restricted',restriction:error.message,cases:[],artifacts:[],events:[],asOf:new Date(service.now()).toISOString()};}
 const directory=service.directoryProvider();
 const orders=service.state.orders.filter(o=>{try{doctorOrder(service,actor,o.id);return true;}catch{return false;}}),ids=new Set(orders.map(o=>o.id));
 let assigned={artifacts:[],events:[]};if(actor.permissions?.includes('professional:review'))assigned=reviewerSnapshot(service,actor);
 const ownDecisions=service.state.events.filter(e=>ids.has(e.orderId)&&e.actorId===actor.id&&['review-pass','review-return'].includes(e.type));
 const artifacts=service.state.artifacts.filter(a=>ids.has(a.orderId)&&(a.locked&&a.reviewStatus==='审核通过'||assigned.artifacts.some(r=>r.id===a.id&&r.version===a.version)||ownDecisions.some(e=>e.resultId===a.id&&e.resultVersion===a.version)));
 const events=[...new Map([...assigned.events,...ownDecisions].map(e=>[e.id,e])).values()];
 return {access:'granted',identities:identities.map(b=>({doctorId:b.doctorId,hospitalId:b.hospitalId,name:b.doctor.name,hospital:b.hospital.name})),canReview:!!actor.permissions?.includes('professional:review'),cases:orders.map(o=>({id:o.id,businessNo:o.businessNo,name:o.name,hospital:directory.hospitals.find(h=>h.id===o.hospitalId)?.name||'',hospitalId:o.hospitalId,department:o.department,doctor:directory.doctors.find(d=>d.id===o.doctorId)?.name||'',doctorId:o.doctorId,patientName:o.patientName,status:o.status,created:o.created,updated:o.updated,requestedDueDate:requestedOrderDate(o),confirmedDeliveryDate:o.confirmedDeliveryDate,plannedStages:copy(o.plannedStages||[]),stageSummaries:doctorStageSummaries(service.state,o,artifacts,events).map(s=>({...s,assigneeName:directory.people.find(p=>p.id===service.state.tasks.find(t=>t.id===s.taskId)?.assignee)?.name||null})),requirements:o.designRequirements||o.clinicalRequirements||o.requirements||'',materials:copy(o.materials||[]),imaging:service.imaging?.summary(o)})),artifacts:artifacts.map(a=>{const t=service.state.tasks.find(t=>t.id===a.taskId),o=orders.find(o=>o.id===a.orderId);return {...copy(a),revision:a.revision||1,stage:t?.stage,taskStatus:t?.status,businessNo:o.businessNo,orderName:o.name,patientName:o.patientName,hospital:directory.hospitals.find(h=>h.id===o.hospitalId)?.name||'',submitter:directory.people.find(p=>p.id===a.submittedBy)?.name||'-',canReview:!!a.fileId&&(()=>{try{const f=storedFile(service,a.fileId);return f.row.taskId===a.taskId&&f.row.sha256===a.fileHash}catch{return false}})()&&assigned.artifacts.some(r=>r.id===a.id&&r.version===a.version)&&a.reviewStatus==='待审核'&&t?.status==='待审核'&&t?.review.at(-1)?.submissionId===a.id};}),events:copy(events),caseReviewHistory:doctorCaseHistory(service.state,orders,artifacts),asOf:new Date(service.now()).toISOString()};
}

function pending(service,id,version){
 const a=service.state.artifacts.find(a=>a.id===id&&a.version===version),t=service.state.tasks.find(t=>t.id===a?.taskId);
 if(!a||!t)fail('成果不存在。',404);
 if(a.reviewStatus!=='待审核'||a.locked||t.status!=='待审核'||t.review.at(-1)?.submissionId!==a.id)fail('此成果已处理或已更新，请刷新。',409);
 return a;
}

export function assistanceTargets(service,actor,orderId){
 service.reload();service.sales(actor);service.order(actor,orderId);
 const directory=service.directoryProvider();
 return service.state.artifacts.filter(a=>a.orderId===orderId&&a.reviewStatus==='待审核'&&!a.locked).flatMap(a=>{
  const t=service.state.tasks.find(t=>t.id===a.taskId),p=directory.people.find(p=>p.id===a.reviewerId&&p.role==='医生'&&p.status==='已启用'&&p.permissions?.includes('professional:review')&&p.reviewStages?.includes(t?.stage));
  return p&&t?.status==='待审核'&&t.review.at(-1)?.submissionId===a.id?[{id:a.id,version:a.version,revision:a.revision||1,name:a.name,stage:t.stage,reviewer:p.name}]:[];
 });
}

export function assistanceFile(service,actor,id){
 service.reload();service.sales(actor);
 const row=service.state.reviewAssistance?.find(r=>r.id===id&&r.salesId===actor.id);
 if(!row||!['waiting','confirmed'].includes(row.status)||Date.parse(row.expiresAt)<=service.now())fail('现场展示入口已失效，请重新发起。',403);
 service.order(actor,row.orderId);const a=pending(service,row.artifactId,row.resultVersion);
 if(a.reviewerId!==row.doctorAccountId||(a.revision||1)!==row.resultRevision||a.fileHash!==row.fileHash)fail('当前成果版本已变更，请重新核对。',409);
 const file=storedFile(service,a.fileId);if(file.row.taskId!==row.taskId||file.row.sha256!==row.fileHash)fail('成果文件关联校验失败。',409);
 return {...file,artifact:copy(a)};
}
export function assistancePreview(service,actor,id){const r=assistanceFile(service,actor,id);return {artifact:r.artifact,file:r.file,...(r.type==='model/stl'?{model:stlModel(r.bytes)}:{})};}

export async function reportPreview(service,actor,orderId,fileId,page){
 service.reload();
 const order=actor.role==='doctor'?doctorOrder(service,actor,orderId):actor.role==='sales'?service.order(actor,orderId):null;
 if(!order)fail('无报告查看权限。',403);
 const meta=order.materials?.find(f=>f.id===fileId);
 if(!meta)fail('报告不存在或未关联当前病例。',404);
 if(meta.size>20*1024*1024)fail('该报告超过当前20MB在线预览上限，请联系资料提供方。',413);
 if(!Number.isInteger(page)||page<1||page>10000)fail('报告页码无效。',422);
 const file=sourceAttachment(service,actor,orderId,fileId);
 if(!['application/pdf','image/png','image/jpeg','image/webp','text/plain'].includes(file.type))fail('当前报告格式暂不支持在线预览。',415);
 try{return await renderDoctorPreview(file.bytes,file.type,page);}catch{fail('报告内容或页码不可读取，请核对文件后重试。',422);}
}

export async function resultDocumentPreview(service,actor,params){
 const page=Number(params.get('page')||1);
 if(!Number.isInteger(page)||page<1||page>10000)fail('预览页码无效。',422);
 const file=params.get('assistanceId')?assistanceFile(service,actor,params.get('assistanceId')):resultAccess(service,actor,params.get('resultId'),params.get('version'));
 if(file.row.size>20*1024*1024)fail('该成果超过当前20MB在线文档预览上限。',413);
 if(!['application/pdf','image/png','image/jpeg','image/webp','text/plain'].includes(file.type))fail('此成果格式不支持文档预览。',415);
 try{return await renderDoctorPreview(file.bytes,file.type,page);}catch{fail('成果文档内容或页码不可读取，请核对后重试。',422);}
}

export function createAssistance(service,actor,input){
 service.reload();service.sales(actor);const a=pending(service,input.id,input.resultVersion);service.order(actor,a.orderId);service.version({version:a.revision||1},input.version);
 const person=service.directoryProvider().people.find(p=>p.id===a.reviewerId&&p.status==='已启用'&&p.permissions?.includes('professional:review')&&p.reviewStages?.includes(service.state.tasks.find(t=>t.id===a.taskId).stage));
 if(!person||person.role!=='医生')fail('请先由管理员指定具备资格的医生审核人。',409);
 const token=randomBytes(24).toString('base64url');
 const record=service.transaction(()=>{
  const current=pending(service,a.id,a.version);service.version({version:current.revision||1},input.version);service.order(actor,current.orderId);
  const row={id:randomUUID(),orderId:current.orderId,taskId:current.taskId,artifactId:current.id,resultVersion:current.version,resultRevision:current.revision||1,fileHash:current.fileHash,doctorAccountId:current.reviewerId,salesId:actor.id,tokenHash:digest(token),status:'waiting',createdAt:new Date(service.now()).toISOString(),expiresAt:new Date(service.now()+15*60000).toISOString(),mode:'controlled-local-assistance'};
  (service.state.reviewAssistance||=[]).push(row);service.event(actor,service.state.orders.find(o=>o.id===row.orderId),'已发起医生身份确认','review-assistance-created',{taskId:row.taskId,resultId:row.artifactId,resultVersion:row.resultVersion,assistanceId:row.id});return row;
 });
 return {id:record.id,token,expiresAt:record.expiresAt,status:record.status};
}

export function confirmAssistance(service,actor,input,authentication){
 return service.transaction(()=>{
  doctorOrder(service,actor,service.state.reviewAssistance?.find(r=>r.id===input.id)?.orderId);
  const row=service.state.reviewAssistance?.find(r=>r.id===input.id);
  if(!row||typeof input.token!=='string'||digest(input.token)!==row.tokenHash||Date.parse(row.expiresAt)<=service.now()||row.doctorAccountId!==actor.id)fail('医生身份确认入口已失效或不属于当前账号。',403);
  const a=pending(service,row.artifactId,row.resultVersion);if(a.reviewerId!==actor.id||(a.revision||1)!==row.resultRevision||a.fileHash!==row.fileHash)fail('审核对象已变更，请重新发起确认。',409);
  const task=service.state.tasks.find(t=>t.id===a.taskId);
  if(!actor.permissions?.includes('professional:review')||!authentication?.authenticationEventId||!eligibleReviewers(service,task.stage).some(p=>p.id===actor.id)||task.assignee===actor.id)fail('请医生本人登录并核验审核资格。',403);
  if(row.status!=='waiting'&&row.status!=='confirmed')fail('本次确认已使用。',409);
  if(row.status==='waiting'){row.status='confirmed';row.doctorId=doctorIdFor(service,actor);row.confirmedAt=new Date(service.now()).toISOString();row.authenticationEventId=authentication.authenticationEventId;row.sessionReference=authentication.sessionReference;
   const event=service.event(actor,service.state.orders.find(o=>o.id===row.orderId),'医生已确认审核身份','review-assistance-confirmed',{taskId:row.taskId,resultId:row.artifactId,resultVersion:row.resultVersion,assistanceId:row.id,doctorId:row.doctorId,authenticationEventId:row.authenticationEventId});row.confirmationEventId=event.id;
  }
  return {id:row.id,artifactId:row.artifactId,resultVersion:row.resultVersion,status:row.status,doctorId:row.doctorId};
 });
}

