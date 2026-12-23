import test from 'node:test';import assert from 'node:assert/strict';import {activateDownstreamTasks} from '../server/unified/taskActivation.mjs';
const at='2026-12-04T07:16:11.818Z';
const fixture=()=>({orders:[{id:'order',projectId:'project',status:'处理中'}],tasks:[{id:'recon',orderId:'order',projectId:'project',stage:0,status:'已完成',assignee:'designer',approvedModel:{id:'approved',version:'V03'}},{id:'cad',orderId:'order',projectId:'project',stage:1,upstreamId:'recon',status:'未开始',assignee:'designer',version:2,review:[]},{id:'fea',orderId:'order',projectId:'project',stage:2,upstreamId:'cad',status:'未开始',assignee:'designer',version:2,review:[]}],artifacts:[{id:'approved',version:'V03',taskId:'recon',orderId:'order',projectId:'project',stage:0,reviewStatus:'审核通过',locked:true,lockedAt:at}],events:[{id:'pass',type:'review-pass',taskId:'recon',orderId:'order',resultId:'approved',resultVersion:'V03',at}],files:[]});
test('approval unlocks only the immediate child without starting it with its exact formal input',()=>{const s=fixture(),before=structuredClone(s);assert.deepEqual(activateDownstreamTasks(s,s.tasks[0],at),['cad']);assert.deepEqual(s.tasks[1],{...before.tasks[1],status:'未开始',version:3,updatedAt:at,inputArtifact:{id:'approved',version:'V03',taskId:'recon',projectId:'project',orderId:'order'}});assert.deepEqual(s.tasks[2],before.tasks[2]);for(const key of ['orders','artifacts','events','files'])assert.deepEqual(s[key],before[key]);assert(!s.tasks[1].workOpenedAt);const saved=structuredClone(s);assert.deepEqual(activateDownstreamTasks(s,s.tasks[0],at),[]);assert.deepEqual(s,saved)});
test('unassigned stages retain the locked input and do not prevent immediate downstream readiness',()=>{
 for(const unassigned of [1,2]){
  const s=fixture();
  s.tasks[unassigned].assignee=null;
  assert.deepEqual(activateDownstreamTasks(s,s.tasks[0],at),['cad']);
  assert.equal(s.tasks[1].inputArtifact.id,'approved');
  assert.equal(s.tasks[1].status,'未开始');
  assert.equal(s.tasks[unassigned].assignee,null);
  assert.equal(s.tasks[2].inputArtifact,undefined);
 }
});
test('missing approval and unrelated or existing inputs do not activate downstream work',()=>{for(const change of[s=>s.tasks[0].status='待审核',s=>s.artifacts[0].locked=false,s=>s.artifacts[0].reviewStatus='待审核',s=>s.artifacts[0].version='V02',s=>s.artifacts[0].projectId='foreign',s=>s.tasks[1].projectId='foreign',s=>s.tasks[1].inputArtifact={id:'previous',version:'V01'},s=>s.orders[0].status='已完成']){const s=fixture();change(s);const before=structuredClone(s);assert.deepEqual(activateDownstreamTasks(s,s.tasks[0],at),[]);assert.deepEqual(s,before)}});
test('activation never rewrites existing work or invents a designer start',()=>{for(const change of[s=>s.tasks[1].workOpenedAt=at,s=>s.events.push({type:'started',taskId:'cad',at}),s=>s.tasks[1].review=[{status:'已提交审核'}],s=>s.tasks[1].workNotes='已保存工作',s=>s.files.push({taskId:'cad',purpose:'result'}),s=>s.artifacts.push({taskId:'cad'}),...['进行中','待审核','审核退回','已完成'].map(status=>s=>s.tasks[1].status=status)]){const s=fixture();change(s);const before=structuredClone(s);assert.deepEqual(activateDownstreamTasks(s,s.tasks[0],at),[]);assert.deepEqual(s,before)}});
