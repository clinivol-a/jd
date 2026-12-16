import { analysisAvailable, analysisName, analysisTypes, defaultAnalysisType } from '../../src/fea/analysisTypes.mjs'
import { analysisLimits } from '../fea/limits.mjs'
import { randomUUID } from 'node:crypto'
import { busy, compute, currentJob, stop } from '../fea/compute.mjs'
import { archiveAnalysisFile, discardGeneratedFiles } from './files.mjs'
import { taskInputPreview } from './taskInput.mjs'
import { resultAccess } from './professionalReview.mjs'
import {
  feaAccess,
  feaSource,
  feaBytes,
  feaRecord,
  feaObject,
  activeJob,
  fail,
  assertFeaSnapshot,
  invalidateFea,
  returnedFea,
} from './feaArchive.mjs'

const saved = (service, t) => service.state.feaProjects?.find((p) => p.taskId === t.id)
// Older returns removed the working files and advanced the revision once.
// Only reuse the exact submitted solution when no subsequent edit has occurred.
function workingProject(service, t, p) {
  if (!p?.stale || p.data || p.report) return p
  const prior = returnedFea(service, t)
  if (
    !prior || p.revision !== prior.revision + 1 || p.caseId !== prior.caseId ||
    !p.mesh || p.mesh.fileId !== prior.mesh?.fileId || p.mesh.fileHash !== prior.mesh?.fileHash ||
    JSON.stringify(p.config) !== JSON.stringify(prior.config) ||
    JSON.stringify(p.source) !== JSON.stringify(prior.source)
  ) return p
  return { ...p, stale: false, data: prior.data, report: prior.report }
}
const now = (service) => new Date(service.now()).toISOString()
const bytes = (v) => Buffer.from(JSON.stringify(v))
export function newFeaProject(taskId, source, objectId) {
  return {
    caseId: taskId + '-static',
    taskId,
    source,
    revision: 0,
    history: [],
    config: {
      analysisType: defaultAnalysisType,
      objectId,
      name: analysisName(defaultAnalysisType),
      purpose: '',
      notes: '',
      material: null,
      size: 3,
      loads: [],
      supports: [],
      solver: 'direct',
    },
  }
}
// Only the active case is exposed to the existing solver and submission pipeline.
export function feaCases(p) {
  return [p, ...(p.otherCases || [])]
    .sort((a, b) => (a.sequence || 0) - (b.sequence || 0))
    .map(({ caseId, config }) => ({
      caseId,
      name: config.name,
      analysisType: config.analysisType ?? defaultAnalysisType,
    }))
}

export function changeFeaCase(p, body, updatedAt) {
  if (p.caseId !== body.caseId) fail('当前分析已变更，请刷新后重试。')
  const { otherCases = [], ...previous } = p
  let next
  if (body.operation === 'create') {
    if (!analysisTypes.some((type) => type.id === body.analysisType)) fail('请选择分析类型。', 422)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name || name.length > 120) fail('请输入 1 至 120 个字符的分析名称。', 422)
    if (feaCases(p).some((row) => row.name === name)) fail('分析名称已存在。', 422)
    next = newFeaProject(p.taskId, p.source, p.config.objectId)
    next.caseId = randomUUID()
    next.sequence = otherCases.reduce((max, row) => Math.max(max, row.sequence || 0), p.sequence || 0) + 1
    next.config.analysisType = body.analysisType
    next.config.name = name
    next.updatedAt = updatedAt
  } else if (body.operation === 'delete') {
    const cases = [previous, ...otherCases].sort((a, b) => (a.sequence || 0) - (b.sequence || 0))
    const index = cases.findIndex(row => row.caseId === body.targetId && row.taskId === p.taskId)
    if (index < 0) fail('找不到该分析。', 404)
    if (cases.length === 1) fail('至少保留一项分析。')
    const [removed] = cases.splice(index, 1)
    // Deleting an inactive case must not switch the viewport or replace the active results.
    next = removed === previous ? cases[Math.max(0, index - 1)] : previous
    return {
      ...next,
      revision: p.revision + 1,
      otherCases: cases.filter(row => row !== next),
    }
  } else if (body.operation === 'activate') {
    next = otherCases.find((row) => row.caseId === body.targetId && row.taskId === p.taskId)
    if (!next) fail('找不到该分析。', 404)
  } else fail('分析操作无效。', 422)
  return {
    ...next,
    revision: p.revision + 1,
    otherCases: [...otherCases.filter((row) => row !== next), previous],
  }
}

