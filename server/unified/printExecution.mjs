import { randomUUID } from 'node:crypto'
import { fail } from './feaArchive.mjs'
import { beds } from './printConfig.mjs'
import { printAccess, assertPrintSnapshot, printBytes } from './printArchive.mjs'
import { formalArtifact } from './formalResults.mjs'
import { canExecute } from './printExecutionState.mjs'
import { executionAdapter } from './printDevice.mjs'

export function getExecution(service, actor, taskId) {
  service.reload()
  return view(context(service, actor, taskId))
}

export function savePrinter(service, actor, input) {
  return service.transaction(() => registerPrinter(context(service, actor, input.taskId, true), input))
}

export async function executionCommand(service, actor, input) {
  // Keep the already verified G-code buffer local rather than cloning large
  // binary output as part of a JSON state transition.
  let command
  service.transaction(() => {
    command = stage(context(service, actor, input.taskId, true), input)
  })
  if (command) await dispatch(service, command)
  return getExecution(service, actor, input.taskId)
}

// Job control and telemetry have different trust boundaries. Commands originate
// in an authenticated session. Only an adapter installed by the host can deliver
// device receipts. There is no HTTP endpoint for emitting device events.
const finished = (status) => ['completed', 'failed', 'cancelled'].includes(status)
const matches = (job, task, artifact) =>
  job.taskId === task.id &&
  job.orderId === task.orderId &&
  job.resultId === artifact.id &&
  job.version === artifact.version
const now = (service) => new Date(service.now()).toISOString()
const organization = (actor) => actor.organizationId || 'account/' + actor.id

function context(service, actor, taskId, write = false) {
  const task = printAccess(service, actor, taskId, false, !write)
  const order = service.state.orders.find((o) => o.id === task.orderId && o.projectId === task.projectId)
  const release = order?.production?.planApproval
  const artifact = formalArtifact(service.state, task)
  if (
    task.status !== '已完成' ||
    !artifact?.print ||
    artifact.simulated ||
    release?.taskId !== task.id ||
    release.resultId !== artifact.id ||
    release.version !== artifact.version
  )
    fail('当前打印方案尚未通过审核或正式成果已变更。')
  const authorized = canExecute(actor, task, order)
  if (write && !authorized) fail('当前账号未获此订单的打印执行授权。', 403)
  const adapter = executionAdapter(service)
  const mode = adapter?.mode || 'production'
  const jobs = (service.state.printExecutions || []).filter((job) => matches(job, task, artifact))
  if (write && jobs.some((job) => job.mode !== mode)) fail('执行环境与该订单的历史任务不一致。')
  const { plan, result } = artifact.print
  const file = service.state.files?.find((row) => row.id === result.gcode.fileId)
  return {
    service,
    actor,
    task,
    order,
    artifact,
    authorized,
    adapter,
    mode,
    jobs,
    plan,
    result,
    fileName: file?.name || '打印文件.gcode',
  }
}

function compatible(device, settings) {
  if (device.process !== 'FDM') return '设备不支持 FDM 工艺。'
  if (device.preset !== settings.device || JSON.stringify(device.bed) !== JSON.stringify(settings.bed))
    return '设备预设或成型范围与正式切片不匹配。'
  if (device.nozzle !== settings.nozzle) return '设备喷嘴直径与切片参数不一致。'
  if (!device.materials?.includes(settings.material)) return '设备不支持正式方案的材料。'
  if (device.layers && !device.layers.includes(settings.layer)) return '设备不支持正式方案的层厚。'
}

function devices(ctx) {
  const { service, actor, artifact, plan, adapter, mode } = ctx
  const linked = adapter?.devices(organization(actor)) || []
  const catalog = (service.state.printPrinters || []).filter((p) => p.organization === organization(actor))
  const offline = catalog.filter((p) => !linked.some((l) => l.id === p.id))
  return [...linked, ...offline].map((device) => {
    const connected = linked.includes(device)
    const { id, name, preset, bed, nozzle, process, materials, revision } = device
    const busy = service.state.printExecutions?.some(
      (j) => j.deviceId === id && j.status !== 'pending' && !finished(j.status),
    )
    // A QA adapter can only operate the printers it exposes itself. Local
    // inventory entries are descriptions and have no transport of their own.
    let startBlocked
    if (!connected) startBlocked = '该设备尚未接入，请先完成设备适配与连接。'
    else if (
      mode !== 'test' &&
      (artifact.print.reviewMode !== 'production' ||
        adapter.authorizeFile?.(device.id, artifact.id, artifact.print.result.gcode.fileHash) !== true)
    )
      startBlocked = '当前文件未完成实际设备适配，不能下发。'
    const state = !connected ? 'unknown' : busy && device.state === 'idle' ? 'busy' : device.state
    return {
      id,
      name,
      preset,
      bed,
      nozzle,
      process,
      materials,
      revision: connected ? undefined : revision,
      state,
      connection: connected ? device.connection : 'disconnected',
      capabilities: connected ? device.capabilities || [] : [],
      reason: connected ? device.reason : undefined,
      incompatible: compatible(device, plan.settings),
      startBlocked,
    }
  })
}

