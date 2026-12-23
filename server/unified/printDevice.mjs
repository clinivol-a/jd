import { randomUUID } from 'node:crypto'
import { realpathSync, readFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fail } from './feaArchive.mjs'
import { validSlice, printBytes } from './printArchive.mjs'

// A vendor adapter must be supplied by a trusted host, never by a browser.
// The driver owns its live device list and implements command receipts.
const adapters = new WeakMap()
export const executionAdapter = service => adapters.get(service)

function assertTestRun(service) {
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL || !service.directory)
    fail('测试设备仅允许接入隔离测试库。', 403)
  const project = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
  const root = resolve(project, '.local/qa-runs')
  const folder = relative(root, realpathSync(service.directory)).split(sep)[0]
  if (!folder || folder === '..') fail('测试设备仅允许接入隔离测试库。', 403)
  const directory = resolve(root, folder)
  const marker = JSON.parse(readFileSync(resolve(directory, '.cv-artifacts.json'), 'utf8'))
  if (marker.kind !== 'run' || marker.pid !== process.pid || marker.status !== 'running' ||
    marker.projectRoot !== project || marker.directory !== directory)
    fail('测试设备须使用当前进程创建的临时运行库。', 403)
}
export function bindPrinterAdapter(service, adapter) {
  if (!['test', 'production'].includes(adapter.mode)) fail('设备适配器模式无效。')
  if (adapter.mode === 'test') assertTestRun(service)
  if (adapters.has(service)) fail('请勿重复绑定设备适配器。')
  adapters.set(service, adapter)
}

export class PrintDeviceAdapter {
  mode = 'production'
  // Only a vendor-validated profile may release a production artifact.
  authorizeFile(_deviceId, _resultId, _hash) { return false }
  devices(_organization) { return [] }
  async pause(_job) { fail('设备未配置暂停能力。') }
  async resume(_job) { fail('设备未配置恢复能力。') }
  status() { return 'unconfigured' }
  async connect() { fail('尚未配置打印设备。') }
  async submit(_job, _bytes) { fail('尚未配置打印设备，不能发送试验文件。') }
  async cancel(_remoteId) { fail('尚未配置打印设备。') }
}
const offline = new PrintDeviceAdapter()

export function deviceView(p) {
  return { status: offline.status(), jobs: p.deviceJobs || [] }
}
export function invalidateJobs(p) {
  for (const job of p.deviceJobs || []) {
    const result = p.results[job.planId]
    if (job.status === 'prepared' &&
      (!result || result.stale || result.gcode?.fileId !== job.fileId || result.key !== job.sliceKey)) {
      job.status = 'cancelled'
      job.reason = '原方案或切片结果已更新'
    }
  }
}
export function updateDevice(service, task, actor, p, { action, jobId }) {
  const jobs = p.deviceJobs ||= []
  const plan = p.config.plans.find(v => v.id === p.config.activeId)
  if (action === 'cancel') {
    const job = jobs.find(v => v.id === jobId)
    if (!job || job.status !== 'prepared') fail('未找到可取消的准备作业。')
    job.status = 'cancelled'
    job.cancelledAt = new Date(service.now()).toISOString()
    job.cancelledBy = actor.id
  } else if (action === 'prepare') {
    const result = p.results[plan.id]
    validSlice(p.source, plan, result)
    printBytes(service, task, 'gcode', result.gcode)
    if (jobs.some(j => j.status === 'prepared' && j.fileId === result.gcode.fileId))
      fail('此试验文件已有准备作业。')
    jobs.unshift({ id: randomUUID(), taskId: task.id, orderId: task.orderId, planId: plan.id, name: plan.name,
      status: 'prepared', testOnly: true, device: plan.settings.device, material: plan.settings.material,
      sliceKey: result.key, ...result.gcode, createdBy: actor.id, createdAt: new Date(service.now()).toISOString() })
  } else fail('仅支持准备或取消本地试验作业。', 422)
}