export function feaCase(service, actor, body) {
  service.transaction(() => {
    const { project } = edit(service, actor, body)
    const projects = service.state.feaProjects
    projects[projects.indexOf(project)] = changeFeaCase(project, body, now(service))
  })
  return feaProject(service, actor, { taskId: body.taskId })
}

function edit(service, actor, { taskId, revision, caseId }) {
  const task = feaAccess(service, actor, taskId, true)
  let project = saved(service, task)
  if ((project?.revision ?? 0) !== revision) fail('工程已更新，请刷新后重试。')
  if (activeJob(currentJob(project?.job))) fail('计算正在进行，请等待完成或取消。')
  const { cad, source } = feaSource(service, task, project?.source)
  if (!project) {
    project = newFeaProject(task.id, source, cad.cad.objects[0].objectId)
    ;(service.state.feaProjects ??= []).push(project)
  }
  if (caseId !== undefined && caseId !== project.caseId) fail('当前分析已变更，请刷新后重试。')
  const restored = workingProject(service, task, project)
  if (restored !== project) Object.assign(project, restored)
  return { task, project, cad }
}

function loadSnapshot(service, actor, { taskId, resultId, version }) {
  if (!resultId || !version) fail('请选择完整的审核版本。', 422)
  const { artifact: a } = resultAccess(service, actor, resultId, version)
  if (!a.fea || a.taskId !== taskId) fail('分析版本与当前任务不匹配。')
  return { ...assertFeaSnapshot(service, a), project: a.fea }
}
export function feaProject(service, actor, query) {
  const { taskId, resultId, version } = query
  if (resultId !== undefined || version !== undefined) {
    const { project, cad, record } = loadSnapshot(service, actor, query)
    return {
      taskId,
      caseId: project.caseId,
      revision: project.revision,
      source: project.source,
      updatedAt: project.updatedAt,
      objects: cad.cad.objects.map((o) => feaObject(service, cad, o.objectId)),
      config: record.config,
      check: record.check,
      mesh: record.mesh,
      solution: record.solution,
      job: record.job,
      report: project.report,
    }
  }
  const input = taskInputPreview(service, actor, taskId)
  const t = feaAccess(service, actor, taskId),
    project = workingProject(service, t, saved(service, t))
  const { cad, source } = feaSource(service, t, project?.source)
  const p = project || newFeaProject(t.id, source, cad.cad.objects[0].objectId)
  const r = p.data ? feaRecord(service, t, p) : p.mesh ? feaRecord(service, t, p, 'mesh') : null
  if (p.report) feaBytes(service, t, 'report', p.report)
  return structuredClone({
    taskId,
    caseId: p.caseId,
    cases: feaCases(p),
    canDeleteCase: true,
    revision: p.revision,
    updatedAt: p.updatedAt,
    source,
    objects: input.models,
    config: p.config,
    mesh: r?.mesh,
    check: p.check,
    solution: r?.solution,
    solveLogs: r?.solution ? r.job.logs : undefined,
    report: p.report,
    stale: p.stale,
    returnedSolution: !!p.data && returnedFea(service, t)?.data?.fileId === p.data.fileId,
    job: currentJob(p.job),
    history: p.history.map(({ data, ...summary }) => summary),
  })
}
export function feaFile(service, actor, query) {
  const { taskId, resultId, version, kind, historyId } = query
  if (!['report', 'data'].includes(kind)) fail('文件类型无效。', 422)
  if (resultId !== undefined || version !== undefined) {
    if (historyId !== undefined) fail('审核版本不包含工程历史。', 422)
    const { t, project, report } = loadSnapshot(service, actor, query)
    return kind === 'report' ? report : feaBytes(service, t, kind, project.data)
  }
  service.reload()
  const t = feaAccess(service, actor, taskId),
    p = workingProject(service, t, saved(service, t))
  if (!p) fail('分析文件尚未生成。', 404)
  if (query.caseId !== undefined && query.caseId !== p.caseId) fail('当前分析已变更，请重新打开文件。')
  feaSource(service, t, p.source)
  if (historyId !== undefined) {
    if (kind !== 'data') fail('历史计算仅可下载结果数据。', 422)
    return feaBytes(service, t, kind, p.history.find((h) => h.id === historyId)?.data)
  }
  if (p.stale || !p.data) fail('请先完成有效求解。')
  feaRecord(service, t, p)
  return feaBytes(service, t, kind, p[kind])
}
export function feaStatus(service, actor, { taskId }) {
  service.reload()
  const t = feaAccess(service, actor, taskId)
  return { job: currentJob(saved(service, t)?.job) ?? null }
}

