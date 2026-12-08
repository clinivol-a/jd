import type {AdminState,Doctor,Approval} from './model';
export function pendingApprovals(data:Pick<AdminState,'doctors'|'approvals'> & Partial<Pick<AdminState,'doctorHistory'>>,permissions?:string[]):{id:string;type:string;applicant:string;status:string;at:string;kind:string;row:Doctor|Approval}[];
export function doctorApplicationTime(doctor:Doctor,events?:AdminState['doctorHistory']):string;
export function doctorApplicationTimes(doctors:Doctor[],events?:AdminState['doctorHistory']):Map<string,string>;
