import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {fixtureBytes} from '../src/sales/orderFixtures.mjs';
import {doctorSnapshot} from '../server/doctor/service.mjs';

function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'doctor-activation-')),sent=[];
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const auth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true,testConsole:true,scanOrigin:'http://localhost:6290',smsProvider:async(phone,code,purpose)=>sent.push({phone,code,purpose})});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});
 const admin=new AdminService({directory:join(dir,'admin'),authService:auth,leaderExamples:true});t.after(()=>admin.shared.imaging.close());
 const manager=auth.accounts.find(a=>a.id==='super-admin'),sales=auth.accounts.find(a=>a.id==='DEMO-R3-sales-east'),hospital=admin.institutions.salesSnapshot(sales).hospitals.find(h=>h.status==='已启用');
 const proof=async(d,phone,purpose='login')=>{const risk=auth.riskStart(d,{phone,purpose});let permit=risk.permit;if(risk.required){const answer=risk.prompt.match(/\d+/g).map(Number).reduce((a,b)=>a+b);permit=auth.riskVerify(d,{id:risk.id,answer}).permit;}await auth.sendCode(d,{phone,purpose,riskPermit:permit});return auth.verifyCode(d,{phone,purpose,code:sent.at(-1).code}).proof;};
 const create=(id='ACT-D-01',phone='13900008501')=>{const materials=['identity','practice'].map(category=>admin.institutions.upload(sales,{file:{name:category+'.png',category,type:'image/png',content:Buffer.from(fixtureBytes(2)).toString('base64')}}));return admin.institutions.saveDoctor(sales,{doctor:{id,name:'激活验收医生',phone,hospitalId:hospital.id,department:hospital.departments[0],title:'主治医师',certificate:'LOCAL-ACT-001',materials},submit:true});};
 const approve=(d,extra={})=>admin.command(manager,{action:'review-doctor',id:d.id,version:d.version,result:'approved',basis:'已核对医生身份及执业材料',...extra});
 return {dir,auth,admin,manager,sales,proof,create,approve};
}

test('public registration and amendment reject doctor IDs while the internal professional directory retains doctor',t=>{
 const {auth}=setup(t);assert(!auth.applicationRoles().items.some(r=>r.id==='doctor'));assert(!auth.applicationRoles().registrationOptions.some(r=>r.id==='doctor'));assert(auth.roleDirectory.all().items.some(r=>r.id==='doctor'));
 const d=auth.device('public'),before=structuredClone(auth.accounts);
 assert.throws(()=>auth.register(d,{requestedRole:'doctor',organizationId:'hospital:H-A',accepted:true}),e=>e.status===403);assert.deepEqual(auth.accounts,before);
 const old={id:'OLD-DOCTOR-APPLICATION',name:'原申请',phone:'13900008509',requestedRole:'doctor',role:null,status:'rejected',reviewVersion:2};auth.accounts.push(old);d.candidateId=old.id;d.candidateExpires=Date.now()+60000;
 assert.throws(()=>auth.resubmitRegistration(d,{requestedRole:'doctor',version:2,name:old.name,accepted:true,identityMaterials:true}),e=>e.status===403);assert.equal(old.status,'rejected');
});

test('qualification approval creates one passwordless pending account with an explicit verified identity and no professional review grant',t=>{
 const {auth,admin,manager,create,approve}=setup(t),d=create(),old=structuredClone(auth.accounts),result=approve(d),account=auth.accounts.find(a=>a.id===result.accountId);
 assert.equal(result.accountStatus,'待激活');assert.equal(result.status,'审核通过');assert.equal(account.activationStatus,'pending');assert.equal(account.passwordHash,null);assert.equal(account.wechatId,null);assert.deepEqual(account.permissions,[]);assert.deepEqual(account.reviewStages,[]);
 for(const row of old)assert.deepEqual(auth.accounts.find(a=>a.id===row.id),row);
 assert.equal(admin.shared.state.doctorBindings.filter(b=>b.accountId===account.id&&b.doctorId===d.id).length,1);assert.equal(doctorSnapshot(admin.shared,account).canReview,false);
 const publicAccount=auth.publicAccount(account);assert.equal(publicAccount.hasPassword,false);assert.equal(publicAccount.passwordHash,undefined);
 const count=auth.accounts.length;admin.snapshot(manager);assert.throws(()=>admin.command(manager,{action:'provision-doctor-account',id:d.id,version:result.version}),e=>e.status===403);assert.equal(auth.accounts.length,count);assert.equal(admin.shared.state.doctorBindings.filter(b=>b.doctorId===d.id).length,1);
 assert.throws(()=>approve(d),e=>e.status===409);
});

