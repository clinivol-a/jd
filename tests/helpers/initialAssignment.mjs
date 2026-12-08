export function initialAssignment(service,task,{assignee='LEADER-E-CAD',plannedDate='2026-12-15'}={}){
 const shared=service.shared||service,order=shared.state.orders.find(o=>o.id===task.orderId),engineers=shared.directoryProvider().engineers;
 return {action:'assign-order',id:order.id,version:order.version,assignments:shared.state.tasks.filter(t=>t.orderId===order.id).map(t=>({id:t.id,version:t.version,assignee:t.id===task.id?assignee:engineers.find(e=>e.id===assignee&&e.stages.includes(t.stage))?.id||engineers.find(e=>e.status==='已启用'&&e.stages.includes(t.stage))?.id||'',plannedDate}))};
}