// Accept only analysis inputs. Job outputs and provenance always come from the server.
export function validatedFeaConfig(c, object, project) {
  if (!c || c.objectId !== object.objectId) fail('请选择当前分析实体。', 422)
  const positive = (n) => Number.isFinite(n) && n > 0
  const text = (s, max = 120, empty = false) => {
    if (typeof s !== 'string' || s.length > max || (!empty && !s.trim())) fail('请核对名称和说明长度。', 422)
    return s.trim()
  }
  const name = text(c.name)
  if (project?.otherCases?.some((row) => row.config.name === name)) fail('分析名称已存在。', 422)
  if (project && !analysisAvailable(project.config.analysisType)) {
    if (c.analysisType !== project.config.analysisType) fail('请新建其他类型的分析。', 422)
    return {
      ...project.config,
      name,
      objectId: object.objectId,
      purpose: text(c.purpose, 2000, true),
      notes: text(c.notes, 5000, true),
    }
  }
  if (!analysisAvailable(c.analysisType)) fail('该分析类型尚未接入计算服务。', 422)
  let material = null
  if (c.material !== null) {
    const { name, E, nu } = c.material || {}
    if (!positive(E) || !Number.isFinite(nu) || nu <= -1 || nu >= 0.5)
      fail('弹性模量须大于 0，泊松比须在 −1 与 0.5 之间。', 422)
    material = { name: text(name), E, nu }
  }
  if (!positive(c.size) || !['direct', 'cg'].includes(c.solver)) fail('请核对网格尺寸和求解器。', 422)
  const ids = new Set()
  function conditions(items, load) {
    if (!Array.isArray(items) || items.length > 128) fail('请核对载荷和约束数量。', 422)
    return items.map((item) => {
      const { id, name, faces, type, value, direction } = item || {}
      if (
        !Array.isArray(faces) ||
        !faces.length ||
        new Set(faces).size !== faces.length ||
        !faces.every((f) => Number.isInteger(f) && f >= 0 && f < object.triangles)
      )
        fail('请选择当前模型的有效表面。', 422)
      const row = { id: text(id), name: text(name), faces: [...faces] }
      if (ids.has(row.id)) fail('载荷或约束标识重复。', 422)
      ids.add(row.id)
      if (!load) return row
      if (!positive(value) || !['force', 'pressure'].includes(type)) fail('载荷值须大于 0。', 422)
      if (
        !Array.isArray(direction) ||
        direction.length !== 3 ||
        !direction.every(Number.isFinite) ||
        (type === 'force' && !positive(Math.hypot(...direction)))
      )
        fail('请选择有效的载荷方向。', 422)
      return { ...row, type, value, direction: [...direction] }
    })
  }
  return {
    objectId: object.objectId,
    ...(c.analysisType === undefined ? {} : { analysisType: c.analysisType }),
    name,
    purpose: text(c.purpose, 2000, true),
    notes: text(c.notes, 5000, true),
    material,
    size: c.size,
    loads: conditions(c.loads, true),
    supports: conditions(c.supports, false),
    solver: c.solver,
  }
}

