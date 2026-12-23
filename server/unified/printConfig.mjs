import { fail } from './feaArchive.mjs'

export const beds = { 'FDM-220': [220, 220, 250], 'FDM-300': [300, 300, 300] }
const invalid = message => fail(message, 422)
const between = (v, min, max) => Number.isFinite(v) && v >= min && v <= max
function vector(v) {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(x => between(x, -1e5, 1e5)))
    invalid('打印空间坐标或角度无效。')
  return [...v]
}
function name(v) {
  if (typeof v !== 'string' || !v.trim() || v.length > 120 || /[\u0000-\u001f]/.test(v))
    invalid('请填写不超过 120 字的名称。')
  return v.trim()
}
function id(v, seen) {
  if (typeof v !== 'string' || !/^[a-zA-Z0-9_.-]{1,120}$/.test(v) || v in Object.prototype || seen.has(v))
    invalid('打印方案或实例标识无效、重复。')
  seen.add(v)
  return v
}
function points(rows) {
  if (!Array.isArray(rows) || rows.length > 1000) invalid('手动支撑点设置无效。')
  return rows.map(vector)
}
function settingsFor(value) {
  const { device, bed, material, layer, infill, nozzle, speed, price, support, angle, spacing, gap } = value || {}
  if (typeof device !== 'string' || !Object.hasOwn(beds, device) ||
      JSON.stringify(bed) !== JSON.stringify(beds[device]) || !['PLA', 'PETG'].includes(material) ||
      ![0.1, 0.2, 0.3, 0.4].includes(layer) || ![0.4, 0.6, 0.8].includes(nozzle) ||
      !between(infill, 0, 100) || !between(speed, 10, 120) || !between(price, 0, 10000) ||
      typeof support !== 'boolean' || !Number.isInteger(angle) || !between(angle, 20, 80) || !between(spacing, 2, 12) || !between(gap, 0, 1))
    invalid('请核对打印设备、材料、工艺及支撑参数范围。')
  if (layer >= nozzle) invalid('层厚必须小于喷嘴直径。')
  return { device, bed: [...bed], material, layer, infill, nozzle, speed, price, support, angle, spacing, gap }
}
export function configFor(config, source) {
  if (!config || !Array.isArray(config.plans) || !between(config.plans.length, 1, 16))
    invalid('请保留 1 至 16 个打印方案。')
  const planIds = new Set()
  const plans = config.plans.map(p => {
    if (!p || !Array.isArray(p.instances) || p.instances.length > 60 || typeof p.notes !== 'string' || p.notes.length > 2000)
      invalid('请检查打印对象数量及工程说明。')
    const ids = new Set()
    const instances = p.instances.map(i => {
      if (!i || !source.objects.some(o => o.objectId === i.objectId) ||
        typeof i.visible !== 'boolean' || typeof i.locked !== 'boolean') invalid('请选择当前订单已获批的 CAD 打印对象。')
      return { id: id(i.id, ids), objectId: i.objectId, name: name(i.name),
        position: vector(i.position), rotation: vector(i.rotation), visible: i.visible, locked: i.locked }
    })
    return { id: id(p.id, planIds), name: name(p.name), instances, settings: settingsFor(p.settings),
      add: points(p.add), block: points(p.block), notes: p.notes }
  })
  if (!planIds.has(config.activeId)) invalid('请选择当前打印方案。')
  return { activeId: config.activeId, plans }
}

// The first layout is deterministic (including IDs) even before its first save.
// Never deform or scale a model to force a fit; inspection reports any overflow.
export function defaultConfig(models) {
  const settings = settingsFor({ device: 'FDM-220', bed: beds['FDM-220'], material: 'PLA',
    layer: 0.2, infill: 15, nozzle: 0.6, speed: 50, price: 100, support: false, angle: 45, spacing: 4, gap: 0.2 })
  const rows = []
  let row
  models.forEach(({ objectId, name, model }, index) => {
    const min = [Infinity, Infinity], max = [-Infinity, -Infinity]
    for (let i = 0; i < model.positions.length; i += 3) for (let d = 0; d < 2; d++) {
      min[d] = Math.min(min[d], model.positions[i+d])
      max[d] = Math.max(max[d], model.positions[i+d])
    }
    const w = max[0] - min[0], h = max[1] - min[1]
    if (!row || row.width + 5 + w > settings.bed[0]) {
      row = { width: 0, height: 0, instances: [] }
      rows.push(row)
    }
    const x = row.width + (row.instances.length ? 5 : 0)
    row.instances.push({ id: 'instance-' + (index + 1), objectId, name: name.slice(0, 120),
      position: [x + w / 2, 0, 0], rotation: [0, 0, 0], visible: true, locked: false })
    row.width = x + w
    row.height = Math.max(row.height, h)
  })
  let y = (settings.bed[1] - rows.reduce((sum, r) => sum + r.height + 5, -5)) / 2
  for (const r of rows) {
    for (const i of r.instances) {
      i.position[0] += (settings.bed[0] - r.width) / 2
      i.position[1] = y + r.height / 2
    }
    y += r.height + 5
  }
  const activeId = 'plan-1'
  return { activeId, plans: [{ id: activeId, name: '打印方案 1', instances: rows.flatMap(r => r.instances),
    settings, add: [], block: [], notes: '' }] }
}
