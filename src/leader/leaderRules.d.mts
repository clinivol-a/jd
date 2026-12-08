import type {LeaderOrder,LeaderTask,LeaderFilters,LeaderEvent,LeaderNotice} from './model';
export const stageNames:readonly ['三维重建','CAD 设计','有限元分析','3D 打印'];
export function isUnassigned(t:LeaderTask):boolean;
export function isOverdue(o:LeaderOrder,now:string):boolean;
export function taskState(tasks:LeaderTask[]):import('../App').TaskStatus;
export function riskReasons(o:LeaderOrder,tasks:LeaderTask[],now:string):string[];
export function dashboardCounts(orders:LeaderOrder[],tasks:LeaderTask[],now:string):Record<'pending'|'unassigned'|'processing'|'returned'|'risk',number>;
export function tasksInFilter(tasks:LeaderTask[],f:LeaderFilters):LeaderTask[];
export function ordersInFilter(orders:LeaderOrder[],tasks:LeaderTask[],f:LeaderFilters,now:string,schedule?:boolean):LeaderOrder[];

export function businessDay(value:string|number):string;
export function newestPending(orders:LeaderOrder[]):LeaderOrder[];
export function assignmentPriority(orders:LeaderOrder[],tasks:LeaderTask[],now:string):LeaderOrder[];
export function assignmentChange(task:LeaderTask,assignee:string,plannedDate:string):string;
export const assignmentTitles:Record<string,string>;
export function leaderNotifications(orders:LeaderOrder[],tasks:LeaderTask[],events:LeaderEvent[],now:string,actorId:string):LeaderNotice[];