export function feaSave(service, actor, body) {
  service.transaction(() => {
    const { project: p, cad } = edit(service, actor, body)
    const object = feaObject(service, cad, body.config?.objectId)
    const c = validatedFeaConfig(body.config, object, p)
    if (p.updatedAt && JSON.stringify(p.config) === JSON.stringify(c)) return
    // Only a check from this task's immutable CAD source is valid, including after undo.
    if (p.config.objectId !== c.objectId) {
      const checks = (p.previousChecks ??= [])
      const i = checks.findIndex((v) => v.objectId === c.objectId)
      const restored = i < 0 ? undefined : checks.splice(i, 1)[0].check
      if (p.check) checks.push({ objectId: p.config.objectId, check: p.check })
      p.check = restored
    }
    if (!p.check?.valid && (c.material || c.loads.length || c.supports.length))
      fail(p.check?.message || '请先完成所选实体的几何检查。', 422)
    if (p.config.objectId !== c.objectId || p.config.size !== c.size) delete p.mesh
    invalidateFea(p)
    p.config = c
    delete p.job
    p.revision++
    p.updatedAt = now(service)
  })
  return feaProject(service, actor, { taskId: body.taskId })
}

function jobInput(service, actor, t, p, cad, action) {
  const config = p.config,
    object = feaObject(service, cad, config.objectId)
  if (object.triangles > 50000) fail('当前 CAD 对象超过 50,000 面，请选用更简单的实体。', 422)
  const order = service.state.orders.find((o) => o.id === t.orderId)
  const meta = {
    orderId: t.orderId,
    projectId: t.projectId,
    taskId: t.id,
    taskName: order.name,
    designer: actor.name,
    cadVersion: cad.version,
    caseId: p.caseId,
    businessNo: order.businessNo,
  }
  return buildFeaInput(p, object, meta, action, (kind) => feaRecord(service, t, p, kind))
}
export function buildFeaInput(p, object, meta, action, readRecord) {
  if (!['check', 'mesh', 'solve', 'report'].includes(action)) fail('计算操作无效。', 422)
  const config = p.config
  if (!analysisAvailable(config.analysisType)) fail('该分析类型尚未接入计算服务。', 422)
  const input = { action, config, object, meta }
  if (action === 'solve') {
    if (!p.check?.valid || !p.mesh) fail('请先生成有效体网格。')
    if (!config.material || !config.loads.length || !config.supports.length) fail('请先设置材料、载荷和固定约束。')
    input.mesh = readRecord('mesh').mesh
    const mapped = new Set(input.mesh.faceMap)
    if ([...config.loads, ...config.supports].some((r) => r.faces.some((f) => !mapped.has(f))))
      fail('边界条件无法对应当前网格，请重新选面。')
  }
  if (action === 'report') {
    if (p.stale || !p.data) fail('请使用当前分析条件重新求解。')
    const r = readRecord('data')
    input.mesh = r.mesh
    input.solution = r.solution
    input.check = r.check
  }
  return input
}
export function archiveFeaOutput(p, input, job, out, archive) {
  const { model, ...object } = input.object
  const record = {
    schema: 1,
    taskId: p.taskId,
    caseId: p.caseId,
    source: p.source,
    config: p.config,
    object,
    meta: input.meta,
    job,
  }
  if (['check', 'mesh'].includes(job.action)) {
    if (typeof out.check?.valid !== 'boolean') fail('模型检查未返回有效结果。')
    p.check = out.check
    if (!p.check.valid) {
      delete p.mesh
      invalidateFea(p)
    }
  }
  if (job.action === 'mesh') {
    const m = out.mesh
    const limits = analysisLimits(input.meta?.local === true)
    if (
      !p.check.valid ||
      !m?.nodes?.length ||
      !m.elements?.length ||
      m.nodes.length > limits.nodes * 3 ||
      m.elements.length > limits.tets * 4 ||
      m.nodes.length % 3 ||
      m.elements.length % 4 ||
      m.surface.length !== m.faceMap.length * 3 ||
      m.faceMap.length !== m.surfaceElements.length ||
      new Set(m.faceMap).size !== object.triangles
    )
      fail('体网格无效或超出计算限制，请调整网格尺寸。')
    p.mesh = archive('mesh', bytes({ ...record, check: p.check, mesh: m }))
  }
  if (job.action === 'solve') {
    const s = out.solution
    if (
      !s ||
      s.displacement?.length !== input.mesh.nodes.length ||
      s.stress?.length !== input.mesh.elements.length / 4 ||
      !s.displacement.every(Number.isFinite) ||
      !s.stress.every(Number.isFinite) ||
      ![s.residual, s.minStress, s.maxStress, s.minDisplacement, s.maxDisplacement].every(Number.isFinite) ||
      s.residual > 1e-6 ||
      !s.solver ||
      !Number.isFinite(Date.parse(s.time))
    )
      fail('求解结果不完整或残差异常。')
    p.data = archive(
      'data',
      bytes({ ...record, check: p.check, mesh: input.mesh, meshHash: p.mesh.fileHash, solution: s }),
    )
    p.stale = false
    p.history.push({
      id: job.id,
      time: s.time,
      maxStress: s.maxStress,
      maxDisplacement: s.maxDisplacement,
      data: p.data,
    })
  }
  if (job.action === 'report') p.report = { ...archive('report', out.pdf), dataHash: p.data.fileHash }
}

