// Print projects belong to their assigned task. Submitted snapshots remain
// independent of every subsequent save, worker, reviewer or file regeneration.
import { randomUUID } from 'node:crypto'
import { archivePrintFile, discardGeneratedFiles } from './files.mjs'
import { fail, feaBytes } from './feaArchive.mjs'
import { resultAccess } from './professionalReview.mjs'
import {
  assertPrintSnapshot, geometryKey, printAccess, printBytes, printModels, printSource, printReviewMode, reportKey,
  sliceKey, validSlice,
} from './printArchive.mjs'
import { configFor, defaultConfig } from './printConfig.mjs'
import { deviceView, invalidateJobs, updateDevice } from './printDevice.mjs'

const running = new Map()
const active = p => p.config.plans.find(plan => plan.id === p.config.activeId)
const now = service => new Date(service.now()).toISOString()
const existing = (service, id) => service.state.printProjects?.find(p => p.taskId === id)
function working(service, actor, taskId, write = false) {
  const t = printAccess(service, actor, taskId, write)
  let p = existing(service, t.id)
  const { cad, source, fea } = printSource(service, t, p?.source)
  const models = printModels(service, cad)
  if (!p) {
    p = { taskId, revision: 0, source, config: defaultConfig(models), results: {} }
    if (write) (service.state.printProjects ||= []).push(p)
  }
  if (p.job?.status === 'running' && !running.has(p.job.id)) {
    const job = { ...p.job, status: 'failed', error: '上次计算中断，请重新运行。' }
    if (write) p.job = job
    else p = { ...p, job }
  }
  // A returned submission can be inspected in place while its immutable output still matches.
  const last = t.review.at(-1)
  const result = p.results[p.config.activeId]
  const same = !write && last?.status === '审核退回' && result?.report && !result.stale &&
    service.state.artifacts.find(a => a.taskId === t.id && a.id === last.submissionId &&
      a.version === last.version && a.print?.plan.id === p.config.activeId &&
      a.print.result.report.fileHash === result.report.fileHash && a.print.result.gcode.fileHash === result.gcode.fileHash)
  return { t, p, fea, models, returnedResult: same?.id }
}
function accessible(service, actor, { taskId, resultId, version }) {
  if (version === undefined && resultId === undefined) {
    service.reload()
    return working(service, actor, taskId)
  }
  if (!version || !resultId) fail('请指定完整的打印成果版本。', 422)
  if (!['designer', 'doctor'].includes(actor.role) && !actor.permissions?.includes('professional:review'))
    fail('无此打印工程访问权限。', 403)
  const { artifact: a } = resultAccess(service, actor, resultId, version)
  if (a.taskId !== taskId || !a.print) fail('该成果未关联此打印任务或缺少打印工程。')
  const { t, models, source, fea, plan, result } = assertPrintSnapshot(service, a)
  const p = { source, revision: a.print.revision, savedAt: a.print.savedAt,
    config: { activeId: plan.id, plans: [plan] }, results: { [plan.id]: result } }
  return { t, p, fea, models, reviewMode: a.print.reviewMode }
}
// R1 classified the slope-only candidate as a warning. Match its exact face set
// on read so historical projects retain their original stored checks and PDFs.
function currentCheck(check) {
  if (!check?.issues?.length) return check
  const issues = check.issues.map(issue => {
    if (issue.kind || issue.severity !== 'warning' || !issue.faces?.length || !/悬空|坡角|下表面/.test(issue.message))
      return issue
    const faces = check.overhangs?.[issue.instanceId]
    if (!faces || Math.min(faces.length, 5000) !== issue.faces.length ||
      !issue.faces.every((face, i) => faces[i] === face)) return issue
    return { ...issue, kind: 'overhang', severity: 'info',
      message: `检测到可能需要支撑的区域，涉及 ${faces.length} 个三角面，请结合切片结果确认。` }
  })
  return { ...check, issues }
}
function response({ p, models, fea, returnedResult, reviewMode = printReviewMode }) {
  const results = Object.fromEntries(Object.entries(p.results).map(([id, r]) => [
    id, { check: currentCheck(r.check), stats: r.stats, report: !!r.report, stale: !!r.stale,
      ...(r.layers && !r.stale ? { layersHash: r.layers.fileHash } : {}) },
  ]))
  return { source: p.source, fea, models, reviewMode, returnedResult, config: p.config, revision: p.revision,
    job: p.job, savedAt: p.savedAt, results, device: deviceView(p) }
}
export function printProject(service, actor, query) {
  return structuredClone(response(accessible(service, actor, query)))
}
export function printFile(service, actor, query) {
  const { t, p, fea } = accessible(service, actor, query)
  const { kind, planId } = query
  if (query.rev !== undefined && String(query.rev) !== String(p.revision)) fail('打印工程已更新，请重新打开当前文件。')
  if (kind === 'fea-report' || kind === 'fea-data') {
    if (!fea) fail('本任务没有关联有限元正式成果。', 404)
    return feaBytes(service, { id: fea.taskId, orderId: t.orderId }, kind.slice(4),
      kind === 'fea-data' ? fea.data : fea)
  }
  const plan = p.config.plans.find(v => v.id === planId)
  if (!plan || !['layers', 'gcode', 'report'].includes(kind)) fail('请选择有效的打印方案及文件。', 422)
  const result = p.results[plan.id]
  validSlice(p.source, plan, result)
  if (kind === 'layers' && query.layersHash !== undefined && query.layersHash !== result.layers.fileHash)
    fail('切片已更新，请重新打开切片结果。')
  if (kind === 'report' && result.report?.key !== reportKey(plan, result)) fail('请先生成当前打印准备报告。')
  return printBytes(service, t, kind, result[kind])
}

