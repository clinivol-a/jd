type SubmittedOrder={id:string;submittedAt?:string;createdAt?:string;created?:string};
export function compareOrderSubmissions(a:SubmittedOrder,b:SubmittedOrder):number;
export function newestSubmittedOrders<T extends SubmittedOrder>(orders:T[]):T[];
