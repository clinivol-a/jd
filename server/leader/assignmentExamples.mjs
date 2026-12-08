// Rebuild only untouched, explicitly synthetic assignment scenarios. No account,
// clinical review, task identity, user edit or production event is overwritten.
export function alignInitialAssignmentExamples(service){
 const shared=service.shared,source='isolated-leader-v38';shared.reload();
 const targets=shared.state.orders.filter(o=>o.demoScenario===source&&o.synthetic&&!o.initialAssignment&&shared.state.tasks.some(t=>t.orderId===o.id&&t.assignee)&&shared.state.tasks.some(t=>t.orderId===o.id&&!t.assignee));
 const safe=targets.filter(o=>{const events=shared.state.events.filter(e=>e.orderId===o.id);return events.length&&events.every(e=>e.synthetic&&e.demoScenario===source)&&events.some(e=>e.type==='assigned');});
 if(!safe.length)return;
 shared.transaction(()=>{for(const target of safe){
  const order=shared.state.orders.find(o=>o.id===target.id);
  const tasks=shared.state.tasks.filter(t=>t.orderId===order.id),events=shared.state.events.filter(e=>e.orderId===order.id),initial=events.find(e=>e.type==='assigned'),batchId='initial-'+order.id;
  for(const task of tasks){
   if(task.assignee)continue;
   const person=service.institutions.snapshot().engineers.find(e=>e.id===(task.stage<2?'LEADER-E-CAD':task.stage===2?'LEADER-E-FEA':'LEADER-E-PRINT')&&e.status==='已启用'&&e.stages.includes(task.stage));
   if(!person)throw Error('Missing qualified local assignment example');
   const before=structuredClone(task);task.assignee=person.id;task.updatedAt=initial.at;task.version++;
   shared.event({id:initial.actorId,name:initial.actor,role:initial.role},order,'专业任务已分配','assigned',{taskId:task.id,assignee:person.id,batchId,initialOrderAssignment:true,before,after:structuredClone(task),at:initial.at,synthetic:true,demoScenario:source,auditOrigin:'isolated-scenario',fixtureRevision:'initial-order-assignment-20261201'});
  }
  for(const event of events.filter(e=>e.type==='assigned'))Object.assign(event,{at:initial.at,batchId,initialOrderAssignment:true,fixtureRevision:'initial-order-assignment-20261201'});
  order.initialAssignment={id:batchId,at:initial.at,actorId:initial.actorId,fixtureRevision:'initial-order-assignment-20261201'};
  order.version++;
 }});
}
