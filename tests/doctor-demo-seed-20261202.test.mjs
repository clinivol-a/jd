import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {prepareDoctorDemo} from '../server/doctor/demo.mjs';
import {doctorSnapshot} from '../server/doctor/service.mjs';

test('explicit doctor preparation preserves existing records and passwords, links six real scenarios and is idempotent',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'cv-doctor-seed-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const auth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true,testConsole:true});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});
 const admin=new AdminService({directory:join(dir,'admin'),authService:auth,leaderExamples:true});t.after(()=>admin.shared.imaging.close());
 const before=structuredClone(admin.shared.state),accounts=structuredClone(auth.accounts),modelPath=join(dir,'actual-model.stl');
 writeFileSync(modelPath,'solid example\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid example\n');
 const prepared=await prepareDoctorDemo(admin,{modelPath});assert.equal(prepared.phone,'13800000005');
 for(const key of ['orders','projects','tasks','events','artifacts'])for(const row of before[key])assert.deepEqual(admin.shared.state[key].find(r=>r.id===row.id),row);
 for(const old of accounts)assert.deepEqual(auth.accounts.find(a=>a.id===old.id),old);
 const doctor=auth.accounts.find(a=>a.id===prepared.accountId),view=doctorSnapshot(admin.shared,doctor);
 assert.equal(view.cases.length,6);assert.equal(view.artifacts.filter(a=>a.canReview).length,3);assert.equal(view.events.filter(e=>e.actorId===doctor.id&&['review-pass','review-return'].includes(e.type)).length,5);
 assert.equal(view.cases.filter(o=>o.patientName==='陈思远').length,2);assert(new Set(view.cases.map(o=>o.hospitalId)).size>1);
 const revisions=admin.shared.state.artifacts.filter(a=>a.orderId==='DOCTOR-DEMO-ORDER-04');assert.equal(revisions.length,2);assert.equal(revisions[0].version,'V01');assert.equal(revisions[1].version,'V02');assert.notEqual(revisions[0].fileHash,revisions[1].fileHash);
 const state=structuredClone(admin.shared.state),afterAccounts=structuredClone(auth.accounts);assert.equal((await prepareDoctorDemo(admin,{modelPath})).alreadyPrepared,true);assert.deepEqual(admin.shared.state,state);assert.deepEqual(auth.accounts,afterAccounts);
 const restored=new AdminService({directory:join(dir,'admin'),authService:auth,leaderExamples:true});t.after(()=>restored.shared.imaging.close());assert.equal(doctorSnapshot(restored.shared,doctor).cases.length,6);assert.equal((await prepareDoctorDemo(restored,{modelPath})).alreadyPrepared,true);
});