function view(ctx) {
  return {
    mode: ctx.jobs[0]?.mode || ctx.mode,
    canExecute: ctx.authorized,
    canConfigure: ctx.authorized,
    orderNo: ctx.order.businessNo,
    resultId: ctx.artifact.id,
    version: ctx.artifact.version,
    fileName: ctx.fileName,
    fileHash: ctx.result.gcode.fileHash,
    devices: ctx.authorized ? devices(ctx) : [],
    jobs: ctx.jobs.map(({ requestId, sequence, createdBy, operatorId, sliceKey, ...job }) => job),
  }
}

function registerPrinter(ctx, { id, name, preset, nozzle, materials, revision }) {
  if (
    typeof id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,48}$/.test(id) ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 80 ||
    /[\u0000-\u001f]/.test(name)
  )
    fail('请填写有效设备编号和名称。', 422)
  if (
    typeof preset !== 'string' ||
    !Object.hasOwn(beds, preset) ||
    ![0.4, 0.6, 0.8].includes(nozzle) ||
    !Array.isArray(materials) ||
    !materials.length ||
    new Set(materials).size !== materials.length ||
    materials.some((m) => !['PLA', 'PETG'].includes(m))
  )
    fail('请核对设备预设、喷嘴和材料。', 422)
  const { service, actor } = ctx
  const printers = (service.state.printPrinters ||= [])
  const current = printers.find((p) => p.id === id)
  if (
    (current && current.organization !== organization(actor)) ||
    ctx.adapter?.devices(organization(actor)).some((d) => d.id === id)
  )
    fail('该设备编号已被占用。')
  if (revision !== (current?.revision || 0)) fail('设备编号已存在或设备信息已更新，请刷新。')
  if (service.state.printExecutions?.some((j) => j.deviceId === id && !finished(j.status)))
    fail('设备仍有关联的待执行或运行任务，暂不能更改配置。')
  const next = {
    id,
    name: name.trim(),
    preset,
    bed: beds[preset],
    nozzle,
    materials: [...materials],
    revision: revision + 1,
    organization: organization(actor),
    process: 'FDM',
    updatedBy: actor.id,
    updatedAt: now(service),
  }
  if (current) Object.assign(current, next)
  else printers.push(next)
  ;(service.state.printPrinterAudit ||= []).push({ ...next, actor: actor.name })
  return view(ctx)
}

function log(job, at, actor, message) {
  job.revision++
  job.updatedAt = at
  job.events.push({ status: job.status, actor, at, message })
}

function publish(service, order, job) {
  // A QA receipt may advance only the isolated job. It never authorizes,
  // completes or closes a production order.
  if (job.mode === 'test') return
  if (order.production?.planApproval?.resultId !== job.resultId) fail('订单放行记录已变化。')
  Object.assign(order.production, { status: job.status, jobId: job.id, updatedAt: job.updatedAt })
  order.version++
  order.updated = job.updatedAt
}

function checkFile(ctx, job) {
  const { service, task, artifact, result, order } = ctx
  const ref = order.production.testFile || order.production.file
  if (
    ref?.fileId !== result.gcode.fileId ||
    ref.fileHash !== result.gcode.fileHash ||
    (job && (job.fileId !== ref.fileId || job.fileHash !== ref.fileHash || job.sliceKey !== result.key))
  )
    fail('任务文件与已锁定的正式成果不一致。')
  assertPrintSnapshot(service, artifact)
  return printBytes(service, task, 'gcode', result.gcode).bytes
}

