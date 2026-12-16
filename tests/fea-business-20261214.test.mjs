import test from 'node:test'
import assert from 'node:assert/strict'
import { createArtifactManager } from '../scripts/local-artifacts.mjs'
import { UnifiedBusinessService } from '../server/unified/service.mjs'
import { feaProject, feaCase, feaSave, feaRun, feaCancel, feaFile, feaStatus } from '../server/unified/fea.mjs'
import { reviewResult, assignReviewer } from '../server/unified/professionalReview.mjs'
import { reviewCommentCommand, reviewCollaboration } from '../server/unified/reviewCollaboration.mjs'
import { taskInputPreview } from '../server/unified/taskInput.mjs'
import { prepareFeaOrder, axialConfig, boxObject, solveAnalysis, runAnalysis } from './helpers/feaFixture.mjs'

const doctor = {
  id: 'doctor',
  name: '医生',
  role: 'doctor',
  status: 'approved',
  permissions: ['professional:review'],
  reviewStages: [0, 1, 2, 3],
}
const reviewer = { ...doctor, id: 'expert', name: '专业审核人', role: 'member', reviewStages: [2] }
const engineer = {
  id: 'analyst',
  name: '分析师',
  role: 'designer',
  status: 'approved',
  permissions: ['projects:own', 'fea'],
}
const designer = { ...engineer, id: 'original', permissions: ['projects:own', 'reconstruction', 'cad'] }
const printer = { ...engineer, id: 'print', permissions: ['projects:own', 'print3d'] }
const auth = { authenticationEventId: 'isolated-fixture-auth' }

function setup(directory) {
  const create = () =>
    new UnifiedBusinessService({
      directory,
      directoryProvider: () => ({
        hospitals: [{ id: 'h', status: '已启用' }],
        doctors: [{ id: 'd', hospitalId: 'h', status: '审核通过' }],
        people: [
          { ...doctor, role: '医生', status: '已启用' },
          { ...reviewer, status: '已启用' },
        ],
      }),
    })
  const s = create()
  s.transaction(
    () =>
      (s.state.doctorBindings = [
        {
          id: 'bind',
          doctorId: 'd',
          hospitalId: 'h',
          accountId: doctor.id,
          status: 'verified',
          verifiedBy: 'super',
          verifiedAt: new Date().toISOString(),
        },
      ]),
  )
  const order = prepareFeaOrder(s, {
    doctor,
    engineer,
    designer,
    printer,
    objects: [boxObject(), boxObject('second', 35)],
  })
  return { s, create, ...order }
}
function submit(service, taskId, revision, id = 'first') {
  const task = service.state.tasks.find((t) => t.id === taskId)
  const a = service.taskCommand(
    engineer,
    { id: taskId, action: 'submit', artifact: { id, version: 'server' }, version: task.version },
    { requireFile: true, feaRevision: revision },
  )
  return { taskId, resultId: a.resultId, version: a.resultVersion }
}
function decide(s, ref, result, actor = doctor) {
  return reviewResult(
    s,
    actor,
    { id: ref.resultId, resultVersion: ref.version, version: 1, result, reason: '核对工程条件和结果' },
    auth,
  )
}
const close = (x, y) => assert(Math.abs(x - y) < 1e-7, x + ' ≠ ' + y)
const caseRef = ({ taskId, caseId, revision }) => ({ taskId, caseId, revision })

