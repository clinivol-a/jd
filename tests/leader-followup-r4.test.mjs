import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {leaderActor,leaderSnapshot,leaderCommand} from '../server/leader/service.mjs';
import {completeLeaderOrderExamples} from '../server/leader/orderExamples.mjs';
import {fixtureAttachments,fixtureBytes} from '../src/sales/orderFixtures.mjs';
import {readDicomCT} from '../src/sales/business/dicomImage.mjs';
const time=Date.parse('2026-11-30T08:00:00Z');
function setup(t){const dir=mkdtempSync(join(tmpdir(),'cv-leader-r4-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const auth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true,now:()=>time});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});const service=new AdminService({directory:join(dir,'admin'),authService:auth,now:()=>time,leaderExamples:true});return {auth,service,leader:auth.accounts.find(a=>a.id==='ADM-L01'),seller:auth.accounts.find(a=>a.id==='DEMO-R3-sales-east')};}
test('DICOM CT fixture has file meta, signed pixels, explicit encoding and bounded read-only decoding',()=>{const bytes=fixtureBytes(3),image=readDicomCT(bytes.buffer);assert.equal(new TextDecoder().decode(bytes.slice(128,132)),'DICM');assert.equal(image.format,'DICOM CT');assert.deepEqual([image.x,image.y,image.z],[128,128,1]);assert.equal(image.values.length,16384);assert(Math.min(...image.values)<0);assert(Math.max(...image.values)>500);assert.throws(()=>readDicomCT(bytes.buffer.slice(0,400)),/不完整|不受支持/);const forged=new Uint8Array(132);assert.throws(()=>readDicomCT(forged.buffer),/DICOM文件头/);const files=fixtureAttachments('sales','order','2026-11-30');assert.deepEqual(files.slice(0,3).map(f=>f.name),['影像资料.nii','需求说明.pdf','附件说明图.png']);assert.equal(files[3].type,'application/dicom');assert.equal(files[3].category,'imaging');assert.equal(files[3].size,bytes.length);});
test('both leaders have every visible order state; all sales states retain linked CT attachments and completion proof',t=>{const {service:s,auth,leader,seller}=setup(t);for(const id of ['ADM-L01','ADM-L02']){const d=leaderSnapshot(s,auth.accounts.find(a=>a.id===id));assert.deepEqual([...new Set(d.orders.map(o=>o.status))].sort(),['待审核','审核退回','处理中','已完成','已取消'].sort());for(const o of d.orders){const f=o.materials.find(f=>/\.dcm$/i.test(f.name)&&f.status==='success');assert(f);assert.equal(f.storageOwner||f.uploadedBy,o.ownerSalesId);}}const sale=s.shared.salesSnapshot(seller);assert(sale.orders.some(o=>o.status==='草稿'));const done=leaderSnapshot(s,leader).orders.find(o=>o.id==='ORDER-R4-east-completed'),tasks=s.shared.state.tasks.filter(t=>t.orderId===done.id);assert(tasks.every(t=>t.status==='已完成'));assert(tasks.every(t=>s.shared.state.artifacts.some(a=>a.taskId===t.id&&a.reviewStatus==='审核通过'&&a.locked)));assert(s.shared.state.events.some(e=>e.orderId===done.id&&e.type==='review-submit'));assert(s.shared.state.events.some(e=>e.orderId===done.id&&e.type==='review-pass'&&e.synthetic));assert(s.shared.state.events.some(e=>e.orderId==='ORDER-R4-east-cancelled'&&e.type==='order-cancelled'));assert.equal(sale.orders.find(o=>o.id==='ORDER-R4-east-returned').reason,'请明确本次设计范围及交付要求。');});
test('all prepared CT files are readable under existing exact-order authorization',t=>{const {service:s,auth,leader}=setup(t),actor=leaderActor(s,leader),orders=leaderSnapshot(s,leader).orders;for(const o of orders){const file=o.materials.find(f=>/\.dcm$/i.test(f.name)),result=s.orderAttachment(actor,o.id,file.id);assert.equal(result.type,'application/dicom');assert.equal(readDicomCT(result.bytes.buffer).x,128);}const foreign=leaderSnapshot(s,auth.accounts.find(a=>a.id==='ADM-L02')).orders[0];assert.throws(()=>s.orderAttachment(actor,foreign.id,foreign.materials.find(f=>/\.dcm$/i.test(f.name)).id),e=>[403,404].includes(e.status));});
test('prepared orders include CT at initial submission without a later upload event',t=>{
 const {service:s,auth}=setup(t);
 for(const o of s.shared.state.orders){
  const file=o.materials.find(f=>/\.dcm$/i.test(f.name));
  assert(file);assert(Date.parse(file.uploadedAt)<=Date.parse(o.submittedAt||o.created),'CT must precede initial submission: '+o.id);
  assert.equal(file.uploadedBy,o.ownerSalesId);
 }
 assert(!s.shared.state.events.some(e=>e.type==='order-materials-added'));
 const old=structuredClone(s.shared.state);
 completeLeaderOrderExamples(s);assert.deepEqual(s.shared.state,old);
 s.shared.transaction(()=>{const o=s.shared.state.orders.find(o=>o.id==='LEADER-V38-pending-1');o.materials=o.materials.filter(f=>!/\.dcm$/i.test(f.name));});
 const missing=structuredClone(s.shared.state);
 completeLeaderOrderExamples(s);
 assert.deepEqual(s.shared.state,missing,'Startup must not silently edit an existing order or invent an upload');
 for(const id of ['ADM-L01','ADM-L02'])assert(!leaderSnapshot(s,auth.accounts.find(a=>a.id===id)).events.some(e=>e.type==='order-materials-added'));
});
test('missing CT cannot be accepted, return has explicit correction reason and keeps the original number',t=>{const {service:s,leader}=setup(t);s.shared.transaction(()=>{const o=s.shared.state.orders.find(o=>o.id==='LEADER-V38-pending-1');o.materials=o.materials.filter(f=>!/\.dcm$/i.test(f.name));});let o=s.shared.state.orders.find(o=>o.id==='LEADER-V38-pending-1');const number=o.businessNo;assert.throws(()=>leaderCommand(s,leader,{action:'review-order',id:o.id,version:o.version,result:'approved',confirmedDeliveryDate:'2026-12-15'}),e=>e.status===409&&e.message.includes('医学影像'));assert(!s.shared.state.projects.some(p=>p.orderId===o.id));leaderCommand(s,leader,{action:'review-order',id:o.id,version:o.version,result:'returned',reason:'请补充完整的DICOM格式CT影像序列。'});o=s.shared.state.orders.find(row=>row.id===o.id);assert.equal(o.businessNo,number);assert.equal(o.status,'审核退回');});
