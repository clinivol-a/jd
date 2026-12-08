const fail=(message,status=403)=>{throw Object.assign(Error(message),{status});};

/** Account approval, verified medical identity and professional review are separate grants. */
export function doctorIdentity(service,actor){
 if(actor?.role!=='doctor'||actor.status!=='approved')fail('当前账号不是有效医生账号。');
 const directory=service.directoryProvider();
 const bindings=(service.state.doctorBindings||[]).filter(b=>b.accountId===actor.id&&b.status==='verified');
 const identities=bindings.flatMap(binding=>{
  const doctor=directory.doctors.find(d=>d.id===binding.doctorId&&d.status==='审核通过'&&d.hospitalId===binding.hospitalId);
  const hospital=directory.hospitals.find(h=>h.id===binding.hospitalId&&h.status!=='已停用');
  return doctor&&hospital&&binding.verifiedBy&&binding.verifiedAt?[{...binding,doctor,hospital}]:[];
 });
 if(!identities.length)fail('医生账号尚未关联有效的已核验医生档案，请联系管理员。');
 return identities;
}

export function doctorOrder(service,actor,orderId){
 const identities=doctorIdentity(service,actor),order=service.state.orders.find(o=>o.id===orderId&&o.businessNo&&o.status!=='草稿');
 if(!order)fail('病例不存在或无访问权限。',404);
 const direct=identities.some(b=>b.doctorId===order.doctorId&&b.hospitalId===order.hospitalId);
 const explicit=(service.state.doctorCaseGrants||[]).some(g=>g.accountId===actor.id&&identities.some(b=>b.doctorId===g.doctorId)&&g.orderId===order.id&&g.status==='active'&&g.grantedBy&&(!g.expiresAt||Date.parse(g.expiresAt)>service.now()));
 // A qualified, explicit artifact assignment authorizes its clinical context, never a hospital-wide scope.
 const assigned=actor.permissions?.includes('professional:review')&&service.state.artifacts.some(a=>a.orderId===order.id&&a.reviewerId===actor.id&&service.directoryProvider().people.some(p=>p.id===actor.id&&p.status==='已启用'&&p.permissions?.includes('professional:review')&&p.reviewStages?.includes(service.state.tasks.find(t=>t.id===a.taskId)?.stage)));
 if(!direct&&!explicit&&!assigned)fail('无此病例访问权限。');
 return order;
}

export function doctorIdFor(service,actor){return doctorIdentity(service,actor)[0].doctorId;}

export function reviewResponsibility(service,actor,a,input,authentication={}){
 if(actor.role!=='doctor')return {reviewMethod:'professional-account',reviewerAccountId:actor.id};
 const doctorId=doctorIdFor(service,actor);
 if(!authentication.authenticationEventId)fail('请重新登录医生账号后核验审核身份。',403);
 const base={reviewMethod:'doctor-account',reviewerAccountId:actor.id,doctorId,identityVerification:actor.source==='isolated-doctor-v38-20261202'?'controlled-local-demo':'authenticated-local-account',authenticationEventId:authentication.authenticationEventId};
 if(!input.assistanceId)return base;
 const row=service.state.reviewAssistance?.find(r=>r.id===input.assistanceId);
 if(!row||row.status!=='confirmed'||Date.parse(row.expiresAt)<=service.now()||row.doctorAccountId!==actor.id||row.artifactId!==a.id||row.resultVersion!==a.version||row.resultRevision!==(a.revision||1)||row.fileHash!==a.fileHash||row.sessionReference!==authentication.sessionReference)fail('现场协助确认已失效，请医生重新确认当前成果。',409);
 row.status='consumed';row.decidedAt=new Date(service.now()).toISOString();
 return {...base,reviewMethod:'controlled-local-assistance',assistingSalesId:row.salesId,assistanceId:row.id,confirmationEventId:row.confirmationEventId,authenticationEventId:row.authenticationEventId};
}
