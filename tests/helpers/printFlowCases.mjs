import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { digest, versions } from './printFlow.mjs'
import { matrix, verifySlice } from './printFlowMatrix.mjs'

const json = (data) => JSON.stringify(data, null, 2) + '\n'
const ref = (a) => ({ resultId: a.id, version: a.version })
const pathsFor = (data) => (Buffer.isBuffer(data) ? JSON.parse(data.toString('utf8')) : data)

async function checkPdf(bytes, expected) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const standardFontDataUrl = fileURLToPath(
    new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url),
  )
  const task = getDocument({ data: new Uint8Array(bytes), standardFontDataUrl })
  try {
    const pdf = await task.promise
    assert(pdf.numPages >= 2)
    const text = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      text.push(...(await page.getTextContent()).items.map((t) => t.str))
    }
    const content = text.join('').replace(/\s+/gu, '')
    for (const value of expected) assert(content.includes(value), 'PDF 缺少 ' + value)
    return { pages: pdf.numPages, sha256: digest(bytes) }
  } finally {
    await task.destroy()
  }
}
export async function verifyPrint(x, evidence) {
  const taskId = x.tasks()[3].id
  const query = (name, fields = {}) => name + '?' + new URLSearchParams({ taskId, ...fields })
  const read = (role = 'other', fields = {}) => x.call(role, query('print-project', fields))
  const holeRadius = x.summary.cad.clearRadiusMm
  let p = await read()
  const base = p.config.plans[0],
    planId = base.id
  const file = (kind, role = 'other', fields = {}, status) =>
    x.call(role, query('print-file', { kind, planId, ...fields }), undefined, status, kind === 'fea-data')
  const post = (action, body = {}, status) =>
    x.call('other', 'print-' + action, { taskId, revision: p.revision, ...body }, status)
  const config = (plan) => ({ activeId: plan.id, plans: [plan] })
  const result = () => p.results[planId]
  const save = async (plan) => {
    p = await post('save', { config: config(plan) })
  }
  const run = async (action, expected = 'done') => {
    const { job } = await post('run', { action })
    const deadline = Date.now() + 145000
    do {
      await delay(150)
      p = await read()
      assert.equal(p.job.id, job.id)
    } while (p.job.status === 'running' && Date.now() < deadline)
    assert.equal(p.job.status, expected, p.job.error || action)
  }
  const slice = async (plan) => {
    await save(plan)
    await run('slice')
    assert.equal(p.job.action, 'report')
    assert(result().report && !result().stale)
    const { stats, check } = result()
    const layers = pathsFor(await file('layers'))
    const gcode = await file('gcode')
    return { stats, check, layers, gcode }
  }
  const initialVersions=versions(x)
  const records = { orderId: x.orderId, taskId, source: p.source }
  assert.equal(p.source.orderId, x.orderId)
  assert.equal(p.source.resultId, x.summary.versions[1].id)
  assert.equal(p.fea.id, x.summary.versions[2].id)
  assert.equal(digest(await file('fea-report')), x.summary.fea.reportHash)
  assert.equal(digest(await file('fea-data')), x.summary.fea.dataHash)
  assert.equal(p.models[0].fileHash, x.object.fileHash)
  assert.deepEqual(p.models[0].model, x.object.model)
  assert.equal(base.instances[0].objectId, x.object.objectId)

  await x.call('fea', query('print-project'), undefined, 403)
  await x.call('other', query('print-project', { taskId: x.fea.id }), undefined, 403)
  const bad = structuredClone(base)
  bad.instances[0].objectId = randomUUID()
  await post('save', { config: config(bad) }, 422)
  records.rejected = ['other-designer', 'wrong-task', 'unknown-object']
  await save(base)
  await post('save', { config: p.config, revision: p.revision - 1 }, 409)
  records.rejected.push('stale-revision')
  await run('check')
  assert(!result().check.issues.some((i) => i.severity === 'error'))
  const outside = structuredClone(base)
  outside.instances[0].position[0] = 0
  await save(outside)
  await run('check')
  const errors = () =>
    result()
      .check.issues.filter((i) => i.severity === 'error')
      .map(({ message, point }) => ({ message, point }))
  records.outside = errors()
  assert(records.outside.some((i) => /超出/.test(i.message) && i.point))
  await run('slice', 'failed')
  records.failedSlice = p.job.error
  assert(!result().stats)
  const overlap = structuredClone(base)
  overlap.instances.push({ ...overlap.instances[0], id: randomUUID() })
  await save(overlap)
  await run('check')
  records.overlap = errors()
  assert(records.overlap.some((i) => /干涉/.test(i.message) && i.point))
  const tall = structuredClone(base)
  tall.instances[0].rotation = [0, 90, 0]
  await save(tall)
  const { job } = await post('run', { action: 'slice' })
  p = await post('cancel', { jobId: job.id })
  assert.equal(p.job.status, 'cancelled')
  records.cancelled = p.job.status

  const cases = await matrix(base, p.models, holeRadius, slice)
  evidence.set('matrix.json', json({ orderId: x.orderId, objectHash: x.object.fileHash, cases }))
  const submit = async (version, plan, bytes) => {
    const saved = await read()
    assert.equal(saved.revision, p.revision)
    assert.deepEqual(saved.config, config(plan))
    assert.deepEqual(saved.results, p.results)
    const response = await post('submit')
    assert.equal(response.version, version)
    const artifact = x.results().at(-1)
    assert.deepEqual(ref(artifact), response)
    assert.equal(artifact.fileHash, digest(bytes))
    assert.equal(x.tasks()[3].status, '待审核')
    await post('save', { config: p.config }, 409)
    const observed = await read('doctor', response)
    assert.deepEqual(observed.config, config(plan))
    assert.deepEqual(observed.results, p.results)
    assert.equal(digest(await file('report', 'doctor', response)), digest(bytes))
    return artifact
  }

  const plan = structuredClone(base)
  plan.notes = '非临床合成 CT 试件，仅供工程验证，未连接打印设备。'
  const first = await slice(plan)
  verifySlice(first, plan, holeRadius)
  const candidate = first.check.issues.find((i) => i.kind === 'overhang')
  assert.equal(candidate?.severity, 'info')
  assert.equal(first.stats.supportLayers, 0)
  records.risk = {
    level: candidate.severity,
    faces: first.check.overhangs[candidate.instanceId].length,
    supportLayers: first.stats.supportLayers,
  }
  records.automaticReport = result().report
  const firstPdf = await file('report')
  assert(firstPdf.subarray(0, 5).equals(Buffer.from('%PDF-')))
  const a = await submit('V01', plan, firstPdf)
  const top = first.layers.at(-1).paths.find(([k]) => k === 'outer')[1]
  const layer = Math.ceil(first.stats.layers / 2)
  const middle = first.layers[layer - 1]
  const xy = middle.paths.find(([k]) => k === 'outer')[1]
  const anchors = [
    { field: 'model', instanceId: plan.instances[0].id, point: [top[0], top[1], first.stats.height] },
    { field: 'layer', layer, point: [xy[0], xy[1], middle.z] },
    { field: 'report', reportPoint: { page: 1, x: 0.45, y: 0.4 } },
  ]
  const feedback = ['复核孔缘', '复核中层填充，改为 30%', '更新打印准备报告']
  const comments = []
  for (const [i, anchor] of anchors.entries()) {
    const { id } = await x.call('doctor', 'review-comment', {
      ...ref(a),
      action: 'create',
      requestId: randomUUID(),
      content: feedback[i],
      anchor: { kind: 'print', ...anchor },
    })
    comments.push(id)
  }
  await x.review(a, 'returned', '请复核中心孔并以 30% 填充重新切片。')
  assert.equal(x.tasks()[3].status, '审核退回')
  p = await read()
  const notes = await x.call('other', 'review-collaboration?' + new URLSearchParams(ref(a)))
  for (const [i, id] of comments.entries()) {
    const { anchor } = notes.comments.find((v) => v.id === id)
    for (const [k, v] of Object.entries(anchors[i])) assert.deepEqual(anchor[k], v)
  }
  records.anchors = anchors
  await post('submit', {}, 409)
  const firstStart=x.tasks()[3].workOpenedAt
  await x.start(3)
  assert.equal(x.tasks()[3].workOpenedAt,firstStart)
  plan.settings.infill = 30
  await save(plan)
  assert(!result().stats && !result().report && result().stale)
  for (const k of ['layers', 'report', 'gcode']) await file(k, 'other', {}, 409)
  await post('submit', {}, 409)
  records.rejected.push(
    'submission-without-report',
    'save-while-in-review',
    'unchanged-resubmission',
    'stale-files',
  )
  const last = await slice(plan)
  const { verification } = verifySlice(last, plan, holeRadius)
  assert(last.stats.grams > first.stats.grams)
  assert.equal(verification.printingMm, cases.fill30.verification.printingMm)
  assert.equal(p.device.status, 'unconfigured')
  p = await post('device', { action: 'prepare' })
  const prepared = p.device.jobs[0]
  assert.equal(prepared.status, 'prepared')
  assert.equal(prepared.fileHash, verification.sha256)
  p = await post('device', { action: 'cancel', jobId: prepared.id })
  assert.equal(p.device.jobs[0].status, 'cancelled')
  records.device = { status: p.device.status, offline: ['prepared', 'cancelled'] }
  assert(result().report)
  await x.login('other')
  assert.equal(digest(await file('gcode')), verification.sha256)
  assert.deepEqual(pathsFor(await file('layers')), last.layers)
  const pdf = await file('report')
  records.reports = {
    fea: await checkPdf(x.feaPdf, [x.businessNo, x.source.projectName, '静力分析报告', '100N']),
    print: await checkPdf(pdf, [
      x.businessNo,
      x.source.projectName,
      '打印准备报告',
      last.stats.grams + 'g',
      plan.settings.infill + '%',
      plan.settings.device,
      plan.settings.material,
    ]),
  }
  const modified = []
  for (const id of comments) {
    const reply = await x.call('other', 'review-comment', {
      ...ref(a),
      id,
      action: 'reply',
      requestId: randomUUID(),
      content: '已复核中心孔，采用 30% 填充重新切片并更新报告。',
    })
    const getRevision = (data) => data.comments.find((v) => v.id === id).revision
    const change = await x.call('other', 'review-comment', {
      ...ref(a),
      id,
      action: 'modified',
      revision: getRevision(reply),
    })
    modified.push({ id, revision: getRevision(change) })
  }
  const b = await submit('V02', plan, pdf)
  assert.notEqual(a.fileHash, b.fileHash)
  for (const issue of modified)
    await x.call('doctor', 'review-comment', { ...ref(a), ...issue, action: 'resolve' })
  await x.review(b, 'approved', '孔缘、填充参数及工程报告已复核。')
  assert(x.tasks().every((v) => v.status === '已完成'))
  records.versions = versions(x)
  assert.equal(records.versions.length, initialVersions.length+2)
  assert.deepEqual(records.versions.slice(0,-2), initialVersions)
  assert(records.versions.at(-1).locked)
  await post('save', { config: p.config }, 409)
  assert.equal(digest(await file('gcode', 'other', ref(a))), digest(first.gcode))
  assert.equal(digest(await file('report', 'doctor', ref(a))), digest(firstPdf))
  assert.equal(digest(await file('gcode', 'doctor', ref(b))), verification.sha256)
  const order = (await x.call('leader', 'leader')).orders.find((o) => o.id === x.orderId)
  assert.equal(order.status, '处理中')
  assert.equal(order.production.status, 'awaiting-production')
  records.orderStatus = order.status
  records.productionStatus = order.production?.status
  records.history = { initialGcode: digest(first.gcode), finalGcode: verification.sha256 }
  records.rejected.push('write-after-approval')
  evidence.set('flow.json', json(records))
  evidence.set('specimen.gcode', last.gcode)
  evidence.set('print-report.pdf', pdf)
  evidence.set(
    'manifest.json',
    json({ orderId: x.orderId, ...ref(b), plan, holeRadius, stats: last.stats, verification }),
  )
  console.log('Print order verified', x.orderId, records.history)
}