function createJob(ctx, input, device) {
  const { jobs, artifact, task, service, actor, order, mode, plan, result, fileName } = ctx
  if (input.resultId !== artifact.id || input.expectedLastId !== (jobs[0]?.id ?? null))
    fail('正式成果或打印任务已更新，请刷新后确认。')
  if (jobs.some((j) => !finished(j.status))) fail('当前方案已有未结束的打印任务。')
  if (!device) fail('请选择打印设备。', 422)
  if (device.incompatible) fail(device.incompatible)
  checkFile(ctx)
  const at = now(service)
  const job = {
    id: randomUUID(),
    revision: 0,
    name: '打印任务 ' + (jobs.length + 1),
    mode,
    taskId: task.id,
    orderId: order.id,
    planId: plan.id,
    resultId: artifact.id,
    version: artifact.version,
    fileName,
    fileId: result.gcode.fileId,
    fileHash: result.gcode.fileHash,
    sliceKey: result.key,
    deviceId: device.id,
    deviceName: device.name,
    device: structuredClone(device),
    createdAt: at,
    createdBy: actor.id,
    operator: actor.name,
    status: 'pending',
    events: [],
  }
  log(job, at, actor.name, '已创建打印任务，等待确认开始。')
  ;(service.state.printExecutions ||= []).unshift(job)
  publish(service, order, job)
}

// Reserve the transition under the shared write lock. Never send bytes until
// the reservation is durable, and never hold the lock across a device call.
function stage(ctx, input) {
  const { service, actor, jobs, order } = ctx
  const { action } = input
  const machines = devices(ctx)
  if (action === 'create')
    return createJob(
      ctx,
      input,
      machines.find((d) => d.id === input.deviceId),
    )
  if (!['start', 'pause', 'resume', 'cancel'].includes(action) || input.confirmed !== true)
    fail('请确认本次打印操作。', 422)
  const job = jobs.find((j) => j.id === input.jobId)
  if (!job || job !== jobs[0] || job.revision !== input.revision || job.pendingAction || finished(job.status))
    fail('打印任务已更新或正在处理，请刷新后确认。')
  const at = now(service)
  if (job.status === 'pending' && action === 'cancel') {
    job.status = 'cancelled'
    job.endedAt = at
    log(job, at, actor.name, '已取消待执行任务。')
    publish(service, order, job)
    return
  }
  const machine = machines.find((d) => d.id === job.deviceId)
  if (!machine || machine.connection !== 'connected') fail('打印设备未连接。')
  if (machine.startBlocked) fail(machine.startBlocked)
  let bytes
  if (action === 'start') {
    if (job.status !== 'pending') fail('该任务不能重复下发。')
    if (machine.state !== 'idle') fail(machine.reason || '打印设备未就绪或已被占用。')
    if (machine.incompatible) fail(machine.incompatible)
    bytes = checkFile(ctx, job)
    job.status = 'sending'
    job.operator = actor.name
    job.operatorId = actor.id
  } else {
    const states = { pause: ['printing'], resume: ['paused'], cancel: ['printing', 'paused'] }
    if (!machine.capabilities.includes(action) || !states[action].includes(job.status))
      fail('当前设备或打印状态不支持该操作。')
  }
  job.pendingAction = action
  job.requestId = randomUUID()
  log(
    job,
    at,
    actor.name,
    {
      start: '已请求开始打印。',
      pause: '已请求暂停打印。',
      resume: '已请求继续打印。',
      cancel: '已请求取消打印。',
    }[action],
  )
  publish(service, order, job)
  return {
    jobId: job.id,
    taskId: job.taskId,
    requestId: job.requestId,
    deviceId: job.deviceId,
    fileHash: job.fileHash,
    action,
    bytes,
  }
}

const transitions = {
  sending: ['printing', 'failed', 'cancelled', 'unknown'],
  printing: ['printing', 'paused', 'completed', 'failed', 'unknown', 'cancelled'],
  paused: ['paused', 'printing', 'completed', 'failed', 'unknown', 'cancelled'],
  unknown: ['printing', 'paused', 'completed', 'failed', 'unknown', 'cancelled'],
}
const messages = {
  printing: '设备确认打印中。',
  paused: '设备已暂停打印。',
  completed: '设备已确认打印完成。',
  failed: '设备返回打印失败。',
  cancelled: '设备已确认取消打印。',
  unknown: '设备状态待确认。',
}