test('server checks assignment, CAD bytes, face scope, solver inputs and revision before accepting a job', async () => {
  const { s, taskId, printTaskId } = setup(),
    config = axialConfig(),
    req = { taskId, revision: 0, config }
  assert.throws(
    () => feaProject(s, designer, { taskId }),
    (e) => e.status === 403,
  )
  assert.throws(
    () => feaSave(s, { ...engineer, permissions: ['projects:own'] }, req),
    (e) => e.status === 403,
  )
  assert.throws(() => taskInputPreview(s, printer, printTaskId))
  assert.throws(() => submit(s, taskId, 0))
  const task = s.state.tasks.find((t) => t.id === taskId),
    upstream = task.inputArtifact
  task.inputArtifact = { ...upstream, version: 'V54' }
  assert.throws(() => feaProject(s, engineer, { taskId }))
  task.inputArtifact = upstream
  const cad = s.state.artifacts.at(-1)
  const fileId = cad.cad.objects[0].fileId,
    original = s.fileBytes.get(fileId)
  s.fileBytes.set(fileId, Buffer.from('tamper'))
  assert.throws(() => feaProject(s, engineer, { taskId }), /校验/)
  s.fileBytes.set(fileId, original)
  for (const invalid of [
    { objectId: 'jaw' },
    { objectId: 'not-submitted' },
    { size: 0 },
    { solver: 'unsupported' },
    { analysisType: 'nonlinear-static' },
    { analysisType: 'modal' },
    { analysisType: 'harmonic' },
    { analysisType: 'transient' },
    { material: { ...config.material, E: 0 } },
    { material: { ...config.material, nu: 0.5 } },
    { loads: [{ ...config.loads[0], direction: [0, 0, 0] }] },
    { loads: [{ ...config.loads[0], value: -1 }] },
    { supports: [{ ...config.supports[0], faces: [12] }] },
  ])
    assert.throws(
      () => feaSave(s, engineer, { ...req, config: { ...config, ...invalid } }),
      (e) => e.status === 422,
    )
  assert.throws(() => feaSave(s, engineer, req), /几何检查/)
  const checked = await runAnalysis(s, engineer, feaProject(s, engineer, { taskId }), 'check')
  req.revision = checked.revision
  assert(checked.check.valid)
  const p = feaSave(s, engineer, { ...req, config: { ...config, solution: { maxStress: 2 } }, report: { fileId } })
  assert(!p.report && !p.solution && !p.config.solution)
  assert.throws(() => feaSave(s, engineer, req), /已更新/)
  assert.throws(() => feaRun(s, engineer, { taskId, revision: p.revision, action: 'solve' }), /网格/)
  assert.throws(() => feaRun(s, engineer, { taskId, revision: p.revision, action: 'report' }), /求解/)
  const next = feaRun(s, engineer, { taskId, revision: p.revision, action: 'mesh' })
  assert.throws(() => feaRun(s, engineer, { taskId, revision: next.revision, action: 'mesh' }), /计算正在进行/)
  assert.throws(() => feaCancel(s, engineer, { taskId, jobId: 'wrong' }))
  const cancelled = feaCancel(s, engineer, { taskId, jobId: next.job.id })
  assert.equal(cancelled.job.status, 'cancelled')
  assert(!cancelled.mesh)
  const failed = await runAnalysis(
    s,
    engineer,
    feaSave(s, engineer, { ...req, revision: cancelled.revision, config: { ...config, size: 0.001 } }),
    'mesh',
  )
  assert.equal(failed.job.status, 'failed')
  assert(failed.job.error && failed.job.logs.length)
  assert(!failed.mesh && !failed.solution && !failed.report)
  const retry = await runAnalysis(s, engineer, feaSave(s, engineer, { ...req, revision: failed.revision }), 'mesh')
  assert.equal(retry.job.status, 'completed', retry.job.error)
  assert.equal(feaStatus(s, engineer, { taskId }).job.id, retry.job.id)
  assert(retry.mesh.elements.length > 0)
  const switched = feaSave(s, engineer, {
    taskId,
    revision: retry.revision,
    config: { ...config, objectId: 'second', material: null, loads: [], supports: [] },
  })
  assert(!switched.mesh && !switched.check)
  assert.throws(
    () => feaSave(s, engineer, { taskId, revision: switched.revision, config: { ...config, objectId: 'second' } }),
    /几何检查/,
  )
  const restored = feaSave(s, engineer, { taskId, revision: switched.revision, config })
  assert(restored.check?.valid && !restored.mesh && !restored.solution)
})

