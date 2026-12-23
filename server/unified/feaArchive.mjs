// Shared provenance checks for the editor, submitted snapshots and downstream printing.
// Callers authenticate the actor at the appropriate entry point. No reload inside a transaction.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { storedFile } from './files.mjs'
import { formalArtifact } from './formalResults.mjs'
import { cadObjectModel } from './cadResults.mjs'
import { assertTaskDesignAccess } from './designAccess.mjs'
import { taskExecutionReady, taskAvailable } from './orderAssignment.mjs'

export const fail = (message, status = 409) => {
  throw Object.assign(Error(message), { status })
}
export const activeJob = (job) => ['preparing', 'running'].includes(job?.status)

export function feaAccess(service, actor, taskId, write = false) {
  service.actor(actor, 'designer', 'projects:own')
  const t = service.state.tasks.find((t) => t.id === taskId && t.stage === 2 && t.assignee === actor.id)
  if (!t) fail('无此有限元任务权限。', 403)
  assertTaskDesignAccess(service, actor, t)
  if (!['进行中', '审核退回', '待审核', '已完成'].includes(t.status) && !(t.status==='未开始'&&!write&&taskAvailable(service.state,t)))
    fail('任务尚未具备执行条件。')
  if (write && !taskExecutionReady(service.state,t)) fail('当前任务只读。')
  return t
}

export function feaSource(service, t, expected) {
  const up = service.state.tasks.find(
    (u) => u.id === t.upstreamId && u.orderId === t.orderId && u.projectId === t.projectId,
  )
  const a = formalArtifact(service.state, up),
    ref = t.inputArtifact
  if (
    !a ||
    a.stage !== 1 ||
    a.simulated ||
    up.status !== '已完成' ||
    ref?.id !== a.id ||
    ref.version !== a.version ||
    ref.taskId !== up.id ||
    ref.orderId !== t.orderId ||
    ref.projectId !== t.projectId ||
    ref.fileId !== a.fileId ||
    ref.fileHash !== a.fileHash
  )
    fail('等待当前订单 CAD 正式成果审核通过并关联。')
  if (
    !a.cad?.objects?.length ||
    a.cad.objects.length !== a.cad.submittedIds?.length ||
    a.cad.units !== 'mm' ||
    a.cad.coordinateSystem !== 'LPS' ||
    a.cad.objects.some((o, i) => o.objectId !== a.cad.submittedIds[i] || o.objectId === 'jaw')
  )
    fail('CAD 正式对象清单、单位或坐标系无效。')
  const source = {
    orderId: t.orderId,
    taskId: t.id,
    upstreamTaskId: up.id,
    resultId: a.id,
    version: a.version,
    fileId: a.fileId,
    fileHash: a.fileHash,
    units: a.cad.units,
    coordinateSystem: a.cad.coordinateSystem,
  }
  if (expected && Object.entries(source).some(([k, v]) => v !== expected[k])) fail('CAD 正式版本与当前分析工程不匹配。')
  const file = storedFile(service, a.fileId)
  if (file.row.sha256 !== a.fileHash || file.row.orderId !== t.orderId || file.row.taskId !== up.id)
    fail('CAD 正式成果校验失败。')
  return { cad: a, source, file }
}

export function feaObject(service, cad, id) {
  const row = cad.cad.objects.find((o) => o.objectId === id)
  if (!row) fail('请选择已获批的 CAD 正式对象。', 422)
  const { model, fileHash } = cadObjectModel(service, cad, id)
  if (fileHash !== row.fileHash || model.indices.length !== row.triangles * 3) fail('CAD 正式对象校验失败。')
  return { ...row, model }
}

export function feaBytes(service, t, kind, ref) {
  if (!ref?.fileId) fail('该分析文件尚未生成。', 404)
  const file = storedFile(service, ref.fileId),
    r = file.row
  if (
    r.sha256 !== ref.fileHash ||
    r.taskId !== t.id ||
    r.orderId !== t.orderId ||
    r.purpose !== 'analysis' ||
    r.kind !== kind
  )
    fail('分析文件与工程不匹配。')
  return file
}

