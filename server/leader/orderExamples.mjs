import {UnifiedBusinessService} from '../unified/service.mjs';
import {fixtureAttachments} from '../../src/sales/orderFixtures.mjs';
import {leaderActor} from './service.mjs';
const source='isolated-order-materials-v38-r4',copy=value=>structuredClone(value);
// Explicit local opt-in only. New examples include CT in their original submission;
// existing orders and their operation histories are never backfilled on startup.
export function completeLeaderOrderExamples(service){
 const auth=service.authService;if(auth?.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.NODE_ENV==='production'||process.env.VERCEL)return;
 service.shared.reload();const original=JSON.stringify(service.shared.state),staged=new UnifiedBusinessService({directoryProvider:service.shared.directoryProvider,now:service.now});staged.state=copy(service.shared.state);let dirty=false;
 for(const [sellerId,doctorId,prefix] of [['DEMO-R3-sales-east','DEMO-R3-DOCTOR-east','east'],['LEADER-SALES-NORTH','LEADER-DOCTOR-NORTH','north']]){
  const seller=auth.accounts.find(a=>a.id===sellerId&&a.status==='approved'),doctor=service.institutions.snapshot().doctors.find(d=>d.id===doctorId&&d.status==='审核通过'),hospital=service.institutions.snapshot().hospitals.find(h=>h.id===doctor?.hospitalId),leader=auth.accounts.find(a=>a.id===hospital?.leaderId),engineer=auth.accounts.find(a=>a.id==='LEADER-E-CAD');
  if(!seller||!doctor||!leader||!engineer)continue;let actor;try{actor=leaderActor(service,leader)}catch{continue;}
  for(const [key,name,count] of [['draft','颌面骨性结构评估',2],['returned','颌骨缺损重建资料补正',2],['cancelled','术前定位导板规划',1],['completed','颌面结构重建复核',1]]){
   const id=`ORDER-R4-${prefix}-${key}`;if(staged.state.orders.some(o=>o.id===id))continue;dirty=true;
   let tick=0;staged.now=()=>service.now()-1200000+(++tick)*1000;const at=()=>new Date(staged.now()).toISOString(),due=new Date(service.now()+14*86400000).toISOString().slice(0,10);
   let o=staged.save(seller,{order:{id,name,hospitalId:hospital.id,doctorId:doctor.id,department:doctor.department,quantity:1,patientName:['林知予','沈清和','周景宁','许予安'][['draft','returned','cancelled','completed'].indexOf(key)],patientSex:'女',patientIdentityRef:'isolated-r4-'+id,requirements:'依据CT影像核对骨性结构与设计范围。',clinicalRequirements:'依据CT影像核对骨性结构与设计范围。',requestedDueDate:due,plannedStages:['三维重建','CAD设计'].slice(0,count),materials:fixtureAttachments(seller.id,id,at()).map(f=>({...f,uploadedByName:seller.name,synthetic:true,fixtureSource:source}))}},{submit:key!=='draft',legacyProjectName:true});
   if(key==='returned')staged.manage(actor,{action:'review-order',id,version:o.version,result:'returned',reason:'请明确本次设计范围及交付要求。'});
   if(key==='cancelled')staged.transaction(()=>{const row=staged.state.orders.find(r=>r.id===id),before=copy(row);row.status='已取消';row.reason='手术方案调整，需求方确认取消本次订单。';row.updated=at();row.version++;staged.event(seller,row,'订单已取消','order-cancelled',{reason:row.reason,before,after:copy(row)});});
   if(key==='completed'){
    staged.manage(actor,{action:'review-order',id,version:o.version,result:'approved',confirmedDeliveryDate:due});let task=staged.state.tasks.find(t=>t.orderId===id);
    staged.manage(actor,{action:'assign-order',id,version:staged.state.orders.find(o=>o.id===id).version,assignments:[{id:task.id,version:task.version,assignee:engineer.id,plannedDate:due}]});task=staged.state.tasks.find(t=>t.id===task.id);staged.taskCommand(engineer,{id:task.id,version:task.version,action:'start'});task=staged.state.tasks.find(t=>t.id===task.id);staged.taskCommand(engineer,{id:task.id,version:task.version,action:'submit',artifact:{id:'RESULT-'+id,version:'V01'}});
    staged.transaction(()=>{const t=staged.state.tasks.find(t=>t.orderId===id),a=staged.state.artifacts.find(a=>a.taskId===t.id),row=staged.state.orders.find(r=>r.id===id),time=at(),note='骨性结构及设计范围已核对，审核通过。';Object.assign(a,{reviewStatus:'审核通过',reviewedAt:time,reviewerId:doctor.id,reviewerName:doctor.name,synthetic:true,demoScenario:source,auditOrigin:'isolated-scenario'});t.status='已完成';t.version++;t.updatedAt=time;t.approvedModel={id:a.id,name:'三维重建成果',version:a.version,approvedAt:time,approvedBy:doctor.name};t.review.push({time,actor:doctor.name,status:'审核通过',note,version:a.version,submissionId:a.id,reviewerIdentity:{id:doctor.id,name:doctor.name,role:'doctor'},synthetic:true,demoScenario:source});staged.event({id:doctor.id,name:doctor.name,role:'doctor'},row,'审核通过','review-pass',{taskId:t.id,resultId:a.id,resultVersion:a.version,submissionId:a.id,version:a.version,at:time,reason:note});staged.event(engineer,row,'专业任务已完成','completed',{taskId:t.id});if(staged.state.tasks.some(t=>t.orderId===id&&t.status!=='已完成'))throw Error('Incomplete fixture task');row.status='已完成';row.completedAt=row.updated=at();row.version++;staged.event(actor,row,'订单已完成','order-completed');});
   }
   staged.transaction(()=>{for(const name of ['orders','projects','tasks','events','artifacts'])for(const row of staged.state[name].filter(r=>r.id===id||r.orderId===id))Object.assign(row,{demoScenario:source,synthetic:true,auditOrigin:'isolated-scenario'});});
  }
 }
 if(dirty)service.shared.transaction(()=>{if(JSON.stringify(service.shared.state)!==original)throw Error('Order examples changed concurrently');service.shared.state=staged.state;return {ok:true}});
}
