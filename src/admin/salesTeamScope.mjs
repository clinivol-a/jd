// A sales manager's hospitals follow the current responsibilities of managed sales.
export function managedSalesHospitalIds(memberIds,assignments,hospitals){
 const assigned=new Set(memberIds.flatMap(id=>assignments?.[id]||[]));
 return hospitals.filter(h=>h.status==='已启用'&&assigned.has(h.id)).map(h=>h.id);
}
