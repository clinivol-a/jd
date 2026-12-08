import type {Attachment} from '../sales/model';
import type {DateRange,Period} from '../projects/projectModel';
import {periodRange} from '../projects/projectModel';
import {localDay} from '../dateTime';

export const doctorStages=['三维重建','CAD 设计','有限元分析','3D 打印'] as const;
export const doctorReviewStates=['待审核','审核通过','审核退回'] as const;
export type DoctorResultRef={id:string;version:string};
export type DoctorStageSummary={stage:number;taskId:string|null;assigneeName?:string|null;taskStatus:string|null;reviewStatus:string|null;hasSubmission:boolean;hasFormalResult:boolean;currentResult:DoctorResultRef|null;formalResult:DoctorResultRef|null;reviewerName:string|null;reviewedAt:string|null;reviewNote:string|null};
export type DoctorCase={id:string;businessNo:string;name:string;hospital:string;hospitalId:string;department:string;doctor:string;doctorId:string;patientName:string;status:string;created:string;updated:string;requestedDueDate?:string;confirmedDeliveryDate?:string;plannedStages:string[];stageSummaries:DoctorStageSummary[];requirements:string;materials:Attachment[]};
export type DoctorArtifact={id:string;version:string;revision:number;orderId:string;taskId:string;stage:number;name:string;reviewStatus:string;locked?:boolean;canReview:boolean;businessNo:string;orderName:string;hospital:string;patientName:string;submitter:string;submittedAt:string;reviewedAt?:string;reviewerId?:string;reviewerName?:string;reviewResponsibility?:{doctorId?:string;reviewMethod?:string;assistingSalesId?:string}};
export type DoctorEvent={id:string;orderId:string;taskId?:string;resultId?:string;resultVersion?:string;actorId:string;actor:string;title:string;type:string;at:string;reason?:string;doctorId?:string;reviewMethod?:string;authenticationEventId?:string};
export type DoctorHistoryEvent=DoctorEvent&{taskId:string;resultId:string;resultVersion:string;stage:number;reviewStatus:'审核通过'|'审核退回'};
export type DoctorData={access:'restricted'|'granted';restriction?:string;canReview?:boolean;cases:DoctorCase[];artifacts:DoctorArtifact[];events:DoctorEvent[];caseReviewHistory?:DoctorHistoryEvent[];asOf:string};
export type DoctorFilter={number:string;hospital:string;stage:string;status:string;period:Period;range:DateRange;dateEnabled:boolean;processingOnly?:boolean;myPendingOnly?:boolean;reviewedMonth?:string};
export const defaultDoctorFilter=(pending=false):DoctorFilter=>({number:'',hospital:'all',stage:'all',status:'all',period:'3m',range:periodRange('3m'),dateEnabled:!pending,processingOnly:false});
export const defaultDoctorCaseFilter=():DoctorFilter=>({...defaultDoctorFilter(true),range:['',''],myPendingOnly:false});
export function normalizeDoctorCaseFilter(filter:DoctorFilter):DoctorFilter{
 return {...filter,...(filter.myPendingOnly===undefined?{myPendingOnly:false,dateEnabled:false,range:['',''] as DateRange}:{}),status:doctorReviewStates.some(status=>status===filter.status)?filter.status:'all'};
}
const day=(at:string)=>at?localDay(new Date(at)):'';
export function inDoctorFilter(row:{businessNo:string;hospitalId?:string;stage?:number;plannedStages?:string[];status?:string;reviewStatus?:string},at:string,f:DoctorFilter){
 return (!f.number||row.businessNo.toLowerCase().includes(f.number.trim().toLowerCase()))&&(f.hospital==='all'||row.hospitalId===f.hospital)&&(f.stage==='all'||row.stage===Number(f.stage)||row.plannedStages?.some(s=>s.replaceAll(' ','')===doctorStages[Number(f.stage)]?.replaceAll(' ','')))&&(f.status==='all'||(row.reviewStatus??row.status)===f.status)&&(!f.processingOnly||row.status==='处理中')&&(!f.dateEnabled||!!at&&day(at)>=f.range[0]&&day(at)<=f.range[1]);
}
export function doctorRecords(data:DoctorData,accountId:string){
 return data.events.filter(e=>e.actorId===accountId&&['review-pass','review-return'].includes(e.type)).map(e=>({event:e,artifact:data.artifacts.find(a=>a.id===e.resultId&&a.version===e.resultVersion)})).sort((a,b)=>Date.parse(b.event.at)-Date.parse(a.event.at));
}
const demoApprovalNotes=new Set(['已核对合成上游成果版本。','合成示例：当前版本边界已核对。','合成示例：本次提交版本已核对。']);
/** Presentation-only compatibility for the original isolated demo approvals. */
export function doctorReviewNote(event:Pick<DoctorEvent,'orderId'|'type'|'reason'>){
 const note=event.reason||'';
 return /^DOCTOR-DEMO-ORDER-0[1-6]$/.test(event.orderId)&&event.type==='review-pass'&&demoApprovalNotes.has(note)?'已核对设计成果，同意通过。':note;
}
/** Statistics and their destination lists use exactly the same order cohorts. */
export function doctorCounts(data:DoctorData,accountId:string){
 const base=defaultDoctorCaseFilter(),month=day(data.asOf).slice(0,7);
 return {pending:doctorCaseRows(data,{...base,myPendingOnly:true},accountId).length,processing:doctorCaseRows(data,{...base,processingOnly:true},accountId).length,reviewed:doctorCaseRows(data,{...base,reviewedMonth:month},accountId).length,pendingArtifacts:data.artifacts.filter(a=>a.canReview&&a.reviewStatus==='待审核'&&data.cases.some(o=>o.id===a.orderId)).length};
}
export function doctorHistory(data:DoctorData,orderId?:string){
 return (data.caseReviewHistory||[]).filter(e=>(!orderId||e.orderId===orderId)&&data.artifacts.some(a=>a.orderId===e.orderId&&a.taskId===e.taskId&&a.id===e.resultId&&a.version===e.resultVersion)).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id));
}

