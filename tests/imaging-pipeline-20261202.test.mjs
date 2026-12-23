import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {createAuthServer} from '../server/auth/http.mjs';
import {adminHandler} from '../server/admin/http.mjs';
const origin='http://127.0.0.1:5278',clock=Date.parse('2026-12-02T04:00:00Z'),prefix='/api/admin/business/';
let fixtures;
before(()=>{fixtures=mkdtempSync(join(tmpdir(),'cv-imaging-fixtures-'));const result=spawnSync(process.env.CV_IMAGING_PYTHON||resolve('.local/imaging-python/bin/python3'),['tests/helpers/imaging-fixtures.py',fixtures,'8'],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);});
after(()=>rmSync(fixtures,{recursive:true,force:true}));
async function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'cv-imaging-http-')),auth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true,now:()=>clock});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});
 const admin=new AdminService({directory:join(dir,'admin'),authService:auth,now:()=>clock,leaderExamples:true}),server=createAuthServer(auth,{origin,adminHandler:adminHandler(auth,admin,{origin})});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{admin.shared.imaging.close();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});});
 const base='http://127.0.0.1:'+server.address().port,clients=new Map();
 async function client(id){if(clients.has(id))return clients.get(id);const actor=auth.accounts.find(a=>a.id===id);assert(actor);const password=randomBytes(24).toString('base64url')+'7z';auth.setPassword(actor,password);auth.persist();let cookie='';
  const request=async(action,body,method,extra={})=>{const response=await fetch(base+(action.startsWith('/api/')?action:prefix+action),{method:method||(body===undefined?'GET':'POST'),headers:{Cookie:cookie,...(body===undefined?{}:{Origin:origin,'X-CliniVol-Request':'1','Content-Type':Buffer.isBuffer(body)?'application/octet-stream':'application/json'}),...extra},body:body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body)});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];return {status:response.status,headers:response.headers,body:response.headers.get('content-type')?.includes('application/json')?await response.json():Buffer.from(await response.arrayBuffer())};};
  assert.equal((await request('/api/auth/login/password',{phone:actor.phone,password,accepted:true})).status,200);clients.set(id,request);return request;
 }
 const seller=await client('DEMO-R3-sales-east'),leader=await client('ADM-L01'),manager=await client('super-admin'),designer=await client('LEADER-E-CAD'),stranger=await client('LEADER-E-FEA');
 const doctor=admin.institutions.snapshot().doctors.find(d=>d.id==='DEMO-R3-DOCTOR-east');
 const input=(id,files)=>({id,projectNameId:'PN-surgical-guide',name:'手术导板',hospitalId:doctor.hospitalId,doctorId:doctor.id,department:doctor.department,quantity:1,patientName:'合成验收患者',patientSex:'女',patientIdentityRef:'qa-protected-imaging',requirements:'核对重建范围及完整影像序列。',requestedDueDate:'2026-12-30',plannedStages:['三维重建','CAD设计'],materials:files});
 async function upload(id,name='complete-series.zip',bytes=readFileSync(join(fixtures,name)),category='imaging'){
  const hash=createHash('sha256').update(bytes).digest('hex'),initial=await seller('uploads/init',{orderId:id,name,size:bytes.length,sha256:hash,category});assert.equal(initial.status,200,JSON.stringify(initial.body));const session=initial.body;
  for(let i=0;i<Math.ceil(bytes.length/session.chunkSize);i++){const part=bytes.subarray(i*session.chunkSize,(i+1)*session.chunkSize);const r=await seller('uploads/'+session.id+'/chunks/'+i,part,'PUT',{'X-Chunk-SHA256':createHash('sha256').update(part).digest('hex')});assert.equal(r.status,200,JSON.stringify(r.body));}
  const done=await seller('uploads/'+session.id+'/complete',{});assert.equal(done.status,200,JSON.stringify(done.body));return done.body;
 }
 async function settle(id,status='completed'){const until=Date.now()+30000;while(Date.now()<until){const state=admin.shared.imaging.view(id,{schedule:false});if(state.status===status)return state;if(state.status==='failed'&&status!=='failed')assert.fail(state.error);await new Promise(r=>setTimeout(r,50));}assert.fail('解析未在测试时限内结束');}
 return {dir,admin,auth,seller,leader,manager,designer,stranger,input,upload,settle,client};
}

