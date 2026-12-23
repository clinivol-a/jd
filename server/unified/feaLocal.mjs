// Local testing never allocates a business task, order, artifact or file.
import { createHash, randomUUID } from 'node:crypto'
import { busy, compute, currentJob, stop } from '../fea/compute.mjs'
import { assertTaskDesignAccess } from './designAccess.mjs'
import { activeJob, fail, invalidateFea, sameFeaInputs } from './feaArchive.mjs'
import {
  archiveFeaOutput, beginFeaJob, buildFeaInput, changeFeaCase, feaCases, feaMaterials, newFeaProject, reportFields, validatedFeaConfig,
} from './fea.mjs'
import { analysisLimits } from '../fea/limits.mjs'
import { stlModel } from './files.mjs'

const stores = new WeakMap()
const limits = analysisLimits(true)
const limit = limits.sourceBytes
const idleMs = 60 * 60 * 1000

function close(store, taskId) {
  const session = store.get(taskId)
  if (!session) return
  clearTimeout(session.timer)
  if (activeJob(session.p.job)) stop(session.p.job.id)
  store.delete(taskId)
}

function create(store, owner, { name, base64 }) {
  if (store.size >= 12 || [...store.values()].filter((s) => s.owner === owner).length >= 4)
    fail('本地测试数量已达上限，请先关闭其他测试。', 429)
  if (typeof name !== 'string' || !/^[^/\\\x00-\x1f]{1,200}\.stl$/i.test(name)) fail('请选择 STL 模型。', 422)
  if (typeof base64 !== 'string' || !base64) fail('模型内容无效。', 422)
  if (base64.length > Math.ceil(limit / 3) * 4) fail('模型不能超过 100 MiB。', 413)
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.length > limit) fail('模型不能超过 100 MiB。', 413)
  if (bytes.toString('base64') !== base64) fail('模型内容无效。', 422)
  const model = stlModel(bytes, limits.sourceFaces)
  const taskId = 'local-fea-' + randomUUID()
  const object = {
    objectId: randomUUID(),
    name,
    fileHash: model.resultKey,
    fileId: randomUUID(),
    triangles: model.indices.length / 3,
    model,
  }
  const source = {
    local: true,
    version: '本地测试',
    units: 'mm',
    coordinateSystem: '模型坐标',
    resultId: '',
    orderId: '',
    fileHash: object.fileHash,
  }
  const p = newFeaProject(taskId, source, object.objectId)
  if (object.triangles > analysisLimits().sourceFaces) p.config.solver = 'cg'
  const timer = setTimeout(() => close(store, taskId), idleMs).unref()
  store.set(taskId, { owner, object, p, files: new Map(), filesByCase: new Map(), timer })
  return taskId
}

function changed({ p, files }) {
  p.revision++
  p.updatedAt = new Date().toISOString()
  for (const kind of files.keys()) if (!p[kind]) files.delete(kind)
}

