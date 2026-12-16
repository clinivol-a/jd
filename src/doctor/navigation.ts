import {doctorHistory} from './model';
import type {DoctorArtifact,DoctorData,DoctorEvent,DoctorResultRef} from './model';
export const doctorReviewRoute=(a:Pick<DoctorArtifact,'id'|'version'>,event?:Pick<DoctorEvent,'id'>)=>'review/'+encodeURIComponent(a.id)+'/'+encodeURIComponent(a.version)+(event?'/'+encodeURIComponent(event.id):'');
export const doctorViewRoute=(a:DoctorResultRef)=>'view/'+encodeURIComponent(a.id)+'/'+encodeURIComponent(a.version);
export const doctorCaseRoute=(id:string,history=false,eventId?:string)=>'case/'+encodeURIComponent(id)+(history?'/history'+(eventId?'/'+encodeURIComponent(eventId):''):'');
export const doctorRoutePart=(part='')=>{try{return decodeURIComponent(part)}catch{return ''}};
/** A live review follows the task's current pending submission; explicit history keeps its exact version. */
export function currentDoctorReview(data:DoctorData,requested:DoctorArtifact|undefined,historyEventId=''){
 if(!requested||historyEventId)return requested;
 const stage=data.cases.find(o=>o.id===requested.orderId)?.stageSummaries.find(s=>s.taskId===requested.taskId&&s.stage===requested.stage);
 const current=stage?.currentResult;
 return data.artifacts.find(a=>a.id===current?.id&&a.version===current.version&&a.orderId===requested.orderId&&a.taskId===requested.taskId&&a.stage===requested.stage&&a.canReview&&a.reviewStatus==='待审核')||requested;
}
/** Resolve old bookmarks only through authorized identities; never guess an event/version. */
export function legacyDoctorRoute(route:string,data:DoctorData){
 const [path,query='']=route.split('?'),parts=path.split('/');
 if(parts[0]!=='reviews')return null;
 const params=new URLSearchParams(query),id=params.get('artifactId')||params.get('resultId')||doctorRoutePart(parts[1]),version=params.get('version')||params.get('resultVersion')||doctorRoutePart(parts[2]),eventId=params.get('eventId')||params.get('reviewId')||doctorRoutePart(parts[3]);
 const requestedOrder=params.get('orderId');
 const event=doctorHistory(data).find(e=>e.id===eventId),artifact=data.artifacts.find(a=>a.id===id&&a.version===version);
 if(event&&(!requestedOrder||event.orderId===requestedOrder)&&(!id||event.resultId===id)&&(!version||event.resultVersion===version))return doctorReviewRoute({id:event.resultId,version:event.resultVersion},event);
 if(artifact&&!eventId&&(!requestedOrder||artifact.orderId===requestedOrder))return doctorReviewRoute(artifact);
 const orderId=params.get('orderId')||id;
 return data.cases.some(o=>o.id===orderId)?doctorCaseRoute(orderId,!!eventId&&!!event):'cases';
}
