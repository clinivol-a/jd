import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { getExecution, printerReceipt, executionCommand } from '../server/unified/printExecution.mjs'
import { UnifiedBusinessService } from '../server/unified/service.mjs'
import { withPrintOrder } from './helpers/printFlow.mjs'
import { installTestPrinter } from './helpers/printExecutionAdapter.mjs'
import { inspectGcode } from './helpers/printFlowGcode.mjs'

test('a printer test adapter cannot be bound outside its own managed QA run', () => {
  for (const directory of [undefined, process.cwd()]) {
    assert.throws(() => installTestPrinter({ directory }), { status: 403 })
  }
  assert.throws(() => printerReceipt({}, {}, {}), { status: 403 })
})

test(
  'one CT order, one locked file and independent acknowledged jobs',
  { skip: !process.env.CLINIVOL_QA_CT_ZIP && 'set CLINIVOL_QA_CT_ZIP to the authorized CT file' },
  () => withPrintOrder(run, { testDesigner: true, installPrinter: installTestPrinter }),
)

async function run(x) {
  const { printer, call, orderId } = x
  const service = printer.service
  const taskId = x.tasks()[3].id
  const read = (name, status = 200, role = 'other') =>
    call(role, 'print-' + name + '?taskId=' + taskId, undefined, status)
  const post = (name, input, status = 200, role = 'other') =>
    call(role, 'print-' + name, { taskId, ...input }, status)
  const execute = (input, status, role) => post('execution', input, status, role)
  const view = () => read('execution')
  const command = (action, job, status) =>
    execute({ action, jobId: job.id, revision: job.revision, confirmed: true }, status)
  await read('execution', 409)
  let p = await read('project')
  const plan = p.config.plans[0]
  plan.settings.infill = 30
  p = await post('save', { config: p.config, revision: p.revision })
  p = await post('run', { action: 'slice', revision: p.revision })
  const deadline = Date.now() + 150000
  while (p.job.status === 'running' && Date.now() < deadline) {
    await delay(200)
    p = await read('project')
  }
  assert.equal(p.job.status, 'done', p.job.error)
  const result = p.results[plan.id]
  assert(result.report, 'slice automatically produced a current PDF')
  const { resultId, version } = await post('submit', { revision: p.revision })
  await read('execution', 409)
  await x.review(x.results().at(-1), 'approved')
  const frozen = x.results().at(-1)
  assert(frozen.locked)
  assert.equal(frozen.id, resultId)
  const file = join(service.directory, 'files', frozen.print.result.gcode.fileId + '.bin')
  const bytes = readFileSync(file)
  const proof = inspectGcode(bytes, plan, x.summary.cad.clearRadiusMm, result.stats)
  assert.equal(proof.verifiedHoleLayers, 40)
  const regular = new UnifiedBusinessService({ directory: service.directory })
  const owner = {
    id: x.roles.other,
    name: '打印设计师',
    status: 'approved',
    role: 'designer',
    permissions: ['projects:own', 'print3d'],
    printExecution: true,
  }
  const create = (deviceId, expectedLastId = null) => ({ action: 'create', deviceId, expectedLastId, resultId })
  const online = 'qa-fdm-220'
  assert.deepEqual(getExecution(regular, owner, taskId).devices, [])
  assert(!getExecution(regular, { ...owner, printExecution: false }, taskId).canExecute)
  await assert.rejects(
    () => executionCommand(regular, { ...owner, printExecution: false }, { ...create(online), taskId }),
    { status: 403 },
  )
  await post('save', { config: p.config, revision: p.revision }, 409)
  await execute(create(online), 403, 'doctor')
  await read('execution', 403, 'engineer')
  await updateAuthorization(x, false)
  assert.equal((await view()).canExecute, false)
  await post('printer', { id: 'unauthorized' }, 403)
  await execute(create(online), 403)
  await updateAuthorization(x, true)
  assert((await view()).canExecute)
  assert.equal((await view()).jobs.length, 0)
  assert.equal((await view()).mode, 'test')
  await execute(create('foreign'), 422)
  await execute(create('qa-mismatch'), 409)
  await execute({ ...create(online), resultId: 'different' }, 409)
  const registration = {
    id: 'QA-HOST',
    name: '验证档案',
    preset: 'FDM-220',
    materials: ['PLA'],
    nozzle: 0.6,
    revision: 0,
  }
  await post('printer', { ...registration, nozzle: 2 }, 422)
  const settings = await post('printer', { ...registration, connection: 'connected', state: 'idle' })
  assert.equal(settings.devices.find((d) => d.id === registration.id).connection, 'disconnected')
  await post('printer', registration, 409)
  const updated = await post('printer', { ...registration, name: '离线验证机', revision: 1 })
  assert.equal(updated.devices.find((d) => d.id === registration.id).revision, 2)
  let job = (await execute({ ...create(registration.id), status: 'completed', fileHash: 'client', percent: 100 }))
    .jobs[0]
  assert.equal(job.fileHash, proof.sha256)
  assert.equal(job.percent, undefined)
  assert.equal(job.status, 'pending')
  await post('printer', { ...registration, revision: 2 }, 409)
  await command('start', job, 409)
  await command('cancel', job)
  assert.equal(printer.commands.length, 0)

  // A stale UI and altered bytes are rejected before reaching the adapter.
  const input = create(online, job.id)
  const concurrent = await Promise.allSettled([execute(input), execute(input)])
  assert.equal(concurrent.filter((v) => v.status === 'fulfilled').length, 1)
  assert.match(concurrent.find((v) => v.status === 'rejected').reason.message, /409/)
  job = (await view()).jobs[0]
  assert.equal(job.version, version)
  assert.equal(job.fileHash, proof.sha256)
  await execute({ action: 'start', jobId: job.id, revision: job.revision }, 422)
  printer.machine.state = 'busy'
  await command('start', job, 409)
  printer.machine.state = 'idle'
  printer.machine.nozzle = 0.4
  await command('start', job, 409)
  printer.machine.nozzle = 0.6
  writeFileSync(file, 'isolated-corruption-test')
  try {
    await command('start', job, 409)
  } finally {
    writeFileSync(file, bytes)
  }
  assert.equal(printer.commands.length, 0)
  printer.acknowledge = false
  const sent = (await command('start', job)).jobs[0]
  assert.equal(sent.status, 'sending')
  assert.equal(sent.startedAt, undefined)
  await command('start', job, 409)
  await command('start', sent, 409)
  assert.equal(printer.commands.length, 1)
  printer.emit(job.id, { status: 'printing', percent: 19 })
  job = (await view()).jobs[0]
  assert.equal(job.layer, undefined)
  assert.equal(job.percent, 19)
  await verifyRoleStages(x, job, taskId, 'printing')
  printer.acknowledge = true
  job = (await command('pause', job)).jobs[0]
  assert.equal(job.status, 'paused')
  await command('pause', job, 409)
  job = (await command('resume', job)).jobs[0]
  assert.equal(job.status, 'printing')
  assert.throws(() => printer.emit(job.id, { status: 'printing', layer: result.stats.layers + 1 }), {
    status: 422,
  })
  printer.emit(job.id, { status: 'unknown', error: '通信中断，请核查。' })
  assert.equal((await view()).jobs[0].status, 'unknown')
  assert.equal((await view()).devices.find((d) => d.id === online).connection, 'disconnected')
  assert.equal(printer.emit(job.id, { sequence: 1, status: 'completed' }), false)
  printer.emit(job.id, { status: 'printing', percent: 65, layer: 26, elapsed: 1398 })
  job = (await view()).jobs[0]
  assert.equal(job.layer, 26)
  assert.throws(() => printer.emit(job.id, { status: 'completed', fileHash: 'wrong' }), { status: 409 })
  assert.throws(() => printer.emit(job.id, { status: 'completed', deviceId: 'wrong' }), { status: 409 })
  assert.equal(job.status, 'printing')
  job = (await command('cancel', job)).jobs[0]
  assert.equal(job.status, 'cancelled')
  assert.throws(() => printer.emit(job.id, { status: 'completed' }), { status: 409 })

  job = (await execute(create(online, job.id))).jobs[0]
  printer.interrupt = true
  job = (await command('start', job)).jobs[0]
  assert.equal(job.status, 'unknown')
  printer.interrupt = false
  printer.emit(job.id, { status: 'failed', error: '测试设备返回下发失败。' })
  assert.equal((await view()).jobs[0].status, 'failed')
  const failed = (await view()).jobs[0]
  job = (await execute(create(online, job.id))).jobs[0]
  job = (await command('start', job)).jobs[0]
  assert.equal(job.status, 'printing')
  printer.emit(job.id, { status: 'completed', percent: 100, elapsed: 2160, actualGrams: 13.2 })
  const final = await view()
  assert.equal(final.jobs.length, 4)
  assert.deepEqual(final.jobs[1], failed)
  assert(final.jobs.every((j) => j.resultId === resultId && j.version === version && j.fileHash === proof.sha256))
  assert.equal(final.jobs[0].status, 'completed')
  assert.equal(final.jobs[0].elapsed, 2160)
  assert.equal(final.jobs[0].actualGrams, 13.2)
  assert(final.jobs[0].startedAt && final.jobs[0].endedAt)
  assert.deepEqual(getExecution(regular, owner, taskId).jobs, final.jobs)
  const historical = getExecution(regular, { ...owner, permissions: ['projects:own'] }, taskId)
  assert(!historical.canExecute)
  assert.deepEqual(historical.jobs, final.jobs)
  assert.deepEqual(historical.devices, [])
  await verifyRoleStages(x, final.jobs[0], taskId, 'completed')
  assert.deepEqual(x.results().at(-1), frozen)
  const order = service.state.orders.find((o) => o.id === orderId)
  assert.equal(order.production.status, 'awaiting-production')
  assert.equal(order.status, '处理中')
  console.log(
    JSON.stringify({
      orderId,
      resultId,
      version,
      stats: result.stats,
      gcode: proof.sha256,
      verifiedHoleLayers: proof.verifiedHoleLayers,
      order: order.status,
      production: order.production.status,
      adapter: final.mode,
      stages: final.jobs.map((j) => [j.name, j.status, j.events.map((e) => e.status)]),
    }),
  )
  regular.imaging?.close?.()
}