// Descriptive text belongs to the PDF. All other config fields must match the solve.
export function sameFeaInputs(a, b) {
  const inputs = ({ purpose, notes, ...rest }) => rest
  return isDeepStrictEqual(inputs(a), inputs(b))
}
export function feaTextHash({ purpose, notes }, labels) {
  const fields = [purpose, notes]
  // Preserve both historical hashes, before and after editable report titles.
  if (labels) fields.push(labels.title, labels.projectName, labels.caseName)
  if (labels && ['references', 'simplification', 'conclusion'].some((key) => Object.hasOwn(labels, key)))
    fields.push(labels.references, labels.simplification, labels.conclusion)
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex')
}
export function feaRecord(service, t, project, kind = 'data') {
  const file = feaBytes(service, t, kind, project[kind])
  const r = JSON.parse(file.bytes.toString('utf8'))
  const match =
    r.taskId === t.id &&
    r.caseId === project.caseId &&
    r.source.resultId === project.source.resultId &&
    r.source.version === project.source.version &&
    r.source.fileHash === project.source.fileHash &&
    r.config.objectId === project.config.objectId &&
    r.config.size === project.config.size &&
    r.mesh?.elements?.length
  if (
    !match ||
    (kind === 'data' &&
      (!r.solution ||
        !sameFeaInputs(project.config, r.config) ||
        (project.report && (project.report.textHash ?? feaTextHash(r.config)) !== feaTextHash(project.config, project.reportLabels)) ||
        r.job?.status !== 'completed' ||
        r.meshHash !== project.mesh.fileHash))
  )
    fail('计算结果与当前分析条件不匹配，请重新求解。')
  return r
}

export function assertFeaSnapshot(service, a) {
  const t = service.state.tasks.find(
    (t) => t.id === a.taskId && t.stage === 2 && t.orderId === a.orderId && t.projectId === a.projectId,
  )
  const p = a.fea
  if (
    !t ||
    !p ||
    p.report?.fileHash !== a.fileHash ||
    p.report?.fileId !== a.fileId ||
    p.report?.dataHash !== p.data?.fileHash
  )
    fail('有限元成果与提交版本不匹配。')
  const { cad, file } = feaSource(service, t, p.source)
  const report = feaBytes(service, t, 'report', p.report)
  const record = feaRecord(service, t, p)
  const object = feaObject(service, cad, record.config.objectId)
  if (record.object.fileHash !== object.fileHash || record.object.fileId !== object.fileId)
    fail('分析对象与 CAD 正式成果不匹配。')
  return { t, cad, file, report, record }
}

export function returnedFea(service, t) {
  const event = t.review?.at(-1)
  if (event?.status !== '审核退回') return
  return service.state.artifacts.find(
    (a) => a.taskId === t.id && a.orderId === t.orderId && a.projectId === t.projectId &&
      a.id === event.submissionId && a.version === event.version && a.reviewStatus === '审核退回',
  )?.fea
}

// The submission endpoint never accepts uploaded meshes, results, reports or CAD versions.
export function prepareFeaResult(service, actor, t, revision) {
  feaAccess(service, actor, t.id, true)
  const p = service.state.feaProjects?.find((p) => p.taskId === t.id)
  if (!p || p.revision !== revision || activeJob(p.job) || !p.data || !p.report || p.stale)
    fail('请使用当前分析条件重新求解并生成报告。')
  if (returnedFea(service, t)?.data?.fileId === p.data.fileId)
    fail('退回的求解结果可查看，请重新求解并生成报告后提交。')
  const { caseId, source, config, mesh, data, report, reportLabels, updatedAt } = p
  const fea = structuredClone({ schema: 1, revision, caseId, source, config, mesh, data, report, reportLabels, updatedAt })
  const { report: uploaded } = assertFeaSnapshot(service, {
    ...report,
    taskId: t.id,
    orderId: t.orderId,
    projectId: t.projectId,
    fea,
  })
  return { uploaded, fea }
}

export function invalidateFea(p) {
  if (p.data) p.stale = true
  // A conclusion belongs to one solve, even when recomputing the same setup.
  if (p.reportLabels) delete p.reportLabels.conclusion
  delete p.data
  delete p.report
}