test('new analyses use the selected CAD body and reject stale tabs even after switching back', () => {
  const { s, taskId } = setup()
  const initial = feaProject(s, engineer, { taskId })
  const first = feaSave(s, engineer, { ...caseRef(initial), config: { ...initial.config, objectId: 'second' } })
  const create = { ...caseRef(first), operation: 'create', analysisType: 'linear-static', name: '另一工况' }
  const next = feaCase(s, engineer, create)
  assert.notEqual(next.caseId, first.caseId)
  assert.deepEqual(next.source, first.source)
  assert.equal(next.config.objectId, 'second')
  assert.ok(next.revision > first.revision)
  const saved = feaSave(s, engineer, { ...caseRef(next), config: { ...next.config, size: 6 } })
  const back = feaCase(s, engineer, { ...caseRef(saved), operation: 'activate', targetId: first.caseId })
  assert.ok(back.revision > saved.revision && saved.revision > next.revision)
  assert.deepEqual(back.config, first.config)
  assert.throws(() => feaSave(s, engineer, { ...caseRef(first), config: next.config }), { status: 409 })
  assert.throws(() => feaCase(s, engineer, { ...create, name: '过期标签页' }), { status: 409 })
  const reopened = feaCase(s, engineer, { ...caseRef(back), operation: 'activate', targetId: next.caseId })
  assert.deepEqual(reopened.config, saved.config)
})

test('case deletion preserves the active case, revision checks and ordering across gaps', () => {
  const { s, taskId } = setup()
  const initial = feaProject(s, engineer, { taskId })
  const add = (p, name) => feaCase(s, engineer, { ...caseRef(p), operation: 'create', analysisType: 'linear-static', name })
  const remove = (p, targetId) => feaCase(s, engineer, { ...caseRef(p), operation: 'delete', targetId })
  const b = add(initial, 'B')
  const c = add(b, 'C')
  assert.throws(() => remove(b, b.caseId), { status: 409 })
  assert.throws(() => remove(c, 'unknown'), { status: 404 })
  const keep = remove(c, b.caseId)
  assert.equal(keep.caseId, c.caseId)
  assert.deepEqual(keep.config, c.config)
  assert.throws(() => feaCase(s, engineer, { ...caseRef(keep), operation: 'activate', targetId: b.caseId }), { status: 404 })
  const d = add(keep, 'B')
  assert.deepEqual(d.cases.map(r => r.caseId), [initial.caseId, c.caseId, d.caseId])
  const back = remove(d, d.caseId)
  assert.equal(back.caseId, c.caseId)
  const last = remove(back, c.caseId)
  assert.equal(last.caseId, initial.caseId)
  assert.throws(() => remove(last, initial.caseId), /至少保留/)
  assert.equal(feaProject(s, engineer, { taskId }).revision, last.revision)
})

