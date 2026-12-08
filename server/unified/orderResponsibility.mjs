// The actor is assembled server-side from the authenticated account. Exceptional
// access is bound to this exact order and its current responsible leader.
export function hasOrderResponsibility(actor,order){
 return order.leaderId===actor.id&&(actor.hospitalIds?.includes(order.hospitalId)||actor.responsibilityOrderIds?.includes(order.id));
}
export function exceptionalOrderIds(state,accountId){
 return state.orders.filter(o=>o.leaderId===accountId&&o.leaderScopeOverride?.leaderId===accountId&&o.leaderScopeOverride?.scope==='order'&&o.leaderScopeOverride?.assignedBy&&o.leaderScopeOverride?.reason?.trim()).map(o=>o.id);
}
