import {compareOrderSubmissions,newestSubmittedOrders} from '../business/orderSorting.mjs';
import {deliveryEventTitle} from '../deliveryTerminology.mjs';
export const stageNames=['三维重建','CAD 设计','有限元分析','3D 打印'];
export const isUnassigned=t=>t.assignmentPending??(t.status==='未开始'&&(!t.assignee||t.assigneeValid===false)&&(!t.upstreamId||t.upstreamReady===true));
export const businessDay=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
export const isOverdue=(o,now)=>o.status==='处理中'&&!!o.confirmedDeliveryDate&&o.confirmedDeliveryDate<businessDay(now);
export const taskState=tasks=>tasks.length&&tasks.every(t=>t.status==='已完成')?'已完成':['审核退回','进行中','待审核'].find(s=>tasks.some(t=>t.status===s))||(tasks.some(t=>t.status==='已完成')?'进行中':'未开始');
const identity=(a,b)=>String(a.id).localeCompare(String(b.id));
export const newestPending=orders=>newestSubmittedOrders(orders.filter(o=>o.status==='待审核'));
const newestCreated=(a,b)=>Date.parse(b.created)-Date.parse(a.created)||identity(a,b);
export function assignmentPriority(orders,tasks){
 const pendingOrders=new Set(tasks.filter(isUnassigned).map(t=>t.orderId));
 return orders.filter(o=>pendingOrders.has(o.id)).sort(newestCreated);
}
export function riskReasons(o,tasks,now){if(o.status!=='处理中')return [];return [isOverdue(o,now)&&'已超过订单预计交付时间',tasks.some(isUnassigned)&&'专业任务尚未分配',tasks.some(t=>t.status==='审核退回')&&'专业任务审核退回',tasks.some(t=>t.status==='未开始'&&t.upstreamId&&!t.upstreamReady)&&'下游等待上游正式成果'].filter(Boolean);}
export function dashboardCounts(orders,tasks,now){return {pending:orders.filter(o=>o.status==='待审核').length,unassigned:tasks.filter(isUnassigned).length,processing:orders.filter(o=>o.status==='处理中').length,returned:tasks.filter(t=>t.status==='审核退回').length,risk:orders.filter(o=>isOverdue(o,now)).length};}
export function tasksInFilter(tasks,f){return tasks.filter(t=>(!f.stage||t.stage===Number(f.stage))&&(!f.status||t.status===f.status)&&(!f.assignment||f.assignment==='unassigned'&&isUnassigned(t)||f.assignment==='assigned'&&!!t.assignee&&t.assigneeValid!==false)&&(f.cohort!=='unassigned'||isUnassigned(t))&&(f.cohort!=='returned'||t.status==='审核退回'));}
export function ordersInFilter(orders,tasks,f,now,schedule=false){return orders.filter(o=>{
 const own=tasks.filter(t=>t.orderId===o.id),created=o.created?businessDay(o.created):'';
 return (!schedule||!!o.projectId)&&(!f.number||o.businessNo?.toLowerCase().includes(f.number.trim().toLowerCase()))&&(!f.range[0]||created>=f.range[0])&&(!f.range[1]||created<=f.range[1])&&(!f.hospital||o.hospitalId===f.hospital)&&(!f.department||o.department===f.department)&&(!f.stage||(o.plannedStages||[]).some(s=>s.replaceAll(' ','')===stageNames[Number(f.stage)]?.replaceAll(' ','')))&&(!schedule?!f.status||o.status===f.status:tasksInFilter(own,f).length>0)&&(!f.cohort||({pending:o.status==='待审核',processing:o.status==='处理中',risk:isOverdue(o,now),unassigned:own.some(isUnassigned),returned:own.some(t=>t.status==='审核退回')})[f.cohort]);
 }).sort((a,b)=>!schedule&&(f.cohort==='pending'||f.status==='待审核')?compareOrderSubmissions(a,b):schedule?newestCreated(a,b):Date.parse(b.updated)-Date.parse(a.updated)||identity(a,b));}