test('actual solver, frozen V01, return, modification, V02 review, locking and exact CAD transfer to the printer', () =>
  createArtifactManager().withRun('fea-business', async (run) => {
    const { s, create, taskId, printTaskId, cad } = setup(run.directory)
    const beforeCAD = taskInputPreview(s, engineer, taskId)
    const first = await solveAnalysis(s, engineer, taskId)
    close(first.solution.maxStress, 1)
    close(first.solution.maxDisplacement, 0.03)
    assert.equal(first.objects.length, 2)
    assert.equal(first.mesh.nodes.length, first.solution.displacement.length)
    assert.equal(first.mesh.elements.length, 4 * first.solution.stress.length)
    assert.deepEqual(feaProject(create(), engineer, { taskId }).solution, first.solution)
    const v1 = submit(s, taskId, first.revision)
    const original = feaFile(s, doctor, { ...v1, kind: 'report' }).bytes
    assert.equal(original.subarray(0, 5).toString(), '%PDF-')
    const archive = feaFile(s, engineer, { ...v1, kind: 'data' }).bytes
    const detail = JSON.parse(archive)
    assert.equal(detail.source.resultId, cad.id)
    assert.equal(detail.source.version, cad.version)
    assert.deepEqual(detail.mesh, first.mesh)
    assert.deepEqual(detail.solution, first.solution)
    assert.deepEqual(detail.config, first.config)
    assert.equal(detail.job.status, 'completed')
    assert.throws(() => feaFile(s, doctor, { taskId, kind: 'data' }))
    assert.throws(() => feaFile(s, printer, { ...v1, kind: 'data' }))
    assert.throws(() => feaSave(s, engineer, { taskId, revision: first.revision, config: first.config }), /只读/)
    assert.throws(
      () =>
        s.transaction(() => {
          s.state.artifacts.at(-1).fea.config.size = 30
        }),
      /不可覆盖/,
    )
    const anchor = {
      kind: 'model',
      feaField: 'stress',
      objectId: 'body',
      objectFileHash: first.objects[0].fileHash,
      face: 2,
      barycentric: [0.25, 0.25, 0.5],
      camera: [50, 0, 10],
      target: [0, 0, 0],
    }
    const add = (a, id) =>
      reviewCommentCommand(s, doctor, { ...v1, action: 'create', requestId: id, content: '核对结果', anchor: a })
    for (const invalid of [
      { ...anchor, objectId: 'second' },
      { ...anchor, objectFileHash: 'foreign' },
      { ...anchor, face: 100 },
      { ...anchor, feaField: 'report' },
      { kind: 'fea', feaField: 'report', feaSection: '' },
      { kind: 'fea', feaField: 'report', feaSection: '材料与网格', reportPoint: { page: 0, x: 0.2, y: 0.5 } },
      { kind: 'fea', feaField: 'report', feaSection: '材料与网格', reportPoint: { page: 1, x: 0.2, y: 1.1 } },
      { kind: 'fea', feaField: 'conditions', feaSection: '材料参数', reportPoint: { page: 1, x: 0.2, y: 0.5 } },
    ])
      assert.throws(
        () => add(invalid, 'bad'),
        (e) => e.status === 422,
      )
    add(anchor, 'stress')
    add({ kind: 'fea', feaField: 'conditions', feaSection: '材料' }, 'material')
    const added = add({ kind: 'fea', feaField: 'report', feaSection: '第 1 页' }, 'report')
    assert.equal(added.comments.length, 3)
    assert.equal(added.comments[0].anchor.point[0], 15)
    assert.equal(reviewCollaboration(s, engineer, v1).comments.length, 0)
    assert.throws(() => decide(s, v1, 'approved'), /复核/)
    decide(s, v1, 'returned')
    assert.throws(() => taskInputPreview(s, printer, printTaskId))
    const draft = feaProject(s, engineer, { taskId })
    assert(!draft.stale && draft.returnedSolution && draft.mesh)
    assert.deepEqual(draft.solution, first.solution)
    assert.deepEqual(draft.report, first.report)
    // Simulate an untouched project returned before working files were retained.
    s.transaction(() => {
      const p = s.state.feaProjects.find((row) => row.taskId === taskId)
      p.stale = true
      delete p.data
      delete p.report
    })
    assert.deepEqual(feaProject(s, engineer, { taskId }).solution, first.solution)
    assert.deepEqual(feaFile(s, engineer, { taskId, kind: 'report' }).bytes, original)
    assert.throws(() => submit(s, taskId, draft.revision, 'second'))
    assert.deepEqual(feaFile(s, engineer, { taskId, kind: 'data', historyId: first.history[0].id }).bytes, archive)
    const config = structuredClone(first.config)
    config.material.E = 2000
    let edited = feaSave(s, engineer, { taskId, revision: draft.revision, config })
    assert(edited.stale && !edited.solution && !edited.report)
    for (const action of ['solve', 'report']) edited = await runAnalysis(s, engineer, edited, action)
    close(edited.solution.maxDisplacement, 0.015)
    assert.equal(edited.history.length, 2)
    assert.throws(() => submit(s, taskId, edited.revision, 'second'), /逐条处理/)
    for (const c of reviewCollaboration(s, engineer, v1).comments)
      reviewCommentCommand(s, engineer, { ...v1, action: 'modified', id: c.id, revision: c.revision })
    const v2 = submit(s, taskId, edited.revision, 'second')
    assert.equal(v2.version, 'V02')
    assert.throws(() => decide(s, v2, 'approved'), /复核/)
    for (const c of reviewCollaboration(s, doctor, v2).comments)
      reviewCommentCommand(s, doctor, { ...v1, action: 'resolve', id: c.id, revision: c.revision })
    decide(s, v2, 'approved')
    const restored = create()
    assert.deepEqual(feaFile(restored, doctor, { ...v1, kind: 'report' }).bytes, original)
    assert.deepEqual(feaFile(restored, doctor, { ...v1, kind: 'data' }).bytes, archive)
    assert.throws(() => feaFile(restored, printer, { ...v1, kind: 'report' }))
    const print = taskInputPreview(restored, printer, printTaskId)
    assert.equal(print.fea.id, v2.resultId)
    assert.equal(print.fea.version, v2.version)
    assert.equal(print.artifact.id, cad.id)
    assert.equal(print.artifact.version, cad.version)
    assert.deepEqual(print.models, beforeCAD.models)
    assert(!print.artifact.cad && !print.cad.project)
    assert.equal(feaFile(restored, printer, { ...v2, kind: 'report' }).row.sha256, print.fea.fileHash)
    assert.equal(feaFile(restored, printer, { ...v2, kind: 'data' }).row.sha256, print.fea.data.fileHash)
    assert.throws(
      () =>
        restored.transaction(() => {
          restored.state.artifacts.at(-1).fea.data.fileHash = 'foreign'
        }),
      /不可覆盖/,
    )
    assert.throws(() => feaRun(restored, engineer, { taskId, revision: edited.revision, action: 'mesh' }), /只读/)
  }))

