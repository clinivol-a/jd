import {canDesignStage} from '../../src/auth/designPermissions.mjs';
import {randomUUID} from 'node:crypto';
import {businessDay} from '../../src/leader/leaderRules.mjs';

export function orderAssignmentReady(state,orderId){
 const tasks=state.tasks.filter(t=>t.orderId===orderId);
 return tasks.length>0&&tasks.every(t=>!!t.assignee);
}
export function taskWorkOpenedAt(state,task){return task.workOpenedAt||state.events.find(e=>e.taskId===task.id&&e.type==='started')?.at;}
export function canAdjustTaskAssignment(state,task){return task.status==='未开始';}

// Bring earlier complete allocations under the same rule as new allocations.
// Existing assignment evidence is required; this is not a designer-open event.
export function restoreAssignedRootStates(state){
 let changed=false;
 for(const order of state.orders){
  if(order.status!=='处理中'||!order.projectId||!orderAssignmentReady(state,order.id))continue;
  for(const task of state.tasks.filter(t=>t.orderId===order.id&&!t.upstreamId&&t.assignee&&t.status==='未开始')){
   if(taskWorkOpenedAt(state,task)||task.review?.length||task.workNotes||state.artifacts.some(a=>a.taskId===task.id)||state.files?.some(f=>f.taskId===task.id&&f.purpose==='result'))continue;
   if(!state.events.some(e=>e.orderId===order.id&&e.taskId===task.id&&e.type==='assigned'&&(e.assignee===task.assignee||e.after?.assignee===task.assignee)))continue;
   task.status='进行中';task.assignmentActivated=true;task.version++;
   changed=true;
  }
 }
 return changed;
}
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const canonical=rows=>JSON.stringify(rows.map(({id,version,assignee,plannedDate})=>({id,version,assignee,plannedDate})).sort((a,b)=>a.id.localeCompare(b.id)));

// Called inside the shared database transaction: validation precedes every write.
export function assignOrderTasks(service,actor,order,{version,assignments},Failure){
 const tasks=service.state.tasks.filter(t=>t.orderId===order.id).sort((a,b)=>a.stage-b.stage);
 if(order.status!=='处理中'||!order.projectId||!tasks.length)throw new Failure('当前订单不能分配任务。',409);
 if(!Array.isArray(assignments)||assignments.length!==tasks.length||new Set(assignments.map(t=>t?.id)).size!==tasks.length||assignments.some(row=>!row||!tasks.some(t=>t.id===row.id)))throw new Failure('请完整填写该订单全部阶段的分配信息。',422);
 const request=canonical(assignments),previous=order.initialAssignment;
 if(previous?.actorId===actor.id&&previous.orderVersion===version&&previous.request===request&&tasks.every(t=>assignments.some(row=>row.id===t.id&&row.assignee===t.assignee&&row.plannedDate===t.plannedDate)))return {ok:true,orderId:order.id,batchId:previous.id,change:'order-assigned'};
 service.version(order,version);
 if(orderAssignmentReady(service.state,order.id))throw new Failure('订单已完成首次分配，请使用调整分配。',409);
 const engineers=service.directoryProvider().engineers,today=businessDay(service.now());
 for(const task of tasks){
  const row=assignments.find(r=>r.id===task.id);service.version(task,row.version);
  if(task.assignee){
   if(row.assignee!==task.assignee||row.plannedDate!==task.plannedDate)throw new Failure('请保留已有分配，完成整单分配后再调整。',409);
   continue;
  }
  if(task.status!=='未开始')throw new Failure('任务状态已变化，请载入最新记录。',409);
  if(!engineers.some(e=>e.id===row.assignee&&canDesignStage(e,task.stage,order.hospitalId)))throw new Failure('请选择已启用且具备对应专业能力的工程师。',403);
  if(!validDate(row.plannedDate)||row.plannedDate<today||row.plannedDate>order.confirmedDeliveryDate)throw new Failure('任务预计交付时间不得早于今天或晚于订单预计交付时间。',422);
 }
 const id=randomUUID(),at=new Date(service.now()).toISOString();
 for(const task of tasks){
  if(task.assignee)continue;
  const row=assignments.find(r=>r.id===task.id),before=structuredClone(task);
  task.assignee=row.assignee;task.plannedDate=row.plannedDate;task.updatedAt=at;task.version++;
  if(!task.upstreamId){task.status='进行中';task.assignmentActivated=true;}
  service.event(actor,order,'专业任务已分配','assigned',{taskId:task.id,assignee:task.assignee,batchId:id,initialOrderAssignment:true,before,after:structuredClone(task),at});
 }
 order.initialAssignment={id,at,actorId:actor.id,orderVersion:version,request};order.version++;order.updated=at;
 return {ok:true,orderId:order.id,batchId:id,change:'order-assigned'};
}
