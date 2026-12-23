// End-to-end test fixture. No external account or service is used.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { unzipSync } from 'fflate'
import { decodeDicom, combineDicomInstances } from '../../src/reconstruction/sourceImaging.mjs'
import { deliveryCenter, deliveryCheck, deliveryStl, deliveryWorldMesh } from '../../src/cad/cadDelivery.mjs'
import { loadTsModule } from './loadTsModule.mjs'
import { withCtOrder, generate, submit, checkFormal } from '../browser/reconstruction-ct-20261214.mjs'

export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const triple = (values, i) => values.slice(i * 3, i * 3 + 3)
function bounds(values) {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity]
  values.forEach((v, i) => {
    low[i % 3] = Math.min(low[i % 3], v)
    high[i % 3] = Math.max(high[i % 3], v)
  })
  return { low, high, span: high.map((a, i) => a - low[i]) }
}
function close(a, b) {
  assert.ok(Math.abs(a - b) < 1e-4, a + ' ≠ ' + b)
}

function inspect(bytes) {
  // Identity check only. Geometry, dimensions and pixel values all come from the actual archive.
  const sha256 = digest(bytes)
  assert.equal(
    sha256,
    '2b08fb6fac98a2f63871560b259eed876bad4c60408d7f7ebbe9a791c745457d',
    '请使用指定的中心孔拉伸试件合成 CT 原始 ZIP',
  )
  const slices = Object.values(unzipSync(bytes, { filter: (f) => /\.dcm$/i.test(f.name) })).map((d) =>
    decodeDicom(d),
  )
  const v = combineDicomInstances(slices)
  const { x, y, z, values, spacing, orientation, position } = v
  assert.equal(new Set(slices.map((d) => d.seriesId)).size, 1)
  assert.deepEqual(orientation, [1, 0, 0, 0, 1, 0])
  const levels = [...new Set(values)].sort((a, b) => a - b)
  assert.equal(levels.length, 2)
  const counts = Array(z).fill(0),
    foreground = []
  values.forEach((a, i) => {
    if (a === levels[0]) return
    const k = Math.floor(i / (x * y))
    counts[k]++
    foreground.push(i % x, Math.floor(i / x) % y, k)
  })
  const occupied = bounds(foreground)
  const size = occupied.span.map((s, d) => (s + 1) * spacing[d])
  const center = position.map((v, d) => v + ((occupied.high[d] + occupied.low[d]) / 2) * spacing[d])
  const source = {
    sha256,
    size: bytes.length,
    dicomCount: slices.length,
    dimensions: [x, y, z],
    spacing,
    orientation,
    position,
    levelsHU: levels,
    counts,
    solidVoxels: foreground.length / 3,
    sizeMm: size,
    center,
    projectName: '中心孔拉伸试件',
    expectedLabel: '基础重建模型',
  }
  assert.equal(slices.length, 15)
  assert.deepEqual(levels, [-1000, 1200])
  assert.deepEqual([x, y, z], [88, 44, 15])
  spacing.forEach((s, i) => close(s, [1.5, 1.6, 1.6][i]))
  assert.deepEqual(
    counts.flatMap((n, i) => (n ? [i + 1] : [])),
    [6, 7, 8, 9, 10],
  )
  assert.equal(source.solidVoxels, 5080)
  return { source, reference: v }
}

async function verifyPlanes(x, v) {
  const { x: w, y: h, z: d, values } = v
  const counts = []
  const planes = Array.from({ length: d }, (_, k) => [0, k])
  planes.push([1, Math.floor(h / 2)], [2, Math.floor(w / 2)])
  for (const [axis, index] of planes) {
    const data = await x.call(
      'engineer',
      'imaging-plane?' + new URLSearchParams({ orderId: x.orderId, ...x.input, axis, index }),
    )
    const plane = new Float32Array(data.buffer, data.byteOffset, data.length / 4)
    const nx = axis === 2 ? h : w,
      ny = axis === 0 ? h : d
    assert.equal(plane.length, nx * ny)
    for (let i = 0; i < ny; i++)
      for (let j = 0; j < nx; j++) {
        const at =
          axis === 0
            ? index * w * h + i * w + j
            : axis === 1
              ? i * w * h + index * w + j
              : i * w * h + j * w + index
        assert.equal(plane[i * nx + j], values[at])
      }
    counts.push({ axis, index, width: nx, height: ny, sha256: digest(data) })
  }
  return counts
}

