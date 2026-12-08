import {repairLegacyDoctorDemoPhones} from './legacyDemoPhones.mjs';
import {randomUUID} from 'node:crypto';
import {writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {doctorIdentity} from './access.mjs';

const clone=structuredClone;
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const firstLogin=(auth,id)=>auth.audit.find(e=>e.type==='login'&&e.accountId===id&&e.result==='成功'&&e.authenticationMethod!=='controlled-local-synthetic-preparation');
const bindingFor=(admin,id)=>admin.shared.state.doctorBindings?.find(b=>b.doctorId===id&&b.status==='verified');

/** Account lifecycle is projected from an explicit binding, never a name/phone-only join. */
export function doctorAccountSummary(admin,doctor){
 const auth=admin.authService,binding=bindingFor(admin,doctor.id),account=binding&&auth?.accounts.find(a=>a.id===binding.accountId),issue=admin.doctorAccountIssues?.get(doctor.id);
 if(issue)return {accountStatus:'未开通',activatedAt:null};
 if(account&&account.role==='doctor'&&['approved','disabled'].includes(account.status)){const login=firstLogin(auth,account.id),active=account.activationStatus==='active'||account.activationStatus!=='pending'&&!!login;return {accountStatus:account.status==='disabled'?'未开通':active?'已激活':'待激活',accountId:account.id,activatedAt:active?(account.activatedAt||(login?new Date(login.at).toISOString():null)):null};}
 const candidates=auth?.accounts.filter(a=>a.phone===doctor.phone)||[];
 const candidate=candidates.length===1&&candidates[0];
 return {accountStatus:'未开通',activatedAt:null,...(candidate?{accountLinkCandidate:{id:candidate.id,name:candidate.name,phone:auth.publicAccount(candidate).phone,role:candidate.role||candidate.requestedRole,version:candidate.authorizationVersion||candidate.reviewVersion||1,status:candidate.status}}:{})};
}

export function installDoctorActivation(admin){
 if(!admin.authService)return;
 admin.authService.syncDoctorAccounts=phone=>{ensureApprovedDoctorAccounts(admin);const matches=admin.authService.accounts.filter(a=>a.phone===phone);if(matches.length>1)fail('该手机号关联多个账号，请先核对账号归属。');if(matches.length===1&&(matches[0].role||matches[0].requestedRole)!=='doctor')return;const doctor=admin.shared.directoryProvider().doctors.find(d=>d.status==='审核通过'&&d.phone===phone&&admin.doctorAccountIssues?.has(d.id));if(doctor)fail(admin.doctorAccountIssues.get(doctor.id),403);};
 admin.authService.doctorActivationCheck=account=>{
  admin.shared.reload();const identity=doctorIdentity(admin.shared,account).find(b=>b.doctorId===account.doctorRecordId);
  if(!identity||identity.doctor.phone!==account.phone)fail('医生档案、手机号或资质状态已变化，请联系负责销售核对。',403);
  return identity.doctorId;
 };
}

function provisionPlan(admin,doctor,input,{historical=false}={}){
 const auth=admin.authService;if(!auth)fail('账号服务尚未配置。',503);
 if(!/^1[3-9]\d{9}$/.test(doctor.phone||''))fail('请先补齐有效的医生手机号。',422);
 if(!historical&&(!doctor.title?.trim()||!doctor.certificate?.trim()||!['identity','practice'].every(category=>(doctor.materials||[]).some(f=>typeof f==='object'&&f.category===category))))fail('请先补齐职称、执业证书编号及身份证明和执业证明。',422);
 admin.shared.reload();const binding=bindingFor(admin,doctor.id),bound=binding&&auth.accounts.find(a=>a.id===binding.accountId);
 if(bound){if(bound.role!=='doctor'||bound.phone!==doctor.phone)fail('医生档案与关联账号不一致，请先核对账号及手机号。');return {account:bound,linked:true};}
 if(auth.roleDirectory.find('doctor')?.status!=='已启用')fail('医生岗位已停用，暂不能开通新的医生账号。');
 const matches=auth.accounts.filter(a=>a.phone===doctor.phone);
 if(matches.length>1)fail('该手机号存在多个账号，请先核对账号归属。');
 const account=matches[0];if(!account)return {account:null,linked:false};
 if((account.role||account.requestedRole)!=='doctor')fail('该手机号已关联其他岗位账号，请先核对账号归属。');
 if(input.existingAccountId!==account.id||input.accountVersion!==(account.authorizationVersion||account.reviewVersion||1))fail('该手机号已有医生账号，请刷新并核对关联账号后确认。');
 if(admin.shared.state.doctorBindings?.some(b=>b.accountId===account.id&&b.status==='verified'&&b.doctorId!==doctor.id))fail('该账号已关联其他医生档案，请先核验原关联。');
 return {account,linked:false};
}

function provision(admin,actor,doctor,plan){
 const auth=admin.authService,now=new Date(admin.now()).toISOString(),existing=plan.account;let account=existing;
 if(!account){account={id:'DOCTOR-'+randomUUID(),name:doctor.name,phone:doctor.phone,role:'doctor',requestedRole:'doctor',positionId:'doctor',accessRoles:[],status:'approved',permissions:[],positionPermissions:[],reviewStages:[],hospitalId:doctor.hospitalId,department:admin.institutions.snapshot().hospitals.find(h=>h.id===doctor.hospitalId)?.name||'',avatar:'',email:'',employeeId:'',passwordHash:null,salt:null,wechatId:null,source:'doctor-directory-approval',activationStatus:'pending',preOpenedAt:now,doctorRecordId:doctor.id};auth.accounts.push(account);}
 else if(!plan.linked){
  // An existing approved account retains its credentials, bindings and activation facts.
  if(account.status==='pending'||account.status==='rejected'){account.status='approved';account.role='doctor';account.positionId='doctor';account.permissions=[];account.positionPermissions=[];account.accessRoles=[];account.activationStatus='pending';account.preOpenedAt=now;account.reviewVersion=(account.reviewVersion||1)+1;account.reviewedBy=actor.id;account.reviewedAt=admin.now();}
  account.doctorRecordId=doctor.id;
 }
 if(!plan.linked){
  admin.shared.transaction(()=>{const bindings=admin.shared.state.doctorBindings||=[];bindings.push({id:randomUUID(),accountId:account.id,doctorId:doctor.id,hospitalId:doctor.hospitalId,status:'verified',verifiedBy:actor.id,verifiedAt:now,reason:actor.system?'系统依据已审核通过档案自动关联账号':'医生档案资质审核及平台账号关联核验',version:1});(admin.shared.state.doctorAccessHistory||=[]).push({id:randomUUID(),actorId:actor.id,at:now,type:'doctor-account-provisioned',doctorId:doctor.id,accountId:account.id});});
  if(!admin.state.people.some(p=>p.id===account.id))admin.state.people.push({id:account.id,name:account.name,role:'医生',positionId:'doctor',accessRoles:[],permissions:[...(account.permissions||[])],reviewStages:[...(account.reviewStages||[])],scope:[],stages:[],status:account.status==='disabled'?'未开通':'已启用',version:1});
  auth.persist();admin.persist();auth.record(existing?'doctor-account-linked':'doctor-account-provisioned',account.id,{...(actor.system?{systemGenerated:true}:{actorId:actor.id}),doctorId:doctor.id,result:'成功'});
 }
 return {...doctor,...doctorAccountSummary(admin,doctor)};
}

/** Synchronous local coordinator: preflight identity conflicts, then commit or restore all stores. */
export function doctorAccountCommand(admin,actor,input){
 admin.institutions.management(actor,'doctors:review');admin.institutions.reload();admin.shared.reload();
 const doctor=admin.institutions.state.doctors.find(d=>d.id===input.id);if(!doctor)fail('医生档案不存在。',404);
 admin.institutions.scope(actor,doctor.hospitalId);admin.institutions.current(doctor,input.version);
 if(input.action==='provision-doctor-account'&&doctor.status!=='审核通过')fail('仅已审核通过的医生档案可以开通账号。');
 for(const category of ['identity','practice']){const material=(doctor.materials||[]).find(f=>typeof f==='object'&&f.category===category);if(material&&!admin.institutions.file(actor,material.id).bytes.length)fail('医生证明材料不可读取，请先核对档案。',422);}
 const plan=provisionPlan(admin,doctor,input),before={institutions:clone(admin.institutions.state),business:clone(admin.shared.state),admin:clone(admin.state),accounts:clone(admin.authService.accounts),audit:clone(admin.authService.audit)};
 try{
  const current=input.action==='review-doctor'?admin.institutions.command(actor,{...input,action:'doctor-review'}):doctor;
  if(current.status!=='审核通过')fail('医生档案尚未审核通过。');
  return provision(admin,actor,current,plan);
 }catch(error){
  admin.institutions.state=before.institutions;admin.institutions.persist();admin.shared.state=before.business;
  if(admin.shared.directory){const file=join(admin.shared.directory,'state.json');writeFileSync(file+'.tmp',JSON.stringify(before.business),{mode:0o600});renameSync(file+'.tmp',file);}
  admin.state=before.admin;admin.persist();admin.authService.accounts=before.accounts;admin.authService.audit=before.audit;admin.authService.persist();
  if(admin.authService.directory)writeFileSync(join(admin.authService.directory,'audit.json'),JSON.stringify(before.audit),{mode:0o600});
  // Persisting account audit only happens after successful provisioning; do not add a false success.
  throw error;
 }
}

/** Approved historical records follow the same automatic account preparation as new approvals. */
export function ensureApprovedDoctorAccounts(admin){
 const auth=admin.authService;if(!auth||admin.syncingDoctorAccounts)return;
 admin.syncingDoctorAccounts=true;admin.doctorAccountIssues=new Map();
 try{
  admin.shared.reload();repairLegacyDoctorDemoPhones(admin);const directory=admin.shared.directoryProvider(),doctors=directory.doctors.filter(d=>d.status==='审核通过');
  for(const doctor of doctors){
   let before;
   try{
    const bound=bindingFor(admin,doctor.id),account=bound&&auth.accounts.find(a=>a.id===bound.accountId);
    if(account){if(account.role!=='doctor'||account.phone!==doctor.phone)fail('医生档案与关联账号不一致，请核对原手机号及账号关系。');continue;}
    if(!/^1[3-9]\d{9}$/.test(doctor.phone||''))fail('请先补齐医生档案的完整手机号。');
    if(doctors.some(d=>d.id!==doctor.id&&d.phone===doctor.phone))fail('同一手机号关联多份医生档案，请先核对档案归属。');
    if(admin.shared.state.doctorBindings?.some(b=>b.doctorId===doctor.id&&b.status!=='verified'))fail('原医生账号关联已撤销，请先核对档案关系。');
    const existing=auth.accounts.find(a=>a.phone===doctor.phone);
    if(existing&&existing.role==='doctor'&&!(existing.doctorRecordId===doctor.id||!existing.doctorRecordId&&existing.hospitalId===doctor.hospitalId))fail('已有医生账号的档案关系不明确，请核对原账号归属。');
    const plan=provisionPlan(admin,doctor,{existingAccountId:existing?.id,accountVersion:existing?.authorizationVersion||existing?.reviewVersion||1},{historical:true});
    before={accounts:clone(auth.accounts),business:clone(admin.shared.state),people:clone(admin.state.people),audit:clone(auth.audit)};
    provision(admin,{id:'system',system:true},doctor,plan);
   }catch(error){
    if(before){auth.accounts=before.accounts;admin.shared.state=before.business;admin.state.people=before.people;auth.audit=before.audit;
     if(admin.shared.directory){const file=join(admin.shared.directory,'state.json');writeFileSync(file+'.tmp',JSON.stringify(before.business),{mode:0o600});renameSync(file+'.tmp',file);}
     admin.persist();auth.persist();if(auth.directory)writeFileSync(join(auth.directory,'audit.json'),JSON.stringify(before.audit),{mode:0o600});
    }
    admin.doctorAccountIssues.set(doctor.id,error.message);
   }
  }
 }finally{admin.syncingDoctorAccounts=false;}
}
