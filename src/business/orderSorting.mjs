// New submissions precede older ones; edits and responsibility changes do not
// move an old order ahead of a newly submitted order. Keep source arrays intact.
const submittedTime=order=>[order.submittedAt,order.createdAt,order.created].map(value=>Date.parse(value)).find(Number.isFinite)??0;
export const compareOrderSubmissions=(a,b)=>submittedTime(b)-submittedTime(a)||String(a.id).localeCompare(String(b.id));
export const newestSubmittedOrders=orders=>[...orders].sort(compareOrderSubmissions);
