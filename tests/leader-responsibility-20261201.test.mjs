import {prepareParsedImaging} from './helpers/parsedImaging.mjs';
import {initialAssignment} from './helpers/initialAssignment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {leaderActor,leaderSnapshot,leaderCommand} from '../server/leader/service.mjs';
import {correctLocalOrderResponsibility} from '../server/leader/responsibilityExamples.mjs';
import {eligibleHospitalLeaders,eligibleOrderLeaders} from '../src/admin/institutionRules.mjs';
import {createAuthServer} from '../server/auth/http.mjs';
import {adminHandler} from '../server/admin/http.mjs';
const time=Date.parse('2026-11-30T08:00:00Z'),revision='local-order-responsibility-20261201';
function setup(t){const dir=mkdtempSync(join(tmpdir(),'cv-responsibility-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const auth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true,now:()=>time});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});const s=new AdminService({directory:join(dir,'admin'),authService:auth,now:()=>time,leaderExamples:true});return {dir,s,auth,admin:auth.accounts.find(a=>a.id==='super-admin'),zhao:auth.accounts.find(a=>a.id==='ADM-L01'),xu:auth.accounts.find(a=>a.id==='ADM-L02'),seller:auth.accounts.find(a=>a.id==='DEMO-R3-sales-east')};}
const current=(s,id='LEADER-V38-pending-1')=>s.shared.state.orders.find(o=>o.id===id);
const change=(s,admin,o,leaderId,reason='组长请假，由其他组长协助处理本单。')=>s.command(admin,{action:'reassign',id:o.id,version:o.version,leaderId,reason});
test('cookie HTTP reassignment gives the new leader exact-order reads, attachments and acceptance while revoking the old session',async t=>{
 const {dir,s,auth,admin,zhao,xu}=setup(t),origin='http://127.0.0.1:5278',server=createAuthServer(auth,{origin,adminHandler:adminHandler(auth,s,{origin})});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base=`http://127.0.0.1:${server.address().port}`;
 const leaders=JSON.parse(readFileSync(join(dir,'auth','leader-credentials.json'))),administrator=JSON.parse(readFileSync(join(dir,'auth','admin-credentials.json')));
 async function client(credential){let cookie='';const call=async(path,body)=>{const response=await fetch(base+path,{method:body?'POST':'GET',headers:{cookie,...(body?{Origin:origin,'X-CliniVol-Request':'1','Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];return response;};assert.equal((await call('/api/auth/login/password',{...credential,accepted:true})).status,200);return call;}
 const a=await client(administrator),old=await client(leaders[zhao.id]),next=await client(leaders[xu.id]),o=current(s);
 assert.equal((await a('/api/admin/command',{action:'reassign',id:o.id,version:o.version,leaderId:xu.id,reason:'临时协助本单。'})).status,200);
 const assigned=await next('/api/admin/business/leader').then(r=>r.json()),removed=await old('/api/admin/business/leader').then(r=>r.json());
 assert(assigned.orders.some(r=>r.id===o.id));assert(!assigned.orders.some(r=>r.id==='LEADER-V38-pending-2'));assert(!removed.orders.some(r=>r.id===o.id));
 const file=current(s).materials.find(f=>f.name==='CT影像.dcm'),path=`/api/admin/order-attachment?orderId=${o.id}&fileId=${encodeURIComponent(file.id)}`;
 assert.equal((await next(path)).status,200);assert.equal((await old(path)).status,403);
 prepareParsedImaging(s,o.id);
 assert.equal((await next('/api/admin/business/leader-command',{action:'review-order',id:o.id,version:current(s).version,result:'approved',confirmedDeliveryDate:'2026-12-18'})).status,200);
 assert.equal(current(s).leaderId,xu.id);assert.equal(current(s).status,'处理中');assert.notEqual(current(s).leaderId,admin.id);
});
test('exception order candidates include both qualified leaders while hospital defaults remain regional',t=>{
 const {s}=setup(t),d=s.institutions.snapshot(),hospital=d.hospitals.find(h=>h.id==='H-A');
 assert.deepEqual(eligibleHospitalLeaders(d.people,hospital).map(p=>p.id),['ADM-L01']);
 const leaders=eligibleOrderLeaders(d.people);assert.deepEqual(leaders.map(p=>p.id).sort(),['ADM-L01','ADM-L02']);
 const p=leaders[0];for(const invalid of [{...p,status:'已停用'},{...p,permissions:[]},{...p,accessRoles:['administrator']},{...p,orderLeadershipEligible:false},{...p,regions:[]}])assert.equal(eligibleOrderLeaders([invalid]).length,0);
});
test('cross-region reassignment grants only the selected order, supports return/resubmit, and revokes the old leader',t=>{
 const {s,auth,admin,zhao,xu,seller}=setup(t),o=current(s),id=o.id,regions=structuredClone(s.state.people.map(p=>[p.id,p.regions])),hospitals=structuredClone(s.institutions.state.hospitals);
 change(s,admin,o,xu.id);assert.equal(current(s).leaderScopeOverride.leaderId,xu.id);
 assert(leaderSnapshot(s,xu).orders.some(o=>o.id===id));assert(!leaderSnapshot(s,zhao).orders.some(o=>o.id===id));
 assert(!leaderSnapshot(s,xu).orders.some(o=>o.id==='LEADER-V38-pending-2'));
 assert.throws(()=>s.shared.order(leaderActor(s,zhao),id),e=>e.status===403);
 const file=current(s).materials.find(f=>f.name==='CT影像.dcm');assert.equal(s.orderAttachment(leaderActor(s,xu),id,file.id).type,'application/dicom');
 leaderCommand(s,xu,{action:'review-order',id,version:current(s).version,result:'returned',reason:'请明确设计范围。'});
 const returned=s.shared.salesSnapshot(seller).orders.find(o=>o.id===id);
 s.shared.save(seller,{order:{...returned,requirements:'设计范围已明确。'},version:returned.version},{submit:true});
 assert.equal(current(s).leaderScopeOverride.leaderId,xu.id);assert(leaderSnapshot(s,xu).orders.some(o=>o.id===id));
 assert.deepEqual(s.state.people.map(p=>[p.id,p.regions]),regions);assert.deepEqual(s.institutions.state.hospitals,hospitals);
 const log=s.shared.state.events.find(e=>e.orderId===id&&e.type==='reassign');assert.equal(log.actorId,admin.id);assert.equal(log.previousLeaderId,zhao.id);assert.equal(log.leaderId,xu.id);assert(log.reason.trim());
 change(s,admin,current(s),zhao.id,'协助结束，交还原负责组长。');assert(!current(s).leaderScopeOverride);assert(!leaderSnapshot(s,xu).orders.some(o=>o.id===id));
 assert.throws(()=>s.shared.order({...leaderActor(s,xu),responsibilityOrderIds:[id]},id),e=>e.status===403);
});
test('exception survives restart and permits the new leader to accept and assign, without admin takeover',t=>{
 const {dir,s,auth,admin,xu}=setup(t),o=current(s);prepareParsedImaging(s,o.id);change(s,admin,o,xu.id);
 const restarted=new AdminService({directory:join(dir,'admin'),authService:auth,now:()=>time,leaderExamples:true});
 const fresh=current(restarted);assert(leaderSnapshot(restarted,xu).orders.some(o=>o.id===fresh.id));
 assert.throws(()=>restarted.command(admin,{action:'review-order',id:fresh.id,version:fresh.version,result:'approved',confirmedDeliveryDate:'2026-12-18'}),e=>e.status===403);
 leaderCommand(restarted,xu,{action:'review-order',id:fresh.id,version:fresh.version,result:'approved',confirmedDeliveryDate:'2026-12-18'});
 const task=restarted.shared.state.tasks.find(t=>t.orderId===fresh.id&&t.stage===0);
 leaderCommand(restarted,xu,initialAssignment(restarted,task));
 assert.equal(restarted.shared.state.tasks.find(t=>t.id===task.id).assignee,'LEADER-E-CAD');
 xu.status='disabled';assert.throws(()=>leaderSnapshot(restarted,xu),e=>e.status===403);
});
test('reassignment rejects missing reason, stale version, admin/self targets, disabled targets and non-admin callers',t=>{
 const {s,admin,zhao,xu}=setup(t),o=current(s),before=structuredClone(s.shared.state);
 assert.throws(()=>change(s,admin,o,xu.id,''),/原因/);
 assert.throws(()=>s.command(admin,{action:'reassign',id:o.id,version:o.version-1,leaderId:xu.id,reason:'轮值'}),e=>e.status===409);
 assert.throws(()=>change(s,admin,o,admin.id),/组长/);
 assert.throws(()=>change(s,admin,o,zhao.id),/未发生变化/);
 assert.throws(()=>s.shared.manage({...leaderActor(s,zhao),permissions:[...zhao.permissions,'hospitals:manage']},{action:'reassign',id:o.id,version:o.version,leaderId:xu.id,reason:'绕过管理员'}),e=>e.status===403);
 xu.status='disabled';assert.throws(()=>change(s,admin,o,xu.id),/组长/);
 assert.deepEqual(s.shared.state,before);
});
test('local correction moves only active administrator-owned orders, preserving clinical histories and all business associations',t=>{
 const {s,admin,zhao}=setup(t),ids=['LEADER-V38-pending-1','LEADER-V38-unassigned'];
 s.shared.transaction(()=>{for(const id of [...ids,'ORDER-R4-east-completed'])s.shared.state.orders.find(o=>o.id===id).leaderId=admin.id;s.shared.state.migrations=s.shared.state.migrations.filter(m=>m.revision!==revision);});
 const before=structuredClone(s.shared.state);correctLocalOrderResponsibility(s);
 for(const id of ids){const o=current(s,id),prior=before.orders.find(o=>o.id===id);assert.equal(o.leaderId,zhao.id);assert.equal(o.version,prior.version+1);const restored={...o,leaderId:prior.leaderId,version:prior.version};assert.deepEqual(restored,prior);}
 assert.equal(current(s,'ORDER-R4-east-completed').leaderId,admin.id);
 for(const key of ['projects','tasks','events','artifacts','sequences'])assert.deepEqual(s.shared.state[key],before[key]);
 const done=structuredClone(s.shared.state);correctLocalOrderResponsibility(s);assert.deepEqual(s.shared.state,done);
});