/** Only the latest submission for each task determines its current review state. */
export function currentDoctorArtifacts(artifacts:DoctorArtifact[],orderId:string){
 const latest=new Map<string,DoctorArtifact>();
 for(const artifact of [...artifacts].filter(a=>a.orderId===orderId).sort((a,b)=>Date.parse(a.submittedAt)-Date.parse(b.submittedAt)||a.version.localeCompare(b.version,undefined,{numeric:true})||a.revision-b.revision))latest.set(artifact.taskId,artifact);
 return [...latest.values()];
}
export function doctorReviewOverview(order:Pick<DoctorCase,'stageSummaries'>){
 const stages=order.stageSummaries||[],passed=stages.filter(s=>s.reviewStatus==='审核通过').length,pending=stages.filter(s=>s.reviewStatus==='待审核').length,returned=stages.filter(s=>s.reviewStatus==='审核退回').length;
 const text=[passed?`${passed}项通过`:'',pending?`${pending}项待审核`:'',returned?`${returned}项审核退回`:''].filter(Boolean).join(' · ');
 return {passed,pending,returned,text:text||'暂无审核成果'};
}
export function inDoctorCaseFilter(order:DoctorCase,filter:DoctorFilter){
 if(!inDoctorFilter(order,order.created,{...filter,stage:'all',status:'all'}))return false;
 if(filter.stage==='all'&&filter.status==='all')return true;
 return (order.stageSummaries||[]).some(stage=>(filter.stage==='all'||stage.stage===Number(filter.stage))&&(filter.status==='all'||stage.reviewStatus===filter.status));
}
/** Both case tables use these same authorized orders, filters and pending priority. */
export function doctorCaseRows(data:Pick<DoctorData,'cases'|'artifacts'>&Partial<Pick<DoctorData,'events'>>,filter:DoctorFilter,accountId=''){
 const pending=new Map<string,number>();
 for(const artifact of data.artifacts){
  if(!artifact.canReview||artifact.reviewStatus!=='待审核')continue;
  const at=Date.parse(artifact.submittedAt)||0;
  pending.set(artifact.orderId,Math.min(pending.get(artifact.orderId)??Infinity,at));
 }
 const reviewed=new Set((data.events||[]).filter(e=>e.actorId===accountId&&['review-pass','review-return'].includes(e.type)&&day(e.at).slice(0,7)===filter.reviewedMonth).map(e=>e.orderId));
 return data.cases.filter(order=>(!filter.reviewedMonth||reviewed.has(order.id))&&(!filter.myPendingOnly||pending.has(order.id))&&inDoctorCaseFilter(order,filter)).sort((a,b)=>{
  const left=pending.get(a.id),right=pending.get(b.id);
  if(left!==undefined&&right!==undefined)return left-right||a.id.localeCompare(b.id);
  if(left!==undefined)return -1;if(right!==undefined)return 1;
  return Date.parse(b.updated)-Date.parse(a.updated)||a.id.localeCompare(b.id);
 });
}
export const doctorResultKey=(ref:DoctorResultRef)=>JSON.stringify([ref.id,ref.version]);
export function doctorStageResult(artifacts:DoctorArtifact[],order:DoctorCase,stage:DoctorStageSummary,ref:DoctorResultRef|null){
 return ref?artifacts.find(a=>a.orderId===order.id&&a.taskId===stage.taskId&&a.id===ref.id&&a.version===ref.version):undefined;
}

export function doctorArtifactDecision(events:DoctorEvent[],artifact:DoctorArtifact){
 if(artifact.canReview||artifact.reviewStatus==='待审核')return undefined;
 return events.filter(e=>e.orderId===artifact.orderId&&e.taskId===artifact.taskId&&e.resultId===artifact.id&&e.resultVersion===artifact.version&&['review-pass','review-return'].includes(e.type)).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
}