export function assignmentChange(task,assignee,plannedDate){if(!task.assignee)return assignee?'assigned':task.plannedDate===plannedDate?'unchanged':'plan-adjusted';const owner=task.assignee!==assignee,plan=task.plannedDate!==plannedDate;return owner&&plan?'assignment-and-plan-adjusted':owner?'assignee-adjusted':plan?'plan-adjusted':'unchanged';}
export const assignmentTitles={'order-assigned':'任务分配已保存。',assigned:'专业任务已分配','assignee-adjusted':'任务负责人已调整','plan-adjusted':'任务预计交付时间已调整','assignment-and-plan-adjusted':'任务负责人和任务预计交付时间已调整',unchanged:'任务分配未发生变化'};
// A notification is a current actionable condition or the latest relevant result, not a copy of the timeline.
export function leaderNotifications(orders,tasks,events,now,actorId){
 const notices=[],orderMap=new Map(orders.map(o=>[o.id,o])),taskMap=new Map(tasks.map(t=>[t.id,t]));
 const latest=new Map();for(const e of [...events].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||identity(a,b))){const o=orderMap.get(e.orderId),t=taskMap.get(e.taskId);if(!o)continue;
  if(e.type==='order-submit'&&o.status==='待审核')latest.set('pending:'+o.id,{...e,title:e.resubmitted?'订单已重新提交审核':'新待审核订单',priority:2});
  if(e.type==='review-return'&&t?.status==='审核退回')latest.set('return:'+t.id,{...e,title:'专业成果审核退回',priority:0});
  if(['assigned','assignment-adjusted','assignee-adjusted','plan-adjusted','assignment-and-plan-adjusted'].includes(e.type)&&t&&o.status==='处理中'&&Date.parse(now)-Date.parse(e.at)<=7*86400000)latest.set('assignment:'+t.id,{...e,priority:4});
 }
 notices.push(...latest.values());
 for(const t of tasks.filter(isUnassigned)){
  const order=orderMap.get(t.orderId);
  if(!order||order.status!=='处理中'||order.leaderId!==actorId)continue;
  const trigger=events.filter(e=>e.orderId===order.id&&(
   e.taskId===t.id&&['assigned','assignee-adjusted','assignment-and-plan-adjusted'].includes(e.type)||
   (t.upstreamId?e.taskId===t.upstreamId&&e.type==='review-pass':e.type==='order-review')
  )).at(-1);
  const source=t.upstreamId?stageNames[t.upstreamStage??0]+'已审核通过':'已受理';
  notices.push({id:'pending-assignment:'+t.id+':'+(trigger?.id||t.id),type:'pending-assignment',orderId:t.orderId,taskId:t.id,title:'有新的专业任务待分配',at:trigger?.at||t.updatedAt,priority:1,reason:'订单 '+order.businessNo+' '+source+'，'+stageNames[t.stage]+'任务待分配，请及时安排。'});
 }
 for(const o of orders.filter(o=>o.status==='处理中'&&o.confirmedDeliveryDate)){
  const days=(Date.parse(o.confirmedDeliveryDate)-Date.parse(businessDay(now)))/86400000;
  if(days<=3)notices.push({id:`due:${o.id}:${o.confirmedDeliveryDate}:${days<0?'overdue':'near'}`,orderId:o.id,title:days<0?'订单已超过预计交付时间':'订单临近预计交付时间',at:o.confirmedDeliveryDate,priority:days<0?0:1,reason:`订单预计交付时间：${o.confirmedDeliveryDate}`});
 }
 for(const t of tasks.filter(t=>t.status==='未开始'&&t.assignee&&t.upstreamId&&!t.upstreamReady))notices.push({id:`blocked:${t.id}:${t.upstreamId}`,orderId:t.orderId,taskId:t.id,title:'专业任务等待上游成果',at:t.updatedAt,priority:3,reason:`${stageNames[t.stage]}等待${stageNames[t.upstreamStage??0]}正式成果审核通过并锁定`});
 return notices.map(n=>({...n,title:deliveryEventTitle(n.title,n.type),own:n.actorId===actorId})).sort((a,b)=>a.priority-b.priority||Date.parse(b.at)-Date.parse(a.at)||identity(a,b));
}
