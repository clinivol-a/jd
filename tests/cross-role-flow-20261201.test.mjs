import {axialConfig} from './helpers/feaFixture.mjs';
import{cadFixture}from'./helpers/cadDeliveryFixture.mjs';
import{createHash}from'node:crypto';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {createAuthServer} from '../server/auth/http.mjs';
import {adminHandler} from '../server/admin/http.mjs';
import {fixtureBytes} from '../src/sales/orderFixtures.mjs';
import {supplementWorkflowReviewer} from '../server/unified/workflowDemo.mjs';
const clock=Date.parse('2026-12-01T04:00:00Z'),origin='http://127.0.0.1:5278';
const stl=Buffer.from('solid accepted\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 20 0 0\nvertex 0 20 0\nendloop\nendfacet\nendsolid accepted\n');

test('local workflow preparation restores login for the existing engineer and only current responsibility for three known completed fixtures',t=>{
 const dir=mkdtempSync(join(tmpdir(),'cv-workflow-preparation-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const auth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true,now:()=>clock});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});
 const s=new AdminService({directory:join(dir,'admin'),authService:auth,now:()=>clock}),before=structuredClone(s.shared.state);
 supplementWorkflowReviewer(s);
 const engineer=auth.accounts.find(a=>a.id==='ADM-E02');assert.equal(engineer.name,s.state.people.find(p=>p.id===engineer.id).name);assert.equal(engineer.role,'designer');
 for(const key of ['tasks','projects','events','artifacts','sequences'])assert.deepEqual(s.shared.state[key],before[key]);
 const changed=s.shared.state.orders.filter(o=>JSON.stringify(o)!==JSON.stringify(before.orders.find(r=>r.id===o.id)));
 assert(changed.length<=3);for(const o of changed){assert(['DEMO-LINK-20261123-12','DEMO-LINK-20261123-13','DEMO-LINK-20261123-14'].includes(o.id));const prior=before.orders.find(r=>r.id===o.id);assert.deepEqual({...o,leaderId:prior.leaderId,version:prior.version},prior);}
 const current=structuredClone(s.shared.state),accounts=structuredClone(auth.accounts);supplementWorkflowReviewer(s);assert.deepEqual(s.shared.state,current);assert.deepEqual(auth.accounts,accounts);
});

test('cookie sessions carry a new uploaded order through reassignment, full allocation, four real submissions, professional return/resubmit, formal locks and pending manufacturing',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'cv-full-flow-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const outbox=[];const auth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true,now:()=>clock,riskEnforced:false,smsProvider:async(phone,code,purpose)=>outbox.push({phone,code,purpose})});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});
 const admin=new AdminService({directory:join(dir,'admin'),authService:auth,now:()=>clock,leaderExamples:true});
 const server=createAuthServer(auth,{origin,adminHandler:adminHandler(auth,admin,{origin})});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base=`http://127.0.0.1:${server.address().port}`,clients=new Map(),password='LocalFlow20261201';
 async function client(id){if(clients.has(id))return clients.get(id);const account=auth.accounts.find(a=>a.id===id);assert(account);auth.setPassword(account,password);auth.persist();let cookie='';const call=async(path,body)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{cookie,...(body===undefined?{}:{Origin:origin,'X-CliniVol-Request':'1','Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const json=r.headers.get('content-type')?.includes('application/json');return {status:r.status,body:json?await r.json():Buffer.from(await r.arrayBuffer())};};if(account.activationStatus==='pending'){assert.equal((await call('/api/auth/otp/send',{phone:account.phone,purpose:'login'})).status,200);const otp=outbox.findLast(o=>o.phone===account.phone);const verified=await call('/api/auth/otp/verify',{phone:account.phone,code:otp.code,purpose:'login'});assert.equal(verified.status,200,JSON.stringify(verified.body));const activated=await call('/api/auth/login/sms',{proof:verified.body.proof,accepted:true});assert.equal(activated.status,200,JSON.stringify(activated.body));}else{const login=await call('/api/auth/login/password',{phone:account.phone,password,accepted:true});assert.equal(login.status,200,JSON.stringify(login.body));}clients.set(id,call);return call;}
 const qualified={id:'QA-QUALIFIED-REVIEWER',name:'隔离专业审核员',phone:'19900008188',role:'doctor',positionId:'doctor',status:'approved',permissions:[],reviewStages:[]};auth.accounts.push(qualified);admin.state.people.push({...qualified,status:'已启用',scope:[],stages:[],version:1});auth.persist();admin.persist();
 const reviewerId=qualified.id;const sales=await client('DEMO-R3-sales-east'),management=await client('super-admin'),oldLeader=await client('ADM-L01'),leader=await client('ADM-L02'),reviewer=await client(reviewerId),engineers=await Promise.all(['LEADER-E-CAD','LEADER-E-FEA','LEADER-E-PRINT'].map(client));
 const path='/api/admin/business/',id='qa-entire-order',directory=(await sales(path+'directory')).body,doctor=directory.orderDoctors.find(d=>d.id==='DEMO-R3-DOCTOR-east');assert(doctor);
 const previousBinding=admin.shared.state.doctorBindings.find(b=>b.doctorId===doctor.id&&b.status==='verified');assert(previousBinding);let identity=await management(path+'doctor-access',{accountId:previousBinding.accountId,doctorId:doctor.id,version:previousBinding.version,status:'revoked',reason:'隔离测试核验后调整至已具备四阶段专业资格的审核账号'});assert.equal(identity.status,200,JSON.stringify(identity.body));identity=await management(path+'doctor-access',{accountId:reviewerId,doctorId:doctor.id,reason:'隔离测试明确核验医生档案与专业审核账号身份'});assert.equal(identity.status,200,JSON.stringify(identity.body));const qualifiedPerson=admin.state.people.find(p=>p.id===reviewerId),qualifiedAccount=auth.accounts.find(a=>a.id===reviewerId);const grant=await management('/api/admin/command',{action:'doctor-review-grant',id:reviewerId,version:qualifiedPerson.version,accountVersion:qualifiedAccount.authorizationVersion||1,enabled:true,reviewStages:[0,1,2,3],reason:'隔离测试已核验医生档案后明确开通四阶段审核资格'});assert.equal(grant.status,200,JSON.stringify(grant.body));
 const generated=spawnSync(process.env.CV_IMAGING_PYTHON||resolve('.local/imaging-python/bin/python3'),['tests/helpers/imaging-fixtures.py',join(dir,'imaging-fixtures'),'8'],{encoding:'utf8'});assert.equal(generated.status,0,generated.stderr);const sourceBytes=readFileSync(join(dir,'imaging-fixtures/complete-series.zip'));
 const upload=await sales(path+'order-upload',{orderId:id,file:{name:'真实上传验证.zip',content:sourceBytes.toString('base64')}});assert.equal(upload.status,200,JSON.stringify(upload.body));
 const media=await sales(path+'order-upload',{orderId:id,file:{name:'需求图片.png',content:Buffer.from(fixtureBytes(2)).toString('base64')}});assert.equal(media.status,200);
 const input={id,projectNameId:'PN-surgical-guide',name:'手术导板',hospitalId:doctor.hospitalId,doctorId:doctor.id,department:doctor.department,quantity:1,patientName:'流程验收患者',patientSex:'女',patientIdentityRef:'qa-protected-ref',requirements:'核对设计范围与交付成果。',requestedDueDate:'2026-12-21',plannedStages:['三维重建','CAD设计','有限元分析','3D打印'],materials:[upload.body],clinicalContent:{version:1,blocks:[{id:'image-1',type:'image',file:media.body}]}};
 let result=await sales(path+'submit',{order:input});assert.equal(result.status,200,JSON.stringify(result.body));const businessNo=result.body.businessNo;assert.equal(result.body.projectNameId,'PN-surgical-guide');assert.equal(result.body.name,'手术导板');
 const view=async()=> (await management('/api/admin/state')).body,order=()=>admin.shared.state.orders.find(o=>o.id===id),tasks=()=>admin.shared.state.tasks.filter(t=>t.orderId===id).sort((a,b)=>a.stage-b.stage);
 assert.equal((await sales(path+'order-file?id='+upload.body.id)).body.length,sourceBytes.length);
 assert.equal((await engineers[0](path+'order-file?id='+upload.body.id)).status,403);
 result=await management('/api/admin/command',{action:'reassign',id,version:order().version,leaderId:'ADM-L02',reason:'跨区域协助本单验收'});assert.equal(result.status,200,JSON.stringify(result.body));
 assert(!(await oldLeader(path+'leader')).body.orders.some(o=>o.id===id));assert((await leader(path+'leader')).body.orders.some(o=>o.id===id));
 assert.equal((await oldLeader('/api/admin/order-attachment?orderId='+id+'&fileId='+upload.body.id)).status,403);
 assert.equal((await leader('/api/admin/order-attachment?orderId='+id+'&fileId='+upload.body.id)).status,200);
 const deadline=Date.now()+20000;while(admin.shared.imaging.view(id).status!=='completed'&&Date.now()<deadline)await new Promise(r=>setTimeout(r,50));assert.equal(admin.shared.imaging.view(id).status,'completed');
 result=await leader(path+'leader-command',{action:'review-order',id,version:order().version,result:'approved',confirmedDeliveryDate:'2026-12-20'});assert.equal(result.status,200,JSON.stringify(result.body));
 result=await leader(path+'leader-command',{action:'assign-order',id,version:order().version,assignments:tasks().map(task=>({id:task.id,version:task.version,assignee:['LEADER-E-CAD','LEADER-E-CAD','LEADER-E-FEA','LEADER-E-PRINT'][task.stage],plannedDate:'2026-12-'+[14,16,18,20][task.stage]}))});assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal((await engineers[0](path+'task',{id:tasks()[1].id,action:'start',version:tasks()[1].version})).status,409);
 assert.equal((await engineers[0](path+'order-file?id='+upload.body.id)).status,200);
 const originalFiles=[];
 for(let stage=0;stage<4;stage++){
  const designer=engineers[stage<2?0:stage-1],tid=tasks()[stage].id;
  assert.equal((await designer(path+'task',{id:tid,action:'start',version:tasks()[stage].version})).status,200);
  const submit=async(threshold=300)=>{
   const f=await designer(path+'result-upload',{taskId:tid,file:{name:'成果-'+stage+'.stl',content:stl.toString('base64')}});
   assert.equal(f.status,200,JSON.stringify(f.body));
   const payload=fields=>({id:tid,action:'submit',version:tasks()[stage].version,artifact:{id:crypto.randomUUID(),version:'server',...fields}});
   let fields={fileId:f.body.id};
   if(stage===0){
    // A task with indexed source images must reject a standalone STL, even from its assignee.
    const before=tasks()[stage].version;
    const rejected=await designer(path+'task',payload(fields));
    assert.equal(rejected.status,threshold===300?422:409,JSON.stringify(rejected.body));
    assert.equal(tasks()[stage].version,before);
    assert(!admin.shared.state.artifacts.some(a=>a.fileId===f.body.id));
    const index=admin.shared.imaging.view(id),seriesId=index.defaultSeriesId;
    const generation=await designer(path+'reconstruction-generate',{taskId:tid,assetId:index.id,seriesId,method:'auto',threshold});
    assert.equal(generation.status,200,JSON.stringify(generation.body));
    const until=Date.now()+20000;
    let status;
    do {
     await new Promise(r=>setTimeout(r,100));
     status=await designer(path+'reconstruction-status?'+new URLSearchParams({taskId:tid,seriesId}));
     assert.equal(status.status,200,JSON.stringify(status.body));
    } while(status.body.job?.status==='processing'&&Date.now()<until);
    const {job,model}=status.body;
    assert.equal(job.id,generation.body.job.id);
    assert.equal(job.status,'completed',job.error);
    assert.equal(model.fileId,job.fileId);
    assert.equal(model.reconstruction.assetId,index.id);
    assert.equal(model.reconstruction.seriesId,seriesId);
    assert.equal(model.reconstruction.threshold,threshold);
    assert(model.reconstruction.triangles>0);
    fields={fileId:model.fileId,annotationRevision:model.annotationRevision};
   }else if(stage===1){
    fields=cadFixture(admin.shared,auth.accounts.find(a=>a.id==='LEADER-E-CAD'),tasks()[stage]);
   }else if(stage===2){
    // Reuse the exact approved tetrahedron, not the standalone STL uploaded above.
    assert.equal((await designer(path+'task',payload(fields))).status,422);
    const config=axialConfig();
    config.supports[0].faces=[0];
    config.loads[0].faces=[3];
    const q='?'+new URLSearchParams({taskId:tid});
    let revision=0;
    for(const action of ['check','mesh','solve','report']){
     if(action==='mesh'){
      const saved=await designer(path+'fea-save',{taskId:tid,revision,config});
      assert.equal(saved.status,200,JSON.stringify(saved.body));
      revision=saved.body.revision;
     }
     const start=await designer(path+'fea-run',{taskId:tid,revision,action});
     assert.equal(start.status,200,JSON.stringify(start.body));
     const until=Date.now()+125000;
     let job;
     do{
      await new Promise(resolve=>setTimeout(resolve,50));
      const status=await designer(path+'fea-status'+q);
      assert.equal(status.status,200);
      job=status.body.job;
     }while(['preparing','running'].includes(job.status)&&Date.now()<until);
     assert.equal(job.id,start.body.job.id);
     assert.equal(job.status,'completed',job.error);
     const current=await designer(path+'fea-project'+q);
     assert.equal(current.status,200);
     revision=current.body.revision;
    }
    const submitted=await designer(path+'fea-submit',{...payload({}),revision});
    assert.equal(submitted.status,200,JSON.stringify(submitted.body));
    return admin.shared.state.artifacts.filter(a=>a.taskId===tid).at(-1);
   }
   if(stage===3){
    assert.equal((await designer(path+'task',payload(fields))).status,422);
    const get=()=>designer(path+'print-project?'+new URLSearchParams({taskId:tid}));
    let current=await get();
    assert.equal(current.status,200,JSON.stringify(current.body));
    assert.equal(current.body.fea.taskId,tasks()[2].id);
    for(const action of ['slice','report']){
     const start=await designer(path+'print-run',{taskId:tid,revision:current.body.revision,action});
     assert.equal(start.status,200,JSON.stringify(start.body));
     const until=Date.now()+125000;
     do{
      await new Promise(r=>setTimeout(r,100));
      current=await get();
      assert.equal(current.status,200);
     }while(current.body.job.status==='running'&&Date.now()<until);
     assert.equal(current.body.job.id,start.body.job.id);
     assert.equal(current.body.job.status,'done',current.body.job.error);
    }
    const submitted=await designer(path+'print-submit',{taskId:tid,revision:current.body.revision});
    assert.equal(submitted.status,200,JSON.stringify(submitted.body));
    return admin.shared.state.artifacts.find(a=>a.id===submitted.body.resultId&&a.version===submitted.body.version);
   }
   const s=await designer(path+(stage===0?'reconstruction-submit':'task'),payload(fields));
   assert.equal(s.status,200,JSON.stringify(s.body));
   const submitted=admin.shared.state.artifacts.filter(a=>a.taskId===tid).at(-1);
   if(stage===0)assert.equal(submitted.fileId,fields.fileId);
   return submitted;
  };
  let artifact=await submit();
  assert.equal(artifact.reviewerId,reviewerId,'qualified order doctor is assigned automatically');
  assert.equal((await management(path+'review-result',{id:artifact.id,resultVersion:artifact.version,version:artifact.revision,result:'approved'})).status,403);
  assert.equal((await sales(path+'result-file?'+new URLSearchParams({resultId:artifact.id,version:artifact.version}))).status,403);
  assert((await reviewer(path+'reviewer')).body.artifacts.some(a=>a.id===artifact.id&&a.orderId===id&&a.businessNo===businessNo));
  const preview=(await reviewer(path+'result-preview?'+new URLSearchParams({resultId:artifact.id,version:artifact.version}))).body;
  if(stage===2){
   assert.equal(preview.file.type,'application/pdf');
   assert.equal(preview.artifact.isFea,true);
   const q=new URLSearchParams({taskId:tid,resultId:artifact.id,version:artifact.version});
   const analysis=(await reviewer(path+'fea-project?'+q)).body;
   assert(analysis.solution.maxStress>0);
   assert.equal(analysis.objects[0].model.positions.length,36);
   assert.equal((await reviewer(path+'fea-file?kind=report&'+q)).body.subarray(0,5).toString(),'%PDF-');
   assert.equal((await reviewer(path+'fea-file?kind=data&'+q)).body.solution.maxStress,analysis.solution.maxStress);
  }else if(stage===3){
   assert.equal(preview.file.type,'application/pdf');
   assert.equal(preview.artifact.isPrint,true);
   const q=new URLSearchParams({taskId:tid,resultId:artifact.id,version:artifact.version});
   const p=(await reviewer(path+'print-project?'+q)).body;
   assert.equal(p.models[0].model.positions.length,36);
   const layers=(await reviewer(path+'print-file?kind=layers&planId='+p.config.activeId+'&'+q)).body;
   assert(layers.length>0);
   assert.equal(layers.length,p.results[p.config.activeId].stats.layers);
  }else assert.equal(preview.model.positions.length,stage===0?artifact.reconstruction.triangles*9:36);
  if(stage===0){
   const returned=await reviewer(path+'review-result',{id:artifact.id,resultVersion:artifact.version,version:artifact.revision,result:'returned',reason:'请修改边界并重新提交。'});assert.equal(returned.status,200,JSON.stringify(returned.body));
   const old=structuredClone(admin.shared.state.artifacts.find(a=>a.id===artifact.id));
   assert.equal(tasks()[0].status,'审核退回');assert.equal((await engineers[0](path+'task',{id:tasks()[1].id,action:'start',version:tasks()[1].version})).status,409);
   assert.equal((await sales(path+'sales')).body.orders.find(o=>o.id===id).stages[0].status,'审核退回');
   assert.equal((await designer(path+'task',{id:tid,action:'start',version:tasks()[stage].version})).status,200);
   artifact=await submit(350);assert.notEqual(artifact.fileHash,old.fileHash);assert.equal(artifact.version,'V02');assert.deepEqual(admin.shared.state.artifacts.find(a=>a.id===old.id),old);
  }
  const approvedPayload={id:artifact.id,resultVersion:artifact.version,version:artifact.revision,result:'approved',reason:'已核对本次提交成果。'};
  const approved=await reviewer(path+'review-result',approvedPayload);assert.equal(approved.status,200,JSON.stringify(approved.body));const after=structuredClone(admin.shared.state);assert.equal((await reviewer(path+'review-result',approvedPayload)).status,200);assert.deepEqual(admin.shared.state,after);
  const formal=admin.shared.state.artifacts.find(a=>a.id===artifact.id);assert(formal.locked);originalFiles.push([formal.fileId,formal.fileHash]);
  const state=await view(),sale=(await sales(path+'sales')).body.orders.find(o=>o.id===id),lead=(await leader(path+'leader')).body;
  assert.equal(state.orders.find(o=>o.id===id).businessNo,businessNo);assert.equal(state.orders.find(o=>o.id===id).name,'手术导板');assert.equal(sale.name,'手术导板');assert.equal(lead.orders.find(o=>o.id===id).name,'手术导板');assert.equal((await designer(path+'designer')).body.tasks.find(t=>t.id===tid).title,'手术导板');assert.equal(lead.tasks.find(t=>t.id===tid).status,'已完成');assert.equal(sale.stages[stage].status,'已完成');assert.equal(state.assets.find(a=>a.id===artifact.id).reviewerId,reviewerId);
  assert.equal((await sales(path+'result-file?'+new URLSearchParams({resultId:artifact.id,version:artifact.version}))).status,200);
 }
 assert.equal(order().status,'处理中');assert.equal(order().production.status,'awaiting-production');
 assert.equal((await sales(path+'sales')).body.orders.find(o=>o.id===id).status,'处理中');assert.equal((await view()).orders.find(o=>o.id===id).status,'处理中');
 assert.equal(tasks()[2].inputArtifact.taskId,tasks()[1].id);assert.equal(tasks()[3].inputArtifact.taskId,tasks()[2].id);
 const restored=new AdminService({directory:join(dir,'admin'),authService:auth,now:()=>clock,leaderExamples:true});assert.equal(restored.shared.state.orders.find(o=>o.id===id).status,'处理中');assert.deepEqual(restored.shared.state.artifacts.filter(a=>a.orderId===id&&a.locked).map(a=>[a.fileId,a.fileHash]),originalFiles);
 for(const [fileId,fileHash]of originalFiles)assert.equal(createHash('sha256').update(readFileSync(join(dir,'unified-business','files',fileId+'.bin'))).digest('hex'),fileHash);
});
