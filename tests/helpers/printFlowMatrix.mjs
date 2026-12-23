// All cases use the same approved geometry in the same order. No mesh repairs.
import assert from 'node:assert/strict'
import { loadTsModule } from './loadTsModule.mjs'
import { inspectGcode, lineDistance } from './printFlowGcode.mjs'

const round = (n) => Math.round(n * 1000) / 1000
function previewLengths(layers) {
  const length = {}
  let supportLayers = 0
  for (const layer of layers) {
    if (layer.paths.some(([k]) => k === 'support')) supportLayers++
    for (const [kind, xy] of layer.paths) {
      assert(xy.length >= 4 && xy.length % 2 === 0)
      let d = 0
      for (let i = 2; i < xy.length; i += 2) d += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1])
      assert(d > 0)
      length[kind] = (length[kind] ?? 0) + d
    }
  }
  return {
    supportLayers,
    lengthsMm: Object.fromEntries(Object.entries(length).map(([k, v]) => [k, round(v)])),
  }
}

export function verifySlice({ check, stats, gcode, layers }, plan, holeRadius) {
  assert.deepEqual(
    check.issues.filter((i) => i.severity === 'error'),
    [],
  )
  const verification = inspectGcode(gcode, plan, holeRadius, stats)
  const preview = previewLengths(layers)
  assert.equal(layers.length, stats.layers)
  assert.equal(layers.at(-1).z, stats.height)
  const lengths = preview.lengthsMm
  const extrusions = Object.entries(lengths)
    .filter(([name]) => name !== 'travel')
    .reduce((sum, [, n]) => sum + n, 0)
  assert(Math.abs(extrusions - verification.printingMm) < 0.01, '预览与 G-code 出料路径不一致')
  assert(Math.abs(lengths.travel - verification.travelMm) < 0.01, '预览与 G-code 空移路径不一致')
  const mass =
    (verification.filamentMm * Math.PI * (1.75 / 2) ** 2 * (plan.settings.material === 'PLA' ? 1.24 : 1.27)) /
    1000
  assert(Math.abs(stats.grams - mass) < 0.005)
  assert(Math.abs(stats.cost - (mass * plan.settings.price) / 1000) < 0.005)
  return { verification, preview }
}

// Each instance of the authorized specimen is centred on its CAD Z axis.
// Transform every material segment back to CAD space, including sideways jobs.
// Supports are removable. Count those separately when they pass through the bore.
function boreCheck(layers, placed, holeRadius, model, layerHeight) {
  const zList = model.positions.filter((_, i) => i % 3 === 2)
  const bottom = Math.min(...zList),
    top = Math.max(...zList)
  const clipZ = (a, b, z) => {
    const t = (z - a[2]) / (b[2] - a[2])
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z]
  }
  let part = Infinity,
    support = Infinity
  for (const { matrix } of placed) {
    const m = matrix.clone().invert().elements
    const local = (x, y, z) => [
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
    ]
    for (const { z, paths } of layers)
      for (const [kind, points] of paths) {
        if (kind === 'travel') continue
        let start = local(points[0], points[1], z)
        for (let i = 2; i < points.length; i += 2) {
          const end = local(points[i], points[i + 1], z)
          let [a, b] = start[2] < end[2] ? [start, end] : [end, start]
          start = end
          if (a[2] > top || b[2] < bottom) continue
          if (a[2] < bottom) a = clipZ(a, b, bottom)
          if (b[2] > top) b = clipZ(a, b, top)
          const r = lineDistance(a, b, [0, 0])
          if (kind === 'support') support = Math.min(support, r)
          else part = Math.min(part, r)
        }
      }
  }
  assert(part >= holeRadius - layerHeight - 0.001, '工件出料轨迹穿过中心孔 ' + part)
  return { partMm: round(part), supportMm: Number.isFinite(support) ? round(support) : null }
}

export async function matrix(base, models, holeRadius, slice) {
  const { placement, layout, cloneInstance } = await loadTsModule('src/print/geometry.ts')
  const cases = {}
  const run = async (
    name,
    { settings = {}, rotation = [0, 0, 0], copies = 1, block = [], add = [] } = {},
  ) => {
    const plan = structuredClone(base)
    Object.assign(plan.settings, settings)
    const first = plan.instances[0]
    first.rotation = rotation
    for (let i = 1; i < copies; i++) plan.instances.push(cloneInstance(first))
    plan.instances = layout(plan, models)
    plan.block = block
    plan.add = add
    const placed = plan.instances.map((i) =>
      placement(
        models.find((m) => m.objectId === i.objectId),
        i,
      ),
    )
    const [width, depth, height] = placed[0].size
    const gaps = placed.flatMap(({ box: a }, k) =>
      placed
        .slice(k + 1)
        .map(({ box: b }) =>
          Math.hypot(...['x', 'y'].map((d) => Math.max(0, b.min[d] - a.max[d], a.min[d] - b.max[d]))),
        ),
    )
    if (copies > 1) assert(Math.min(...gaps) >= 3.99)
    const data = await slice(plan)
    const { verification, preview } = verifySlice(data, plan, holeRadius)
    const { check, stats } = data
    assert(Math.abs(check.height - height) < 0.001)
    const row = (cases[name] = {
      settings: plan.settings,
      rotation,
      copies,
      positions: plan.instances.map((i) => i.position),
      block,
      add,
      minBoxGapMm: gaps.length ? round(Math.min(...gaps)) : null,
      sizeMm: [width, depth, height].map(round),
      boxFootprintMm2: round(width * depth * copies),
      overhangFaces: Object.values(check.overhangs).reduce((sum, v) => sum + v.length, 0),
      minAxisDistance: boreCheck(data.layers, placed, holeRadius, models[0].model, plan.settings.layer),
      supportProbes: check.supports.length,
      stats,
      preview,
      verification,
    })
    console.log(name, stats.layers, stats.grams, stats.seconds, preview.supportLayers)
    return { row, check }
  }
  await run('flat')
  await run('fine', { settings: { layer: 0.1 } })
  await run('coarse', { settings: { layer: 0.4 } })
  assert(
    cases.fine.stats.layers > cases.flat.stats.layers && cases.flat.stats.layers > cases.coarse.stats.layers,
  )
  await run('side', { rotation: [90, 0, 0] })
  await run('vertical', { rotation: [0, 90, 0] })
  const rotation = [20, 0, 0]
  await run('tilted', { rotation })
  const { check } = await run('supported', { rotation, settings: { support: true } })
  assert(cases.supported.preview.supportLayers > 0 && !cases.tilted.preview.supportLayers)
  assert(cases.supported.stats.grams > cases.tilted.stats.grams)
  const [x, y, , z] = check.supports[Math.floor(check.supports.length / 2)]
  const contacts = [[x, y, z + base.settings.gap]]
  await run('blocked', { rotation, settings: { support: true }, block: contacts })
  await run('manual', { rotation, add: contacts })
  assert(cases.blocked.supportProbes < cases.supported.supportProbes)
  assert(cases.blocked.preview.lengthsMm.support !== cases.supported.preview.lengthsMm.support)
  assert(cases.manual.preview.supportLayers > 0)
  let last = cases.flat
  for (const infill of [30, 60, 100]) {
    const { row } = await run('fill' + infill, { settings: { infill } })
    assert(row.stats.grams > last.stats.grams)
    last = row
  }
  last = cases.flat
  for (const copies of [2, 4]) {
    const { row } = await run('items' + copies, { copies })
    assert(row.stats.grams > last.stats.grams && row.verification.printingMm > last.verification.printingMm)
    last = row
  }
  return cases
}
