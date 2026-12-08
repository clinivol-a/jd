import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationCategory,notificationCategories,notificationTone,filterNotifications,sortedNotifications} from '../src/notifications/notificationModel.mjs';
test('all roles share three tabs and distinguish review actions from other business events',()=>{
 assert.deepEqual(notificationCategories.map(c=>c.label),['全部','业务动态','审核通知']);
 for(const title of ['订单已提交审核','专业成果审核退回','医生档案审核通过','账号注册待审核'])assert.equal(notificationCategory(title),'review');
 for(const title of ['专业任务已分配','订单临近预计交付时间','任务预计交付时间已调整','医生档案已更新','客户资料已保存'])assert.equal(notificationCategory(title),'workflow');
 assert.equal(notificationCategory('个人资料已更新'),'workflow');assert.equal(notificationCategory('','review-pass'),'review');
 assert.equal(notificationTone('专业成果审核退回'),'warning');assert.equal(notificationTone('医生档案审核通过'),'success');assert.equal(notificationTone('专业任务已分配'),'info');
});
test('category and read state filter intersect while leaving source events and read flags intact',()=>{
 const rows=[{id:'a',at:'2026-12-01T04:00:00Z',category:'review',read:false},{id:'b',at:'2026-12-02T04:00:00Z',category:'workflow',read:false},{id:'c',at:'2026-12-02T03:00:00Z',category:'review',read:true}],before=structuredClone(rows);
 assert.deepEqual(filterNotifications(rows,'review','unread').map(n=>n.id),['a']);assert.deepEqual(filterNotifications(rows,'review','read').map(n=>n.id),['c']);assert.deepEqual(filterNotifications(rows,'all','unread').map(n=>n.id),['b','a']);assert.deepEqual(rows,before);
});
test('actual event timestamps sort newest first, unknown timestamps last and ties stay stable',()=>{
 const rows=[{id:'unknown',at:''},{id:'old',at:'2026-11-01'},{id:'b',at:'2026-12-02T04:00:00Z'},{id:'a',at:'2026-12-02T04:00:00Z'}];
 assert.deepEqual(sortedNotifications(rows).map(n=>n.id),['a','b','old','unknown']);assert.equal(rows[0].id,'unknown');
});
