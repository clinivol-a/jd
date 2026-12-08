import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {AuthService} from '../server/auth/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {memberRoleLabel,managementPermissionIds} from '../src/admin/memberPolicy.mjs';

test('an internal member can wait without a professional position or any management capability, with real audit and stale-write protection',t=>{
 const root=mkdtempSync(join(tmpdir(),'cv-role-r4-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const auth=new AuthService({directory:join(root,'auth'),mode:'local',demoMode:true});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});
 const admin=new AdminService({directory:join(root,'admin'),authService:auth}),actor=auth.accounts.find(a=>a.id==='super-admin');
 const member=auth.accounts.find(a=>a.id==='DEMO-R3-engineer'),before=structuredClone(member);
 const s=admin.snapshot(actor),p=s.people.find(p=>p.id===member.id);
 const command={action:'member-access-save',confirmAuthorization:true,authorizationReason:'明确确认的隔离测试授权调整',id:p.id,version:p.version,accountVersion:p.accountVersion,positionId:'none',uiRole:'employee',accessRoles:[],managementPermissions:[],regions:[],regionConfigurationVersion:s.regionConfiguration.version};
 assert.equal(admin.command(actor,command).ok,true);
 assert.equal(member.positionId,null);assert.equal(member.role,'member');assert.deepEqual(member.permissions,[]);assert.deepEqual(member.accessRoles,[]);
 assert.equal(member.phone,before.phone);assert.equal(member.passwordHash,before.passwordHash);
 assert(admin.state.events.some(e=>e.objectId===member.id&&e.actorId===actor.id&&e.before&&e.after));
 assert.throws(()=>admin.command(actor,command),e=>e.status===409);
 const current=admin.snapshot(actor),row=current.people.find(p=>p.id===member.id);
 assert.throws(()=>admin.command(actor,{...command,version:row.version,accountVersion:row.accountVersion,managementPermissions:managementPermissionIds}),e=>e.status===403);
 assert.deepEqual(member.permissions,[]);
 assert.equal(memberRoleLabel({positionId:'sales',salesTeam:{role:'seller'},accessRoles:['leader']}),'普通销售');
});
