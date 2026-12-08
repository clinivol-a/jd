import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {UnifiedBusinessService} from '../server/unified/service.mjs';
import {prepareLeaderImagingExamples} from '../server/leader/imagingExamples.mjs';
import {fixtureAttachments} from '../src/sales/orderFixtures.mjs';

function setup(t){
 const directory=mkdtempSync(join(tmpdir(),'cv-leader-image-')),shared=new UnifiedBusinessService({directory}),now=()=>Date.parse('2026-12-03T03:00:00Z');
 t.after(()=>{shared.imaging.close();rmSync(directory,{recursive:true,force:true})});
 const order=(id,extra={})=>({id,businessNo:'CV-2026-0027',name:'术前三维结构评估',ownerSalesId:'seller',leaderId:'leader',status:'待审核',version:3,source:'isolated-shared',synthetic:true,auditOrigin:'isolated-scenario',demoScenario:'isolated-leader-v38',materials:fixtureAttachments('seller',id,'2026-11-30T08:00:00Z'),...extra});
 shared.transaction(()=>{shared.state.orders=[order('LEADER-V38-pending-3'),order('LEADER-V38-pending-4'),order('real-order',{demoScenario:undefined}),order('LEADER-V38-pending-5',{status:'处理中',imagingAssetId:'original-pinned'}),order('LEADER-V38-pending-6',{materials:[{id:'user-upload',name:'image.nii',storage:'shared-order'}]})].map((row,index)=>({...row,businessNo:'CV-2026-'+String(27+index).padStart(4,'0')}))});
 return {shared,now,authService:{mode:'local',demoMode:true}};
}
test('only old pending leader fixtures receive actual spatially valid files; IDs, approvals, old bytes and unrelated orders are preserved',t=>{
 const admin=setup(t),s=admin.shared,before=JSON.parse(JSON.stringify(s.state)),oldSources=s.imaging.sources('LEADER-V38-pending-3'),oldBytes=oldSources.map(f=>[f.path,readFileSync(f.path)]);
 const changed=prepareLeaderImagingExamples(admin);assert.deepEqual(changed,['LEADER-V38-pending-3','LEADER-V38-pending-4']);
 for(const old of before.orders){const current=s.state.orders.find(o=>o.id===old.id);if(!changed.includes(old.id)){assert.deepEqual(current,old);continue;}assert.equal(current.businessNo,old.businessNo);assert.equal(current.leaderId,old.leaderId);assert.equal(current.status,'待审核');assert.equal(current.version,old.version+1);assert(!current.imagingAssetId);assert.equal(current.materials.filter(f=>f.spatialHeaderRepair).length,1);assert(s.state.events.some(e=>e.orderId===old.id&&e.before.materials.some(f=>f.storage==='demo-fixture')));}
 for(const [path,bytes] of oldBytes)assert.deepEqual(readFileSync(path),bytes);
 const state=JSON.stringify(s.state);assert.deepEqual(prepareLeaderImagingExamples(admin),[]);assert.equal(JSON.stringify(s.state),state);
});
test('the production parser indexes repaired bytes and guard accepts them only after completed indexing',t=>{
 const admin=setup(t),s=admin.shared;prepareLeaderImagingExamples(admin);const o=s.state.orders[0];assert.throws(()=>s.imaging.guard(o),/尚未解析完成/);
 const sources=s.imaging.sources(o.id),id=s.imaging.fingerprint(o.id,sources),parent=s.imaging.orderDirectory(o.id),directory=join(parent,id);mkdirSync(directory,{recursive:true});const request=join(directory,'request.json');writeFileSync(request,JSON.stringify({orderId:o.id,attachments:sources}));
 const process=spawnSync(s.imaging.python,[resolve('server/imaging/worker.py'),'index',request],{encoding:'utf8'});assert.equal(process.status,0,process.stderr);const result=JSON.parse(readFileSync(join(directory,'result.json')));assert(result.ok&&result.usable,result.error);assert(result.series.some(row=>row.format==='NIfTI'&&row.z===2&&row.usable));
 writeFileSync(join(directory,'manifest.json'),JSON.stringify({...result,id,orderId:o.id,status:'completed'}));assert.equal(s.imaging.guard(o).id,id);
});
test('production, non-demo and publicly hosted environments cannot rewrite fixtures',t=>{
 const admin=setup(t),before=JSON.stringify(admin.shared.state);for(const patch of [{mode:'production'},{demoMode:false},{publicOrigin:'https://example.test'}]){const auth=admin.authService;admin.authService={...auth,...patch};assert.deepEqual(prepareLeaderImagingExamples(admin),[]);admin.authService=auth;}assert.equal(JSON.stringify(admin.shared.state),before);
});
