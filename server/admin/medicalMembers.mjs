import {doctorIdentity} from '../doctor/access.mjs';
import {hasManagementPermission,positionId} from '../../src/auth/memberAccess.mjs';
const fail=(text,status=400)=>{throw Object.assign(Error(text),{status})};
export function medicalMemberIdentity(service,account){
 if(positionId(account)!=='doctor')return undefined;
 let bindings=[];try{bindings=doctorIdentity(service.shared,account)}catch{}
 const hospitals=[...new Map(bindings.map(b=>[b.hospitalId,b.hospital])).values()];
 return {verified:!!bindings.length,doctorIds:bindings.map(b=>b.doctorId),hospitalIds:hospitals.map(h=>h.id),hospitalNames:hospitals.map(h=>h.name),reviewEnabled:!!account.permissions?.includes('professional:review'),reviewStages:account.reviewStages||[],canEnable:account.status==='approved'&&!!bindings.length,restriction:bindings.length?'':'尚未关联已核验且有效的医生档案与医院。'};
}
export function saveDoctorReviewGrant(service,actor,input){
 service.shared.reload();
 service.authorize(actor,'people:manage');if(!hasManagementPermission(actor,'permissions:grant'))fail('无专业审核授权维护权限。',403);
 const auth=service.authService,a=auth.accounts.find(a=>a.id===input.id),p=service.state.people.find(p=>p.id===input.id);
 if(!a||positionId(a)!=='doctor')fail('请选择有效医生账号。',404);
 if((a.authorizationVersion||1)!==input.accountVersion||p&&p.version!==input.version)fail('医生授权已有更新，请刷新后重试。',409);
 if(typeof input.enabled!=='boolean'||!Array.isArray(input.reviewStages)||new Set(input.reviewStages).size!==input.reviewStages.length||input.reviewStages.some(i=>!Number.isInteger(i)||i<0||i>3))fail('请选择有效的审核阶段。',422);
 if(!String(input.reason||'').trim())fail('请填写授权调整原因。',422);
 const identity=medicalMemberIdentity(service,a);if(input.enabled&&(!identity.canEnable||!input.reviewStages.length))fail(identity.restriction||'请至少选择一个允许审核的专业阶段。',422);
 const backup={accounts:structuredClone(auth.accounts),admin:structuredClone(service.state),business:structuredClone(service.shared.state)};
 try{
  const before={permissions:[...a.permissions],reviewStages:a.reviewStages||[]},stages=input.enabled?input.reviewStages:[];
  a.permissions=[...a.permissions.filter(id=>id!=='professional:review'),...(input.enabled?['professional:review']:[])];a.positionPermissions=[...(a.positionPermissions||[]).filter(id=>id!=='professional:review'),...(input.enabled?['professional:review']:[])];a.reviewStages=[...stages];a.authorizationVersion=(a.authorizationVersion||1)+1;
  if(p){p.permissions=[...a.permissions];p.reviewStages=[...stages];p.version++}
  service.shared.transaction(()=>{for(const artifact of service.shared.state.artifacts.filter(a=>a.reviewerId===input.id&&a.reviewStatus==='待审核')){const task=service.shared.state.tasks.find(t=>t.id===artifact.taskId);if(!input.enabled||!stages.includes(task?.stage)){artifact.reviewerIssue={code:'qualification-unavailable',at:new Date(service.now()).toISOString(),actorId:actor.id,reason:input.reason.trim()};artifact.revision=(artifact.revision||1)+1;service.shared.event(actor,service.shared.state.orders.find(o=>o.id===artifact.orderId),'待重新指定专业审核人','reviewer-unavailable',{taskId:artifact.taskId,resultId:artifact.id,resultVersion:artifact.version,reason:input.reason.trim()})}}});
  service.event(actor,input.enabled?'医生专业审核授权已更新':'医生专业审核授权已关闭','机构与成员',a.id,before,{permissions:a.permissions,reviewStages:stages},input.reason.trim());auth.persist();service.persist();return {ok:true};
 }catch(e){auth.accounts=backup.accounts;service.state=backup.admin;service.shared.state=backup.business;auth.persist();service.persist();service.shared.transaction(()=>{service.shared.state=backup.business});throw e}
}
/** Explicit local demo repair: never invent an unverified hospital or a medical qualification. */
export function repairDoctorOrganization(service,actor,{id,reason}){
 service.authorize(actor,'people:manage');if(service.authService.mode!=='local'||!service.authService.demoMode)fail('当前操作仅用于已确认的本地演示身份修复。',403);
 const a=service.authService.accounts.find(a=>a.id===id),p=service.state.people.find(p=>p.id===id);if(!a||a.source!=='isolated-workflow-20261201'||a.role!=='doctor')fail('不属于已确认的演示医生。',403);
 if(!String(reason||'').trim())fail('请填写身份修复原因。');const identity=medicalMemberIdentity(service,a),before={organizationId:a.organizationId,hospitalId:a.hospitalId};
 a.organizationId=identity.hospitalIds.length===1?'hospital:'+identity.hospitalIds[0]:null;a.hospitalId=identity.hospitalIds.length===1?identity.hospitalIds[0]:null;a.organizationNameSnapshot=identity.hospitalNames.join('、');if(p){p.organizationId=a.organizationId;p.scope=[...identity.hospitalIds];p.version++}
 service.event(actor,'医生机构身份已核对','机构与成员',id,before,{organizationId:a.organizationId,hospitalIds:identity.hospitalIds,verified:identity.verified},reason.trim());service.authService.persist();service.persist();return {ok:true,verified:identity.verified};
}
