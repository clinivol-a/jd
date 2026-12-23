// Only trusted upstream snapshots and files enter a print project. This module
// runs within the caller's transaction and never reloads the business database.
import { createHash } from 'node:crypto'
import { assertTaskDesignAccess } from './designAccess.mjs'
import { taskExecutionReady, taskAvailable } from './orderAssignment.mjs'
import { formalArtifact } from './formalResults.mjs'
import { assertFeaSnapshot, fail, feaObject, feaSource } from './feaArchive.mjs'
import { storedFile } from './files.mjs'

// The current slicer emits unqualified files. Use the same designation for drafts and submissions.
export const printReviewMode = 'development-test'

export function printAccess(service, actor, taskId, write = false, history = false) {
  service.actor(actor, 'designer', 'projects:own')
  const t = service.state.tasks.find(row => row.id === taskId && row.assignee === actor.id && row.stage === 3)
  if (!t) fail('无此打印任务权限。', 403)
  // Assigned designers keep the same completed-result access as authorizedResult.
  // This exception never authorizes a change to a plan, a device or a job.
  if (write || !history || t.status !== '已完成') assertTaskDesignAccess(service, actor, t)
  if (!['进行中', '审核退回', '待审核', '已完成'].includes(t.status) && !(t.status==='未开始'&&!write&&taskAvailable(service.state,t)))
    fail('请先完成专业任务分配并确认上游成果。')
  if (write && !taskExecutionReady(service.state,t)) fail('打印任务已提交，当前工程不能修改。')
  return t
}

export function printSource(service, task, expected) {
  const sameProject = x => x.orderId === task.orderId && x.projectId === task.projectId
  const tasks = service.state.tasks.filter(sameProject)
  const upstream = tasks.find(x => x.id === task.upstreamId)
  const ref = task.inputArtifact
  const approved = formalArtifact(service.state, upstream)
  if (!approved || approved.simulated || upstream.status !== '已完成' || ref?.id !== approved.id ||
    ref.version !== approved.version || ref.taskId !== upstream.id || !sameProject(ref) ||
    ref.fileId !== approved.fileId || ref.fileHash !== approved.fileHash)
    fail('等待当前订单上游正式成果审核通过并关联。')
  let cad, file, fea
  if (upstream.stage === 1 && !tasks.some(x => x.stage === 2)) {
    // When FEA was omitted on the order, the direct CAD input must still be locked.
    if (service.state.orders.find(x => x.id === task.orderId)?.plannedStages?.includes('有限元分析'))
      fail('有限元任务缺失，请核对专业任务关联。')
    ;({ cad, file } = feaSource(service, task))
  } else {
    const a = approved.fea
    if (upstream.stage !== 2 || !a?.source || !a.data || !ref.data || !ref.cadSource ||
      ref.data.fileId !== a.data.fileId || ref.data.fileHash !== a.data.fileHash ||
      Object.entries(a.source).some(([key, value]) => ref.cadSource[key] !== value))
      fail('等待对应的 CAD 设计或有限元正式成果审核通过并关联。')
    const snapshot = assertFeaSnapshot(service, approved)
    ;({ cad, file } = snapshot)
    const { maxStress, maxDisplacement } = snapshot.record.solution
    const { taskId, id, version, name, fileId, fileHash } = approved
    fea = { taskId, id, version, name, fileId, fileHash, data: a.data, notes: a.config.notes, maxStress, maxDisplacement,
      material: a.config.material?.name, objectId: a.config.objectId, purpose: a.config.purpose }
  }
  const source = {
    orderId: task.orderId, projectId: task.projectId, taskId: task.id, upstreamTaskId: cad.taskId,
    resultId: cad.id, version: cad.version, fileId: cad.fileId, fileHash: cad.fileHash,
    units: 'mm', coordinateSystem: 'LPS',
    objects: cad.cad.objects.map(({ objectId, fileId, fileHash }) => ({ objectId, fileId, fileHash })),
    ...(fea ? { feaId: fea.id, feaVersion: fea.version, feaHash: fea.fileHash, dataHash: fea.data.fileHash } : {}),
  }
  if (expected && JSON.stringify(source) !== JSON.stringify(expected)) fail('上游正式成果已变化，请核对打印方案来源。')
  return { cad, file, fea, source }
}

