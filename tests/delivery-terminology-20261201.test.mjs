import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryEventTitle} from '../src/deliveryTerminology.mjs';
import {auditChanges} from '../src/admin/dataAuditRules.mjs';

test('date-event presentation separates task and order titles without mutating audit facts or reviewer opinions',()=>{
 const records=[
  {id:'task-date',type:'plan-adjusted',title:'计划完成时间已调整',reason:'保留实际调整原因',at:'2026-12-01T04:00:00Z'},
  {id:'order-date',type:'order-review',title:'预计交付时间已确认',reason:'保留原审核意见',at:'2026-12-01T05:00:00Z'},
  {id:'review',type:'review-return',title:'审核退回',reason:'请核对任务交付范围',at:'2026-12-01T06:00:00Z'},
 ];
 const original=structuredClone(records),titles=records.map(e=>deliveryEventTitle(e.title,e.type));
 assert.deepEqual(titles,['任务预计交付时间已调整','订单预计交付时间已确认','审核退回']);
 assert.deepEqual(records,original);
 assert.equal(deliveryEventTitle('自定义的原始操作名称'),'自定义的原始操作名称');
});

test('audit changes keep requested, confirmed order and task dates distinct when all three differ',()=>{
 const event={before:{requestedDueDate:'2026-12-20',confirmedDeliveryDate:'2026-12-18',plannedDate:'2026-12-12'},after:{requestedDueDate:'2026-12-21',confirmedDeliveryDate:'2026-12-19',plannedDate:'2026-12-13'}},original=structuredClone(event),rows=auditChanges(event,{});
 assert.equal(new Set(rows.map(r=>r.label)).size,3);
 for(const [id,label,before,after]of[
  ['requestedDueDate','期望完成时间','2026-12-20','2026-12-21'],
  ['confirmedDeliveryDate','订单预计交付时间','2026-12-18','2026-12-19'],
  ['plannedDate','任务预计交付时间','2026-12-12','2026-12-13'],
 ])assert.deepEqual(rows.find(r=>r.id===id),{id,label,before,after});
 assert.deepEqual(event,original);
});
