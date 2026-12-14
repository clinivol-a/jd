import {formalArtifact,formalReference} from './formalResults.mjs';
import {orderAssignmentReady,taskWorkOpenedAt} from './orderAssignment.mjs';

// Approval makes assigned downstream work available; opening the workspace remains a separate event.
export function activateDownstreamTasks(state,upstream,at){
 const order=state.orders.find(o=>o.id===upstream?.orderId),formal=formalArtifact(state,upstream);
 if(!order||order.status!=='处理中'||upstream.status!=='已完成'||!formal)return [];
 const activated=[];
 for(const task of state.tasks.filter(t=>t.upstreamId===upstream.id&&t.orderId===order.id&&t.projectId===upstream.projectId&&t.stage>upstream.stage&&t.status==='未开始')){
  task.inputArtifact=formalReference(formal);
  if(!task.assignee||!orderAssignmentReady(state,order.id))continue;
  if(taskWorkOpenedAt(state,task)||task.review?.length||task.workNotes||state.artifacts.some(a=>a.taskId===task.id)||state.files?.some(f=>f.taskId===task.id&&f.purpose==='result'))continue;
  task.status='进行中';task.assignmentActivated=true;task.inputArtifact=formalReference(formal);task.version++;task.updatedAt=at;
  activated.push(task.id);
 }
 return activated;
}