export function printModels(service, cad) {
  return cad.cad.objects.map(({ objectId, fileId }) => {
    const row = service.state.files?.find(f => f.id === fileId)
    if (row?.orderId !== cad.orderId || row.taskId !== cad.taskId || row.purpose !== 'result')
      fail('打印对象来源与当前 CAD 订单或任务不匹配。')
    return feaObject(service, cad, objectId)
  })
}

export function printBytes(service, task, kind, ref) {
  if (!ref?.fileId) fail('当前打印文件尚未生成或已失效。', 404)
  const file = storedFile(service, ref.fileId)
  const r = file.row
  if (r.purpose !== 'print' || r.kind !== kind || r.taskId !== task.id || r.orderId !== task.orderId ||
      r.sha256 !== ref.fileHash) fail('打印文件与任务或版本不匹配。')
  return file
}

// Administrative properties such as visibility, names and transform locks do
// not change a physical part. Neither the UI nor an undo can supply a result.
export function geometryKey(plan) {
  const { instances, settings, add, block } = plan
  return [instances.map(({ id, objectId, rotation, position }) => [id, objectId, rotation, position]),
    settings.device, settings.bed, settings.layer, settings.nozzle, settings.support, settings.angle, settings.spacing, settings.gap, add, block]
}
export function sliceKey(source, plan) {
  return createHash('sha256').update(JSON.stringify([source, geometryKey(plan), plan.settings])).digest('hex')
}
export function reportKey(plan, result) {
  return createHash('sha256').update(JSON.stringify([
    result.key, result.layers.fileHash, result.gcode.fileHash, result.stats,
    plan.name, plan.notes, plan.instances.map(i => i.name),
  ])).digest('hex')
}

export function validSlice(source, plan, result) {
  if (!result?.stats || !result.check || result.check.issues.some(issue => issue.severity === 'error') ||
      result.stale || !result.gcode || !result.layers || result.key !== sliceKey(source, plan))
    fail('请使用当前有效方案重新切片。')
}

export function assertPrintSnapshot(service, artifact) {
  const t = service.state.tasks.find(t => t.id === artifact.taskId && t.stage === 3 &&
    t.orderId === artifact.orderId && t.projectId === artifact.projectId)
  const snapshot = artifact.print
  if (!t || !snapshot?.source || !snapshot.plan || !snapshot.result?.report ||
      snapshot.result.report.fileId !== artifact.fileId || snapshot.result.report.fileHash !== artifact.fileHash)
    fail('打印成果与提交版本不匹配。')
  const { plan, source, result } = snapshot
  const upstream = printSource(service, t, source)
  validSlice(source, plan, result)
  if (reportKey(plan, result) !== result.report.key) fail('打印准备报告已失效。')
  printBytes(service, t, 'layers', result.layers)
  printBytes(service, t, 'gcode', result.gcode)
  const report = printBytes(service, t, 'report', result.report)
  return { t, ...upstream, models: printModels(service, upstream.cad), plan, result, report }
}

export function preparePrintResult(service, actor, t, revision) {
  printAccess(service, actor, t.id, true)
  const p = service.state.printProjects?.find(p => p.taskId === t.id)
  if (!p || p.revision !== revision || p.job?.status === 'running')
    fail('请等待打印工程保存完成并重新确认提交。')
  const plan = p.config.plans.find(x => x.id === p.config.activeId)
  const result = p.results[plan.id]
  validSlice(p.source, plan, result)
  if (!result.report) fail('请先生成当前方案的打印准备报告。')
  const returned = service.state.artifacts.find(a => a.taskId === t.id &&
    a.id === t.review.at(-1)?.submissionId && a.version === t.review.at(-1)?.version && a.reviewStatus === '审核退回')
  if (returned?.print?.result.report.key === result.report.key)
    fail('请根据退回意见修改方案，更新打印准备报告后重提。')
  const print = structuredClone({ schema: 1, reviewMode: printReviewMode, revision, source: p.source, plan, result, savedAt: p.savedAt })
  const { report: uploaded } = assertPrintSnapshot(service, { ...result.report, taskId: t.id,
    projectId: t.projectId, orderId: t.orderId, print })
  return { uploaded, print }
}
