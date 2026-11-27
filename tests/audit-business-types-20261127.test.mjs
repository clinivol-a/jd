import test from 'node:test';
import assert from 'node:assert/strict';
import {auditBusinessType,auditCategoryOptions,auditMatches,canonicalAuditCategory} from '../src/admin/dataAuditRules.mjs';
const state={orders:[{id:'order-1',businessNo:'CV-2026-0001'}],tasks:[{id:'task-1',orderId:'order-1'}],assets:[{id:'asset-1',orderId:'order-1'}],people:[{id:'person-1'}],hospitals:[{id:'hospital-1'}],doctors:[{id:'doctor-1'}],materials:[{id:'file-1',doctorId:'doctor-1'}],organizations:[{id:'org-1'}],applicationRoles:[{id:'role-1'}],approvals:[{id:'approval-1',type:'账号开通'}],shares:[{id:'share-1'}]};

test('generic historical categories split by actual event instead of sharing one invented module',()=>{
 const cases=[
  [{category:'任务调度',type:'assigned',objectId:'task-1'},'任务分配'],
  [{category:'任务调度',type:'started',objectId:'task-1'},'订单管理'],
  [{category:'任务调度',type:'review-pass',objectId:'task-1'},'专业成果查看'],
  [{category:'订单审核',type:'order-submit',objectId:'order-1'},'订单管理'],
  [{category:'订单审核',type:'order-review',objectId:'order-1'},'订单审核'],
  [{category:'机构与人员',title:'医院负责组长变更'},'医院管理'],
  [{category:'机构与成员',title:'成员岗位、角色与范围已更新'},'成员管理'],
  [{category:'机构与人员',title:'医生档案审核通过'},'医生档案审核'],
  [{category:'数据资产',title:'资产信息已导出'},'导出资产信息'],
  [{category:'数据资产',objectId:'asset-1'},'专业成果查看'],
  [{category:'文件访问',objectId:'file-1'},'医生档案审核'],
  [{category:'文件访问',objectId:'share-1'},'成果分享管理'],
  [{category:'所属组织',objectId:'org-1'},'组织管理'],
  [{category:'岗位配置',objectId:'role-1'},'岗位管理'],
  [{category:'账号审核',title:'历史审核记录',objectId:'person-1'},'账号注册审核'],
  [{category:'权限与审批',title:'管理权限已撤销'},'成员管理'],
  [{category:'权限与审批',title:'历史订单访问审批退回'},'权限申请审核']
 ];
 for(const [event,expected] of cases)assert.equal(auditBusinessType(event,state),expected,JSON.stringify(event));
});

test('login, registration, profile and security records keep their actual feature meaning',()=>{
 for(const [title,expected] of [['账号登录','登录'],['退出登录','登录'],['账号注册已提交审核','账号注册审核'],['个人资料更新','个人资料'],['密码修改','账户安全'],['账号安全事件','账户安全'],['管理员账号已初始化','成员管理']])assert.equal(auditBusinessType({category:'账号与登录',title},state),expected);
});

test('filter options contain only observed functional categories in the confirmed order',()=>{
 const events=[{category:'岗位配置'},{category:'所属组织'},{category:'数据资产',title:'资产信息已导出'},{category:'任务调度',type:'assigned'},{category:'账号与登录',title:'账号登录'},{category:'未知分类',title:'未识别事件'}];
 assert.deepEqual(auditCategoryOptions(events,state),['任务分配','组织管理','岗位管理','导出资产信息','登录']);
 assert.equal(canonicalAuditCategory('岗位配置'),'岗位管理');
 for(const legacy of ['任务调度','机构与人员','账号与登录','文件访问','业务操作','权限与审批'])assert.equal(canonicalAuditCategory(legacy),'');
});

test('table filtering and detail classification agree without changing original audit facts',()=>{
 const event={id:'audit-1',objectId:'task-1',title:'专业任务已分配',category:'任务调度',type:'assigned',at:'2026-11-27T10:00:00',actor:'赵启明',result:'成功',reason:'安排负责人'},before=JSON.stringify(event);
 assert(auditMatches(event,state,{category:'任务分配',query:'任务分配'}));assert(!auditMatches(event,state,{category:'订单审核'}));
 assert.equal(auditBusinessType(event,state),'任务分配');assert.equal(JSON.stringify(event),before);
 assert.equal(auditBusinessType({category:'业务操作',title:'未识别事件',objectId:'unknown'},state),'-');
});
