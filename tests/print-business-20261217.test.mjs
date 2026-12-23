// Isolated service regressions. The separate printFlow acceptance run uses the actual CT archive.
import test from 'node:test'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { createArtifactManager } from '../scripts/local-artifacts.mjs'
import { UnifiedBusinessService } from '../server/unified/service.mjs'
import {
  printProject, printFile, printSave, printRun, printSubmit, printCancel, printDevice,
} from '../server/unified/print.mjs'
import { assignReviewer, reviewResult } from '../server/unified/professionalReview.mjs'
import { reviewCommentCommand, reviewCollaboration } from '../server/unified/reviewCollaboration.mjs'
import { taskInputPreview } from '../server/unified/taskInput.mjs'
import { prepareFeaOrder, boxObject } from './helpers/feaFixture.mjs'
import { loadTsModule } from './helpers/loadTsModule.mjs'
import { doctorSnapshot } from '../server/doctor/service.mjs'

const doctor = { id: 'doctor', name: '医生', role: 'doctor', status: 'approved',
  permissions: ['professional:review'], reviewStages: [0, 1, 2, 3] }
const reviewer = { ...doctor, id: 'expert', name: '专业审核人', role: 'member', reviewStages: [3] }
const engineer = { id: 'analyst', name: '分析师', role: 'designer', status: 'approved', permissions: ['projects:own','fea'] }
const designer = { ...engineer, id: 'original', permissions: ['projects:own','reconstruction','cad'] }
const printer = { ...engineer, id: 'print', permissions: ['projects:own','print3d'] }
const admin = { id: 'admin', role: 'super_admin', status: 'approved', permissions: ['orders:read','tasks:assign'] }

function setup(directory, omitAnalysis = true) {
  const create = () => new UnifiedBusinessService({ directory, directoryProvider: () => ({
    hospitals: [{ id: 'h', status: '已启用' }], doctors: [{ id: 'd', hospitalId: 'h', status: '审核通过' }],
    people: [{ ...doctor, role: '医生', status: '已启用' }, { ...reviewer, status: '已启用' }],
  }) })
  const s = create()
  s.transaction(() => {
    s.state.doctorBindings = [{ id: 'bind', doctorId: 'd', hospitalId: 'h', accountId: doctor.id,
      status: 'verified', verifiedBy: 'super', verifiedAt: new Date().toISOString() }]
  })
  const { orderId, printTaskId: taskId, taskIds } = prepareFeaOrder(s, {
    doctor, engineer, designer, printer, objects: [boxObject(),boxObject('second', 35)],
  })
  const task = () => s.state.tasks.find(t => t.id === taskId)
  if (omitAnalysis) {
    s.transaction(() => {
      s.state.orders.find(o => o.id === orderId).plannedStages.splice(2, 1)
      s.state.tasks = s.state.tasks.filter(t => t.id !== taskIds[2])
      task().upstreamId = taskIds[1]
      s.state.projects.find(p => p.orderId === orderId).taskIds.splice(2, 1)
    })
    s.taskCommand(printer, { id: taskId, action: 'start', version: task().version })
  }
  const get = () => printProject(s, printer, { taskId })
  const save = ({ revision, config }) => printSave(s, printer, { taskId, revision, config })
  const wait = async (p, expected = 'done') => {
    const jobId = p.job.id
    const deadline = Date.now() + 125000
    while (p.job.status === 'running' && Date.now() < deadline) {
      await pause(50)
      p = get()
    }
    assert.equal(p.job.id, jobId)
    assert.equal(p.job.status, expected, p.job.error)
    return p
  }
  const run = async ({ revision }, action) => wait(printRun(s, printer, { taskId, revision, action }))
  const submit = ({ revision }) => ({ taskId, ...printSubmit(s, printer, { taskId, revision }) })
  return { s, taskId, task, create, get, save, run, submit, wait }
}