test('byte-exact upload limits, resume metadata, real SHA rejection and owner binding',async t=>{
 const c=await setup(t),id='qa-upload-resume',bytes=Buffer.from('valid UTF-8 text'),sha=createHash('sha256').update(bytes).digest('hex');
 assert.equal((await c.seller('uploads/init',{orderId:id,name:'large.txt',size:2_000_000_001,sha256:sha,category:'order-other'})).status,413);
 assert.equal((await c.seller('uploads/init',{orderId:id,name:'empty.txt',size:0,sha256:sha,category:'order-other'})).status,400);
 const start=await c.seller('uploads/init',{orderId:id,name:'file.txt',size:bytes.length,sha256:sha,category:'order-other'});assert.equal(start.status,200);
 const other=await c.client('LEADER-SALES-NORTH');assert.equal((await other('uploads/init',{orderId:id,name:'file.txt',size:bytes.length,sha256:sha,category:'order-other'})).status,403);
 assert.equal((await c.seller('uploads/'+start.body.id+'/complete',{})).status,409);
 assert.equal((await c.seller('uploads/'+start.body.id+'/chunks/0',bytes,'PUT',{'X-Chunk-SHA256':'0'.repeat(64)})).status,422);
 assert.deepEqual((await c.seller('uploads/'+start.body.id)).body.receivedChunks,[]);
 assert.equal((await c.seller('uploads/'+start.body.id+'/chunks/0',bytes,'PUT',{'X-Chunk-SHA256':sha})).status,200);
 assert.deepEqual((await c.seller('uploads/'+start.body.id)).body.receivedChunks,[0]);
 const complete=await c.seller('uploads/'+start.body.id+'/complete',{});assert.equal(complete.status,200);assert.equal(complete.body.sha256,sha);assert.equal(statSync(join(c.admin.shared.directory,'files',complete.body.id+'.bin')).size,bytes.length);
 const replay=await c.seller('uploads/'+start.body.id+'/complete',{});assert.equal(replay.body.id,complete.body.id);
 assert.equal((await other('order-file?id='+complete.body.id)).status,403);
});

