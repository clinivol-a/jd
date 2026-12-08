import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {managementPermissions} from '../server/admin/seed.mjs';
import {salesTeamSnapshot} from '../server/admin/salesTeam.mjs';
import {coversRegion,regionTree,regionCode,cityRegionCode} from '../src/admin/regions.mjs';
import {doctorApplicationTime} from '../src/admin/reviewRules.mjs';

const administrator={id:'super-admin',name:'周景明',role:'super_admin',status:'approved',permissions:managementPermissions,organizationId:'demo-clinivol'};
function setup(t){
 const root=mkdtempSync(join(tmpdir(),'cv-review-20261130-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const now=()=>Date.parse('2026-11-30T10:00:00+08:00');
 let code;
 const auth=new AuthService({directory:join(root,'auth'),mode:'local',demoMode:true,now,riskEnforced:false,smsProvider:async(_,value)=>{code=value}});
 auth.seedLocal();const admin=new AdminService({directory:join(root,'admin'),authService:auth,now});
 const grant=(id,name,phone)=>{const account={id,name,phone,role:'sales',requestedRole:'sales',status:'approved',organizationId:'demo-clinivol',permissions:['sales:landing']};auth.accounts.push(account);return account};
 return {auth,admin,root,now,grant,code:()=>code};
}

test('company directory filters internal choices, preserves legacy links, and separates hospital registration',t=>{
 const {auth,admin}=setup(t);
 const original=auth.organizationDirectory.find('org-ahmu');
 assert.equal(original.kind,'外部机构');
 assert(auth.organizations().items.every(o=>o.kind==='内部组织'));
 assert(auth.organizations('doctor').items.some(o=>o.hospitalId==='H-A'));
 assert.throws(()=>auth.organizationDirectory.selected(original.id,'sales'),/所属组织/);
 assert.throws(()=>admin.command(administrator,{action:'organization-save',id:original.id,version:original.version,name:'错误归属'}),/仅维护公司/);
 assert.deepEqual(auth.organizationDirectory.find(original.id),original);
 const company=admin.command(administrator,{action:'organization-save',name:'演示子公司'});
 assert.equal(company.kind,'内部组织');
 const updated=admin.command(administrator,{action:'organization-save',id:company.id,version:company.version,name:'演示子公司新名称',status:'已停用'});
 assert.equal(updated.id,company.id);
 assert.equal(updated.updatedAt,'2026-11-30T02:00:00.000Z');
 auth.organizationDirectory.reload();
 const historic=auth.organizationDirectory.state.items.find(o=>o.id===company.id);
 delete historic.updatedAt;
 auth.organizationDirectory.persist();
 assert.equal(auth.organizationDirectory.all().items.find(o=>o.id===company.id).updatedAt,updated.updatedAt);
 assert.equal(auth.organizationDirectory.find('demo-clinivol').updatedAt,undefined);
 assert(!auth.organizations().items.some(o=>o.id===company.id));
 assert.equal(auth.organizationDirectory.find(company.id).name,'演示子公司新名称');
});

test('national coverage and hospital edits keep concrete hospital and department IDs with original leader history',t=>{
 const {admin}=setup(t);
 assert.equal(regionTree.flatMap(r=>r.children).length,34);
 assert.equal(regionCode('合肥市'),'3401');
 assert.equal(cityRegionCode('武汉市'),'');
 assert(coversRegion(['area:华中'],'4201'));
 assert(coversRegion(['CN'],'5101'));
 assert(!coversRegion(['34'],'4201'));
 assert(!coversRegion(['合肥'],'3403'));
 const leader=admin.state.people.find(p=>p.id==='ADM-L01');
 leader.regions=['3401','4201'];admin.persist();
 const h=admin.command(administrator,{action:'hospital-save',name:'区域演示医院',regionCode:'4201',leaderId:leader.id,salesIds:[]});
 assert.equal(h.region,'武汉市');
 const department=admin.command(administrator,{action:'department-save',id:h.id,version:h.version,name:'骨科'});
 const old=admin.institutions.snapshot().hospitals.find(r=>r.id===h.id);
 assert.equal(old.departmentRecords.length,1);
 assert.throws(()=>admin.command(administrator,{action:'hospital-save',id:h.id,version:old.version,name:h.name,regionCode:'4401',leaderId:leader.id,salesIds:[]}),/管理资格/);
 const moved=admin.command(administrator,{action:'hospital-save',id:h.id,version:old.version,name:h.name,regionCode:'3401',leaderId:leader.id,salesIds:[]});
 assert.equal(moved.id,h.id);
 assert.equal(moved.departmentRecords[0].id,old.departmentRecords[0].id);
 assert.equal(moved.leaderId,leader.id);
 assert(department);
});

test('latest doctor formal submission ignores draft creation, review and ordinary updates',()=>{
 const d={id:'d1',createdAt:'2026-11-01T00:00:00Z',updatedAt:'2026-11-30T00:00:00Z'};
 const event=(objectId,title,day)=>({objectId,title,at:`2026-11-${day}T00:00:00Z`});
 assert.equal(doctorApplicationTime(d,[event('d1','医生档案审核通过','28')]),'');
 assert.equal(doctorApplicationTime(d,[event('d1','医生档案已提交审核','22'),event('d1','医生档案已重新提交审核','24'),event('d2','医生档案已重新提交审核','30')]),'2026-11-24T00:00:00Z');
});

test('sales management scope is server-authorized and independent, archive enforces handover and ends access',async t=>{
 const {auth,admin,grant,code}=setup(t);
 const manager=grant('manager-test','演示经理','19900006110'),seller=grant('seller-test','演示销售','19900006111'),stranger=grant('other-test','演示销售','19900006112');
 admin.institutions.transaction(()=>{
  for(const a of [seller,stranger])admin.institutions.state.salesScopes[a.id]=['H-A','H-B'];
 });
 admin.shared.transaction(()=>{
  for(const [id,ownerSalesId,hospitalId,status] of [
   ['included',seller.id,'H-A','已完成'],['second-managed-hospital',seller.id,'H-B','已完成'],['outside-team',stranger.id,'H-A','已完成'],['draft',seller.id,'H-A','草稿'],
  ])admin.shared.state.orders.push({id,businessNo:'CV-'+id,ownerSalesId,hospitalId,status,name:id});
 });
 const configure={action:'member-access-save',id:manager.id,version:1,accountVersion:1,positionId:'sales',accessRoles:[],regions:[],regionConfigurationVersion:1,managementPermissions:[],salesTeam:{role:'manager',memberIds:[seller.id],hospitalIds:['H-A'],permissions:['orders','regional']}};
 configure.regionConfigurationVersion=admin.state.regionConfigurationVersion||1;
 assert.throws(()=>salesTeamSnapshot(admin,manager),e=>e.status===403);
 admin.command(administrator,configure);
 assert.deepEqual(manager.permissions,['sales:landing']);
 assert.deepEqual(manager.accessRoles,[]);
 const team=salesTeamSnapshot(admin,manager);
 assert.deepEqual(team.orders.map(r=>r.id),['included','second-managed-hospital']);
 assert.equal(team.summary[0].orders,1);assert.equal(team.totals,null);
 assert.throws(()=>admin.snapshot(manager),e=>e.status===403);
 assert.throws(()=>admin.command(administrator,{...configure,version:2,accountVersion:2,positionId:'doctor',accessRoles:['leader']}),/医生不能/);

 const director=admin.state.people.find(p=>p.id===manager.id);
 admin.command(administrator,{...configure,version:director.version,accountVersion:manager.authorizationVersion,salesTeam:{...configure.salesTeam,role:'director',permissions:['orders','regional','crossRegion']}});
 assert.equal(salesTeamSnapshot(admin,manager).totals.orders,2);
 const active=auth.device('active-manager-test');auth.login(active,manager);
 assert.equal(auth.live(active).id,manager.id);
 admin.state.tasks.push({id:'pending-assignee',orderId:'old',status:'进行中',assignee:manager.id});
 const employment={action:'member-archive',id:manager.id,version:3,accountVersion:3,reason:'业务交接完成'};
 assert.throws(()=>admin.command(administrator,employment),/1 项未完成/);
 admin.state.tasks.at(-1).status='已完成';
 assert.throws(()=>admin.command(seller,employment),e=>e.status===403);
 admin.command(administrator,employment);
 assert.equal(auth.live(active),null);
 assert.equal(manager.status,'disabled');
 assert.equal(manager.salesTeam,null);
 assert.equal(admin.state.people.find(p=>p.id===manager.id).status,'已离职');
 assert.equal(admin.state.tasks.at(-1).assignee,manager.id);
 assert.throws(()=>salesTeamSnapshot(admin,manager),e=>e.status===403);
 assert.throws(()=>admin.command(administrator,{action:'person-status',id:manager.id,version:4,reason:'不能直接恢复'}),/重新入职/);
 admin.command(administrator,{...employment,action:'member-rehire',version:4,accountVersion:4});
 assert.equal(manager.status,'rejected');
 assert.equal(manager.salesTeam,null);
 assert.equal(admin.state.people.find(p=>p.id===manager.id).status,'已离职');
 const candidate=auth.device('rehire-candidate');auth.login(candidate,manager);
 await auth.sendCode(candidate,{phone:manager.phone,purpose:'register'});
 const verified=auth.verifyCode(candidate,{phone:manager.phone,code:code(),purpose:'register'});
 auth.resubmitRegistration(candidate,{proof:verified.proof,name:manager.name,organizationId:'demo-clinivol',requestedRole:'sales',version:manager.reviewVersion,accepted:true,identityMaterials:true});
 admin.command(administrator,{action:'review-account',id:'AUTH-'+manager.id,version:manager.reviewVersion,result:'approved',basis:'核对重新入职的姓名、手机号、公司和岗位'});
 assert.equal(auth.continueStatus(candidate).user.id,manager.id);
 assert.deepEqual(manager.permissions,['sales:landing']);
 assert.equal(manager.salesTeam,null);
 assert.equal(admin.state.people.find(p=>p.id===manager.id).status,'已启用');
});

test('audit registration decisions use reviewer ID and never submitter ID',t=>{
 const {auth,admin}=setup(t);
 const subject=auth.accounts.find(a=>a.id==='review-account-1');
 admin.command(administrator,{action:'review-account',id:'AUTH-'+subject.id,version:subject.reviewVersion,result:'returned',reason:'请核对所属组织'});
 const events=admin.audit(administrator).filter(e=>e.objectId===subject.id&&e.title==='账号注册审核退回');
 assert.equal(events.length,1);
 assert.equal(events[0].actorId,administrator.id);
 assert.notEqual(events[0].actorId,subject.id);
});
