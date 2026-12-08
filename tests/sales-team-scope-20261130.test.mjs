import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {managementPermissions} from '../server/admin/seed.mjs';
import {salesTeamSnapshot} from '../server/admin/salesTeam.mjs';
const actor={id:'super-admin',name:'周景明',role:'super_admin',status:'approved',permissions:managementPermissions,organizationId:'demo-clinivol'};
function setup(t){
 const root=mkdtempSync(join(tmpdir(),'cv-managed-sales-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const auth=new AuthService({directory:join(root,'auth'),mode:'local',demoMode:true});auth.seedLocal();
 const admin=new AdminService({directory:join(root,'admin'),authService:auth});
 const manager=auth.accounts.find(a=>a.id==='DEMO-R3-sales-manager'),seller=auth.accounts.find(a=>a.id==='DEMO-R3-sales-east');
 const command=(grant)=>{const s=admin.snapshot(actor),p=s.people.find(p=>p.id===manager.id);return {action:'member-access-save',id:p.id,version:p.version,accountVersion:p.accountVersion,positionId:'sales',uiRole:'manager',accessRoles:[],managementPermissions:[],regions:[],regionConfigurationVersion:s.regionConfiguration.version,salesTeam:{role:'manager',memberIds:[seller.id],permissions:['orders','doctors','regional'],...grant}}};
 return {auth,admin,manager,seller,command};
}
test('manager saves managed sales without a hospital field; current responsibility changes update reads without reauthorization',t=>{
 const {auth,admin,manager,seller,command}=setup(t),hospitals=structuredClone(admin.institutions.state.hospitals);
 admin.institutions.transaction(()=>{admin.institutions.state.salesScopes[seller.id]=['H-A','H-B']});
 assert.equal(admin.command(actor,command()).ok,true);assert.deepEqual(manager.salesTeam.hospitalIds,['H-A','H-B']);
 assert(salesTeamSnapshot(admin,manager).orders.some(o=>o.id==='DEMO-R3-BUSINESS-east'));
 // Hospital IDs sent by a client cannot select an unrelated hospital or narrow the derived scope.
 admin.command(actor,command({hospitalIds:['forged-hospital']}));assert.deepEqual(manager.salesTeam.hospitalIds,['H-A','H-B']);
 const persisted=structuredClone(manager.salesTeam);
 admin.institutions.transaction(()=>{admin.institutions.state.salesScopes[seller.id]=['H-B']});
 assert(!salesTeamSnapshot(admin,manager).orders.some(o=>o.id==='DEMO-R3-BUSINESS-east'));
 assert.deepEqual(admin.snapshot(actor).people.find(p=>p.id===manager.id).salesTeam.hospitalIds,['H-B']);
 assert.deepEqual(manager.salesTeam,persisted);
 const south=auth.accounts.find(a=>a.id==='DEMO-R3-sales-south');assert(!salesTeamSnapshot(admin,manager).orders.some(o=>o.sales===south.name));
 seller.status='disabled';assert.equal(salesTeamSnapshot(admin,manager).orders.length,0);assert.equal(salesTeamSnapshot(admin,manager).doctors.length,0);
 assert.deepEqual(admin.institutions.state.hospitals,hospitals);
 assert.deepEqual(manager.permissions,['sales:landing']);assert.deepEqual(manager.accessRoles,[]);
 assert.throws(()=>admin.snapshot(manager),e=>e.status===403);
});
test('managed sales may have no hospitals yet; empty scope stays empty and does not grant regional dispatch',t=>{
 const {admin,manager,seller,command}=setup(t);
 admin.institutions.transaction(()=>{admin.institutions.state.salesScopes[seller.id]=[]});
 assert.equal(admin.command(actor,command()).ok,true);assert.deepEqual(manager.salesTeam.hospitalIds,[]);
 const team=salesTeamSnapshot(admin,manager);assert.deepEqual(team.orders,[]);assert.deepEqual(team.doctors,[]);assert.deepEqual(team.summary,[]);
 assert.throws(()=>admin.command(actor,command({memberIds:[manager.id]})),/其他已启用/);
 assert.throws(()=>admin.command(actor,command({memberIds:[]})),/至少选择一名/);
 assert.throws(()=>admin.command(manager,{action:'assign-task',id:'any',version:1}),e=>e.status===403);
});