async function verifyRoleStages(x, job, taskId, status) {
  const { call, orderId } = x
  const summary = { status, mode: 'test' }
  const task = (a) => a.tasks.find((t) => t.id === taskId).printExecution
  assert.deepEqual(task(await call('other', 'designer')), { ...summary, canExecute: true, lastId: job.id })
  assert.deepEqual(task(await call('leader', 'leader')), summary)
  assert.deepEqual(task(await call('admin', '/api/admin/state')), summary)
  const sale = (await call('sales', 'sales')).orders.find((o) => o.id === orderId)
  assert.deepEqual(sale.stages.find((t) => t.taskId === taskId).printExecution, summary)
  const medical = (await call('doctor', 'doctor-desk')).cases.find((o) => o.id === orderId)
  assert.deepEqual(medical.stageSummaries.find((t) => t.taskId === taskId).printExecution, summary)
}

async function updateAuthorization(x, enabled) {
  const state = await x.call('admin', '/api/admin/state')
  const member = state.people.find((person) => person.id === x.roles.other)
  assert.equal(member.printExecution, !enabled)
  const access = {
    action: 'member-access-save',
    id: member.id,
    version: member.version,
    accountVersion: member.accountVersion,
    positionId: 'designer',
    accessRoles: [],
    managementPermissions: [],
    regions: [],
    regionConfigurationVersion: state.regionConfiguration.version,
    designPermissions: member.designPermissions,
    printExecution: enabled,
  }
  await x.call('admin', '/api/admin/command', access, 422)
  if (enabled)
    await x.call(
      'admin',
      '/api/admin/command',
      { ...access, designPermissions: ['reconstruction', 'cad', 'fea'] },
      422,
    )
  await x.call('admin', '/api/admin/command', {
    ...access,
    confirmAuthorization: true,
    authorizationReason: '隔离测试打印执行权限的独立撤销和授权',
  })
}