test('first verified SMS activates exactly once; password and WeChat then use the same account across service restart',async t=>{
 const {dir,auth,admin,proof,create,approve}=setup(t),result=approve(create()),account=auth.accounts.find(a=>a.id===result.accountId),d=auth.device('doctor-desktop');
 assert.throws(()=>auth.passwordLogin(d,{phone:account.phone,password:'anything',accepted:true}),e=>e.status===401);assert.throws(()=>auth.login(d,account,'scan'),e=>e.status===403);assert.equal(account.activationStatus,'pending');
 const session=auth.smsLogin(d,{proof:await proof(d,account.phone),accepted:true});assert.equal(session.user.id,account.id);assert.equal(account.activationStatus,'active');assert(account.activatedAt);const at=account.activatedAt;
 auth.smsLogin(d,{proof:await proof(d,account.phone),accepted:true});assert.equal(account.activatedAt,at);assert.equal(auth.audit.filter(e=>e.type==='doctor-account-activated'&&e.accountId===account.id).length,1);
 auth.setAccountPassword(d,{proof:await proof(d,account.phone,'set-password'),password:'DoctorPassword2026'});assert.equal(auth.passwordLogin(d,{phone:account.phone,password:'DoctorPassword2026',accepted:true}).user.id,account.id);
 const mobile=auth.device('doctor-wechat-device'),q=auth.createScan(d,{accepted:true,bindCurrent:true}),token=q.url.split('/').at(-1);auth.demoInspect(mobile,{id:q.id,token});auth.demoConfirm(mobile,{id:q.id,token});const ticket=auth.demoConsume(d,q.id).ticket;auth.demoBind(d,{ticket,proof:await proof(d,account.phone,'bind')});auth.logout(d);
 const next=auth.device('doctor-next-wechat'),q2=auth.createScan(next,{accepted:true}),token2=q2.url.split('/').at(-1);auth.demoInspect(mobile,{id:q2.id,token:token2});auth.demoConfirm(mobile,{id:q2.id,token:token2});assert.equal(auth.demoConsume(next,q2.id).user.id,account.id);
 const restoredAuth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true}),restored=new AdminService({directory:join(dir,'admin'),authService:restoredAuth,leaderExamples:true});t.after(()=>restored.shared.imaging.close());const row=restored.snapshot(restoredAuth.accounts.find(a=>a.id==='super-admin')).doctors.find(d=>d.id===account.doctorRecordId);assert.equal(row.accountStatus,'已激活');assert.equal(row.activatedAt,at);assert.equal(restoredAuth.accounts.filter(a=>a.phone===account.phone).length,1);
});

test('invalid, stopped or mismatched medical identity cannot activate and wrong/replayed phone proofs do not grant a session',async t=>{
 const {auth,admin,manager,proof,create,approve}=setup(t),result=approve(create()),account=auth.accounts.find(a=>a.id===result.accountId),d=auth.device('activation-negative');
 assert.throws(()=>auth.smsLogin(d,{proof:'forged',accepted:true}),e=>e.status===401);const p=await proof(d,account.phone);admin.command(manager,{action:'doctor-status',id:result.id,version:result.version,reason:'核对资质期间暂停'});assert.throws(()=>auth.smsLogin(d,{proof:p,accepted:true}),e=>e.status===403);assert.equal(account.activationStatus,'pending');assert.equal(auth.session(d).user,null);assert.throws(()=>auth.smsLogin(d,{proof:p,accepted:true}),e=>e.status===401);
});