// Check all projected faces, including cases that touch or cross the hole axis.
function radiusOfTriangle([a, b, c], center) {
  const p = [a, b, c].map(([x, y]) => [x - center[0], y - center[1]])
  const cross = p.map(([x, y], i) => x * p[(i + 1) % 3][1] - y * p[(i + 1) % 3][0])
  if (cross.every((v) => v > 0) || cross.every((v) => v < 0)) return 0
  return Math.min(
    ...p.map(([x, y], i) => {
      const u = p[(i + 1) % 3][0] - x,
        v = p[(i + 1) % 3][1] - y
      const t = Math.max(0, Math.min(1, -(x * u + y * v) / (u * u + v * v || 1)))
      return Math.hypot(x + t * u, y + t * v)
    }),
  )
}
export function checkShape(model, source) {
  const { positions, indices } = model,
    { span } = bounds(positions)
  span.forEach((s, i) => close(s, source.sizeMm[i]))
  const edges = new Map(),
    vertices = new Set(),
    adjacency = new Map()
  let radius = Infinity
  for (let i = 0; i < indices.length; i += 3) {
    const tri = indices.slice(i, i + 3).map((j) => triple(positions, j))
    radius = Math.min(radius, radiusOfTriangle(tri, source.center))
    const ids = tri.map((t) => t.join(','))
    ids.forEach((id, j) => {
      vertices.add(id)
      if (!adjacency.has(id)) adjacency.set(id, new Set())
      adjacency.get(id).add(ids[(j + 1) % 3])
      adjacency.get(id).add(ids[(j + 2) % 3])
      const k = [id, ids[(j + 1) % 3]].sort().join('/')
      edges.set(k, (edges.get(k) || 0) + 1)
    })
  }
  assert([...edges.values()].every((v) => v === 2))
  const connected = new Set([vertices.values().next().value])
  for (const v of connected) for (const next of adjacency.get(v)) connected.add(next)
  assert.equal(connected.size, vertices.size, '出现分离实体或残留背景')
  const chi = vertices.size - edges.size + indices.length / 3
  assert.equal(chi, 0, '闭合的单贯穿孔表面应为 genus 1')
  assert(radius > 0)
  return {
    span,
    components: 1,
    vertices: vertices.size,
    triangles: indices.length / 3,
    euler: chi,
    clearRadiusMm: radius,
  }
}

