import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTsModule} from './helpers/loadTsModule.mjs';
const {currentDoctorReview}=await loadTsModule('src/doctor/navigation.ts');

function setup(stage=0){
 const old={id:'old-result',version:'V01',orderId:'order',taskId:'task',stage,reviewStatus:'审核退回',canReview:false};
 const pending={...old,id:'new-result',version:'V02',reviewStatus:'待审核',canReview:true};
 const data={cases:[{id:'order',stageSummaries:[{taskId:'task',stage,currentResult:{id:pending.id,version:pending.version}}]}],artifacts:[old,pending],events:[]};
 return {old,pending,data};
}

for(let stage=0;stage<4;stage++)test(`stage ${stage}: an open returned version follows the resubmitted pending result`,()=>{
 const {old,pending,data}=setup(stage),before=structuredClone(data);
 assert.equal(currentDoctorReview(data,old),pending);
 assert.equal(currentDoctorReview(data,pending),pending);
 assert.deepEqual(data,before,'navigation must not change decisions, comments or versions');
});

test('explicit historical decisions keep their original version even during a new review',()=>{
 const {old,data}=setup();
 assert.equal(currentDoctorReview(data,old,'return-event'),old);
});

test('completed, returned, unauthorized or missing results cannot acquire pending review actions',()=>{
 for(const mutate of [x=>x.pending.canReview=false,x=>x.pending.reviewStatus='审核通过',x=>x.pending.reviewStatus='审核退回',x=>x.data.artifacts.pop(),x=>x.data.cases[0].stageSummaries[0].currentResult=null]){
  const x=setup();mutate(x);assert.equal(currentDoctorReview(x.data,x.old),x.old);
 }
 const {data}=setup();assert.equal(currentDoctorReview(data,undefined),undefined);
});

test('current-result references never switch to another order, task, stage or version',()=>{
 for(const mutate of [x=>x.pending.orderId='other',x=>x.pending.taskId='other',x=>x.pending.stage=1,x=>x.pending.version='V03',x=>x.data.cases[0].stageSummaries[0].taskId='other']){
  const x=setup();mutate(x);assert.equal(currentDoctorReview(x.data,x.old),x.old);
 }
});