test('same-phone internal identity conflicts preserve qualification, accounts and all previous credentials',t=>{
 const {auth,admin,create,approve}=setup(t),d=create();auth.accounts.push({id:'unrelated-staff',name:'原销售',phone:d.phone,role:'sales',status:'approved',permissions:['sales:landing']});auth.persist();const accounts=structuredClone(auth.accounts),directory=structuredClone(admin.institutions.state);
 assert.throws(()=>approve(d),e=>e.status===409);assert.deepEqual(auth.accounts,accounts);assert.deepEqual(admin.institutions.state,directory);assert.equal(admin.institutions.state.doctors.find(x=>x.id===d.id).status,'待审核');
});

test('existing doctor requires explicit account/version confirmation, then preserves its ID, password, WeChat and activated state',t=>{
 const {auth,admin,create,approve}=setup(t),d=create(),account={id:'existing-doctor',name:'现有医生账号',phone:d.phone,role:'doctor',requestedRole:'doctor',status:'approved',permissions:[],demoWechatId:'existing-wechat',activationStatus:'active',activatedAt:'2026-11-20T01:00:00.000Z'};auth.setPassword(account,'ExistingDoctor2026');auth.accounts.push(account);auth.persist();const before=structuredClone(account);
 assert.throws(()=>approve(d),e=>e.status===409);assert.throws(()=>approve(d,{existingAccountId:account.id,accountVersion:0}),e=>e.status===409);
 const result=approve(d,{existingAccountId:account.id,accountVersion:1});assert.equal(result.accountId,account.id);assert.equal(result.accountStatus,'已激活');assert.equal(account.passwordHash,before.passwordHash);assert.equal(account.salt,before.salt);assert.equal(account.demoWechatId,before.demoWechatId);assert.equal(account.activatedAt,before.activatedAt);assert.equal(auth.accounts.filter(a=>a.phone===d.phone).length,1);
});

test('provision failure rolls back qualification, binding, account, admin person and success audit',t=>{
 const {auth,admin,create,approve}=setup(t),d=create(),before={accounts:structuredClone(auth.accounts),directory:structuredClone(admin.institutions.state),business:structuredClone(admin.shared.state),people:structuredClone(admin.state.people),audit:structuredClone(auth.audit)};
 const persist=auth.persist.bind(auth);let first=true;auth.persist=()=>{if(first){first=false;throw Error('injected storage failure')}return persist()};assert.throws(()=>approve(d),/injected/);assert.deepEqual(auth.accounts,before.accounts);assert.deepEqual(admin.institutions.state,before.directory);assert.deepEqual(admin.shared.state,before.business);assert.deepEqual(admin.state.people,before.people);assert.deepEqual(auth.audit,before.audit);
});

test('historical approved records automatically prepare one pending account and never require a manual command',async t=>{
 const {dir,auth,admin,manager,proof,create}=setup(t),d=create();const approved=admin.institutions.command(manager,{action:'doctor-review',id:d.id,version:d.version,result:'approved',basis:'历史已核验材料'}),before=structuredClone(admin.institutions.state),count=auth.accounts.length;
 const row=admin.snapshot(manager).doctors.find(x=>x.id===d.id);assert.equal(row.accountStatus,'待激活');assert.equal(row.activatedAt,null);assert.equal(auth.accounts.length,count+1);assert.deepEqual(admin.institutions.state,before);const account=auth.accounts.find(a=>a.id===row.accountId);assert.equal(account.passwordHash,null);assert.deepEqual(account.permissions,[]);
 const auditCount=auth.audit.length;admin.snapshot(manager);assert.equal(auth.accounts.length,count+1);assert.equal(auth.audit.length,auditCount);assert.throws(()=>admin.command(manager,{action:'provision-doctor-account',id:d.id,version:approved.version}),e=>e.status===403);
 const desktop=auth.device('historical-doctor-login');assert.equal(auth.smsLogin(desktop,{proof:await proof(desktop,d.phone),accepted:true}).user.id,account.id);assert.equal(account.activationStatus,'active');
 const restartedAuth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true}),restarted=new AdminService({directory:join(dir,'admin'),authService:restartedAuth,leaderExamples:true});t.after(()=>restarted.shared.imaging.close());assert.equal(restartedAuth.accounts.filter(a=>a.phone===d.phone).length,1);assert.equal(restarted.snapshot(restartedAuth.accounts.find(a=>a.id===manager.id)).doctors.find(r=>r.id===d.id).accountStatus,'已激活');
});

