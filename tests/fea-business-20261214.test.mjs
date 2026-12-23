import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createArtifactManager } from '../scripts/local-artifacts.mjs'
import { UnifiedBusinessService } from '../server/unified/service.mjs'
import { buildFeaInput, feaProject, feaCase, feaSave, feaRun, feaCancel, feaFile, feaStatus } from '../server/unified/fea.mjs'
import { feaRecord, feaTextHash } from '../server/unified/feaArchive.mjs'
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
    const initial = await solveAnalysis(s, engineer, taskId)
    const first = await runAnalysis(s, engineer, initial, 'report', { conclusion: '第一版分析意见。' })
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
  s.taskCommand(engineer,{action:'start',id:taskId,version:s.state.tasks.find(t=>t.id===taskId).version})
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
    assert.equal(edited.reportFields.conclusion, '')
    assert.equal(s.state.artifacts.find((a) => a.id === v1.resultId).fea.reportLabels.conclusion, '第一版分析意见。')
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

test('material choices are independent of project names and preserve prior assignments when disabled', async () => {
  const { s, taskId, orderId } = setup()
  const directory = s.directoryProvider()
  let feaMaterials = ['试件 A', '试件 B']
  s.directoryProvider = () => ({ ...directory, feaMaterials })
  assert.deepEqual(feaProject(s, engineer, { taskId }).materialOptions, feaMaterials)
  s.state.orders.find((o) => o.id === orderId).projectNameId = 'sample'
  const checked = await runAnalysis(s, engineer, feaProject(s, engineer, { taskId }), 'check')
  assert.deepEqual(checked.materialOptions, ['试件 A', '试件 B'])
  const config = axialConfig()
  const save = (p, config) => feaSave(s, engineer, { taskId, revision: p.revision, config })
  assert.throws(() => save(checked, config), /材料列表/)
  config.material.name = '试件 A'
  const assigned = save(checked, config)
  feaMaterials = ['试件 B']
  const kept = save(assigned, { ...config, purpose: '保留历史材料' })
  assert.deepEqual(kept.materialOptions, ['试件 B'])
  assert.equal(kept.config.material.name, '试件 A')
  const changed = save(kept, { ...config, material: { ...config.material, name: '试件 B' } })
  assert.throws(() => save(changed, config), /材料列表/)
  feaMaterials = []
  assert.deepEqual(feaProject(s, engineer, { taskId }).materialOptions, [])
  assert.throws(() => save(changed, axialConfig()), /材料列表/)
})

test('legacy report checksums stay valid before and after the introduction of editable captions', () => {
  const config = axialConfig()
  const captions = { title: '试件报告', caseName: '工况' }
  const hash = (fields) => createHash('sha256').update(JSON.stringify(fields)).digest('hex')
  assert.equal(feaTextHash(config), hash([config.purpose, config.notes]))
  assert.equal(feaTextHash(config, captions), hash([config.purpose, config.notes, captions.title, null, captions.caseName]))
})

