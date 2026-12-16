// Run only on authorized isolated QA data, in the same environment as reconstruction-ct-20261214.mjs.
// Add --sensitivity for extra refinements and a failed-over-budget/retry check on the same object.
import { Vector3 } from 'three'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { withCtOrder, generate, submit, checkFormal, checkCadFea } from './reconstruction-ct-20261214.mjs'

// Select one edge-connected, nearly flat patch of the actual reconstructed
// object before CAD creation. Never heal or replace a submitted STL.
function pickPatch({ positions, indices }) {
  const edges = new Map(),
    normals = [],
    adjacency = []
  const v = (i) => new Vector3().fromArray(positions, i * 3)
  const edgeKeys = (a, b, c) =>
    [
      [a, b],
      [b, c],
      [c, a],
    ].map(([u, w]) => Math.min(u, w) + ':' + Math.max(u, w))
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3)
    const id = i / 3
    adjacency.push([])
    normals.push(
      v(b)
        .sub(v(a))
        .cross(v(c).sub(v(a)))
        .normalize(),
    )
    for (const key of edgeKeys(a, b, c)) {
      if (edges.has(key)) {
        const j = edges.get(key)
        adjacency[id].push(j)
        adjacency[j].push(id)
      } else edges.set(key, id)
    }
  }
  let best = []
  for (let start = 0; start < normals.length; start += 13) {
    const faces = new Set([start])
    for (const i of faces) {
      for (const j of adjacency[i]) if (normals[start].dot(normals[j]) > 0.85) faces.add(j)
      if (faces.size >= 100) break
    }
    // Reject candidate regions whose rim pinches at a single vertex.
    const counts = new Map(),
      degree = new Map()
    for (const f of faces) {
      for (const key of edgeKeys(...indices.slice(f * 3, f * 3 + 3))) {
        counts.set(key, (counts.get(key) || 0) + 1)
      }
    }
    for (const [k, n] of counts) {
      if (n === 1) for (const vertex of k.split(':')) degree.set(vertex, (degree.get(vertex) || 0) + 1)
    }
    if ([...degree.values()].some((n) => n !== 2)) continue
    if (faces.size > best.length) best = [...faces]
    if (best.length >= 100) break
  }
  assert(best.length > 10)
  return best
}

export async function prepareFea(x) {
  const source = await generate(x, 350)
  const recon = await submit(x, source)
  await x.review(recon, 'approved')
  const approved = x.results().at(-1)
  const model = await checkFormal(x.call, 'cad', approved)
  const cad = await checkCadFea(x, approved, model, pickPatch)
  const input = await x.call('fea', 'task-input-preview?taskId=' + x.fea.id)
  assert.equal(input.source.fileHash, cad.fileHash)
  assert.equal(x.tasks()[2].status, '进行中')
  return input
}

export function caseFor(object) {
  const { positions, indices } = object.model
  const axis = [0, 1, 2].map((i) => positions.filter((_, k) => k % 3 === i)).map((a) => Math.max(...a) - Math.min(...a))
  const dir = axis.indexOf(Math.max(...axis))
  const faces = Array.from({ length: indices.length / 3 }, (_, i) => i)
  const x = (vertex) => positions[3 * indices[vertex] + dir]
  const center = (i) => (x(3 * i) + x(3 * i + 1) + x(3 * i + 2)) / 3
  faces.sort((a, b) => center(a) - center(b))
  const pad = Math.max(1, Math.floor(faces.length * 0.1))
  return {
    analysisType: 'linear-static',
    objectId: object.objectId,
    name: '壳体轴向加载',
    purpose: '核验几何、载荷及求解链路',
    notes: '仅用于工程联调。使用测试弹性参数，不代表实际材料性能。',
    size: Math.max(...axis) / 8,
    material: { name: '测试弹性材料', E: 1000, nu: 0.25 },
    solver: 'direct',
    supports: [{ id: 'fix', name: '端部固定', faces: faces.slice(0, pad) }],
    loads: [
      {
        id: 'load',
        name: '端部总力',
        faces: faces.slice(-pad),
        type: 'force',
        value: 1,
        direction: [0, 1, 2].map((i) => Number(i === dir)),
      },
    ],
  }
}

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const ref = (artifact) => ({ resultId: artifact.id, version: artifact.version })

