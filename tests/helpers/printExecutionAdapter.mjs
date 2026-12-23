// Only imported by tests. No timers, physical printer or application endpoint.
// Each transition is either an explicit test receipt or a reply to a command.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { bindPrinterAdapter, PrintDeviceAdapter } from '../../server/unified/printDevice.mjs'
import { printerReceipt } from '../../server/unified/printExecution.mjs'

class TestPrinter extends PrintDeviceAdapter {
  mode = 'test'
  commands = []
  acknowledge = true
  interrupt = false
  machine = {
    id: 'qa-fdm-220',
    name: 'FDM-220 · 测试设备',
    process: 'FDM',
    bed: [220, 220, 250],
    nozzle: 0.6,
    preset: 'FDM-220',
    materials: ['PLA', 'PETG'],
    capabilities: ['pause', 'resume', 'cancel'],
    connection: 'connected',
    state: 'idle',
  }
  constructor(service) {
    super()
    this.service = service
  }
  devices() {
    return [
      { ...this.machine },
      { ...this.machine, name: '离线测试设备', id: 'qa-offline', connection: 'disconnected', state: 'unknown' },
      { ...this.machine, name: 'FDM-300 · 测试设备', id: 'qa-mismatch', preset: 'FDM-300', bed: [300, 300, 300] },
    ]
  }
  receipt(packet, status) {
    this.commands.push({ ...packet, status })
    if (this.interrupt) throw new Error('QA transport interrupted')
    if (this.acknowledge) {
      const job = this.service.state.printExecutions.find((j) => j.id === packet.jobId)
      return { ...packet, status, sequence: (job.sequence || 0) + 1 }
    }
  }
  async submit(packet, bytes) {
    assert.equal(createHash('sha256').update(bytes).digest('hex'), packet.fileHash)
    return this.receipt(packet, 'printing')
  }
  async pause(packet) {
    return this.receipt(packet, 'paused')
  }
  async resume(packet) {
    return this.receipt(packet, 'printing')
  }
  async cancel(packet) {
    return this.receipt(packet, 'cancelled')
  }
  emit(jobId, fields) {
    this.service.reload()
    const job = this.service.state.printExecutions.find((j) => j.id === jobId)
    assert(job)
    const accepted = printerReceipt(this.service, this, {
      jobId,
      fileHash: job.fileHash,
      deviceId: job.deviceId,
      sequence: (job.sequence || 0) + 1,
      ...fields,
    })
    if (accepted) this.machine.connection = fields.status === 'unknown' ? 'disconnected' : 'connected'
    return accepted
  }
}
export function installTestPrinter(service) {
  const adapter = new TestPrinter(service)
  bindPrinterAdapter(service, adapter)
  return adapter
}