export async function mirror(x, approved, model) {
  assert.equal(x.tasks()[1].status, '未开始')
  await x.start(1)
  assert.equal(x.tasks()[1].status, '进行中')
  const task = x.tasks()[1]
  const geometry = await loadTsModule('src/cad/medicalGeometry.ts')
  const center = deliveryCenter(model)
  const source = geometry.weldMesh({
    positions: model.positions.map((n, i) => n - center[i % 3]),
    indices: model.indices,
  })
  const design = geometry.executeMedicalGeometry({
    tool: 'mirror-reference',
    values: { plane: '1,0,0', offset: 0 },
    source,
    faces: [],
    regionPoints: [],
  })
  const o = {
    id: randomUUID(),
    kind: 'generated',
    name: '中心孔拉伸试件',
    mesh: design.mesh,
    medical: design.medical,
    position: [0, 0, 0],
    visible: true,
    locked: false,
    opacity: 1,
    color: '#dfd1b7',
    material: '工程测试塑料',
    fillet: 0,
    holes: [],
  }
  const check = deliveryCheck(o)
  assert(check.eligible, check.reason)
  const { initialCadProject } = await loadTsModule('src/cad/cadProject.ts')
  const cadProject = initialCadProject(task.id, approved.id, approved.version)
  cadProject.objects[0].name = approved.name
  cadProject.objects[0].visible = false
  cadProject.objects.push(o)
  cadProject.selectedId = o.id
  cadProject.savedAt = new Date().toISOString()
  await x.call('cad', 'cad-submit', {
    id: task.id,
    version: task.version,
    artifact: { id: randomUUID(), version: 'server', cadProject, objectIds: [o.id] },
  })
  const result = x.results().at(-1)
  assert.equal(result.fileHash, digest(deliveryStl([deliveryWorldMesh(o, center)])))
  assert.equal(result.cad.reference.fileHash, approved.fileHash)
  const ref = new URLSearchParams({ resultId: result.id, version: result.version })
  const doctor = await x.call('doctor', 'result-preview?' + ref)
  assert.equal(doctor.cad.reference.fileHash, approved.fileHash)
  assert.equal(digest(await x.call('doctor', 'result-file?' + ref)), result.fileHash)
  await x.call('fea', 'task-input-preview?taskId=' + x.fea.id, undefined, x.assign ? 403 : 409)
  await x.review(result, 'approved', '已检查真实镜像实体、贯穿孔、几何尺寸和工程单位。')
  assert.equal(x.tasks()[2].status, '未开始')
  await x.schedule?.(2)
  await x.start(2)
  assert.equal(x.tasks()[2].status, '进行中')
  const input = await x.call('fea', 'task-input-preview?taskId=' + x.fea.id)
  assert.equal(input.source.fileHash, result.fileHash)
  const object = input.models.find((m) => m.objectId === o.id)
  assert.equal(object.fileHash, result.cad.objects[0].fileHash)
  return { object, metrics: check.metrics }
}

function feaQuality(p, axis, source) {
  const { nodes, elements } = p.mesh,
    { stress, displacement } = p.solution
  let radius = Infinity
  const hole = [],
    fixed = [],
    shoulder = [],
    all = []
  const { low, high, span } = bounds(nodes)
  span.forEach((value, d) => close(value, source.sizeMm[d]))
  function patch(faces, target) {
    const faceIds = new Set(faces),
      points = new Set()
    for (const [i, original] of p.mesh.faceMap.entries()) {
      if (!faceIds.has(original)) continue
      for (const id of triple(p.mesh.surface, i)) {
        close(nodes[id * 3 + axis], target)
        points.add(id)
      }
    }
    assert(points.size > 0)
    return [...points].map((id) => triple(displacement, id))
  }
  const fixedNodes = patch(p.config.supports[0].faces, low[axis])
  const loadedNodes = patch(p.config.loads[0].faces, high[axis])
  assert(fixedNodes.every((d) => d.every((v) => v === 0)))
  assert(loadedNodes.every((d) => d[axis] > 0))
  const meanU = (value) => {
    const a = nodes.flatMap((n, i) => (i % 3 === axis && Math.abs(n - value) < 1e-4 ? [displacement[i]] : []))
    return a.reduce((u, v) => u + v, 0) / a.length
  }
  for (let i = 0; i < stress.length; i++) {
    const vs = elements.slice(i * 4, i * 4 + 4).map((j) => triple(nodes, j))
    const r = Math.min(
      ...vs.map((_, k) =>
        radiusOfTriangle(
          vs.filter((__, j) => k !== j),
          source.center,
        ),
      ),
    )
    radius = Math.min(radius, r)
    const x = vs.reduce((s, v) => s + v[axis], 0) / 4
    const data = { x, stress: stress[i], r }
    if (x - low[axis] < p.config.size * 2) fixed.push(data)
    if (Math.abs(x - source.center[axis]) > source.sizeMm[axis] / 4) shoulder.push(data)
    all.push(data)
  }
  hole.push(...all.filter((t) => t.r < radius + p.config.size))
  const peak = (a) => a.reduce((u, v) => (v.stress > u.stress ? v : u))
  assert(radius > 0 && meanU(high[axis]) > 0)
  close(meanU(low[axis]), 0)
  return {
    span,
    fixedNodes: fixedNodes.length,
    loadedNodes: loadedNodes.length,
    nodes: nodes.length / 3,
    tets: elements.length / 4,
    volume: p.mesh.volume,
    clearRadiusMm: radius,
    maxStressMPa: peak(all),
    holePeakMPa: peak(hole),
    fixedPeakMPa: peak(fixed),
    outerQuarterPeakMPa: peak(shoulder),
    maxDisplacementMm: p.solution.maxDisplacement,
    loadedMeanAxialMm: meanU(high[axis]),
    fixedMeanAxialMm: meanU(low[axis]),
    residual: p.solution.residual,
  }
}