async function verify(x) {
  const input = await prepareFea(x)
  const taskId = x.fea.id
  const api = (action, body, status) => x.call('fea', action, body, status)
  const read = () => api('fea-project?taskId=' + taskId)
  const keep = (name, bytes) => {
    writeFileSync(join(x.run.directory, name), bytes)
    x.run.keep(name)
  }
  const jobs = [],
    solves = [],
    invalidations = []
  let p = await read()
  assert.equal(p.source.fileHash, input.source.fileHash)
  assert.equal(p.config.analysisType, 'linear-static')
  assert.equal(p.objects[0].fileHash, input.models[0].fileHash)
  async function save(config, field) {
    p = await api('fea-save', { taskId, revision: p.revision, config })
    if (field) {
      assert(p.stale && !p.report && !p.solution, '旧结果仍有效 ' + field)
      await api('fea-run', { taskId, revision: p.revision, action: 'report' }, 409)
      invalidations.push({ field, revision: p.revision })
    }
  }
  async function compute(action, expectBudgetFailure = false) {
    const initial = await api('fea-run', { taskId, revision: p.revision, action })
    const until = Date.now() + 150000
    let job
    do {
      await delay(100)
      job = (await api('fea-status?taskId=' + taskId)).job
      assert.equal(job.id, initial.job.id)
    } while (['preparing', 'running'].includes(job.status) && Date.now() < until)
    jobs.push(job)
    p = await read()
    assert.equal(p.job.id, job.id)
    if (expectBudgetFailure) {
      assert.equal(job.status, 'failed')
      assert.match(job.error, /计算预算/)
      assert(!p.mesh && !p.solution && p.stale)
      return
    }
    assert.equal(job.status, 'completed', job.error || action)
    if (action === 'solve') {
      assert(!p.stale && p.solution.residual < 1e-6)
      const { maxStress, maxDisplacement, residual, solver } = p.solution
      const { qualityMin, qualityMean, volume } = p.mesh
      const result = {
        job: job.id,
        targetMm: p.config.size,
        nodes: p.mesh.nodes.length / 3,
        tets: p.mesh.elements.length / 4,
        qualityMin,
        qualityMean,
        volume,
        E: p.config.material.E,
        forceN: p.config.loads[0].value,
        supportFaces: p.config.supports[0].faces.length,
        maxStress,
        maxDisplacement,
        residual,
        solver,
      }
      solves.push(result)
      console.log(result)
    }
  }
  async function submitFea(version) {
    const id = 'fea-' + randomUUID()
    const t = x.tasks()[2]
    const out = await api('fea-submit', {
      id: taskId,
      version: t.version,
      revision: p.revision,
      artifact: { id, version: 'server' },
    })
    assert.equal(out.resultId, id)
    const a = x.results().at(-1)
    assert.equal(a.version, version)
    assert.equal(a.reviewStatus, '待审核')
    assert.equal(a.reviewerId, x.roles.doctor)
    assert.equal(a.fea.source.fileHash, input.source.fileHash)
    assert.equal(a.fileHash, p.report.fileHash)
    const query = new URLSearchParams({ ...ref(a), taskId })
    const snapshot = await x.call('doctor', 'fea-project?' + query)
    assert.deepEqual(snapshot.config, p.config)
    assert.deepEqual(snapshot.solution, p.solution)
    const pdf = await x.call('doctor', 'fea-file?kind=report&' + query)
    assert.equal(digest(pdf), a.fileHash)
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
    keep('FEA-' + version + '.pdf', pdf)
    await api('fea-save', { taskId, revision: p.revision, config: p.config }, 409)
    return a
  }

  const base = caseFor(p.objects[0])
  await compute('check')
  assert(p.check.valid)
  await save(base)
  await compute('mesh')
  await compute('solve')
  for (const divisor of [2, 4]) {
    await save({ ...base, size: base.size / divisor }, 'size')
    assert(!p.mesh)
    await compute('mesh')
    assert.deepEqual(p.config.supports, base.supports)
    assert.deepEqual(p.config.loads, base.loads)
    await compute('solve')
  }
  if (process.argv.includes('--sensitivity')) {
    for (const size of [0.9, 0.8, 0.7, 0.6, 0.42, base.size / 4]) {
      await save({ ...base, size }, 'size')
      await compute('mesh', size === 0.42)
      assert.deepEqual(p.config.supports, base.supports)
      assert.deepEqual(p.config.loads, base.loads)
      if (p.mesh) await compute('solve')
    }
    assert(Math.abs(solves.at(-1).maxDisplacement / solves[2].maxDisplacement - 1) < 1e-6)
  }
  const refined = { ...p.config, notes: p.config.notes + '不同尺寸下峰值有波动，当前未证实网格收敛。' }
  await save({ ...refined, material: { ...base.material, E: 2000 } }, 'material')
  await compute('solve')
  assert(Math.abs((p.solution.maxDisplacement * 2) / solves[2].maxDisplacement - 1) < 1e-6)
  await save(
    { ...p.config, supports: [{ ...base.supports[0], faces: base.supports[0].faces.slice(0, 25) }] },
    'supports',
  )
  await compute('solve')
  await save(refined, 'material & supports')
  await compute('solve')
  await compute('report')
  await x.login('fea')
  const restored = await read()
  assert.equal(restored.revision, p.revision)
  assert.deepEqual(restored.config, p.config)
  assert.deepEqual(restored.mesh, p.mesh)
  assert.deepEqual(restored.solution, p.solution)
  assert.equal(restored.report.fileHash, p.report.fileHash)
  console.log('重新登录后工况、体网格、解与报告校验值一致。')
  const a = await submitFea('V01')
  const first = p.solution
  const issue = await x.call('doctor', 'review-comment', {
    ...ref(a),
    action: 'create',
    requestId: randomUUID(),
    content: '请将总力调整到 2 N 并重新计算。',
    anchor: { kind: 'fea', feaField: 'conditions', feaSection: '载荷' },
  })
  await x.review(a, 'returned', '请核对端部总力。')
  assert.equal(x.tasks()[2].status, '审核退回')
  assert.notEqual(x.tasks()[3].status, '进行中')
  p = await read()
  assert(p.stale)
  await save({ ...refined, loads: [{ ...base.loads[0], value: 2 }] }, 'loads')
  await compute('solve')
  for (const field of ['maxStress', 'maxDisplacement']) {
    assert(Math.abs(p.solution[field] / first[field] - 2) < 1e-6)
  }
  await compute('report')
  const reply = await x.call('fea', 'review-comment', {
    ...ref(a),
    id: issue.id,
    action: 'reply',
    requestId: randomUUID(),
    content: '已调整为 2 N，并重新生成报告。',
  })
  const modified = await x.call('fea', 'review-comment', {
    ...ref(a),
    id: issue.id,
    action: 'modified',
    revision: reply.comments[0].revision,
  })
  const b = await submitFea('V02')
  assert.notEqual(b.fileHash, a.fileHash)
  await x.call('doctor', 'review-comment', {
    ...ref(a),
    id: issue.id,
    action: 'resolve',
    revision: modified.comments[0].revision,
  })
  await x.review(b, 'approved', '已核对修订条件、计算结果和报告。')
  const after = x.tasks()
  assert.equal(after[2].status, '已完成')
  assert.equal(after[3].status, '进行中')
  await api('fea-save', { taskId, revision: p.revision, config: p.config }, 409)
  const history = await x.call('doctor', 'review-collaboration?' + new URLSearchParams(ref(b)))
  assert.equal(history.comments[0].replies.length, 1)
  assert.equal(history.comments[0].status, '审核通过')
  const old = new URLSearchParams({ ...ref(a), taskId })
  assert.equal(digest(await x.call('doctor', 'fea-file?kind=report&' + old)), a.fileHash)
  assert.deepEqual((await x.call('doctor', 'fea-project?' + old)).solution, first)
  const print = await x.call('other', 'task-input-preview?taskId=' + after[3].id)
  assert.equal(print.fea.id, b.id)
  assert.equal(print.fea.data.fileHash, b.fea.data.fileHash)
  assert.equal(print.source.fileHash, input.source.fileHash)
  assert.equal(print.models[0].fileHash, input.models[0].fileHash)
  const approved = new URLSearchParams({ ...ref(b), taskId })
  assert.equal(digest(await x.call('other', 'fea-file?kind=report&' + approved)), b.fileHash)
  const versions = x
    .results()
    .filter((r) => r.fea)
    .map((r) => ({
      ...ref(r),
      submittedAt: r.submittedAt,
      reviewedAt: r.reviewedAt,
      status: r.reviewStatus,
      locked: Boolean(r.locked),
      cad: r.fea.source.resultId,
      cadVersion: r.fea.source.version,
      reportHash: r.fileHash,
      dataHash: r.fea.data.fileHash,
      revision: r.fea.revision,
      forceN: r.fea.config.loads[0].value,
    }))
  assert.equal(versions[1].locked, true)
  const summary = {
    scope: '隔离测试订单，授权影像重建生成 CAD，测试材料和工况仅用于流程核验。',
    businessNo: x.businessNo,
    taskId,
    source: p.source,
    object: p.objects[0].name,
    triangles: p.objects[0].triangles,
    check: p.check,
    units: { stress: 'MPa', displacement: 'mm', volume: 'mm³' },
    solves,
    invalidations,
    versions,
    review: history.comments.map((c) => ({
      version: c.version,
      anchor: c.anchor,
      status: c.status,
      content: c.content,
      replies: c.replies.map((r) => r.content),
    })),
    print: {
      taskId: after[3].id,
      status: after[3].status,
      version: print.fea.version,
      reportHash: print.fea.fileHash,
      dataHash: print.fea.data.fileHash,
      cadHash: print.source.fileHash,
    },
  }
  keep('fea-summary.json', JSON.stringify(summary, null, 2))
  keep('fea-jobs.log', jobs.map((j) => [j.id, j.action, j.status, ...j.logs].join('\n')).join('\n\n'))
  console.log(
    'FEA V01 退回、修改、V02 审核通过及 3D 打印接收验证完成。证据保存于 .local/qa-evidence/fea-ct-20261214/。',
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await withCtOrder(verify, { separateCad: true, includePrint: true })
}