test('reruns, parameter changes and mesh replacements invalidate results but keep historical data', async () => {
  const { s, taskId } = setup()
  let p = await solveAnalysis(s, engineer, taskId)
  const config = structuredClone(p.config)
  config.loads[0].value = 160
  p = feaSave(s, engineer, { taskId, revision: p.revision, config })
  assert(p.stale && p.mesh && !p.solution && !p.report)
  assert.throws(() => feaFile(s, engineer, { taskId, kind: 'report' }))
  assert.throws(() => submit(s, taskId, p.revision))
  p = await runAnalysis(s, engineer, p, 'solve')
  close(p.solution.maxStress, 2)
  close(p.solution.maxDisplacement, 0.06)
  config.size = 4
  p = feaSave(s, engineer, { taskId, revision: p.revision, config })
  assert(p.stale && !p.mesh && !p.solution && !p.report)
  p = await runAnalysis(s, engineer, p, 'mesh')
  assert(p.stale && p.mesh && !p.solution && !p.report)
  p = await runAnalysis(s, engineer, p, 'solve')
  assert(!p.stale && p.history.length === 3)
  config.supports = []
  p = feaSave(s, engineer, { taskId, revision: p.revision, config })
  assert(p.stale && !p.solution)
  assert.throws(() => feaRun(s, engineer, { taskId, revision: p.revision, action: 'solve' }), /固定约束/)
})

