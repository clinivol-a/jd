/** Metadata-only projection. The caller supplies the existing authorized order/result sets.
 * Never return raw before/after snapshots, files, or decisions for an invisible result. */
export function doctorCaseHistory(state,orders,visibleArtifacts){
 const orderMap=new Map(orders.map(o=>[o.id,o])),tasks=new Map(state.tasks.map(t=>[t.id,t]));
 return state.events.flatMap(event=>{
  if(!['review-pass','review-return'].includes(event.type))return [];
  const order=orderMap.get(event.orderId),task=tasks.get(event.taskId);
  if(!order||!task||task.orderId!==order.id||task.projectId!==order.projectId)return [];
  const artifact=visibleArtifacts.find(a=>a.orderId===order.id&&a.taskId===task.id&&a.projectId===task.projectId&&a.id===event.resultId&&a.version===event.resultVersion);
  if(!artifact)return [];
  return [{id:event.id,orderId:order.id,taskId:task.id,resultId:artifact.id,resultVersion:artifact.version,stage:task.stage,reviewStatus:event.type==='review-pass'?'审核通过':'审核退回',type:event.type,title:event.title,actorId:event.actorId,actor:event.actor,at:event.at,reason:event.reason||''}];
 }).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id));
}