test('uploaded ZIP parses before any leader/designer visit; queued and processing block acceptance, complete indexing unlocks assignment and exact planes',async t=>{
 const c=await setup(t),id='qa-index-all-slices';c.admin.shared.imaging.running=true;
 const file=await c.upload(id);let submitted=await c.seller('submit',{order:c.input(id,[file])});assert.equal(submitted.status,200,JSON.stringify(submitted.body));const businessNo=submitted.body.businessNo;
 const order=()=>c.admin.shared.state.orders.find(o=>o.id===id),review=()=>c.leader('leader-command',{action:'review-order',id,version:order().version,result:'approved',confirmedDeliveryDate:'2026-12-28'});
 assert.equal((await review()).status,409);clearTimeout(c.admin.shared.imaging.timers.get(id));c.admin.shared.imaging.timers.delete(id);// Start the test upload before unrelated seeded orders. Keep the remaining queue intact.
 c.admin.shared.imaging.queue=new Set([id,...c.admin.shared.imaging.queue]);c.admin.shared.imaging.running=false;const parsing=c.admin.shared.imaging.drain();const processingDeadline=Date.now()+10000;while(c.admin.shared.imaging.view(id).status==='queued'&&Date.now()<processingDeadline)await new Promise(r=>setTimeout(r,10));assert.equal(c.admin.shared.imaging.view(id).status,'processing');assert.equal((await review()).status,409);await parsing;
 const index=await c.settle(id);assert.deepEqual([index.series[0].x,index.series[0].y,index.series[0].z],[64,64,8]);assert.equal(index.instanceCount,8);assert(index.usable);
 assert.equal((await review()).status,200);const tasks=()=>c.admin.shared.state.tasks.filter(t=>t.orderId===id).sort((a,b)=>a.stage-b.stage);
 assert.equal((await c.leader('leader-command',{action:'assign-order',id,version:order().version,assignments:tasks().map(t=>({id:t.id,version:t.version,assignee:'LEADER-E-CAD',plannedDate:'2026-12-20'}))})).status,200);
 assert.equal((await c.designer('task',{id:tasks()[1].id,version:tasks()[1].version,action:'start'})).status,409);
 const manifest=(await c.designer('imaging?orderId='+id)).body;assert.equal(manifest.id,index.id);assert.equal((await c.stranger('imaging?orderId='+id)).status,403);
 const params={orderId:id,assetId:index.id,seriesId:index.series[0].id,axis:'0',index:'7',taskId:tasks()[0].id};let plane=await c.designer('imaging-plane?'+new URLSearchParams(params));assert.equal(plane.status,200);assert.equal(plane.body.length,64*64*4);
 params.axis='1';params.index='20';plane=await c.designer('imaging-plane?'+new URLSearchParams(params));assert.equal(plane.body.length,64*8*4);
 params.axis='2';plane=await c.designer('imaging-plane?'+new URLSearchParams(params));assert.equal(plane.body.length,64*8*4);
 const simultaneous=await Promise.all(Array.from({length:8},()=>c.designer('imaging-plane?'+new URLSearchParams(params))));assert(simultaneous.every(r=>r.status===200&&r.body.length===64*8*4));
 assert.equal(order().imagingAssetId,index.id);assert(tasks().every(t=>t.imagingAssetId===index.id));
 assert.equal((await c.designer('imaging-plane?'+new URLSearchParams({...params,assetId:'old'}))).status,409);
 assert.equal((await c.stranger('imaging-plane?'+new URLSearchParams(params))).status,403);
 for(const [call,path] of [[c.seller,'sales'],[c.leader,'leader'],[c.manager,'/api/admin/state']]){const state=(await call(path)).body;assert.equal(state.orders.find(o=>o.id===id).businessNo,businessNo);assert.equal(state.orders.find(o=>o.id===id).materials[0].id,file.id);}
 assert.equal((await c.designer('designer')).body.tasks.find(t=>t.orderId===id).businessNo,businessNo);
});

test('corrupt ZIP parses to failure, leader return and replacement keep business number and preserve old source and audit',async t=>{
 const c=await setup(t),id='qa-failed-replaced',file=await c.upload(id,'corrupt.zip');let submitted=await c.seller('submit',{order:c.input(id,[file])});assert.equal(submitted.status,200);const businessNo=submitted.body.businessNo;
 const failed=await c.settle(id,'failed');assert(failed.error.includes('ZIP'));const order=()=>c.admin.shared.state.orders.find(o=>o.id===id);
 assert.equal((await c.leader('leader-command',{action:'review-order',id,version:order().version,result:'approved',confirmedDeliveryDate:'2026-12-28'})).status,409);
 assert.equal((await c.leader('leader-command',{action:'review-order',id,version:order().version,result:'returned',reason:'ZIP损坏，请补充完整源序列。'})).status,200);
 assert((await c.seller('sales')).body.orders.find(o=>o.id===id).reason.includes('ZIP损坏'));
 assert.equal((await c.seller('uploads/discard',{orderId:id,fileId:file.id})).status,200);
 const replacement=await c.upload(id),changed=c.input(id,[replacement]);changed.status='审核退回';changed.businessNo=businessNo;
 submitted=await c.seller('submit',{order:changed,version:order().version});assert.equal(submitted.status,200,JSON.stringify(submitted.body));assert.equal(submitted.body.businessNo,businessNo);
 const ready=await c.settle(id);assert.notEqual(ready.id,failed.id);assert(c.admin.shared.state.files.some(f=>f.id===file.id&&f.superseded));assert(c.admin.shared.state.events.some(e=>e.orderId===id&&e.type==='order-review'&&e.result==='returned'));
 const old=await c.leader('imaging-plane?'+new URLSearchParams({orderId:id,assetId:failed.id,seriesId:ready.series[0].id,axis:'0',index:'0'}));assert.equal(old.status,409);
});