// Invoked only after the local demo and authenticated origin checks in adminHandler.
export function localFea(service, actor, method, action, body) {
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) fail('接口不存在。', 404)
  service.actor(actor, 'designer', 'projects:own')
  assertTaskDesignAccess(service, actor, { stage: 2 })
  const store = stores.get(service) ?? new Map()
  stores.set(service, store)
  if (!body || body.resultId !== undefined || body.version !== undefined || body.historyId !== undefined)
    fail('本地测试不支持成果版本。', 422)
  const importing = method === 'POST' && action === 'fea-local-import'
  const taskId = importing ? create(store, actor.id, body) : body.taskId
  const session = store.get(taskId)
  if (!session || session.owner !== actor.id) fail('本地测试已结束，请重新载入模型。', 404)
  const { object, timer, filesByCase } = session
  let { p, files } = session
  if (body.caseId !== undefined && body.caseId !== p.caseId) fail('当前分析已变更，请刷新后重试。')
  timer.refresh()
  const read = (kind) => JSON.parse(files.get(kind))
  const project = () => {
    const r = p.data ? read('data') : p.mesh ? read('mesh') : null
    const { data, otherCases, ...fields } = p
    return {
      ...fields,
      // Keep compact comparison data in this session only. Local files contain
      // just the current result, so the history download UI must stay hidden.
      history: [],
      cases: feaCases(p),
      canDeleteCase: true,
      objects: [object],
      materialOptions: feaMaterials(service),
      reportFields: reportFields(p, r?.meta),
      mesh: r?.mesh,
      solution: r?.solution,
      solveLogs: r?.solution ? r.job.logs : undefined,
      job: currentJob(p.job),
    }
  }
  if (importing) return project()
  const job = currentJob(p.job)
  if (method === 'GET') {
    if (action === 'fea-local-project') return project()
    if (action === 'fea-local-status') return { job: job ?? null }
    if (action === 'fea-local-file') {
      const { kind } = body
      if (!['report', 'data'].includes(kind) || p.stale || !files.has(kind)) fail('分析文件尚未生成。', 404)
      const report = kind === 'report'
      return {
        file: { name: report ? '本地测试-静力分析报告.pdf' : '本地测试-求解结果.json' },
        type: report ? 'application/pdf' : 'application/json',
        bytes: files.get(kind),
      }
    }
  }
  if (method !== 'POST' || !['fea-local-case', 'fea-local-save', 'fea-local-run', 'fea-local-cancel', 'fea-local-close'].includes(action))
    fail('接口不存在。', 404)
  if (action === 'fea-local-close') {
    close(store, taskId)
    return { closed: true }
  }
  if (action === 'fea-local-cancel') {
    if (!activeJob(job) || job.id !== body.jobId) fail('该计算任务已结束或已变更。')
    stop(job.id)
    p.job = { ...job, status: 'cancelled', logs: [...job.logs, '已取消计算。'] }
    changed(session)
    return project()
  }
  if (body.revision !== p.revision) fail('工程已更新，请刷新后重试。')
  if (activeJob(job)) fail('计算正在进行，请等待完成或取消。')
  if (action === 'fea-local-case') {
    const next = changeFeaCase(p, body, new Date().toISOString())
    if (body.operation === 'create' && object.triangles > analysisLimits().sourceFaces) next.config.solver = 'cg'
    if (p.caseId !== next.caseId) {
      if (body.operation !== 'delete') filesByCase.set(p.caseId, files)
      session.files = files = filesByCase.get(next.caseId) ?? new Map()
      filesByCase.delete(next.caseId)
    }
    if (body.operation === 'delete') filesByCase.delete(body.targetId)
    session.p = p = next
    return project()
  }
  if (action === 'fea-local-save') {
    const config = validatedFeaConfig(body.config, object, p, feaMaterials(service))
    if (JSON.stringify(p.config) === JSON.stringify(config)) return project()
    if (!p.check?.valid && (config.material || config.loads.length || config.supports.length))
      fail(p.check?.message || '请先完成所选实体的几何检查。', 422)
    if (p.config.size !== config.size) delete p.mesh
    if (sameFeaInputs(p.config, config)) delete p.report
    else invalidateFea(p)
    p.config = config
    delete p.job
  } else {
    if (busy()) fail('计算队列已满，请稍后重试。', 429)
    const meta = { local: true, businessNo: '本地测试', designer: actor.name, taskId, caseId: p.caseId }
    const input = buildFeaInput(p, object, meta, body.action, read, body.reportText)
    beginFeaJob(p, body.action)
    compute(p.job, input, (result, out) => {
      if (!store.has(taskId) || p.job?.id !== result.id || !activeJob(p.job)) return
      if (result.status === 'completed') {
        archiveFeaOutput(p, input, result, out, (kind, bytes) => {
          files.set(kind, bytes)
          return { fileId: randomUUID(), fileHash: createHash('sha256').update(bytes).digest('hex') }
        })
      }
      p.job = result
      changed(session)
    })
  }
  changed(session)
  return project()
}
