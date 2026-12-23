import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';
import {leaderCommand,leaderSnapshot} from '../server/leader/service.mjs';
import {alignInitialAssignmentExamples} from '../server/leader/assignmentExamples.mjs';
import {initialAssignment} from './helpers/initialAssignment.mjs';
const now=Date.parse('2026-12-01T04:00:00Z');
function setup(t){const dir=mkdtempSync(join(tmpdir(),'cv-order-assign-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const auth=new AuthService({directory:join(dir,'auth'),mode:'local',demoMode:true,now:()=>now});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});const service=new AdminService({directory:join(dir,'admin'),authService:auth,now:()=>now,leaderExamples:true}),leader=auth.accounts.find(a=>a.id==='ADM-L01'),order=service.shared.state.orders.find(o=>o.id==='LEADER-V38-unassigned'),task=service.shared.state.tasks.find(t=>t.orderId===order.id);return {dir,auth,service,leader,order,task};}
test('assignment validates every submitted stage and commits the requested batch atomically, then survives reload and exact retry',t=>{
 const {service:s,leader,task}=setup(t),input=initialAssignment(s,task,{plannedDate:'2026-12-10'}),before=structuredClone(s.shared.state);
 for(const rows of [[],[{...input.assignments[0],id:'unknown'}],[input.assignments[0],input.assignments[0]],input.assignments.map((r,i)=>i?{...r,plannedDate:'2026-12-99'}:r),input.assignments.map((r,i)=>i?{...r,version:r.version+1}:r),input.assignments.map((r,i)=>i?{...r,assignee:'LEADER-E-FEA'}:r)]){
  assert.throws(()=>leaderCommand(s,leader,{...input,assignments:rows}));s.shared.reload();assert.deepEqual(s.shared.state,before);
 }
 const result=leaderCommand(s,leader,input);assert.equal(result.change,'order-assigned');assert(s.shared.state.tasks.filter(t=>t.orderId===task.orderId).every(t=>t.assignee&&t.status==='未开始'));const own=s.shared.designerSnapshot(s.authService.accounts.find(a=>a.id==='LEADER-E-CAD'));assert(own.tasks.filter(t=>t.orderId===task.orderId).every(t=>t.projectStatus==='未开始'));assert(!s.shared.state.events.some(e=>e.orderId===task.orderId&&e.type==='started'));const saved=structuredClone(s.shared.state);leaderCommand(s,leader,input);assert.deepEqual(s.shared.state,saved);s.shared.reload();assert.deepEqual(s.shared.state,saved);assert.equal(new Set(s.shared.state.events.filter(e=>e.orderId===task.orderId&&e.initialOrderAssignment).map(e=>e.batchId)).size,1);
 assert.throws(()=>leaderCommand(s,leader,{...input,assignments:input.assignments.map(r=>({...r,plannedDate:'2026-12-09'}))}),e=>e.status===409);
});
test('one-stage assignment permits explicit root start, still blocks CAD and protects started work',t=>{
 const {service:s,leader,auth,task}=setup(t),engineer=auth.accounts.find(a=>a.id==='LEADER-E-CAD');
 leaderCommand(s,leader,{action:'assign-task',id:task.id,version:task.version,assignee:engineer.id,plannedDate:'2026-12-10'});
 const rows=()=>s.shared.state.tasks.filter(t=>t.orderId===task.orderId);
 const root=rows().find(t=>t.stage===0);
 assert.equal(root.status,'未开始');
 assert.equal(rows().find(t=>t.stage===1).assignee,null);
 s.shared.taskCommand(engineer,{id:root.id,version:root.version,action:'start'});
 const current=rows().find(t=>t.stage===0);
 assert.equal(current.status,'进行中');
 const input=initialAssignment(s,current,{plannedDate:'2026-12-10'});
 leaderCommand(s,leader,{...input,assignments:input.assignments.filter(r=>r.id!==root.id)});
 const cad=rows().find(t=>t.stage===1);
 assert.throws(()=>s.shared.taskCommand(engineer,{id:cad.id,version:cad.version,action:'start'}),/上游正式成果/);
 assert.throws(()=>leaderCommand(s,leader,{action:'assign-task',id:root.id,version:current.version,assignee:'chen-yu',plannedDate:'2026-12-10',reason:'调配'}),/不能重新分配/);
});
test('unstarted stage adjustment requires a reason; foreign leader, disabled assignee and admin cannot batch assign',t=>{
 const {service:s,leader,auth,task}=setup(t),input=initialAssignment(s,task,{plannedDate:'2026-12-10'});assert.throws(()=>leaderCommand(s,auth.accounts.find(a=>a.id==='ADM-L02'),input),e=>e.status===403);assert.throws(()=>leaderCommand(s,auth.accounts.find(a=>a.role==='super_admin'),input),e=>e.status===403);const engineer=auth.accounts.find(a=>a.id==='LEADER-E-CAD');engineer.status='disabled';assert.throws(()=>leaderCommand(s,leader,input),e=>e.status===403);engineer.status='approved';leaderCommand(s,leader,input);const row=s.shared.state.tasks.find(t=>t.orderId===task.orderId&&t.stage===1),adjust={action:'assign-task',id:row.id,version:row.version,assignee:row.assignee,plannedDate:'2026-12-09'};assert.throws(()=>leaderCommand(s,leader,adjust),/调整原因/);leaderCommand(s,leader,{...adjust,reason:'协调阶段交期'});assert.equal(s.shared.state.events.at(-1).type,'plan-adjusted');assert(s.shared.state.tasks.filter(t=>t.orderId===row.orderId).every(t=>t.assignee));
});
test('prepared returned scenario is fully allocated; legacy fixture correction preserves clinical history and skips user changes',t=>{
 const {service:s,leader}=setup(t),o=s.shared.state.orders.find(o=>o.id==='LEADER-V38-result-returned');assert(s.shared.state.tasks.filter(t=>t.orderId===o.id).every(t=>t.assignee));const reviews=structuredClone(s.shared.state.tasks.find(t=>t.orderId===o.id&&t.stage===0).review),ids=s.shared.state.tasks.filter(t=>t.orderId===o.id).map(t=>t.id);s.shared.transaction(()=>{const cad=s.shared.state.tasks.find(t=>t.orderId===o.id&&t.stage===1);cad.assignee=null;s.shared.state.events=s.shared.state.events.filter(e=>!(e.taskId===cad.id&&e.type==='assigned'));delete s.shared.state.orders.find(r=>r.id===o.id).initialAssignment;});alignInitialAssignmentExamples(s);assert(s.shared.state.tasks.find(t=>t.orderId===o.id&&t.stage===1).assignee);assert.deepEqual(s.shared.state.tasks.find(t=>t.orderId===o.id&&t.stage===0).review,reviews);assert.deepEqual(s.shared.state.tasks.filter(t=>t.orderId===o.id).map(t=>t.id),ids);const after=structuredClone(s.shared.state);alignInitialAssignmentExamples(s);assert.deepEqual(s.shared.state,after);
 s.shared.transaction(()=>{const cad=s.shared.state.tasks.find(t=>t.orderId===o.id&&t.stage===1);cad.assignee=null;delete s.shared.state.orders.find(r=>r.id===o.id).initialAssignment;s.shared.event(leader,o,'计划完成时间已调整','plan-adjusted',{taskId:cad.id});});const edited=structuredClone(s.shared.state);alignInitialAssignmentExamples(s);assert.deepEqual(s.shared.state,edited);
});

test('a stage is adjustable until explicit start; denied adjustments preserve all business records',t=>{
 const {service:s,leader,task}=setup(t);leaderCommand(s,leader,initialAssignment(s,task,{plannedDate:'2026-12-10'}));
 const assigned=s.shared.state.tasks.find(t=>t.id===task.id);
 assert.equal(assigned.status,'未开始');
 assert(!assigned.workOpenedAt);
 assert(!s.shared.state.events.some(e=>e.taskId===assigned.id&&e.type==='started'));
 assert.equal(leaderSnapshot(s,leader).tasks.find(t=>t.id===assigned.id).canAdjustAssignment,true);
 s.shared.taskCommand(s.authService.accounts.find(a=>a.id===assigned.assignee),{id:assigned.id,version:assigned.version,action:'start'});
 const current=s.shared.state.tasks.find(t=>t.id===task.id);
 assert.equal(current.status,'进行中');
 assert(current.workOpenedAt);
 assert.equal(leaderSnapshot(s,leader).tasks.find(t=>t.id===current.id).canAdjustAssignment,false);
 const before=structuredClone(s.shared.state);
 for(const change of [{assignee:'chen-yu',plannedDate:current.plannedDate},{assignee:current.assignee,plannedDate:'2026-12-09'},{assignee:'chen-yu',plannedDate:'2026-12-09'},{assignee:current.assignee,plannedDate:current.plannedDate}]){
  assert.throws(()=>leaderCommand(s,leader,{action:'assign-task',id:current.id,version:current.version,reason:'调整分配',...change}),e=>e.status===409&&/不能重新分配/.test(e.message));
  assert.deepEqual(s.shared.state,before);
 }
});

test('omitted owner preserves assignment on date changes and invalid owners remain actionable until corrected',t=>{
 const {service:s,leader,task,auth}=setup(t);
 const read=()=>leaderSnapshot(s,leader).tasks.find(row=>row.id===task.id);
 const input=initialAssignment(s,task,{plannedDate:''});
 const row=input.assignments.find(row=>row.id===task.id);
 assert.equal(read().assignmentPending,true);
 assert.throws(()=>leaderCommand(s,leader,{...input,assignments:[{...row,assignee:false}]}));
 leaderCommand(s,leader,{...input,assignments:[row]});
 assert.equal(read().assignmentPending,false);
 const plan={action:'assign-task',id:task.id,version:read().version,plannedDate:'2026-12-08',reason:'更新计划'};
 leaderCommand(s,leader,plan);
 leaderCommand(s,leader,plan);
 assert.equal(read().plannedDate,'2026-12-08');
 assert.equal(read().assignee,row.assignee);
 assert.equal(read().status,'未开始');
 const account=auth.accounts.find(a=>a.id===row.assignee);
 account.status='disabled';
 assert.equal(read().assignmentPending,true);
 assert.equal(read().assigneeValid,false);
 assert.equal(read().assignee,row.assignee);
});

test('cancelled and completed orders drop the pending item and a new unassignment has a fresh identity',async()=>{
 const {leaderNotifications,dashboardCounts}=await import('../src/leader/leaderRules.mjs');
 const {assignmentProjection}=await import('../server/unified/orderAssignment.mjs');
 const order={id:'order',projectId:'project',leaderId:'leader',status:'处理中',businessNo:'CV-2026-0050'};
 const task={id:'task',orderId:order.id,projectId:order.projectId,status:'未开始',stage:0,assignee:null};
 const events=[{id:'accept',type:'order-review',orderId:order.id,at:new Date(now).toISOString()}];
 const state={orders:[order],tasks:[task],events};
 function check(count) {
  const tasks=[{...task,...assignmentProjection(state,task,[])}];
  const pending=leaderNotifications(state.orders,tasks,events,now,'leader').filter(n=>n.type==='pending-assignment');
  assert.equal(pending.length,count);
  assert.equal(dashboardCounts(state.orders,tasks,now).unassigned,count);
  return pending[0]?.id;
 }
 const original=check(1);
 assert.equal(check(1),original);
 events.push({...events[0],type:'assignee-adjusted',taskId:task.id,id:'clear'});
 assert.notEqual(check(1),original);
 for(const status of ['已取消','已完成']){order.status=status;check(0)}
});