test('ZIP path traversal is rejected by the background parser; NIfTI and gzip produce real indexed volumes',async t=>{
 const c=await setup(t),badId='qa-safe-unzip';await c.upload(badId,'unsafe-path.zip');const failed=await c.settle(badId,'failed');assert(failed.error.includes('路径'));
 for(const name of ['volume.nii','volume.nii.gz']){const id='qa-'+name.replaceAll('.','-');await c.upload(id,name);const index=await c.settle(id);assert.deepEqual([index.series[0].x,index.series[0].y,index.series[0].z],[48,40,12]);assert.equal(index.series[0].format,'NIfTI');}
});

test('ordinary attachments are decoded, receipt metadata is authoritative and fabricated fixtures cannot be submitted',async t=>{
 const c=await setup(t),id='qa-file-content';
 const png=await c.upload(id,'valid.png',undefined,'order-other'),pdf=await c.upload(id,'valid.pdf',undefined,'order-other');
 assert.equal(png.type,'image/png');assert.equal(pdf.type,'application/pdf');
 const inline=await c.seller('order-file?id='+pdf.id+'&inline=1',undefined,undefined,{Range:'bytes=0-4'});assert.equal(inline.status,206);assert.match(inline.headers.get('content-disposition'),/^inline;/);assert.equal(inline.body.toString(),'%PDF-');
 const bytes=Buffer.from('%PDF-1.7\nthis is not a valid document'),sha=createHash('sha256').update(bytes).digest('hex');
 const session=(await c.seller('uploads/init',{orderId:id,name:'broken.pdf',size:bytes.length,sha256:sha,category:'order-other'})).body;
 assert.equal((await c.seller('uploads/'+session.id+'/chunks/0',bytes,'PUT',{'X-Chunk-SHA256':sha})).status,200);
 assert.equal((await c.seller('uploads/'+session.id+'/complete',{})).status,415);
 const forged=c.input('qa-forged-fixture',[{id:'injected',name:'real.dcm',type:'application/dicom',size:1024,status:'success',storage:'demo-fixture',category:'imaging'}]);
 assert.equal((await c.seller('submit',{order:forged})).status,422);
 const image=await c.upload(id),input=c.input(id,[{...image,sha256:'0'.repeat(64),uploadedBy:'somebody-else'},png,pdf]);
 const result=await c.seller('submit',{order:input});assert.equal(result.status,200);assert.equal(result.body.materials[0].sha256,image.sha256);assert.equal(result.body.materials[0].uploadedBy,'DEMO-R3-sales-east');
 const wrong=c.input('qa-wrong-reference',[image]);assert.equal((await c.seller('submit',{order:wrong})).status,422);
});

