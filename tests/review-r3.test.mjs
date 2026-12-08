import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {managementPermissions} from '../server/admin/seed.mjs';
import {salesTeamSnapshot} from '../server/admin/salesTeam.mjs';
import {memberDisplayRole,memberRoleOptions} from '../src/admin/memberPolicy.mjs';
import {demoSource} from '../server/admin/demoCatalog.mjs';
const actor={id:'super-admin',name:'周景明',role:'super_admin',status:'approved',permissions:managementPermissions,organizationId:'demo-clinivol'};
function setup(t){
 const root=mkdtempSync(join(tmpdir(),'clinivol-r3-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const now=()=>Date.parse('2026-11-30T10:00:00+08:00');
 const auth=new AuthService({directory:join(root,'auth'),mode:'local',demoMode:true,now,riskEnforced:false});auth.seedLocal();
 const admin=new AdminService({directory:join(root,'admin'),authService:auth,now});
 return {root,auth,admin,now};
}
function saveInput(admin,auth,id){
 const p=admin.state.people.find(p=>p.id===id),a=auth.accounts.find(a=>a.id===id);
 return {action:'member-access-save',confirmAuthorization:true,authorizationReason:'明确确认的隔离测试授权调整',id,version:p.version,accountVersion:a.authorizationVersion||1,positionId:a.positionId,accessRoles:a.accessRoles,regions:p.regions,regionConfigurationVersion:admin.state.regionConfigurationVersion||1,managementPermissions:p.permissions.filter(id=>managementPermissions.includes(id)),salesTeam:a.salesTeam};
}
test('additive company/member/audit catalog persists all states and survives edits and restarts',t=>{
 const {auth,admin,root,now}=setup(t);
 const orgs=auth.organizations().items;
 assert(orgs.length>=7);assert(orgs.every(o=>o.kind==='内部组织'&&o.status==='已启用'));
 const companies=auth.organizationDirectory.all().items.filter(o=>o.kind==='内部组织');
 assert(companies.length>=8);assert(companies.some(o=>o.status==='已停用'));
 const company=companies.find(o=>o.id==='DEMO-R3-ORG-east');
 admin.command(actor,{action:'organization-save',id:company.id,version:company.version,name:'用户维护的公司'});
 const member=admin.state.people.find(p=>p.id==='DEMO-R3-sales-east');member.name='用户维护的成员';admin.persist();
 const count=admin.state.events.length,accountCount=auth.accounts.length;
 const again=new AdminService({directory:join(root,'admin'),authService:auth,now});
 assert.equal(again.state.events.length,count);assert.equal(auth.accounts.length,accountCount);
 assert.equal(auth.organizationDirectory.find(company.id).name,'用户维护的公司');
 assert.equal(again.state.people.find(p=>p.id===member.id).name,'用户维护的成员');
 const snapshot=again.snapshot(actor);
 assert(['已启用','已停用','已离职'].every(status=>snapshot.people.some(p=>p.status===status&&p.source===demoSource)));
 assert.equal(snapshot.auditActors.find(a=>a.id==='super-admin').name,actor.name);
 const audit=snapshot.events.filter(e=>e.source===demoSource);
 assert(audit.length>=80);
 for(const id of ['super-admin','ADM-L01','DEMO-R3-sales-east','DEMO-R3-sales-manager','DEMO-R3-engineer','DEMO-R3-archived']){
  const events=audit.filter(e=>e.actorId===id);assert(events.length>=5,id);
  assert(new Set(events.map(e=>e.at.slice(0,10))).size>=3);
  assert(events.every(e=>Number.isFinite(Date.parse(e.at))));
 }
 assert(snapshot.auditActors.some(p=>p.id==='DEMO-R3-archived'));
 assert(snapshot.approvals.every(a=>a.type!=='账号开通'||a.source==='local-auth'));
 assert(again.state.approvals.some(a=>a.id==='ADM-Q02'));
 assert.throws(()=>again.command(actor,{action:'review-account',id:'ADM-Q02',version:1,result:'approved',basis:'不允许处理旧副本'}),/归档/);
});
test('role options follow career, sales managers retain independent server grants and compound duties',t=>{
 const {auth,admin}=setup(t);
 assert.deepEqual(memberRoleOptions('sales').map(r=>r.value),['seller','manager','director']);
 assert.deepEqual(memberRoleOptions('doctor').map(r=>r.label),[]);
 assert(!memberRoleOptions('designer',{internal:true}).some(r=>r.value==='administrator'));
 const a=auth.accounts.find(a=>a.id==='DEMO-R3-sales-manager');
 assert.equal(memberDisplayRole(a),'manager');
 assert.deepEqual(a.accessRoles,[]);assert.deepEqual(a.permissions,['sales:landing']);
 assert(salesTeamSnapshot(admin,a).permissions.includes('orders'));
 assert(salesTeamSnapshot(admin,a).orders.length>=2);
 assert(salesTeamSnapshot(admin,a).doctors.length>=2);
 let input=saveInput(admin,auth,a.id);
 admin.command(actor,{...input,accessRoles:['leader'],regions:['3401'],managementPermissions:['orders:read','orders:review','tasks:assign'],uiRole:'manager'});
 input=saveInput(admin,auth,a.id);
 admin.command(actor,{...input,uiRole:'director',salesTeam:{...a.salesTeam,role:'director'}});
 assert.deepEqual(a.accessRoles,['leader']);
 assert(a.permissions.includes('orders:review'));assert(a.permissions.includes('sales:landing'));
 assert.equal(a.salesTeam.role,'director');
 const before=structuredClone(a);
 assert.throws(()=>admin.command(actor,{...saveInput(admin,auth,a.id),uiRole:'administrator'}),/岗位不兼容/);
 assert.deepEqual(a,before);
 assert.throws(()=>admin.command(actor,{...saveInput(admin,auth,a.id),positionId:'doctor',uiRole:'employee'}),/医生不能/);
});
test('temporary disabling is reversible, archived identity cannot bypass rehire',t=>{
 const {auth,admin,root}=setup(t);
 const a=auth.accounts.find(a=>a.id==='DEMO-R3-disabled'),p=admin.state.people.find(p=>p.id===a.id);
 const input={action:'person-status',id:a.id,version:p.version,accountVersion:a.authorizationVersion,reason:'复核账号使用资格'};
 const creds=JSON.parse(readFileSync(join(root,'auth/review-r3-credentials.json')))[a.id];
 const device=auth.device('disabled-demo');auth.passwordLogin(device,{phone:creds.phone,password:creds.password,accepted:true});
 assert.equal(auth.live(device),null);
 admin.command(actor,input);assert.equal(a.status,'approved');
 auth.passwordLogin(device,{phone:creds.phone,password:creds.password,accepted:true});assert.equal(auth.live(device).id,a.id);
 assert(a.permissions.includes('sales:landing'));assert(Array.isArray(admin.shared.salesSnapshot(a).orders));
 admin.command(actor,{...input,version:p.version,accountVersion:a.authorizationVersion});assert.equal(auth.live(device),null);
 const archived=auth.accounts.find(a=>a.id==='DEMO-R3-archived'),row=admin.state.people.find(p=>p.id===archived.id);
 assert.throws(()=>admin.command(actor,{...input,id:row.id,version:row.version,accountVersion:archived.authorizationVersion}),/重新入职/);
});
test('return opinion updates only untouched isolated account and preserves reviewer time',t=>{
 const {auth,admin,root,now}=setup(t);
 const a=auth.accounts.find(a=>a.id==='review-account-3');
 assert.equal(a.reviewNote,'所选岗位不符');
 const before=structuredClone(a);
 a.reviewNote='用户真实填写的意见';a.reviewVersion++;
 auth.persist();
 new AdminService({directory:join(root,'admin'),authService:auth,now});
 assert.equal(a.reviewNote,'用户真实填写的意见');
 assert.equal(a.reviewedAt,before.reviewedAt);assert.equal(a.reviewedBy,before.reviewedBy);
});
test('existing composite management grants survive a sales-role save and cannot be newly fabricated',t=>{
 const {auth,admin}=setup(t);
 const a=auth.accounts.find(a=>a.id==='DEMO-R3-sales-manager'),p=admin.state.people.find(p=>p.id===a.id);
 for(const row of [a,p]){
  row.accessRoles=['leader','administrator'];
  row.permissions=['sales:landing',...managementPermissions];
 }
 p.regions=['3401'];
 admin.command(actor,{...saveInput(admin,auth,a.id),uiRole:'manager',preserveComposite:true,confirmRoleNormalization:true});
 assert.deepEqual(a.accessRoles,['leader','administrator']);
 assert(a.permissions.includes('people:manage'));assert(a.permissions.includes('sales:landing'));
 const other=auth.accounts.find(a=>a.id==='DEMO-R3-sales-east');
 assert.throws(()=>admin.command(actor,{...saveInput(admin,auth,other.id),uiRole:'seller',accessRoles:['leader','administrator'],managementPermissions,regions:['3401'],preserveComposite:true}),/有效角色/);
 assert.deepEqual(other.accessRoles,[]);
});
test('supplemental demo data stays disabled outside explicit local demo mode',t=>{
 const root=mkdtempSync(join(tmpdir(),'clinivol-no-demo-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const auth=new AuthService({directory:join(root,'auth'),mode:'local',demoMode:false});auth.seedLocal();
 const service=new AdminService({directory:join(root,'admin'),authService:auth});
 assert(!auth.accounts.some(a=>a.source===demoSource));
 assert(!auth.organizationDirectory.all().items.some(o=>o.source===demoSource));
 assert(!service.state.events.some(e=>e.source===demoSource));
});