test('SMS discovers an approved historical doctor without an administrator opening the list first',async t=>{
 const {auth,admin,manager,proof,create}=setup(t),d=create();admin.institutions.command(manager,{action:'doctor-review',id:d.id,version:d.version,result:'approved',basis:'已核对材料'});assert(!auth.accounts.some(a=>a.phone===d.phone));const device=auth.device('sms-first');const result=auth.smsLogin(device,{proof:await proof(device,d.phone),accepted:true});assert.equal(result.user.role,'doctor');assert.equal(result.registrationRequired,undefined);assert.equal(auth.accounts.find(a=>a.phone===d.phone).activationStatus,'active');
});

test('automatic preparation preserves conflicting history and the existing staff SMS login',async t=>{
 const {auth,admin,manager,proof,create}=setup(t),d=create();admin.institutions.command(manager,{action:'doctor-review',id:d.id,version:d.version,result:'approved',basis:'已核对'});auth.accounts.push({id:'existing-staff-history',phone:d.phone,name:'原销售',role:'sales',status:'approved',permissions:['sales:landing']});auth.persist();const before=structuredClone(auth.accounts),directory=structuredClone(admin.institutions.state);const row=admin.snapshot(manager).doctors.find(x=>x.id===d.id);assert.equal(row.accountStatus,'未开通');assert.match(admin.doctorAccountIssues.get(d.id),/其他岗位/);assert.deepEqual(auth.accounts,before);assert.deepEqual(admin.institutions.state,directory);const device=auth.device('original-staff-sms');assert.equal(auth.smsLogin(device,{proof:await proof(device,d.phone),accepted:true}).user.id,'existing-staff-history');assert.deepEqual(auth.accounts,before);assert.equal(admin.snapshot(manager).doctors.find(v=>v.id===d.id).accountStatus,'未开通');
});

test('automatic history linking preserves existing credentials, activation time and the original account ID',t=>{
 const {auth,admin,manager,create}=setup(t),d=create(),existing={id:'known-history-account',doctorRecordId:d.id,hospitalId:d.hospitalId,phone:d.phone,name:d.name,role:'doctor',requestedRole:'doctor',status:'approved',permissions:[],activationStatus:'active',activatedAt:'2026-11-20T01:00:00.000Z',demoWechatId:'original-wechat'};auth.setPassword(existing,'OriginalPassword2026');auth.accounts.push(existing);auth.persist();const before=structuredClone(existing);admin.institutions.command(manager,{action:'doctor-review',id:d.id,version:d.version,result:'approved',basis:'原审核已通过'});const row=admin.snapshot(manager).doctors.find(v=>v.id===d.id);assert.equal(row.accountId,existing.id);assert.equal(row.accountStatus,'已激活');assert.deepEqual(existing,before);assert.equal(auth.accounts.filter(a=>a.phone===d.phone).length,1);
});

test('duplicate doctor phones never generate competing login accounts or fabricated activation facts',t=>{
 const {auth,admin,manager,create}=setup(t),d=create();admin.institutions.command(manager,{action:'doctor-review',id:d.id,version:d.version,result:'approved',basis:'已核对'});admin.institutions.transaction(()=>admin.institutions.state.doctors.push({...d,id:'history-duplicate-phone',status:'审核通过'}));const before=structuredClone(admin.institutions.state);const rows=admin.snapshot(manager).doctors.filter(v=>[d.id,'history-duplicate-phone'].includes(v.id));assert(rows.every(r=>r.accountStatus==='未开通'&&r.activatedAt===null));assert(!auth.accounts.some(a=>a.phone===d.phone));assert.deepEqual(admin.institutions.state,before);
});

