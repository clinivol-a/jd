export function taskDeadline(value:unknown):number;
type TaskReadiness={id?:string;status:string;taskType?:string;sharedBusiness?:boolean;orderAssignmentReady?:boolean;upstreamTaskId?:string;upstreamApproved?:boolean;approvedModel?:unknown};
export function taskUpstreamReady(task:TaskReadiness,tasks?:TaskReadiness[]):boolean;
export function taskRemaining(task:TaskReadiness&{deadline?:string},now?:number,tasks?:TaskReadiness[]):{text:string;tone:string;remaining:number|null};
