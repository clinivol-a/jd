import {publishBusinessChange} from '../business/businessSync';
import type {Order} from '../sales/model';
import type {TaskStatus} from '../App';
import type {DateRange,Period} from '../projects/projectModel';
export type LeaderOrder=Order&{imagingSelection?:{assetId:string;seriesIds:string[];confirmedAt:string;confirmedBy:string};leaderId:string;leader:string;salesName:string;hospital:string;doctor:string;version:number;plannedStages:string[]};
export type LeaderTask={assignmentPending?:boolean;assigneeValid?:boolean;printExecution?:import('../print/executionTypes').ExecutionSummary;id:string;orderId:string;projectId:string;stage:number;status:TaskStatus;canAdjustAssignment?:boolean;assignee:string|null;owner:string;plannedDate:string;version:number;upstreamId:string|null;upstreamReady:boolean;upstreamStage?:number;updatedAt:string;review:{time:string;actor:string;status:string;note:string;submissionId?:string}[];formalResult:{fileId?:string;id:string;version:string;reviewStatus:string;reviewedAt?:string}|null};
export type LeaderEvent=import('../business/orderTimes.mjs').OrderTimeEvent&{id:string;orderId:string;taskId?:string;at:string;actor:string;actorId?:string;title:string;type:string;reason?:string;previousAssignee?:string;assigneeName?:string;previousPlannedDate?:string;plannedDate?:string;resubmitted?:boolean;initialOrderAssignment?:boolean;changedFields?:string[]};
export type LeaderNotice=LeaderEvent&{priority:number;own:boolean};
export type Engineer={id:string;name:string;positionId?:string;status?:string;scope?:string[];designPermissions?:import('../auth/designPermissions.mjs').DesignPermission[];stages:number[];workload:{processing:number;reviewing:number;unstarted:number}};
export type LeaderData={actor:{id:string;name:string;regions:string[]};orders:LeaderOrder[];tasks:LeaderTask[];projects:{id:string;orderId:string;taskIds:string[]}[];events:LeaderEvent[];engineers:Engineer[];permissions:string[];asOf:string};
export type Cohort=''|'pending'|'unassigned'|'processing'|'returned'|'risk';
export type LeaderFilters={number:string;period:Period;range:DateRange;hospital:string;department:string;stage:string;status:string;cohort:Cohort;assignment:string};
export type LeaderOrderAssignment={kind:'assign-order';focusTaskId?:string;order:LeaderOrder;tasks:LeaderTask[]};
export type LeaderCommand={kind:'accept'|'return'|'delivery';order:LeaderOrder;imagingAssetId?:string;selectedSeriesIds?:string[]}|{kind:'assign';order:LeaderOrder;task:LeaderTask}|LeaderOrderAssignment;
export class LeaderFailure extends Error{constructor(message:string,public status:number,public code?:string){super(message)}}
export async function leaderRequest<T>(action='leader',body?:unknown):Promise<T>{
 const response=await fetch('/api/admin/business/'+action,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json','X-CliniVol-Request':'1'},body:body===undefined?undefined:JSON.stringify(body)});
 if(!response.headers.get('content-type')?.includes('application/json'))throw new LeaderFailure('业务服务未连接，请重试。',503);
 const result=await response.json();if(!response.ok)throw new LeaderFailure(result.error||'业务操作未完成，请重试。',response.status,result.code);if(body!==undefined)publishBusinessChange();return result;
}