test('only the assigned professional reviewer may access the frozen review and leave a report comment', async () => {
  const { s, taskId } = setup()
  const p = await solveAnalysis(s, engineer, taskId)
  s.transaction(() => {
    s.state.tasks.find((t) => t.id === taskId).reviewerId = reviewer.id
  })
  const ref = submit(s, taskId, p.revision)
  assert.throws(
    () => feaProject(s, doctor, ref),
    (e) => e.status === 403,
  )
  assert.deepEqual(feaProject(s, reviewer, ref).solution, p.solution)
  const discussion = reviewCommentCommand(s, reviewer, {
    ...ref,
    action: 'create',
    requestId: 'note',
    content: '复核工况',
    anchor: { kind: 'fea', feaField: 'report', feaSection: '工况' },
  })
  assert.equal(discussion.comments[0].authorRole, 'reviewer')
  decide(s, ref, 'returned', reviewer)
  assert.equal(reviewCollaboration(s, engineer, ref).comments.length, 1)
})

test('separate orders cannot share analysis versions, history references or reports; damaged data prevents approval', async () => {
  const { s, taskId } = setup()
  const other = prepareFeaOrder(s, {
    designer,
    engineer,
    doctor,
    printer,
    orderId: 'other',
    businessNo: 'CV-2026-8002',
  })
  const solved = await solveAnalysis(s, engineer, taskId)
  const report = feaFile(s, engineer, { taskId, kind: 'report' }).bytes
  const create = { operation: 'create', analysisType: 'modal', name: '模态工况' }
  const modal = feaCase(s, engineer, { ...caseRef(solved), ...create })
  assert.ok(!modal.mesh && !modal.solution && !modal.report && !modal.history.length)
  assert.throws(() => feaRun(s, engineer, { ...caseRef(modal), action: 'solve' }), { status: 422 })
  assert.throws(() => submit(s, taskId, modal.revision))
  assert.throws(() => feaFile(s, engineer, { taskId, kind: 'report' }))
  const p = feaCase(s, engineer, { ...caseRef(modal), operation: 'activate', targetId: solved.caseId })
  assert.deepEqual(p.solution, solved.solution)
  assert.deepEqual(p.history, solved.history)
  assert.throws(() => feaFile(s, engineer, { taskId, kind: 'report', caseId: modal.caseId }), { status: 409 })
  assert.deepEqual(feaFile(s, engineer, { taskId, kind: 'report' }).bytes, report)
  const ref = submit(s, taskId, p.revision)
  assert.throws(() => feaCase(s, engineer, { ...caseRef(p), ...create, name: '只读工况' }), /只读/)
  assert.throws(() => feaCase(s, engineer, { ...caseRef(p), operation: 'delete', targetId: modal.caseId }), /只读/)
  const second = feaProject(s, engineer, { taskId: other.taskId })
  assert.throws(() => feaCase(s, engineer, { ...caseRef(second), operation: 'activate', targetId: modal.caseId }))
  assert.notEqual(second.source.resultId, p.source.resultId)
  assert.notEqual(second.caseId, p.caseId)
  assert(!second.solution && !second.report && !second.mesh)
  assert.throws(() => feaProject(s, doctor, { ...ref, taskId: other.taskId }))
  assert.throws(() => feaFile(s, engineer, { ...ref, taskId: other.taskId, kind: 'report' }))
  assert.throws(() => feaFile(s, engineer, { taskId: other.taskId, historyId: p.history[0].id, kind: 'data' }))
  const file = s.state.artifacts.at(-1).fea.data.fileId
  s.fileBytes.set(file, Buffer.from('corrupt'))
  assert.throws(() => decide(s, ref, 'approved'), /校验/)
  assert.equal(s.state.artifacts.at(-1).reviewStatus, '待审核')
})

