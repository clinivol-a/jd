import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compute } from '../server/print/compute.mjs'

// Pass the approved synthetic CT → CAD test export explicitly. Never read a live order or substitute a box.
const file = process.env.CV_PRINT_TEST_MODEL
const model = file ? JSON.parse(readFileSync(file, 'utf8')) : process.env.CLINIVOL_QA_CT_ZIP
  ? await (await import('./helpers/printFlow.mjs')).withPrintOrder(({ object }) => object)
  : null
const sample = (title, fn) => test(title, { skip: !model && 'Requires CLINIVOL_QA_CT_ZIP or CV_PRINT_TEST_MODEL' }, async () => {
  const m = structuredClone(model)
  assert.equal(m.model.indices.length, 6144 * 3, '请选用中心孔试件的正式 CAD 测试导出')
  const inst = { id: 'item', name: m.name, objectId: m.objectId, rotation: [0, 0, 0],
    position: [110, 110, 0], visible: true, locked: false }
  const settings = { device: 'FDM-220', bed: [220, 220, 250], material: 'PLA', layer: .2,
    infill: 15, nozzle: .6, speed: 45, price: 115, support: false, angle: 45, spacing: 3.5, gap: .2 }
  const plan = { name: '方案 1', id: 'plan', instances: [inst], add: [], block: [], settings, notes: '' }
  const run = (action, extra = {}, signal) => compute({ action, models: [m], plan, ...extra }, signal)
  await fn({ m, plan, inst, settings, run })
})

sample('封闭通孔通过，开放边和非流形面可定位，破损模型拒绝切片', async ({ m, run }) => {
  const { check } = await run('check')
  assert.equal(check.height, 8)
  assert.ok(!check.issues.some(i => i.severity === 'error'))
  const ids = m.model.indices
  m.model.indices = ids.slice(3)
  const open = (await run('check')).check.issues[0]
  assert.match(open.message, /开放边/)
  assert.ok(open.point.length === 3 && open.faces.length)
  await assert.rejects(run('slice'), /开放边/)
  m.model.indices = ids.concat(ids.slice(0, 3))
  const nonManifold = (await run('check')).check.issues[0]
  assert.match(nonManifold.message, /非流形/)
  assert.ok(nonManifold.faces.length)
})

sample('越界、悬空、交叠和小于喷嘴直径的间距均阻止输出', async ({ plan, inst, run }) => {
  inst.position = [35, 110, 0]
  await assert.rejects(run('slice'), /成型空间/)
  inst.position = [70, 110, 2]
  await assert.rejects(run('slice'), /贴底/)
  inst.position[2] = 0
  const second = { ...inst, id: 'copy', position: [135, 110, 0] }
  plan.instances.push(second)
  await assert.rejects(run('slice'), /干涉/)
  second.position[0] = 166.1
  await assert.rejects(run('slice'), /间距/)
})

function checkPaths(layers, instances) {
  for (const { paths } of layers) {
    const roles = new Set(paths.map(([kind]) => kind))
    assert.ok(roles.has('outer') && roles.has('inner') && roles.has('travel'))
    const widths = instances.map(() => [Infinity, -Infinity])
    for (const [kind, xy] of paths) {
      if (kind === 'travel') continue
      for (let j = 0; j < xy.length - 2; j += 2) {
        const [x, y, u, v] = xy.slice(j, j + 4)
        const dx = u - x, dy = v - y
        instances.forEach(({ position: [cx, cy] }, i) => {
          // Closest point of each extrusion segment, including interior crossings.
          const dot = (cx - x) * dx + (cy - y) * dy
          const t = Math.max(0, Math.min(1, dot / (dx * dx + dy * dy)))
          assert.ok(Math.hypot(x + t * dx - cx, y + t * dy - cy) >= 4.5, '挤出路径穿过中心孔')
          if (Math.abs(y - cy) < 16) {
            widths[i][0] = Math.min(widths[i][0], x - cx)
            widths[i][1] = Math.max(widths[i][1], x - cx)
          }
        })
      }
    }
    assert.ok(widths.every(([lo, hi]) => lo < -46 && hi > 46 && lo >= -48 && hi <= 48))
  }
}

sample('复制及偏移实例按平台原位切片，两件每层均保留中心孔，回读耗材、时间和成本', async ({ run, plan, inst, settings }) => {
  inst.position = [78, 65, 0]
  plan.instances.push({ ...inst, id: 'copy', position: [148, 142, 0] })
  const { stats, layers, gcode } = await run('slice')
  assert.equal(layers.length, 40)
  assert.equal(stats.height, 8)
  assert.equal(gcode.toString().match(/^;LAYER_CHANGE/gm).length, layers.length)
  assert.ok(stats.seconds > 0 && stats.filament > 0 && stats.grams > 0)
  assert.ok(Math.abs(stats.cost - stats.grams * settings.price / 1000) < .001)
  assert.ok(layers.some(l => l.paths.some(([k]) => k === 'fill')))
  checkPaths(layers, plan.instances)
})

sample('支撑强制区与禁止区改变实际切片，平放无需支撑不虚构路径', async ({ run, plan, inst, settings }) => {
  const supports = result => result.layers.some(l => l.paths.some(([k]) => k === 'support'))
  settings.support = true
  assert.ok(!supports(await run('slice')))
  inst.rotation[0] = 20
  const auto = await run('slice')
  assert.ok(supports(auto) && auto.check.overhangs[inst.id].length > 0)
  const probes = auto.check.supports
  const [x, y, , z] = probes[Math.floor(probes.length / 2)]
  const point = [x, y, z + settings.gap]
  plan.block = [point]
  const blocked = await run('slice')
  assert.notEqual(blocked.stats.filament, auto.stats.filament)
  plan.block = []
  plan.add = [point]
  settings.support = false
  const manual = await run('slice')
  assert.ok(supports(manual) && manual.stats.filament < auto.stats.filament)
})

sample('切片可取消，重新执行并生成真实 PDF', async ({ run, plan }) => {
  const cancel = new AbortController()
  const job = run('slice', {}, cancel.signal)
  setTimeout(() => cancel.abort(), 60)
  await assert.rejects(job, /取消|abort/i)
  const { layers, stats, check } = await run('slice')
  const meta = { orderNo: 'QA-CT', taskName: '中心孔试件', engineer: '测试工程师',
    cadVersion: 'V01', feaVersion: 'V02', generatedAt: new Date().toISOString() }
  plan.notes = '切片测试。'
  const { pdf, pages } = await run('report', { layers, stats, check, meta })
  assert.ok(pdf.subarray(0, 5).equals(Buffer.from('%PDF-')))
  assert.equal(pages, 2)
  assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g).length, pages)
})