function changed(service, p) {
  invalidateJobs(p)
  p.savedAt = now(service)
  p.revision++
}
function edit(service, actor, body, work) {
  return service.transaction(() => {
    const ctx = working(service, actor, body.taskId, true)
    const { p } = ctx
    if (p.revision !== body.revision) fail('打印工程已更新，请重新打开后再操作。')
    if (p.job?.status === 'running') fail('请等待计算完成或先取消任务。')
    work(ctx)
    changed(service, p)
    return response(ctx)
  })
}
export function printDevice(service, actor, body) {
  return edit(service, actor, body, ({ t, p }) => {
    updateDevice(service, t, actor, p, body)
    delete p.job
  })
}
export function printSave(service, actor, body) {
  const saved = edit(service, actor, body, ({ p }) => {
    const config = configFor(body.config, p.source)
    const results = {}
    for (const plan of config.plans) {
      const previous = p.config.plans.find(v => v.id === plan.id)
      const result = p.results[plan.id]
      if (!previous || !result) continue
      const geometryChanged = JSON.stringify(geometryKey(plan)) !== JSON.stringify(geometryKey(previous))
      if (geometryChanged || result.key !== sliceKey(p.source, plan)) {
        results[plan.id] = { key: sliceKey(p.source, plan),
          stale: !!(result.stale || result.stats), ...(geometryChanged || !result.check ? {} : {
            check: { ...result.check, issues: result.check.issues.filter(v => v.source !== 'slice') },
          }) }
      } else {
        // Notes and display names are report inputs only. Mark changes on inactive plans
        // as well, and generate their PDF when that plan next becomes active.
        if (result.stats && reportKey(previous, result) !== reportKey(plan, result)) {
          delete result.report
          result.needsReport = true
        }
        results[plan.id] = result
      }
    }
    p.config = config
    p.results = results
    delete p.job
    if (results[config.activeId]?.needsReport) {
      delete results[config.activeId].needsReport
      p.job = newJob(service, active(p), 'report')
    }
  })
  if (saved.job) launch(service, actor, body.taskId, saved.job)
  return saved
}

function prepareComputation(service, actor, { t, p, models, fea }, action) {
  const plan = active(p)
  if (!plan.instances.length) fail('请先添加打印对象。', 422)
  const result = p.results[plan.id]
  const order = service.state.orders.find(o => o.id === t.orderId)
  const input = { action, models, plan, meta: { orderId: t.orderId, taskId: t.id,
    projectId: t.projectId, orderNo: order.businessNo, taskName: order.projectNameSnapshot || order.name || t.name || '3D 打印',
    generatedAt: now(service), engineer: actor.name, cadVersion: p.source.version,
    feaVersion: fea?.version, source: p.source, fea } }
  if (action === 'report') {
    validSlice(p.source, plan, result)
    input.meta.reportKey = reportKey(plan, result)
    const file = printBytes(service, t, 'layers', result.layers)
    input.layers = JSON.parse(file.bytes.toString('utf8'))
    input.check = currentCheck(result.check)
    input.stats = result.stats
    input.meta.gcodeHash = printBytes(service, t, 'gcode', result.gcode).row.sha256
  } else if (action === 'slice' && result?.stats) {
    p.results[plan.id] = { key: result.key, check: result.check, stale: true }
  }
  return input
}
function applyComputation(service, actor, t, p, action, output, created) {
  const plan = active(p)
  const archive = (kind, bytes) => archivePrintFile(service, actor, t, kind, bytes, created)
  if (action === 'report') {
    const result = p.results[plan.id]
    validSlice(p.source, plan, result)
    if (!Number.isSafeInteger(output.pages) || output.pages < 1) fail('打印准备报告缺少有效页码。')
    result.report = { ...archive('report', output.pdf), pages: output.pages, key: reportKey(plan, result) }
    return
  }
  const { check, layers, stats, gcode } = output
  if (!Array.isArray(check?.issues) || !Array.isArray(check.supports) || !check.overhangs)
    fail('打印检查结果不完整。')
  const key = sliceKey(p.source, plan)
  if (action === 'check') {
    const old = p.results[plan.id]
    if (old?.key === key && !check.issues.some(v => v.severity === 'error')) {
      // Rechecking geometry must not overwrite measured support results with theoretical probes.
      if (old.stats?.supportLayers === 0) check.supports = []
      if (old.stats) check.issues.push(...old.check.issues.filter(v => v.source === 'slice'))
      old.check = check
    } else p.results[plan.id] = { key, check, stale: !!(old?.stats || old?.stale) }
    return
  }
  if (!Array.isArray(layers) || !layers.length || stats?.layers !== layers.length ||
    ![stats.height, stats.grams, stats.cost, stats.seconds, stats.filament].every(n => Number.isFinite(n) && n >= 0) ||
    check.issues.some(v => v.severity === 'error')) fail('切片结果不完整，请检查打印对象。')
  p.results[plan.id] = { key, check, stats, gcode: archive('gcode', gcode),
    layers: archive('layers', Buffer.from(JSON.stringify(layers))) }
}

