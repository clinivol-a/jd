import {applicationName,currentReviewApplication,isAccountApplication} from './approvalDisplay.mjs';
const formalSubmission=new Set(['医生档案已提交审核','医生档案已重新提交审核']);
export function doctorApplicationTimes(doctors,events=[]){
 const times=new Map(doctors.map(d=>[d.id,d.invitationSubmittedAt||'']));
 for(const e of events){
  if(!formalSubmission.has(e.title)||!times.has(e.objectId)||!Number.isFinite(Date.parse(e.at)))continue;
  const previous=times.get(e.objectId);
  if(!Number.isFinite(Date.parse(previous))||Date.parse(e.at)>Date.parse(previous))times.set(e.objectId,e.at);
 }
 return times;
}
export function doctorApplicationTime(doctor,events){
 return doctorApplicationTimes([doctor],events).get(doctor.id)||'';
}
/** One application identity, independent of the entry point. No state changes here. */
export function pendingApprovals(data,permissions=['doctors:review','accounts:approve','permissions:grant']){
 const times=doctorApplicationTimes(data.doctors,data.doctorHistory);
 return [...data.doctors.filter(d=>d.status==='待审核'&&permissions.includes('doctors:review')).map(d=>({id:'doctor:'+d.id,type:'医生档案',applicant:d.name,status:d.status,at:times.get(d.id)||'',kind:'doctor',row:d})),...data.approvals.filter(a=>a.status==='待审批'&&currentReviewApplication(a)&&permissions.includes(isAccountApplication(a)?'accounts:approve':'permissions:grant')).map(a=>({id:'approval:'+a.id,type:applicationName(a),applicant:a.applicant,status:a.status,at:a.at,kind:'approval',row:a}))].filter((r,i,rows)=>rows.findIndex(x=>x.id===r.id)===i).sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0)||a.id.localeCompare(b.id));
}
