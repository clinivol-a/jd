import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BusinessService} from '../server/business/service.mjs';
import {archivedSharePreview} from '../server/business/archivedSharePreview.mjs';

const user={id:'sales',name:'李明',role:'sales',status:'approved'};
function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'cv-share-'));mkdirSync(join(directory,'files'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const order={id:'doctor-order',businessNo:'CV-2026-0070',name:'颌面结构随访资料',projectId:'project',ownerSalesId:user.id,status:'已完成',doctorId:'doctor',patientName:'患者',patientPhone:'13900000006'};
 const catalog={source:'isolated-shared',catalogMode:'linked-only',orders:[order],projects:[{id:'project',orderId:order.id,taskIds:['task-0','task-1']}],doctors:[{id:'doctor',name:'林知远',phone:'13800000005',status:'审核通过'}],hospitals:[],tasks:[],artifacts:[],files:[]};
 for(let stage=0;stage<2;stage++){
  const taskId='task-'+stage,fileId=randomUUID(),id='result-'+stage,version='V01';
  const bytes=Buffer.from(`solid result\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex ${6+stage} 0 0\nvertex 0 6 2\nendloop\nendfacet\nendsolid result`),hash=createHash('sha256').update(bytes).digest('hex');
  writeFileSync(join(directory,'files',fileId+'.bin'),bytes);
  catalog.files.push({id:fileId,orderId:order.id,taskId,purpose:'result',type:'model/stl',sha256:hash});
  catalog.tasks.push({id:taskId,orderId:order.id,projectId:'project',stage,status:'已完成',approvedModel:{id,version}});
  catalog.artifacts.push({id,version,taskId,orderId:order.id,projectId:'project',fileId,fileHash:hash,reviewStatus:'审核通过',reviewedAt:'2026-12-02T08:00:00Z',locked:true,lockedAt:'2026-12-02T08:00:00Z'});
 }
 const service=new BusinessService({sharedCatalog:()=>catalog,fileResultPreview:a=>archivedSharePreview(catalog,directory,a)});
 return {service,catalog,order,directory};
}
test('approved archived reconstruction and CAD expose exact shares without the legacy demo whitelist',async t=>{
 const {service:s,catalog,order}=fixture(t),before=JSON.stringify(catalog);
 await s.projection(user,[{...order,ownerSalesId:user.id}]);
 const artifacts=s.artifacts(user,order.id);assert.deepEqual(artifacts.map(a=>a.stage),['三维重建','CAD设计']);
 for(const a of artifacts){const share=await s.share(user,{orderId:order.id,stage:a.stage,resultId:a.id,resultVersion:a.version},'http://local');assert.equal(s.publicOrder(share.token).id,order.id);assert.equal(s.state.shares[share.token].resultId,a.id);}
 assert.equal(JSON.stringify(catalog),before,'no approvals or catalog fields are rewritten');
});
test('doctor and recorded patient phones verify, load their exact model and record a real view',async t=>{
 const {service:s,order,catalog,directory}=fixture(t);await s.projection(user,[order]);const a=s.artifacts(user,order.id)[1];
 const share=await s.share(user,{orderId:order.id,resultId:a.id,resultVersion:a.version},'http://local');
 for(const phone of ['13800000005','13900000006']){
  const visitId=randomUUID();await s.shareRecords.open(share.token,{visitId});await s.code(share.token,phone);
  const code=s.proofs.inbox(['share:'+share.token]).find(c=>c.phone===phone).code;
  const verified=await s.verify(share.token,phone,code,visitId);assert.throws(()=>s.publicModel(share.token,'bad'));
  const model=s.publicModel(share.token,verified.proof);assert.equal(model.resultKey,catalog.artifacts[1].fileHash);assert.equal(model.kind,'stl');assert.ok(model.positions.includes(7.333333333333333));
  await s.shareRecords.viewed(share.token,{visitId,proof:verified.proof});
 }
 const records=s.shareRecords.records(user,{token:share.token});assert.equal(records.stats.successCount,2);assert.deepEqual(new Set(records.rows.map(r=>r.visitorRole)),new Set(['医生','患者']));
 assert.ok(archivedSharePreview(catalog,directory,a).image.subarray(1,4).equals(Buffer.from('PNG')));
 await s.code(share.token,'13900000099');const denied=s.proofs.inbox(['share:'+share.token]).find(c=>c.phone==='13900000099').code;await assert.rejects(s.verify(share.token,'13900000099',denied,randomUUID()),/未获/);
});
test('foreign sales, pending/unlocked/missing files, wrong stage/version and forged posted artifacts stay blocked',async t=>{
 const {service:s,catalog,order,directory}=fixture(t);await s.projection(user,[order]);const a=s.artifacts(user,order.id)[0];
 assert.throws(()=>s.artifacts({...user,id:'foreign'},order.id));
 await assert.rejects(s.share(user,{orderId:order.id,resultId:a.id,resultVersion:'V02'},'http://local'));
 await assert.rejects(s.share(user,{orderId:order.id,resultId:a.id,stage:'CAD设计'},'http://local'));
 const original=structuredClone(catalog.artifacts[0]);
 for(const patch of [{locked:false},{reviewStatus:'待审核'},{fileHash:'wrong'},{taskId:'other-task'}]){
  Object.assign(catalog.artifacts[0],original,patch);await s.projection(user,[{...order,artifacts:[a]}]);assert.ok(!s.artifacts(user,order.id).some(v=>v.id===a.id));
 }
 Object.assign(catalog.artifacts[0],original);rmSync(join(directory,'files',a.fileId+'.bin'));assert.ok(!s.artifacts(user,order.id).some(v=>v.id===a.id));
});
test('existing token rechecks current approval, approved pointer and sales ownership without another projection',async t=>{
 const {service:s,catalog,order}=fixture(t);await s.projection(user,[order]);const a=s.artifacts(user,order.id)[0],share=await s.share(user,{orderId:order.id,resultId:a.id},'http://local');
 catalog.artifacts[0].locked=false;assert.throws(()=>s.publicOrder(share.token));catalog.artifacts[0].locked=true;
 catalog.tasks[0].approvedModel.version='V02';assert.throws(()=>s.publicOrder(share.token));catalog.tasks[0].approvedModel.version='V01';
 assert.equal(s.publicOrder(share.token).id,order.id);order.ownerSalesId='another';assert.throws(()=>s.publicOrder(share.token));
});
