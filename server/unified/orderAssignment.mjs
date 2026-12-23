import {canDesignStage} from '../../src/auth/designPermissions.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {assignmentChange,assignmentTitles,businessDay} from '../../src/leader/leaderRules.mjs';
import {formalArtifact,formalReference} from './formalResults.mjs';

export function taskWorkOpenedAt(state,task){return task.workOpenedAt||state.events.find(e=>e.taskId===task.id&&e.type==='started')?.at;}
export function canAdjustTaskAssignment(state,task){return task.status==='未开始'&&!taskWorkOpenedAt(state,task);}

// Eligibility follows the actual dependency edge, including orders that skip disciplines.
export function upstreamReady(state,task){
 if(!task.upstreamId)return true;
 const up=state.tasks.find(u=>u.id===task.upstreamId&&u.orderId===task.orderId&&u.projectId===task.projectId&&u.stage<task.stage);
 const locked=formalArtifact(state,up),pin=task.inputArtifact;
 return up?.status==='已完成'&&!!locked&&(!pin||pin.id===locked.id&&pin.version===locked.version);
}
export function taskAvailable(state,task){
 return !!task.assignee&&state.orders.some(o=>o.id===task.orderId&&o.projectId===task.projectId&&o.status==='处理中')&&upstreamReady(state,task);
}
export function taskExecutionReady(state,task){
 return task.status==='进行中'&&taskAvailable(state,task);
}
export function assignmentProjection(state,task,engineers){
 const order=state.orders.find(o=>o.id===task.orderId);
 const valid=!!task.assignee&&engineers.some(e=>e.id===task.assignee&&canDesignStage(e,task.stage,order?.hospitalId));
 const ready=upstreamReady(state,task);
 return {upstreamReady:ready,assigneeValid:valid,assignmentPending:order?.status==='处理中'&&order.projectId===task.projectId&&ready&&!valid&&canAdjustTaskAssignment(state,task)};
}

// Only undo legacy automatic activation with no evidence of actual work.
function savedWorkspace(directory,task){
 if(!directory||task.stage!==0)return false;
 const sha=s=>createHash('sha256').update(s).digest('hex');
 return existsSync(join(directory,'reconstruction-projects','saves',sha(JSON.stringify([task.assignee,task.id]))+'.json'))||
  existsSync(join(directory,'imaging','reconstruction',sha(task.id),'series.json'));
}
export function restoreAssignedRootStates(state,directory){
 let changed=false;
 for(const task of state.tasks){
  if(!state.orders.some(o=>o.id===task.orderId&&o.status==='处理中'))continue;
  if(task.assignmentActivated&&task.status==='进行中'&&!taskWorkOpenedAt(state,task)&&!task.review?.length&&!task.workNotes&&
    !task.reconstructionModelId&&!Object.values(task.reconstructionModelIds||{}).some(Boolean)&&!savedWorkspace(directory,task)&&!task.workspace?.savedAt&&!state.artifacts.some(a=>a.taskId===task.id)&&
    !state.files?.some(f=>f.taskId===task.id&&f.purpose==='result')&&
    !Object.entries(state).some(([name,rows])=>/project|job|model|annotation/i.test(name)&&Array.isArray(rows)&&rows.some(r=>r.taskId===task.id))){
   task.status='未开始';delete task.assignmentActivated;task.version++;changed=true;
  }
  if(task.status==='未开始'&&task.upstreamId&&!task.inputArtifact&&upstreamReady(state,task)){
   task.inputArtifact=formalReference(formalArtifact(state,state.tasks.find(u=>u.id===task.upstreamId)));
   task.version++;changed=true;
  }
 }
 return changed;
}
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const canonical=rows=>JSON.stringify(rows.map(({id,version,assignee,plannedDate,reason})=>({id,version,assignee,plannedDate,reason})).sort((a,b)=>a.id.localeCompare(b.id)));

// Validate only submitted stages. Missing fields preserve their old values, explicit null clears an owner.
export function assignOrderTasks(service,actor,order,{version,assignments},Failure){
 const tasks=service.state.tasks.filter(t=>t.orderId===order.id&&t.projectId===order.projectId);
 if(order.status!=='处理中'||!order.projectId||!tasks.length)throw new Failure('当前订单不能分配任务。',409);
 if(!Array.isArray(assignments)||!assignments.length||new Set(assignments.map(t=>t?.id)).size!==assignments.length||assignments.some(row=>!row||!tasks.some(t=>t.id===row.id)))throw new Failure('请核对该订单的分配阶段。',422);
 const request=canonical(assignments),previous=order.lastAssignment||order.initialAssignment;
 if(previous?.actorId===actor.id&&previous.orderVersion===version&&previous.request===request)
  return {ok:true,orderId:order.id,batchId:previous.id,change:'order-assigned'};
 service.version(order,version);
 const engineers=service.directoryProvider().engineers,today=businessDay(service.now()),changes=[];
 for(const row of assignments){
  const task=tasks.find(t=>t.id===row.id);service.version(task,row.version);
  if(row.assignee!=null&&typeof row.assignee!=='string')throw new Failure('负责人信息无效。',422);
  const assignee=row.assignee===undefined?task.assignee:row.assignee||null;
  const plannedDate=row.plannedDate===undefined?task.plannedDate:row.plannedDate;
  if(assignee===task.assignee&&plannedDate===task.plannedDate)continue;
  if(!canAdjustTaskAssignment(service.state,task))throw new Failure('当前任务不能重新分配。',409);
  if(assignee&&!engineers.some(e=>e.id===assignee&&canDesignStage(e,task.stage,order.hospitalId)))throw new Failure('请选择已启用且具备对应专业能力的工程师。',403);
  if(plannedDate!==task.plannedDate&&plannedDate!==''&&(!validDate(plannedDate)||plannedDate<today||plannedDate>order.confirmedDeliveryDate))throw new Failure('任务预计交付时间不得早于今天或晚于订单预计交付时间。',422);
  const reason=typeof row.reason==='string'?row.reason.trim():'';
  if(task.assignee&&assignee!==task.assignee&&!reason)throw new Failure('请填写分配调整原因。',422);
  changes.push({task,assignee,plannedDate,reason});
 }
 if(!changes.length)return {ok:true,orderId:order.id,change:'unchanged'};
 const id=randomUUID(),at=new Date(service.now()).toISOString();
 for(const {task,assignee,plannedDate,reason} of changes){
  const before=structuredClone(task),change=!assignee&&!task.assignee?'plan-adjusted':assignmentChange(task,assignee,plannedDate);
  Object.assign(task,{assignee,plannedDate,updatedAt:at,version:task.version+1});
  service.event(actor,order,assignmentTitles[change],change,{taskId:task.id,assignee,batchId:id,initialOrderAssignment:!order.initialAssignment,reason,before,after:structuredClone(task),at});
 }
 order.lastAssignment={id,at,actorId:actor.id,orderVersion:version,request};
 order.initialAssignment??=order.lastAssignment;order.version++;order.updated=at;
 return {ok:true,orderId:order.id,batchId:id,change:'order-assigned'};
}