function complete(service, actor, input, job, out) {
  const created = []
  try {
    service.transaction(() => {
      const t = service.state.tasks.find((t) => t.id === input.meta.taskId),
        p = t && saved(service, t)
      if (!p || p.job?.id !== job.id || !activeJob(p.job)) return
      if (job.status === 'completed') {
        feaAccess(service, actor, t.id, true)
        const { cad } = feaSource(service, t, p.source)
        if (
          feaObject(service, cad, p.config.objectId).fileHash !== input.object.fileHash ||
          JSON.stringify(p.config) !== JSON.stringify(input.config)
        )
          fail('分析条件已更改，需要重新求解。')
        archiveFeaOutput(p, input, job, out, (kind, content) =>
          archiveAnalysisFile(service, actor, t, kind, content, created),
        )
      }
      p.job = job
      p.revision++
      p.updatedAt = now(service)
    })
  } catch (e) {
    discardGeneratedFiles(service, created)
    throw e
  }
}
export function beginFeaJob(p, action) {
  if (action === 'mesh') delete p.mesh
  if (['mesh', 'solve'].includes(action)) invalidateFea(p)
  if (action === 'report') delete p.report
  p.job = { id: randomUUID(), action, status: 'preparing', logs: [] }
}
export function feaRun(service, actor, body) {
  const { action, taskId } = body
  const { job, input } = service.transaction(() => {
    const { task, project: p, cad } = edit(service, actor, body)
    if (busy()) fail('计算队列已满，请稍后重试。', 429)
    const input = jobInput(service, actor, task, p, cad, action)
    beginFeaJob(p, action)
    p.revision++
    p.updatedAt = now(service)
    return { job: p.job, input }
  })
  compute(job, input, (result, out) => complete(service, actor, input, result, out)).catch(() => {
    // If writing the failure itself was impossible, currentJob exposes the
    // persisted in-flight record as interrupted, allowing the owner to retry.
  })
  return feaProject(service, actor, { taskId })
}
export function feaCancel(service, actor, { taskId, jobId }) {
  service.transaction(() => {
    const t = feaAccess(service, actor, taskId, true),
      p = saved(service, t)
    const job = currentJob(p?.job)
    if (!activeJob(job) || job.id !== jobId) fail('该计算任务已结束或已变更。')
    p.job = { ...job, status: 'cancelled', logs: [...job.logs, '已取消计算。'] }
    p.revision++
    p.updatedAt = now(service)
  })
  stop(jobId)
  return feaProject(service, actor, { taskId })
}