function newJob(service, plan, action) {
  return { id: randomUUID(), planId: plan.id, action, status: 'running', startedAt: now(service) }
}
async function execute(service, actor, taskId, job, input, signal) {
  const current = () => {
    const p = existing(service, taskId)
    return p?.job?.id === job.id && p.job.status === 'running' && !signal.aborted ? p : undefined
  }
  const created = []
  try {
    const { compute } = await import('../print/compute.mjs')
    // Slice and PDF share a cancellation handle. Each stage commits independently,
    // so a failed/cancelled PDF never rolls back already usable toolpaths.
    while (current()) {
      if (!input) input = prepareComputation(service, actor, working(service, actor, taskId), 'report')
      const output = await compute(input, signal)
      if (signal.aborted) return
      const next = service.transaction(() => {
        const p = current()
        if (!p) return
        const t = printAccess(service, actor, taskId, true)
        printSource(service, t, p.source)
        const plan = active(p)
        if (JSON.stringify(input.plan) !== JSON.stringify(plan)) fail('计算期间打印方案已变更。')
        if (job.action === 'report' && input.meta.reportKey !== reportKey(plan, p.results[plan.id]))
          fail('报告生成期间切片或打印参数已变更，请重新生成。')
        applyComputation(service, actor, t, p, job.action, output, created)
        p.job = job.action === 'slice'
          ? { ...job, action: 'report' }
          : { ...job, status: 'done', endedAt: now(service) }
        changed(service, p)
        return p.job
      })
      created.length = 0
      if (next?.status !== 'running') return
      job = next
      input = undefined
    }
  } catch (error) {
    discardGeneratedFiles(service, created)
    if (!signal.aborted) service.transaction(() => {
      const p = current()
      if (!p) return
      const reason = error.status ? error.message : '打印计算服务暂不可用，请检查环境后重试。'
      p.job = { ...job, status: 'failed', endedAt: now(service),
        error: job.action === 'report' ? '生成打印准备报告失败。' + reason : reason }
      changed(service, p)
    })
  } finally {
    running.delete(job.id)
  }
}

function launch(service, actor, taskId, job, input) {
  const controller = new AbortController()
  running.set(job.id, controller)
  // If the state store itself becomes unavailable, the next request detects
  // and recovers the orphaned job, just as after a worker restart.
  void execute(service, actor, taskId, structuredClone(job), input, controller.signal).catch(error => {
    if (process.env.CV_PRINT_DEBUG) console.error(error)
  })
}
export function printRun(service, actor, body) {
  const { action } = body
  if (!['check', 'slice', 'report'].includes(action)) fail('请选择有效的打印操作。', 422)
  let input
  const result = edit(service, actor, body, ctx => {
    if (running.size >= 2) fail('本地打印计算队列已满，请稍后重试。', 429)
    input = prepareComputation(service, actor, ctx, action)
    ctx.p.job = newJob(service, input.plan, action)
  })
  launch(service, actor, body.taskId, result.job, input)
  return result
}
export function printCancel(service, actor, body) {
  const result = service.transaction(() => {
    const ctx = working(service, actor, body.taskId, true)
    const { p } = ctx
    if (p.job?.status !== 'running' || p.job.id !== body.jobId) fail('此打印计算已结束或已更换。')
    p.job.status = 'cancelled'
    p.job.endedAt = now(service)
    changed(service, p)
    return response(ctx)
  })
  running.get(body.jobId)?.abort()
  return result
}
export function printSubmit(service, actor, { taskId, revision }) {
  service.reload()
  const task = printAccess(service, actor, taskId)
  if (!Number.isSafeInteger(revision) || revision < 1) fail('请先保存打印方案并生成报告。', 422)
  if (task.status === '待审核') {
    const prior = service.state.artifacts.find(a => a.taskId === task.id && a.print?.revision === revision &&
      a.submittedBy === actor.id && a.reviewStatus === '待审核')
    if (prior) return { resultId: prior.id, version: prior.version }
  }
  const { resultId, resultVersion } = service.taskCommand(actor,
    { id: task.id, action: 'submit', version: task.version, artifact: { id: randomUUID(), version: 'server' } },
    { requireFile: true, printRevision: revision })
  return { resultId, version: resultVersion }
}
