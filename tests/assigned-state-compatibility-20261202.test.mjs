import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {UnifiedBusinessService} from '../server/unified/service.mjs';
import {restoreAssignedRootStates,canAdjustTaskAssignment,taskWorkOpenedAt} from '../server/unified/orderAssignment.mjs';
const fixture=()=>({orders:[{id:'o',projectId:'p',status:'处理中',businessNo:'CV-2026-0030'}],projects:[{id:'p',orderId:'o',taskIds:['root','cad']}],tasks:[{id:'root',orderId:'o',projectId:'p',stage:0,status:'未开始',assignee:'engineer',plannedDate:'2026-12-09',version:2,review:[]},{id:'cad',orderId:'o',projectId:'p',stage:1,upstreamId:'root',status:'未开始',assignee:'engineer',version:2,review:[]}],events:[{id:'assigned-root',orderId:'o',taskId:'root',type:'assigned',assignee:'engineer',at:'2026-12-01T02:49:00Z'}],artifacts:[],files:[]});
test('unopened automatic legacy activation returns to unstarted without changing assignment, dates or history',()=>{
 const state=fixture(),before=structuredClone(state);
 Object.assign(state.tasks[0],{status:'进行中',assignmentActivated:true});
 assert.equal(restoreAssignedRootStates(state),true);
 assert.deepEqual(state.tasks[0],{...before.tasks[0],version:3});
 assert.deepEqual(state.tasks[1],before.tasks[1]);
 for(const key of ['orders','projects','events','artifacts','files'])assert.deepEqual(state[key],before[key]);
 assert.equal(taskWorkOpenedAt(state,state.tasks[0]),undefined);
 assert.equal(canAdjustTaskAssignment(state,state.tasks[0]),true);
 const saved=structuredClone(state);assert.equal(restoreAssignedRootStates(state),false);assert.deepEqual(state,saved);
 state.events.push({type:'started',taskId:'root',at:'2026-12-02T05:00:00Z'});
 assert.equal(taskWorkOpenedAt(state,state.tasks[0]),'2026-12-02T05:00:00Z');assert.equal(canAdjustTaskAssignment(state,state.tasks[0]),false);
});
test('partial allocations, unrelated evidence and pre-acceptance or terminal orders are never activated',()=>{
 for(const modify of [s=>s.tasks[1].assignee=null,s=>s.events=[],s=>s.events[0].orderId='other',s=>s.events[0].assignee='other',...['草稿','待审核','审核退回','已完成','已取消'].map(status=>s=>s.orders[0].status=status)]){
  const state=fixture();modify(state);const before=structuredClone(state);assert.equal(restoreAssignedRootStates(state),false);assert.deepEqual(state,before);
 }
});
test('started, reviewing, returned, completed and tasks with work or results preserve their existing facts',()=>{
 for(const modify of [s=>s.tasks[0].workOpenedAt='2026-12-01T04:00:00Z',s=>s.events.push({taskId:'root',type:'started',at:'2026-12-01T04:00:00Z'}),s=>s.tasks[0].workNotes='existing work',s=>s.tasks[0].review=[{status:'已提交审核'}],s=>s.artifacts=[{taskId:'root',id:'result'}],s=>s.files=[{taskId:'root',purpose:'result'}],...['进行中','待审核','审核退回','已完成'].map(status=>s=>s.tasks[0].status=status)]){
  const state=fixture();modify(state);const before=structuredClone(state);assert.equal(restoreAssignedRootStates(state),false);assert.deepEqual(state,before);
  if(state.tasks[0].status==='未开始'){
   Object.assign(state.tasks[0],{status:'进行中',assignmentActivated:true});
   const inProgress=structuredClone(state);
   assert.equal(restoreAssignedRootStates(state),false);
   assert.deepEqual(state,inProgress);
  }
 }
});
test('root may be the first requested non-reconstruction stage; upstream tasks remain blocked',()=>{
 const state=fixture();state.tasks[0].stage=1;state.tasks[1].stage=2;state.events[0]={...state.events[0],assignee:undefined,after:{assignee:'engineer'}};
 assert.equal(restoreAssignedRootStates(state),false);assert.equal(state.tasks[0].status,'未开始');assert.equal(state.tasks[1].status,'未开始');
});
test('startup persists the compatibility once and explicit start creates one real start without unlocking downstream',t=>{
 const directory=mkdtempSync(join(tmpdir(),'cv-assigned-compat-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const state={schema:1,source:'isolated-shared',sequences:{},...fixture()};state.orders[0].version=1;Object.assign(state.tasks[0],{status:'进行中',assignmentActivated:true});
 writeFileSync(join(directory,'state.json'),JSON.stringify(state));
 let service=new UnifiedBusinessService({directory});t.after(()=>service.imaging.close());
 assert.equal(service.state.tasks[0].status,'未开始');assert.equal(service.state.tasks[0].version,3);
 const persisted=readFileSync(join(directory,'state.json'),'utf8');service.imaging.close();service=new UnifiedBusinessService({directory});
 assert.equal(readFileSync(join(directory,'state.json'),'utf8'),persisted);
 const actor={id:'engineer',name:'Existing engineer',role:'designer',status:'approved',permissions:['projects:own','reconstruction','cad','fea','print3d']};
 service.taskCommand(actor,{id:'root',version:3,action:'start'});assert.equal(service.state.tasks[0].status,'进行中');assert(service.state.tasks[0].workOpenedAt);
 assert.equal(service.state.events.filter(e=>e.type==='started').length,1);
 service.taskCommand(actor,{id:'root',version:service.state.tasks[0].version,action:'start'});assert.equal(service.state.events.filter(e=>e.type==='started').length,1);
 assert.throws(()=>service.taskCommand(actor,{id:'cad',version:2,action:'start'}),/上游正式成果/);
 assert.equal(service.state.tasks[1].status,'未开始');assert.deepEqual(service.state.events[0],state.events[0]);
});

test('legacy automatic activation with saved work on disk never discards progress',async t=>{
 const {createHash}=await import('node:crypto');
 const {mkdirSync}=await import('node:fs');
 const directory=mkdtempSync(join(tmpdir(),'cv-assigned-saved-'));
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const state=fixture(),task=state.tasks[0];
 Object.assign(task,{status:'进行中',assignmentActivated:true});
 const dir=join(directory,'reconstruction-projects','saves');
 mkdirSync(dir,{recursive:true});
 const key=createHash('sha256').update(JSON.stringify([task.assignee,task.id])).digest('hex');
 writeFileSync(join(dir,key+'.json'),'{}');
 assert.equal(restoreAssignedRootStates(state,directory),false);
 assert.equal(task.status,'进行中');
});
