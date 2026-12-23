import {executionProjection} from '../unified/printExecutionState.mjs';
import {formalArtifact} from '../unified/formalResults.mjs';

const stageNames=['三维重建','CAD设计','有限元分析','3D打印'];
const normalized=value=>String(value).replaceAll(' ','');
const time=value=>Number.isFinite(Date.parse(value))?Date.parse(value):0;
export const compareSubmissions=(a,b)=>time(a.submittedAt)-time(b.submittedAt)||String(a.version).localeCompare(String(b.version),undefined,{numeric:true})||(a.revision||1)-(b.revision||1);
const same=(a,b)=>a&&b&&a.id===b.id&&a.version===b.version;

/** Read-only projection. Clinical-context visibility never grants a result/file or opinion. */
export function doctorStageSummaries(state,order,visibleArtifacts,visibleEvents){
 return stageNames.flatMap((name,stage)=>{
  if(!order.plannedStages?.some(value=>normalized(value)===name))return [];
  const task=state.tasks.find(t=>t.orderId===order.id&&t.projectId===order.projectId&&t.stage===stage);
  const submitted=task?state.artifacts.filter(a=>a.orderId===order.id&&a.projectId===task.projectId&&a.taskId===task.id).sort(compareSubmissions):[];
  const reference=task?.review?.at(-1);
  const current=submitted.find(a=>a.id===reference?.submissionId&&a.version===reference?.version)||submitted.at(-1);
  const formal=task&&formalArtifact(state,task);
  const readable=a=>a&&visibleArtifacts.some(v=>same(a,v));
  const ref=a=>readable(a)?{id:a.id,version:a.version}:null;
  const decision=current&&readable(current)&&visibleEvents.filter(e=>e.orderId===order.id&&e.taskId===task.id&&e.resultId===current.id&&e.resultVersion===current.version&&['review-pass','review-return'].includes(e.type)).sort((a,b)=>time(b.at)-time(a.at))[0];
  const decided=current&&current.reviewStatus!=='待审核'&&(current.reviewedAt||decision?.at);
  return [{stage,...executionProjection(state,task),taskId:task?.id||null,taskStatus:task?.status||null,reviewStatus:current?.reviewStatus||null,hasSubmission:!!current,hasFormalResult:!!formal,currentResult:ref(current),formalResult:ref(formal),reviewerName:decided&&readable(current)?current.reviewerName||decision?.actor||null:null,reviewedAt:decided&&readable(current)?current.reviewedAt||decision?.at||null:null,reviewNote:decision?.reason||null}];
 });
}