test('report edits only replace the PDF and its text, preserving the original solve and locking the submitted version', async () => {
  const { s, taskId } = setup()
  const original = await solveAnalysis(s, engineer, taskId)
  const data = feaFile(s, engineer, { taskId, kind: 'data' }).bytes
  const reportText = {
    title: '静力载荷复核报告', projectName: '试件项目', caseName: '沿轴向拉伸',
    references: '试件技术文件\n加载说明', simplification: '未简化', conclusion: '建议复核端部受力。',
  }
  for (const key of ['references', 'simplification', 'conclusion']) assert.equal(original.reportFields[key], '')
  const request = { taskId, revision: original.revision, action: 'report', reportText }
  for (const extra of [{ solution: { maxStress: 0 } }, { material: {} }, { notes: 'a'.repeat(5001) },
    { sensitivity: [] }, { references: 'a'.repeat(1501) }, { simplification: 'a'.repeat(801) },
    { conclusion: 'a'.repeat(2001) }, { conclusion: {} }, { solver: 'other' },
    { designer: '其他人' }, { time: '昨天' }, { objectId: 'b' }, { title: ' ' }, { projectName: '甲\n乙' }, { caseName: 'a'.repeat(121) }])
    assert.throws(() => feaRun(s, engineer, { ...request, reportText: { ...reportText, ...extra } }), { status: 422 })
  assert.throws(() => feaRun(s, engineer, { ...request, action: 'solve' }), { status: 422 })
  const pending = feaRun(s, engineer, request)
  const cancelled = feaCancel(s, engineer, { taskId, jobId: pending.job.id })
  assert.deepEqual(cancelled.config, original.config)
  assert.deepEqual(cancelled.report, original.report)
  assert.deepEqual(cancelled.reportFields, original.reportFields)
  const edited = await runAnalysis(s, engineer, cancelled, 'report', reportText)
  assert.equal(edited.job.status, 'completed')
  assert.notEqual(edited.report.fileHash, original.report.fileHash)
  assert.deepEqual(edited.config, original.config)
  assert.deepEqual(edited.reportFields, { ...original.reportFields, ...reportText })
  assert.deepEqual(edited.solution, original.solution)
  assert.deepEqual(edited.history, original.history)
  assert.deepEqual(feaFile(s, engineer, { taskId, kind: 'data' }).bytes, data)
  const project = s.state.feaProjects.find((row) => row.taskId === taskId)
  const task = s.state.tasks.find((row) => row.id === taskId)
  for (const key of ['references', 'simplification', 'conclusion']) {
    const tampered = { ...project, reportLabels: { ...project.reportLabels, [key]: '改写' } }
    assert.throws(() => feaRecord(s, task, tampered), /不匹配/)
  }
  const updated = await runAnalysis(s, engineer, edited, 'report', { notes: '核对载荷方向' })
  assert.equal(updated.reportFields.title, reportText.title)
  assert.equal(updated.reportFields.notes, '核对载荷方向')
  const saved = feaSave(s, engineer, { taskId, revision: updated.revision, config: { ...updated.config, notes: '补充说明' } })
  assert.ok(!saved.report && !saved.stale)
  assert.deepEqual(saved.solution, original.solution)
  assert.throws(() => submit(s, taskId, saved.revision))
  const ready = await runAnalysis(s, engineer, saved, 'report')
  assert.equal(ready.reportFields.caseName, reportText.caseName)
  assert.equal(ready.reportFields.projectName, reportText.projectName)
  assert.equal(ready.reportFields.references, reportText.references)
  assert.equal(ready.reportFields.simplification, reportText.simplification)
  assert.equal(ready.reportFields.conclusion, reportText.conclusion)
  const ref = submit(s, taskId, ready.revision)
  const frozen = feaProject(s, doctor, ref)
  assert.equal(frozen.reportFields, undefined)
  assert.equal(frozen.config.notes, '补充说明')
  assert.deepEqual(frozen.solution, original.solution)
  assert.deepEqual(feaFile(s, doctor, { ...ref, kind: 'data' }).bytes, data)
  assert.throws(() => feaRun(s, engineer, { ...request, revision: ready.revision }), /只读/)
})

test('reruns, parameter changes and mesh replacements invalidate results but keep historical data', async () => {
  const { s, taskId } = setup()
  let p = await solveAnalysis(s, engineer, taskId)
  p = await runAnalysis(s, engineer, p, 'report', { conclusion: '原载荷下的复核意见。' })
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
  const project = s.state.feaProjects.find((row) => row.taskId === taskId)
  assert.equal(project.reportLabels.conclusion, undefined)
  const record = JSON.parse(feaFile(s, engineer, { taskId, kind: 'data' }).bytes)
  const [otherLoad, fine, coarse] = project.history
  const series = (history, overrides = {}) => buildFeaInput(
    { ...project, history, ...overrides }, record.object, record.meta, 'report', () => record,
  ).sensitivity
  const sample = ({ size, maxStress, maxDisplacement }) => ({ size, maxStress, maxDisplacement })
  assert.deepEqual(series(project.history), [sample(coarse), sample(fine)])
  assert.deepEqual(series([fine, fine, coarse]), [sample(coarse), sample(fine)])
  assert.deepEqual(series([otherLoad, { ...fine, sensitivityHash: undefined }, { ...fine, maxStress: 500 }]), [sample(coarse)])
  assert.deepEqual(series([fine], { caseId: 'different-case' }), [sample(coarse)])
  assert.deepEqual(series([fine], { source: { ...project.source, version: 'V99' } }), [sample(coarse)])
  assert.deepEqual(series([fine], { config: { ...project.config, notes: '备注' } }), [sample(coarse), sample(fine)])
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
  s.taskCommand(engineer,{action:'start',id:taskId,version:s.state.tasks.find(t=>t.id===taskId).version})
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
