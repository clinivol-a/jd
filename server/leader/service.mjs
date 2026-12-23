import {executionProjection} from '../unified/printExecutionState.mjs';
import {canDesignStage,designPermissions,designStages} from '../../src/auth/designPermissions.mjs';
import {assignmentProjection,canAdjustTaskAssignment} from '../unified/orderAssignment.mjs';
import {businessDay} from '../../src/leader/leaderRules.mjs';
import {isBusinessLeader,isAdministrator} from '../../src/auth/memberAccess.mjs';
import {coversRegion} from '../../src/admin/regions.mjs';
import {formalArtifact} from '../unified/formalResults.mjs';
import {BusinessFailure} from '../unified/service.mjs';
import {hasOrderResponsibility,exceptionalOrderIds} from '../unified/orderResponsibility.mjs';
const required=['orders:read','orders:review','tasks:assign'];
const copy=value=>structuredClone(value);
const fail=(message,status=403,code)=>{throw Object.assign(new BusinessFailure(message,status),{code})};

// Never accepts a role, actor, region or hospital scope from request bodies or browser storage.
export function leaderActor(service,sessionAccount){
 const auth=service.authService,a=auth?.accounts.find(a=>a.id===sessionAccount?.id),p=service.state.people.find(p=>p.id===a?.id);
 if(!a||a.status!=='approved'||p&&p.status!=='已启用')fail('当前账号不可使用业务组长工作台。');
 if(!isBusinessLeader(a)||isAdministrator(a)||a.role==='super_admin')fail('当前账号未获业务组长角色。');
 const org=auth.organizationDirectory.find(a.organizationId);
 if(!org||org.kind!=='内部组织'||org.status!=='已启用'||!p?.regions?.length||required.some(id=>!a.permissions?.includes(id)))fail('请联系管理员配置负责区域、订单管理、订单审核及任务分配权限。',403,'LEADER_CONFIGURATION_REQUIRED');
 const hospitals=service.institutions.snapshot().hospitals.filter(h=>coversRegion(p.regions,h.regionCode||h.region));
 const hospitalIds=hospitals.map(h=>h.id).filter(id=>a.hospitalIds===undefined||a.hospitalIds.includes(id));
 service.shared.reload();
 return {...a,role:'leader',hospitalIds,responsibilityOrderIds:exceptionalOrderIds(service.shared.state,a.id)};
}
export function qualifiedEngineers(service){
 const directory=service.institutions.snapshot();
 return directory.engineers.filter(p=>{
  const a=service.authService.accounts.find(a=>a.id===p.id),member=service.state.people.find(m=>m.id===p.id),org=service.authService.organizationDirectory.find(a?.organizationId||member?.organizationId);
  return a?.status==='approved'&&a.role==='designer'&&a.permissions?.includes('projects:own')&&p.status==='已启用'&&(!member||member.status==='已启用')&&org?.kind==='内部组织'&&org.status==='已启用';
 }).map(p=>({id:p.id,name:p.name,positionId:'designer',status:p.status,scope:[...(p.scope||[])],designPermissions:designPermissions(p),stages:designStages(p),workload:{processing:service.shared.state.tasks.filter(t=>t.assignee===p.id&&t.status==='进行中').length,reviewing:service.shared.state.tasks.filter(t=>t.assignee===p.id&&t.status==='待审核').length,unstarted:service.shared.state.tasks.filter(t=>t.assignee===p.id&&t.status==='未开始').length}}));
}
export function leaderSnapshot(service,sessionAccount){
 const actor=leaderActor(service,sessionAccount),shared=service.shared;shared.reload();
 const directory=service.institutions.snapshot(),orders=shared.state.orders.filter(o=>o.businessNo&&o.status!=='草稿'&&hasOrderResponsibility(actor,o)),ids=new Set(orders.map(o=>o.id));
 const tasks=shared.state.tasks.filter(t=>ids.has(t.orderId)),eligible=qualifiedEngineers(service);
 return {actor:{id:actor.id,name:actor.name,regions:service.state.people.find(p=>p.id===actor.id).regions},
  orders:orders.map(o=>({...copy(shared.imaging?shared.imaging.attach(o):o),salesName:service.authService.accounts.find(a=>a.id===o.ownerSalesId)?.name||directory.people.find(p=>p.id===o.ownerSalesId)?.name||'',hospital:directory.hospitals.find(h=>h.id===o.hospitalId)?.name||'',doctor:directory.doctors.find(d=>d.id===o.doctorId)?.name||'',leader:actor.name})),
  tasks:tasks.map(t=>{const up=shared.state.tasks.find(u=>u.id===t.upstreamId),result=formalArtifact(shared.state,t);return {...copy(t),...executionProjection(shared.state,t),canAdjustAssignment:canAdjustTaskAssignment(shared.state,t),owner:directory.people.find(p=>p.id===t.assignee)?.name||'',...assignmentProjection(shared.state,t,eligible),upstreamStage:up?.stage,formalResult:result?{id:result.id,fileId:result.fileId,version:result.version,reviewStatus:result.reviewStatus,reviewedAt:result.reviewedAt}:null};}),
  projects:copy(shared.state.projects.filter(p=>ids.has(p.orderId))),
  events:copy(shared.state.events.filter(e=>ids.has(e.orderId)).map(e=>{const safe={...e};delete safe.before;delete safe.after;return {...safe,resubmitted:e.type==='order-submit'&&e.before?.status==='审核退回',previousPlannedDate:e.before?.plannedDate,plannedDate:e.after?.plannedDate,...(e.before?.assignee||e.after?.assignee?{previousAssignee:directory.people.find(p=>p.id===e.before?.assignee)?.name||'',assigneeName:directory.people.find(p=>p.id===e.after?.assignee)?.name||''}:{})};})),
  engineers:eligible,permissions:[...actor.permissions],asOf:new Date(service.now()).toISOString()};
}
export function leaderCommand(service,sessionAccount,input){
 const actor=leaderActor(service,sessionAccount);
 if(!['review-order','assign-task','assign-order','adjust-order-delivery'].includes(input.action))fail('当前工作台不支持此操作。');
 service.shared.reload();
 if(input.action==='assign-order'){
  service.shared.order(actor,input.id);
  const eligible=qualifiedEngineers(service);
  for(const row of Array.isArray(input.assignments)?input.assignments:[]){
   const task=service.shared.state.tasks.find(t=>t.id===row?.id&&t.orderId===input.id);
   if(task&&row.assignee&&task.assignee!==row.assignee&&!eligible.some(e=>e.id===row.assignee&&canDesignStage(e,task.stage,service.shared.state.orders.find(o=>o.id===task.orderId)?.hospitalId)))fail('请选择已启用且具备对应专业能力的工程师。');
  }
 }
 if(input.action==='assign-task'){
  const task=service.shared.state.tasks.find(t=>t.id===input.id);
  if(!task)fail('任务不存在或无访问权限。',404);
  service.shared.order(actor,task.orderId);
  if(input.plannedDate&&typeof input.plannedDate==='string'&&input.plannedDate<businessDay(service.now())&&!(task.assignee===input.assignee&&input.plannedDate===task.plannedDate))fail('任务预计交付时间不得早于今天。',400);
  if(input.assignee&&!qualifiedEngineers(service).some(e=>e.id===input.assignee&&canDesignStage(e,task.stage,service.shared.state.orders.find(o=>o.id===task.orderId)?.hospitalId)))fail('请选择已启用且具备对应专业能力的工程师。');
 }
 return service.shared.manage(actor,input);
}