export async function solve(x, object) {
  const taskId = x.fea.id
  const read = () => x.call('fea', 'fea-project?taskId=' + taskId)
  let p = await read()
  const compute = async (action) => {
    const { job } = await x.call('fea', 'fea-run', { taskId, revision: p.revision, action })
    const until = Date.now() + 150000
    let result
    do {
      await delay(130)
      result = (await x.call('fea', 'fea-status?taskId=' + taskId)).job
      assert.equal(result.id, job.id)
    } while (['preparing', 'running'].includes(result.status) && Date.now() < until)
    assert.equal(result.status, 'completed', result.error || action)
    p = await read()
  }
  await compute('check')
  assert(p.check.valid)
  const { positions, indices } = object.model,
    { low, high, span } = bounds(positions)
  const axis = span.indexOf(Math.max(...span))
  const endFaces = (value) =>
    Array.from({ length: indices.length / 3 }, (_, i) => i).filter((i) =>
      indices.slice(3 * i, 3 * i + 3).every((j) => Math.abs(positions[3 * j + axis] - value) < 1e-5),
    )
  const config = {
    analysisType: 'linear-static',
    objectId: object.objectId,
    name: '试件轴向拉伸',
    purpose: '非临床合成 CT 工程验证',
    notes: '仅验证中心孔试件计算与流转，材料及载荷均为工程测试配置，未验证网格收敛。',
    size: 3,
    material: { name: '塑料', E: 1000, nu: 0.3 },
    solver: 'direct',
    supports: [{ id: 'fix', name: '端部固定', faces: endFaces(low[axis]) }],
    loads: [
      {
        id: 'load',
        name: '轴向拉伸',
        faces: endFaces(high[axis]),
        type: 'force',
        value: 100,
        direction: [0, 1, 2].map((i) => Number(i === axis)),
      },
    ],
  }
  assert(config.supports[0].faces.length && config.loads[0].faces.length)
  p = await x.call('fea', 'fea-save', { taskId, revision: p.revision, config })
  await compute('mesh')
  await compute('solve')
  const numbers = feaQuality(p, axis, x.source)
  assert(!p.stale && numbers.residual < 1e-6)
  await compute('report')
  await x.call('fea', 'fea-submit', {
    id: taskId,
    version: x.tasks()[2].version,
    revision: p.revision,
    artifact: { id: randomUUID(), version: 'server' },
  })
  const result = x.results().at(-1)
  assert.equal(result.fileHash, p.report.fileHash)
  assert.equal(result.fea.source.fileHash, object.fileHash)
  const query = new URLSearchParams({ taskId, resultId: result.id, version: result.version })
  const doctorProject = await x.call('doctor', 'fea-project?' + query)
  assert.deepEqual(doctorProject.solution, p.solution)
  assert.equal(digest(await x.call('doctor', 'fea-file?kind=report&' + query)), result.fileHash)
  await x.call('other', 'task-input-preview?taskId=' + x.tasks()[3].id, undefined, x.assign ? 403 : 409)
  await x.review(result, 'approved', '已核对合成试件测试工况、中心孔结构及计算结果。')
  assert.equal(x.tasks()[3].status, '未开始')
  await x.schedule?.(3)
  await x.start(3)
  assert.equal(x.tasks()[3].status, '进行中')
  const print = await x.call('other', 'task-input-preview?taskId=' + x.tasks()[3].id)
  assert.equal(print.fea.id, result.id)
  assert.equal(print.fea.data.fileHash, result.fea.data.fileHash)
  assert.equal(print.models[0].fileHash, object.fileHash)
  assert.deepEqual(print.models[0].model, object.model)
  const pdf = await x.call('other', 'fea-file?kind=report&' + query)
  assert.equal(digest(pdf), result.fileHash)
  return {
    pdf,
    metrics: {
      ...numbers,
      material: config.material,
      meshMm: config.size,
      fixedFaces: config.supports[0].faces.length,
      loadedFaces: config.loads[0].faces.length,
      forceN: config.loads[0].value,
      direction: config.loads[0].direction,
      dataHash: result.fea.data.fileHash,
      reportHash: result.fileHash,
    },
  }
}

