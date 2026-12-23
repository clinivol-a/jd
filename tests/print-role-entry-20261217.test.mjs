import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadTsModule } from './helpers/loadTsModule.mjs'
import { executionProjection } from '../server/unified/printExecutionState.mjs'

const { printStageProgress, printTaskAction } = await loadTsModule('src/business/printProgress.ts')
const { taskAction, canEnter } = await loadTsModule('src/projects/projectModel.ts')
const task = {
  id: 'p', orderId: 'o', stage: 3, taskType: '3D 打印', status: '已完成', assignee: 'd',
  accessible: true, sharedBusiness: true, submissions: [{ isPrint: true }],
  approvedModel: { id: 'approved', version: 'V02' },
}
const actor = {
  id: 'd', status: 'approved', role: 'designer', permissions: ['projects:own'], printExecution: true,
  designPermissions: ['print3d'], scope: ['h'],
}
const planApproval = { taskId: task.id, resultId: task.approvedModel.id, version: task.approvedModel.version }
const order = { id: 'o', hospitalId: 'h', status: '处理中', production: { planApproval } }
const state = { orders: [order] }

test('准备、审核、修改沿用设计任务状态，方案通过后由执行授权决定入口', () => {
  assert.equal(taskAction({ ...task, status: '未开始' }), '开始设计')
  assert.equal(taskAction({ ...task, status: '进行中', workOpenedAt: '2026-12-17' }), '继续设计')
  assert.equal(taskAction({ ...task, status: '待审核' }), '查看成果')
  assert.equal(taskAction({ ...task, status: '审核退回' }), '继续设计')
  assert.equal(taskAction(task), '查看成果')
  const approved = { ...task, ...executionProjection(state, task, actor) }
  assert.equal(taskAction(approved), '创建打印任务')
  assert.equal(printTaskAction(approved).entry, 'create')
  assert.equal(canEnter({ ...approved, accessible: false }, [approved]), false)
  for (const change of [{ accessible: false }, { taskType: '有限元分析' }, { submissions: [] },
      { submissions: [{ isPrint: false }] }, { sharedBusiness: false }]) {
    assert.equal(taskAction({ ...approved, ...change }), '查看成果')
  }
  for (const change of [{ role: 'doctor' }, { printExecution: false }, { designPermissions: [] },
      { status: 'disabled' }, { permissions: [] }, { scope: ['h2'] }, { id: 'someone-else' }]) {
    assert.equal(taskAction({ ...task, ...executionProjection(state, task, { ...actor, ...change }) }), '查看成果')
  }
  assert.deepEqual(executionProjection(state, { ...task, approvedModel: { id: 'old', version: 'V01' } }, actor), {})
  assert.deepEqual(executionProjection(state, { ...task, status: '待审核' }, actor), {})
})

test('执行进度独立于设计状态，角色摘要不泄露任务编号、设备资料或执行操作', () => {
  const expected = [
    ['pending', '继续打印任务', 'progress', '打印任务待执行'],
    ['sending', '查看打印进度', 'progress', '等待设备接收'],
    ['printing', '查看打印进度', 'progress', '打印中'],
    ['paused', '查看打印进度', 'progress', '打印已暂停'],
    ['unknown', '查看打印进度', 'progress', '打印状态待确认'],
    ['failed', '查看打印记录', 'record', '打印失败'],
    ['cancelled', '查看打印记录', 'record', '打印已取消'],
    ['completed', '查看打印记录', 'record', '打印完成'],
  ]
  for (const [status, label, entry, description] of expected) {
    const job = { id: 'j', taskId: 'p', resultId: 'approved', status, mode: 'test', deviceId: 'hidden' }
    const current = { ...state, printExecutions: [{ ...job, status: 'completed', resultId: 'old' }, job] }
    const designer = { ...task, ...executionProjection(current, task, actor) }
    assert.equal(taskAction(designer), label)
    assert.equal(printTaskAction(designer).entry, entry)
    const { printExecution } = executionProjection(current, task)
    assert.deepEqual(printExecution, { status, mode: 'test' })
    assert.equal(printStageProgress(3, task.status, printExecution), '测试 · ' + description)
    assert.equal(printStageProgress(3, task.status, { ...printExecution, mode: 'production' }), description)
    assert.equal(printStageProgress(2, task.status, printExecution), undefined)
  }
  assert.equal(printStageProgress(3, '待审核'), '打印方案待审核')
  assert.equal(printStageProgress(3, '审核退回'), '打印方案已退回，待修改')
  assert.equal(printStageProgress(3, '已完成', executionProjection(state, task).printExecution), '打印方案已通过，待打印')
  assert.equal(printStageProgress(3, '已完成'), undefined)
  assert.equal(task.status, '已完成')
  assert.equal(order.status, '处理中')
})