test('print requires exact upstream approval, ownership and a valid project configuration', () => {
  const pending = setup(undefined, false)
  assert.throws(pending.get, { status: 409 })
  const { s, task, get, save, taskId } = setup()
  for (const who of [designer, doctor, reviewer, { ...printer, permissions: ['projects:own'] }])
    assert.throws(() => printProject(s, who, { taskId }), { status: 403 })
  const p = get()
  assert.equal(p.fea, undefined)
  assert.deepEqual(p.models, taskInputPreview(s, printer, taskId).models)
  assert.deepEqual(p.models.map(m => m.name), ['拉伸试件', '独立样件'])
  assert.equal(p.config.plans[0].instances.length, 2)
  assert.throws(() => printFile(s, printer, { taskId, kind: 'fea-report' }), { status: 404 })
  for (const mutate of [
    v => v.instances[0].objectId = 'foreign',
    v => v.instances[1].id = v.instances[0].id,
    v => v.instances[1].position[2] = NaN,
    v => v.settings.nozzle = 0.1,
    v => v.settings.bed = [1, 1, 1],
    v => v.settings.speed = 10000,
    v => v.settings.infill = '100',
    v => v.settings.angle = 45.5,
    v => v.add.push([1,2]),
    v => v.id = '__proto__',
  ]) {
    const draft = structuredClone(p)
    mutate(draft.config.plans[0])
    draft.config.activeId = draft.config.plans[0].id
    assert.throws(() => save(draft), { status: 422 })
  }
  const clean = printSave(s, printer, { ...p, taskId, results: { 'plan-1': { report: true, stats: {} } } })
  assert.deepEqual(clean.results, {})
  assert.throws(() => save(p), { status: 409 })
  const running = printRun(s, printer, { taskId, revision: clean.revision, action: 'check' })
  assert.throws(() => save(running), { status: 409 })
  assert.throws(() => printCancel(s, printer, { taskId, jobId: 'wrong' }), { status: 409 })
  assert.equal(printCancel(s, printer, { taskId, jobId: running.job.id }).job.status, 'cancelled')
  task().inputArtifact.orderId = 'foreign'
  assert.throws(get, { status: 409 })
})

test('stale files and stale device jobs cannot be used or submitted', async () => {
  const { s, get, save, run, submit, taskId } = setup()
  let p = get()
  const planId = p.config.activeId
  const file = kind => printFile(s, printer, { taskId, planId, kind })
  const device = (action, jobId) => printDevice(s, printer, { taskId, revision: p.revision, action, jobId })
  p.config.plans[0].instances[0].position[0] = -10
  p = await run(save(p), 'check')
  assert(p.results[planId].check.issues.some(i => i.severity === 'error'))
  assert.throws(() => device('prepare'), { status: 409 })
  p.config.plans[0].instances[0].position[0] = 70
  p = await run(save(p), 'slice')
  assert.equal(p.results[planId].report, true)
  const code = file('gcode').bytes
  assert(code.includes('G1 '))
  p = device('prepare')
  assert.equal(p.device.status, 'unconfigured')
  assert.equal(p.device.jobs[0].status, 'prepared')
  assert.throws(() => device('send'), { status: 422 })
  p = device('cancel', p.device.jobs[0].id)
  assert.equal(p.device.jobs[0].status, 'cancelled')
  p = device('prepare')
  p.config.plans[0].instances[1].visible = false
  p = save(p)
  assert.deepEqual(file('gcode').bytes, code)
  p.config.plans[0].settings.infill += 10
  p = save(p)
  assert(p.results[planId].stale)
  assert(p.results[planId].check)
  assert.equal(p.device.jobs[0].status, 'cancelled')
  assert.throws(() => file('gcode'), { status: 409 })
  assert.throws(() => file('layers'), { status: 409 })
  assert.throws(() => device('prepare'), { status: 409 })
  assert.throws(() => submit(p), { status: 409 })
  p.config.plans[0].instances[0].rotation[0] = 90
  assert.equal(save(p).results[planId].check, undefined)
})