export const versions = (x) =>
  x.results().map((a) => ({
    taskId: a.taskId,
    id: a.id,
    version: a.version,
    stage: a.stage,
    locked: a.locked,
    status: a.reviewStatus,
    fileHash: a.fileHash,
    submittedAt: a.submittedAt,
    reviewedAt: a.reviewedAt,
  }))
export function withPrintOrder(callback, { capture, testDesigner = false, installPrinter } = {}) {
  return withCtOrder(
    async (x, v) => {
      const summary = {
        source: x.source,
        orderId: x.orderId,
        businessNo: x.businessNo,
        taskIds: x.tasks().map((t) => t.id),
        assetId: x.input.assetId,
        seriesId: x.input.seriesId,
        planes: await verifyPlanes(x, v),
      }
      assert.deepEqual([x.series.x, x.series.y, x.series.z], x.source.dimensions)
      x.series.spacing.forEach((s, i) => close(s, x.source.spacing[i]))
      const m = await generate(x)
      for (let i = 0; i < 3; i++) {
        close(m.reconstruction.affine[i][3], v.position[i])
        close(m.reconstruction.affine[i][i], v.spacing[i])
      }
      await capture?.(x, 'reconstruction')
      const result = await submit(x, m)
      const seen = await checkFormal(x.call, 'doctor', result)
      await x.call(
        'cad',
        'result-preview?' + new URLSearchParams({ resultId: result.id, version: result.version }),
        undefined,
        403,
      )
      await x.review(result, 'approved', '已确认单一试件，贯穿孔完整。')
      const approved = x.results().at(-1)
      const model = await checkFormal(x.call, 'cad', approved)
      assert.deepEqual(seen, model)
      summary.reconstruction = {
        ...checkShape(model, x.source),
        threshold: m.reconstruction.threshold,
        units: m.reconstruction.units,
        algorithm: m.reconstruction.algorithm,
        samplingStep: m.reconstruction.samplingStep,
        frame: m.reconstruction.coordinateSystem,
        fileBytes: approved.size,
      }
      const { object, metrics } = await mirror(x, approved, model)
      summary.cad = { ...checkShape(object.model, x.source), operation: 'mirror-reference', metrics }
      await capture?.(x, 'cad')
      const fea = await solve(x, object)
      summary.fea = fea.metrics
      summary.reviewChecks = {
        reconstruction: '医生下载 STL 并核对哈希，获批前 CAD 读取被拒绝，获批后读取模型与医生一致',
        cad: '医生读取上游引用并下载正式实体，获批前有限元接收被拒绝，获批后引用与实体哈希一致',
        fea: '医生读取报告并逐值核对计算结果，获批前打印接收被拒绝，获批后收到原始 CAD 和计算附件',
      }
      summary.versions = versions(x)
      assert.equal(summary.versions.length, 3)
      assert(summary.versions.every((a) => a.locked && a.status === '审核通过'))
      assert.equal(x.tasks()[3].status, '进行中')
      await capture?.(x, 'fea')
      return callback({ ...x, summary, object, feaPdf: fea.pdf })
    },
    { inspect, includePrint: true, reviewPrint: true, separateCad: true, testDesigner, installPrinter },
  )
}
