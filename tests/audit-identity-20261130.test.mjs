import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {authAuditActorId} from '../server/auth/auditIdentity.mjs';
function setup(t){
 const directory=mkdtempSync(join(tmpdir(),'cv-audit-actor-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const auth=new AuthService({directory:join(directory,'auth'),mode:'local',demoMode:true});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});
 const admin=new AdminService({directory:join(directory,'admin'),authService:auth});
 return {auth,admin,actor:auth.accounts.find(a=>a.id==='super-admin')};
}
test('authentication audit keeps the actual executor name after account removal without recreating login access',t=>{
 const {auth,admin,actor}=setup(t),account={id:'archived-auth-actor',name:'郭承安',role:'sales',organizationId:'demo-clinivol'};
 auth.accounts.push(account);auth.record('login',account.id);const event=structuredClone(auth.audit.at(-1));
 assert.equal(event.actorNameSnapshot,account.name);
 auth.accounts=auth.accounts.filter(a=>a.id!==account.id);auth.persist();
 const snapshot=admin.snapshot(actor),logged=snapshot.events.find(e=>e.id==='auth-'+event.id);
 assert.equal(logged.actorId,account.id);assert.equal(logged.actor,'郭承安');assert.equal(snapshot.auditActors.find(a=>a.id===account.id).name,'郭承安');
 assert(!auth.accounts.some(a=>a.id===account.id));assert.deepEqual(auth.audit.at(-1),event);
});
test('unresolved historical actors stay in global audit without creating placeholder people or changing raw records',t=>{
 const {auth,admin,actor}=setup(t);
 const old={id:'missing-identity-event',type:'login',accountId:'removed-without-snapshot',at:Date.parse('2026-11-12T10:00:00Z')};auth.audit.push(old);
 const snapshot=admin.snapshot(actor),event=snapshot.events.find(e=>e.id==='auth-'+old.id);
 assert.equal(event.actorId,old.accountId);assert.equal(event.actor,'身份未记录');assert.equal(event.actorIdentityMissing,true);
 assert(!snapshot.auditActors.some(a=>a.id===old.accountId));assert(snapshot.auditActors.every(a=>a.name&&!['-','—','–','系统','身份未记录'].includes(a.name)));
 assert.deepEqual(auth.audit.at(-1),old);
});
test('review and system events never misidentify the applicant as the executor',t=>{
 const {auth,admin,actor}=setup(t),applicant=auth.accounts.find(a=>a.id==='review-account-1');
 auth.record('registration-reviewed',applicant.id,{reviewerId:actor.id,result:'approved'});const reviewed=auth.audit.at(-1);
 assert.equal(reviewed.actorNameSnapshot,actor.name);assert.equal(authAuditActorId(reviewed),actor.id);
 const snapshot=admin.snapshot(actor),event=snapshot.events.find(e=>e.id==='auth-'+reviewed.id);
 assert.equal(event.actorId,actor.id);assert.notEqual(event.actorId,applicant.id);
 const old={id:'old-test-review',type:'test-registration-review',accountId:applicant.id,at:Date.now()};auth.audit.push(old);
 const projected=admin.snapshot(actor).events.find(e=>e.id==='auth-'+old.id);assert.equal(projected.actor,'系统');assert.equal(projected.actorId,'');
});