test('slice commits before its PDF and survives report interruption, retry and superseded edits', async () => {
  const { s, get, save, run, submit, taskId, wait } = setup()
  let p = printRun(s, printer, { taskId, revision: 0, action: 'slice' })
  const planId = p.config.activeId
  const file = kind => printFile(s, printer, { taskId, planId, kind }).bytes
  const deadline = Date.now() + 120000
  while (p.job.action === 'slice' && p.job.status === 'running' && Date.now() < deadline) {
    await pause(10)
    p = get()
  }
  assert.equal(p.job.action, 'report')
  assert.equal(p.job.status, 'running')
  assert.equal(p.results[planId].report, false)
  const layersHash = createHash('sha256').update(file('layers')).digest('hex')
  assert.equal(p.results[planId].layersHash, layersHash)
  const layers = hash => printFile(s, printer, { taskId, kind: 'layers', planId, layersHash: hash }).bytes
  assert(JSON.parse(layers(layersHash)).length > 0)
  assert.throws(() => layers('old'), { status: 409 })
  const code = file('gcode')
  assert.throws(() => submit(p), { status: 409 })
  p = printCancel(s, printer, { taskId, jobId: p.job.id })
  assert.equal(p.job.status, 'cancelled')
  assert.deepEqual(file('gcode'), code)
  p = await run(p, 'report')
  assert(file('report').subarray(0,5).equals(Buffer.from('%PDF-')))
  const pdf = file('report')
  const old = process.env.CV_PRINT_PYTHON
  try {
    process.env.CV_PRINT_PYTHON = '/nonexistent/clinivol-qa-python'
    p.config.plans[0].notes = '仅修改工程说明'
    p = save(p)
    assert.equal(p.job.action, 'report')
    p = await wait(p, 'failed')
    assert.match(p.job.error, /报告失败/)
    assert.throws(() => file('report'), { status: 409 })
    assert.throws(() => submit(p), /报告/)
    assert.deepEqual(file('gcode'), code)
  } finally {
    if (old === undefined) delete process.env.CV_PRINT_PYTHON
    else process.env.CV_PRINT_PYTHON = old
  }
  p = await run(p, 'report')
  assert.notDeepEqual(file('report'), pdf)
  const sliceIds = () => {
    const archived = s.state.printProjects.find(x => x.taskId === taskId).results[planId]
    return [archived.gcode.fileId, archived.layers.fileId]
  }
  const originalIds = sliceIds()
  p.config.plans[0].notes = '报告生成中取消'
  const first = save(p)
  p = printCancel(s, printer, { taskId, jobId: first.job.id })
  p.config.plans[0].notes = '最终说明'
  p = await wait(save(p))
  assert.notEqual(p.job.id, first.job.id)
  assert.equal(p.results[planId].report, true)
  assert.deepEqual(sliceIds(), originalIds)
  assert.equal(p.config.plans[0].notes, '最终说明')
  assert.equal(p.results[planId].layersHash, layersHash)
  p.config.plans[0].settings.infill = 30
  const stale = save(p)
  assert.equal(stale.results[planId].layersHash, undefined)
  p = await run(stale, 'slice')
  assert.notEqual(p.results[planId].layersHash, layersHash)
  assert.throws(() => layers(layersHash), { status: 409 })
})

test('rechecking a flat part retains the slicer warning until the toolpath is invalidated', async () => {
  const { get, save, run } = setup()
  let p = get()
  const planId = p.config.activeId
  const plan = p.config.plans[0]
  const [x, y] = plan.instances[0].position
  plan.add = [[x, y, 8]]
  p = await run(save(p), 'slice')
  const warning = () => p.results[planId].check.issues.find(v => v.source === 'slice')
  assert.equal(p.results[planId].stats.supportLayers, 0)
  assert.equal(warning()?.severity, 'warning')
  assert.deepEqual(warning().point, [x, y, 8])
  p = await run(p, 'check')
  assert.equal(warning()?.severity, 'warning')
  assert(p.results[planId].report)
  assert.deepEqual(p.results[planId].check.supports, [])
  p.config.plans[0].settings.infill = 30
  p = save(p)
  assert.equal(warning(), undefined)
})