test('automatic preparation rolls back partial writes and can retry without another approval',t=>{
 const {auth,admin,manager,create}=setup(t),d=create();admin.institutions.command(manager,{action:'doctor-review',id:d.id,version:d.version,result:'approved',basis:'原审核已通过'});const before={accounts:structuredClone(auth.accounts),business:structuredClone(admin.shared.state),audit:structuredClone(auth.audit),directory:structuredClone(admin.institutions.state)};const persist=auth.persist.bind(auth);let first=true;auth.persist=()=>{if(first){first=false;throw Error('storage unavailable')}return persist()};const row=admin.snapshot(manager).doctors.find(v=>v.id===d.id);assert.equal(row.accountStatus,'未开通');assert.deepEqual(auth.accounts,before.accounts);assert.deepEqual(admin.shared.state,before.business);assert.deepEqual(auth.audit,before.audit);assert.deepEqual(admin.institutions.state,before.directory);assert.equal(admin.snapshot(manager).doctors.find(v=>v.id===d.id).accountStatus,'待激活');
});


test('ambiguous login accounts remain blocked even when one is a staff identity',async t=>{
 const {auth,admin,proof,create,manager}=setup(t),d=create();admin.institutions.command(manager,{action:'doctor-review',id:d.id,version:d.version,result:'approved',basis:'原记录'});auth.accounts.push(...['first-staff','second-staff'].map(id=>({id,phone:d.phone,name:id,role:'sales',status:'approved',permissions:['sales:landing']})));auth.persist();const before=structuredClone(auth.accounts),device=auth.device('ambiguous-sms'),verified=await proof(device,d.phone);assert.throws(()=>auth.smsLogin(device,{proof:verified,accepted:true}),e=>e.status===409);assert.equal(auth.session(device).user,null);assert.deepEqual(auth.accounts,before);assert(!admin.shared.state.doctorBindings.some(b=>b.doctorId===d.id));
});

test('legacy demo phone repair fills required phones and preserves qualification and existing credentials',async t=>{
 const {auth,admin,manager,proof}=setup(t),ids=['ADM-D01','ADM-D02','ADM-D03'];admin.state.doctors.filter(d=>ids.includes(d.id)).forEach(d=>{d.phone='199****1001';d.status='审核通过'});admin.persist();
 const first=admin.institutions.state.doctors.find(d=>d.status==='审核通过'&&/^1[3-9]\d{9}$/.test(d.phone));admin.institutions.transaction(()=>admin.institutions.state.doctors.push({...structuredClone(first),id:'D-QA-DIRECTORY-20261124'}));const accounts=structuredClone(auth.accounts),statuses=new Map(admin.state.doctors.map(d=>[d.id,d.status]));
 const state=admin.snapshot(manager),rows=state.doctors,phones=rows.map(d=>d.phone);assert(rows.every(d=>/^1[3-9]\d{9}$/.test(d.phone)),JSON.stringify(rows.filter(d=>!/^1[3-9]\d{9}$/.test(d.phone)).map(d=>({id:d.id,phone:d.phone}))));assert.equal(new Set(phones).size,phones.length);assert(rows.every(d=>['已激活','待激活','未开通'].includes(d.accountStatus)));assert(rows.filter(d=>d.status==='审核通过').every(d=>d.accountStatus==='待激活'||d.accountStatus==='已激活'));
 for(const a of accounts)assert.deepEqual(auth.accounts.find(n=>n.id===a.id),a);for(const [id,status]of statuses)assert.equal(admin.state.doctors.find(d=>d.id===id).status,status);
 const count=auth.accounts.length,events=admin.institutions.state.events.length;admin.snapshot(manager);assert.equal(auth.accounts.length,count);assert.equal(admin.institutions.state.events.length,events);const legacy=admin.snapshot(manager).doctors.find(d=>d.id==='ADM-D01'),device=auth.device('legacy-phone-login');assert.equal(auth.smsLogin(device,{proof:await proof(device,legacy.phone),accepted:true}).user.id,legacy.accountId);assert.equal(admin.snapshot(manager).doctors.find(d=>d.id===legacy.id).accountStatus,'已激活');
});

test('account display uses only three states without re-enabling a disabled doctor',t=>{
 const {auth,admin,manager,create,approve}=setup(t),approved=approve(create()),account=auth.accounts.find(a=>a.id===approved.accountId);account.status='disabled';auth.persist();const row=admin.snapshot(manager).doctors.find(d=>d.id===approved.id);assert.equal(row.accountStatus,'未开通');assert.equal(account.status,'disabled');assert.equal(row.accountIssue,undefined);
});