function recordReceipt(service, job, event) {
  const order = service.state.orders.find((o) => o.id === job.orderId)
  const artifact = service.state.artifacts.find(
    (a) =>
      a.id === job.resultId &&
      a.version === job.version &&
      a.orderId === job.orderId &&
      a.taskId === job.taskId &&
      a.locked,
  )
  if (!artifact || !order || artifact.print?.result?.gcode?.fileHash !== job.fileHash)
    fail('设备回执与正式文件不一致。')
  const previous = job.status
  const status = event.status
  if (!transitions[previous]?.includes(status)) fail('打印任务不接受该状态回执。')
  if (status === 'completed' && !job.startedAt && !event.startedAt) fail('请先同步设备确认的打印开始记录。')
  const at = now(service)
  if (event.startedAt && !job.startedAt) {
    const stamp = Date.parse(event.startedAt)
    if (!Number.isFinite(stamp) || stamp < Date.parse(job.createdAt) || stamp > Date.parse(at))
      fail('设备开始时间无效。', 422)
    job.startedAt = new Date(stamp).toISOString()
  }
  if (status === 'printing') job.startedAt ||= at
  for (const key of ['percent', 'elapsed', 'remaining', 'actualGrams', 'layer']) {
    const value = event[key]
    if (value === undefined) continue
    if (
      !Number.isFinite(value) ||
      value < 0 ||
      (key === 'percent' && value > 100) ||
      (key === 'layer' &&
        (!Number.isSafeInteger(value) || value < 1 || value > artifact.print.result.stats.layers))
    )
      fail('设备进度值无效。', 422)
    job[key] = value
  }
  // A percent-only update does not imply a layer, even when the slicer knows the layer count.
  if (event.percent !== undefined && event.layer === undefined) delete job.layer
  const priorError = job.error
  job.status = status
  job.error = ['failed', 'unknown'].includes(status)
    ? String(event.error || messages[status]).slice(0, 500)
    : undefined
  if (finished(status)) {
    job.endedAt = at
    if (job.startedAt && event.elapsed === undefined)
      job.elapsed = Math.round((Date.parse(at) - Date.parse(job.startedAt)) / 1000)
    delete job.remaining
  }
  const pending = job.pendingAction
  if (pending && (event.requestId === job.requestId || status !== previous)) {
    delete job.pendingAction
  }
  if (status !== previous || priorError !== job.error || pending !== job.pendingAction) {
    log(job, at, '设备', job.error || messages[status])
    publish(service, order, job)
  } else job.updatedAt = at
}

// The host routes asynchronous telemetry through the bound adapter. A device's
// monotonic per-job sequence and request ID prevent late replies from undoing
// a newer state. This function is deliberately not routed over HTTP.
export function printerReceipt(service, adapter, event) {
  if (!adapter || executionAdapter(service) !== adapter) fail('设备回执来源未授权。', 403)
  return service.transaction(() => {
    const job = service.state.printExecutions?.find(
      (j) => j.id === event.jobId && j.deviceId === event.deviceId && j.mode === adapter.mode,
    )
    if (!job || job.fileHash !== event.fileHash) fail('设备回执无法关联当前打印任务。')
    if (!Number.isSafeInteger(event.sequence) || event.sequence < 1) fail('设备回执缺少有效序号。', 422)
    if (event.sequence <= (job.sequence || 0) || (event.requestId && event.requestId !== job.requestId))
      return false
    recordReceipt(service, job, event)
    job.sequence = event.sequence
    return true
  })
}

async function dispatch(service, command) {
  const { jobId, requestId, action, bytes, ...identifiers } = command
  const adapter = executionAdapter(service)
  try {
    const packet = { ...identifiers, jobId, requestId }
    const event = action === 'start' ? await adapter.submit(packet, bytes) : await adapter[action](packet)
    if (event) {
      if (event.jobId !== jobId || event.requestId !== requestId) fail('回执与当前指令不匹配。')
      printerReceipt(service, adapter, event)
    }
  } catch {
    // Transport failures are ambiguous: never replay the operation or mark it
    // failed. A later, authenticated status receipt resolves the same job.
    service.transaction(() => {
      const job = service.state.printExecutions.find((j) => j.id === jobId)
      if (job?.requestId === requestId && job.pendingAction)
        recordReceipt(service, job, {
          status: 'unknown',
          error: '设备通信中断，执行状态待确认，请恢复连接并同步设备记录。',
        })
    })
  }
}