test('only the active plan is frozen, survives return, and follows an assigned non-doctor reviewer', () =>
  createArtifactManager().withRun('print-review', async ({ directory }) => {
    const { s, get, create, save, run, submit, taskId, wait } = setup(directory)
    let p = get()
    const planId = p.config.activeId
    p.config.plans.push({ ...structuredClone(p.config.plans[0]), id: 'alternate', name: '备选方案' })
    p = await run(save(p), 'slice')
    const v1 = submit(p)
    assert.deepEqual(submit(p), v1)
    const assigned = doctorSnapshot(s, doctor).artifacts.find(a => a.id === v1.resultId)
    assert.equal(assigned.reviewerId, doctor.id)
    assert.equal(assigned.canReview, true)
    assert.equal(assigned.isPrint, true)
    assert.equal(assigned.print.reviewMode, 'development-test')
    const snapshot = printProject(create(), doctor, v1)
    assert.equal(snapshot.config.plans.length, 1)
    assert.equal(snapshot.config.activeId, planId)
    assert.throws(() => printProject(s, reviewer, v1), { status: 403 })
    assert.throws(() => printProject(s, doctor, { ...v1, taskId: 'foreign' }), { status: 409 })
    assert.throws(() => save(p), { status: 409 })
    assert.throws(() => s.transaction(() => {
      s.state.artifacts.find(a => a.id === v1.resultId).print.plan.notes = '非法覆盖'
    }), /不可覆盖/)
    const original = printFile(s, doctor, { ...v1, planId, kind: 'report' }).bytes
    assert(original.subarray(0,5).equals(Buffer.from('%PDF-')))
    const add = (requestId, anchor) =>
      reviewCommentCommand(s, doctor, { ...v1, action: 'create', requestId, content: '核对打印方案', anchor })
    const report = { kind: 'print', field: 'report', reportPoint: { page: 1, x: 0.2, y: 0.8 } }
    const layer = { kind: 'print', field: 'layer', layer: 2 }
    const model = { kind: 'print', field: 'model', point: [92.5,110,8], instanceId: 'instance-1' }
    for (const invalid of [
      { ...report, reportPoint: { page: 999, x: 0, y: 1 } },
      { ...layer, layer: p.results[planId].stats.layers + 1 },
      { ...model, instanceId: 'unknown' }, { ...model, point: [0,-100,1] },
    ]) assert.throws(() => add('invalid', invalid), { status: 422 })
    add('model', model)
    add('layer', layer)
    add('report', report)
    assert.deepEqual(reviewCollaboration(s, printer, v1).comments, [])
    const decide = (who, ref, result, version = 1) => reviewResult(s, who,
      { id: ref.resultId, resultVersion: ref.version, version, result, reason: '已核对打印设置' },
      { authenticationEventId: 'isolated-print-auth' })
    assert.throws(() => decide(doctor, v1, 'approved'), /复核/)
    decide(doctor, v1, 'returned')
    s.taskCommand(printer,{action:'start',id:taskId,version:s.state.tasks.find(t=>t.id===taskId).version})
    p = get()
    assert(p.results[planId].stats && p.results[planId].report)
    assert.throws(() => submit(p), /逐条处理/)
    for (const c of reviewCollaboration(s, printer, v1).comments)
      reviewCommentCommand(s, printer, { ...v1, action: 'modified', id: c.id, revision: c.revision })
    assert.throws(() => submit(p), /退回意见/)
    p = await run(p, 'report')
    assert.throws(() => submit(p), /退回意见/)
    p.config.plans[0].notes = '经复核更新说明'
    p = save(p)
    assert(p.results[planId].stats && !p.results[planId].report)
    const v2 = submit(await wait(p))
    assert.equal(v2.version, 'V02')
    assignReviewer(s, admin, { id: v2.resultId, resultVersion: v2.version, version: 1,
      reviewerId: reviewer.id, reason: '委托专业审核人复核本次打印方案' })
    assert.throws(() => decide(reviewer, v2, 'approved', 2), /复核/)
    assert.deepEqual(printFile(s, reviewer, { ...v1, planId, kind: 'report' }).bytes, original)
    const comments = reviewCollaboration(s, reviewer, v2).comments
    assert.deepEqual(comments.map(c => c.anchor), [model, layer, report])
    for (const c of comments) {
      assert.equal(c.canResolve, true)
      reviewCommentCommand(s, reviewer, { ...v1, action: 'resolve', id: c.id, revision: c.revision })
    }
    decide(reviewer, v2, 'approved', 2)
    assert.throws(() => printProject(s, reviewer, v1), { status: 403 })
    assert.equal(printProject(s, reviewer, v2).config.plans[0].notes, '经复核更新说明')
    assert.deepEqual(printFile(create(), printer, { ...v1, planId, kind: 'report' }).bytes, original)
    const order = s.state.orders.find(o => o.id === p.source.orderId)
    assert.equal(order.production.planApproval.resultId, v2.resultId)
    assert.equal(order.production.status, 'awaiting-production')
    assert.equal(order.status, '处理中')
    assert.equal(s.state.tasks.find(t => t.id === taskId).status, '已完成')
    assert.equal(s.state.artifacts.find(a => a.id === v2.resultId).locked, true)
  }))

test('print reviewer options exclude owners, disabled or unqualified members and unverified doctors', async () => {
  const { canAssignPrintReview, printReviewMessage, printApprovalNotice } = await loadTsModule('src/business/printReview.ts')
  const expert = { ...reviewer, status: '已启用' }
  const medical = { ...doctor, status: '已启用', medicalIdentity: { canEnable: true } }
  assert(canAssignPrintReview(medical, printer.id))
  assert(canAssignPrintReview(expert, printer.id))
  for (const person of [
    { ...expert, id: printer.id }, { ...expert, status: '已停用' }, { ...expert, permissions: [] },
    { ...expert, reviewStages: [0, 1, 2] }, { ...medical, medicalIdentity: undefined },
    { ...medical, medicalIdentity: { canEnable: false } },
  ]) assert.equal(canAssignPrintReview(person, printer.id), false)
  assert.match(printReviewMessage('approved'), /仅审核打印方案.*订单继续处理中.*实际生产和实物交付需另行确认/)
  assert.match(printReviewMessage('returned'), /退回后.*修改打印方案/)
  assert(!printApprovalNotice.includes('已完成'))
})