test('missing worker and interrupted process produce a failed state with parameters available to retry', async () => {
  const { s, taskId } = setup()
  const original = process.env.CV_FEA_PYTHON
  const p = feaSave(s, engineer, {
    taskId,
    revision: 0,
    config: { ...axialConfig(), material: null, loads: [], supports: [] },
  })
  try {
    process.env.CV_FEA_PYTHON = 'missing-qa-python'
    const failed = await runAnalysis(s, engineer, p, 'check')
    assert.equal(failed.job.status, 'failed')
    assert.match(failed.job.error, /Python/)
    assert.deepEqual(failed.config, p.config)
  } finally {
    if (original === undefined) delete process.env.CV_FEA_PYTHON
    else process.env.CV_FEA_PYTHON = original
  }
  // A persisted job whose owning process has exited must not leave the next editor locked.
  s.transaction(() => {
    s.state.feaProjects[0].job = { id: 'interrupted', action: 'check', status: 'preparing', logs: [] }
  })
  const retry = feaProject(s, engineer, { taskId })
  assert.equal(retry.job.status, 'failed')
  const success = await runAnalysis(s, engineer, retry, 'check')
  assert.equal(success.job.status, 'completed')
  assert.equal(success.check.valid, true)
})

test('FEA issues require a new pending revision and follow the reassigned reviewer only for that task', async () => {
  const { s, taskId, cad } = setup()
  const before = await solveAnalysis(s, engineer, taskId)
  const v1 = submit(s, taskId, before.revision)
  const issue = reviewCommentCommand(s, doctor, {
    ...v1,
    action: 'create',
    requestId: 'v1',
    content: '请复核载荷',
    anchor: { kind: 'fea', feaField: 'conditions', feaSection: '载荷' },
  })
  decide(s, v1, 'returned')
  const updated = reviewCommentCommand(s, engineer, { ...v1, id: issue.id, action: 'modified', revision: 1 })
  const resolve = { ...v1, id: issue.id, action: 'resolve', revision: updated.comments[0].revision }
  assert.equal(reviewCollaboration(s, doctor, v1).comments[0].canResolve, false)
  assert.throws(
    () => reviewCommentCommand(s, doctor, resolve),
    (e) => e.status === 403,
  )
  assert.throws(
    () => feaProject(s, reviewer, v1),
    (e) => e.status === 403,
  )
  let p = feaProject(s, engineer, { taskId })
  assert.throws(() => submit(s, taskId, p.revision, 'unchanged'), /重新求解/)
  for (const action of ['solve', 'report']) p = await runAnalysis(s, engineer, p, action)
  const v2 = submit(s, taskId, p.revision, 'second')
  const admin = { id: 'admin', role: 'super_admin', status: 'approved', permissions: ['orders:read', 'tasks:assign'] }
  assignReviewer(s, admin, {
    id: v2.resultId,
    resultVersion: v2.version,
    version: 1,
    reviewerId: reviewer.id,
    reason: '更换本轮有限元审核人',
  })
  assert.throws(
    () => reviewCommentCommand(s, doctor, resolve),
    (e) => e.status === 403,
  )
  assert.throws(
    () => feaProject(s, reviewer, { taskId }),
    (e) => e.status === 403,
  )
  assert.throws(
    () => feaProject(s, reviewer, { taskId, resultId: cad.id, version: cad.version }),
    (e) => e.status === 403,
  )
  assert.throws(
    () => feaSave(s, reviewer, { taskId, revision: p.revision, config: p.config }),
    (e) => e.status === 403,
  )
  assert.throws(
    () => decide(s, v1, 'approved', reviewer),
    (e) => e.status === 403,
  )
  assert.deepEqual(feaProject(s, reviewer, v1).solution, before.solution)
  const comments = reviewCollaboration(s, reviewer, v2).comments
  assert.equal(comments[0].id, issue.id)
  assert.equal(comments[0].canResolve, true)
  const approve = () =>
    reviewResult(s, reviewer, {
      id: v2.resultId,
      resultVersion: v2.version,
      version: 2,
      result: 'approved',
      reason: '载荷已复核',
    })
  assert.throws(approve, /复核/)
  reviewCommentCommand(s, reviewer, resolve)
  approve()
  assert.throws(
    () => feaProject(s, reviewer, v1),
    (e) => e.status === 403,
  )
  assert.deepEqual(feaProject(s, reviewer, v2).solution, p.solution)
})