test('review selection retains duplicate sources, excludes unsubmitted files, rejects stale or unknown IDs and preserves valid series with corrupt ZIP',async t=>{
 const c=await setup(t),id='qa-review-multi';
 const first=await c.upload(id);
 const second=await c.upload(id,'same-dicom.zip',readFileSync(join(fixtures,'complete-series.zip')));
 const bad=await c.upload(id,'corrupt.zip');
 const volume=await c.upload(id,'volume.nii');
 const optional=await c.upload(id,'valid.png',undefined,'order-other');
 await c.upload(id,'volume.nii.gz'); // deliberately excluded from the order
 const response=await c.seller('submit',{order:c.input(id,[first,second,bad,volume,optional])});
 assert.equal(response.status,200);
 const index=await c.settle(id);
 assert.equal(index.attachments.length,4);
 assert.equal(index.series.length,2);
 assert.equal(index.duplicates,8);
 const ct=index.series.find(s=>s.format==='DICOM');
 assert.equal(ct.instanceCount,8);
 assert.deepEqual(ct.attachmentIds,[first.id,second.id].sort());
 assert.deepEqual(index.issues.map(issue=>issue.attachmentIds),[[bad.id]]);
 const order=()=>c.admin.shared.state.orders.find(o=>o.id===id);
 const version=order().version;
 const review=(selectedSeriesIds,imagingAssetId=index.id)=>c.leader('leader-command',{action:'review-order',id,version,result:'approved',confirmedDeliveryDate:'2026-12-28',selectedSeriesIds,imagingAssetId});
 for(const ids of [undefined,[],[ct.id,ct.id],['unknown'],[bad.id]])assert.equal((await review(ids)).status,422);
 assert.equal((await review([ct.id],'outdated')).status,409);
 assert.equal(order().status,'待审核');
 assert.equal(order().imagingSelection,undefined);
 assert.equal((await review([ct.id])).status,200);
 c.admin.shared.reload();
 const approved=order().imagingSelection;
 assert.deepEqual(approved.series,[{id:ct.id,attachmentIds:ct.attachmentIds}]);
 assert.equal(approved.orderId,id);
 assert.equal(approved.assetId,index.id);
 assert.equal(approved.confirmedBy,order().leaderId);
 assert.equal((await review([ct.id])).status,200);
 assert.equal((await review([index.series.find(s=>s.id!==ct.id).id])).status,409);
 assert.deepEqual(order().imagingSelection,approved);
});

test('mixed patient identifiers block approval and do not disclose patient identifiers in the reason',async t=>{
 const c=await setup(t),id='qa-review-mixed-patient';
 const {unzipSync,zipSync}=await import('fflate');
 const files=unzipSync(readFileSync(join(fixtures,'complete-series.zip')));
 const bytes=Buffer.from(Object.values(files)[0]);
 const offset=bytes.indexOf('SYNTHETIC-PIPELINE');
 assert(offset>=0);
 bytes.write('DIFFERENT',offset);
 const first=await c.upload(id);
 const second=await c.upload(id,'other.zip',Buffer.from(zipSync({'other.dcm':bytes})));
 assert.equal((await c.seller('submit',{order:c.input(id,[first,second])})).status,200);
 const index=await c.settle(id,'failed');
 assert.match(index.error,/患者/);
 assert.doesNotMatch(index.error,/DIFFERENT|SYNTHETIC/);
 assert.equal(index.series.length,0);
 const order=c.admin.shared.state.orders.find(o=>o.id===id);
 const result=await c.leader('leader-command',{action:'review-order',id,version:order.version,result:'approved',confirmedDeliveryDate:'2026-12-28'});
 assert.equal(result.status,409);
 assert.equal(order.status,'待审核');
});

test('missing interpreter can be repaired and the same upload retried by the owner only',async t=>{
 const c=await setup(t),orderId='qa-retry-zip',imaging=c.admin.shared.imaging,python=imaging.python;
 imaging.python=join(c.dir,'missing-python');
 await c.upload(orderId);
 const failed=await c.settle(orderId,'failed');
 assert.match(failed.error,/影像服务未就绪/);
 const input={orderId,assetId:failed.id};
 assert.notEqual((await c.stranger('imaging-retry',input)).status,200);
 assert.equal((await c.seller('imaging-retry',{...input,assetId:'outdated'})).status,409);
 imaging.python=python;
 assert.equal((await c.seller('imaging-retry',input)).status,200);
 const complete=await c.settle(orderId);
 assert.equal(complete.id,failed.id);
 assert.equal(complete.usable,true);
 assert.equal((await c.seller('imaging-retry',input)).status,409);
});
