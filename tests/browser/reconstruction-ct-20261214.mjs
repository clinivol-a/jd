// Run from the project root with CLINIVOL_QA_CT_ZIP pointing to the authorized local archive.
// Add --browser for the retry and empty-annotation regression on the existing local Vite service.
// CLINIVOL_QA_PLAYWRIGHT may specify a Playwright ESM entry point if it is outside the project.
// No existing runtime, browser profile or credentials are read. Only aggregate evidence is kept.
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'
import dicomParser from 'dicom-parser'
import { createArtifactManager } from '../../scripts/local-artifacts.mjs'
import { AuthService } from '../../server/auth/service.mjs'
import { seedSuperAdmin } from '../../server/admin/seedAccount.mjs'
import { AdminService } from '../../server/admin/service.mjs'
import { createAuthServer } from '../../server/auth/http.mjs'
import { adminHandler } from '../../server/admin/http.mjs'
import { deliveryCenter, deliveryCheck, deliveryStl, deliveryWorldMesh } from '../../src/cad/cadDelivery.mjs'
import { decodeDicom } from '../../src/reconstruction/sourceImaging.mjs'
import { loadTsModule } from '../helpers/loadTsModule.mjs'

const origin = 'http://127.0.0.1:5278'
const prefix = '/api/admin/business/'
const sha = data => createHash('sha256').update(data).digest('hex')
const due = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
const query = (action, params) => action + '?' + new URLSearchParams(params)
const resultQuery = (action, a) => query(action, { resultId: a.id, version: a.version })
async function poll(read, ready) {
  const until = Date.now() + 180000
  do {
    const value = await read()
    if (ready(value)) return value
    await delay(300)
  } while (Date.now() < until)
  throw Error('等待影像或重建超时')
}

function inspectSource(bytes) {
  const dicoms = Object.values(unzipSync(bytes, { filter: f => /\.dcm$/i.test(f.name) }))
  assert.equal(dicoms.length, 185)
  const syntax = '1.2.840.10008.1.2.4.70'
  const slices = dicoms.map(dcm => {
    const header = dicomParser.parseDicom(dcm, { untilTag: 'x7fe00010' })
    assert.equal(header.string('x00020010'), syntax)
    return { dcm, z: header.floatString('x00200032', 2) }
  }).sort((a, b) => a.z - b.z)
  // Independent JS decoder and native DICOM orientation for this axial scan.
  const middle = decodeDicom(slices[Math.floor(slices.length / 2)].dcm.buffer)
  assert.deepEqual(middle.orientation, [1, 0, 0, 0, 1, 0])
  const origin = [...middle.position.slice(0, 2), slices[0].z]
  const spacing = [...middle.spacing.slice(0, 2), slices[1].z - slices[0].z]
  assert(slices.every((s, i) => Math.abs(s.z - origin[2] - i * spacing[2]) < 1e-5))
  return {
    source: { sha256: sha(bytes), size: bytes.length, dicomCount: dicoms.length, transferSyntax: syntax },
    reference: { origin, spacing, planeDigest: sha(Buffer.from(middle.values.buffer)) }
  }
}

async function connect(api, auth, admin, outbox, contexts, includePrint, reviewPrint, testDesigner) {
  const sessions = new Map()
  const roles = {
    sales: 'DEMO-R3-sales-east', admin: 'super-admin', engineer: 'LEADER-E-CAD',
    fea: 'LEADER-E-FEA', other: 'LEADER-E-PRINT'
  }
  async function call(role, action, body, expected = 200, raw = false) {
    const path = action.startsWith('/api/') ? action : prefix + action
    const chunk = Buffer.isBuffer(body)
    const response = await fetch(api + path, {
      method: body === undefined ? 'GET' : chunk ? 'PUT' : 'POST',
      headers: {
        cookie: sessions.get(role) || '', Origin: origin, 'X-CliniVol-Request': '1',
        ...(chunk ? { 'Content-Type': 'application/octet-stream', 'X-Chunk-SHA256': sha(body) }
          : { 'Content-Type': 'application/json' })
      },
      body: chunk ? body : JSON.stringify(body)
    })
    if (response.headers.has('set-cookie')) sessions.set(role, response.headers.get('set-cookie').split(';')[0])
    const data = !raw && response.headers.get('content-type')?.includes('application/json')
      ? await response.json() : Buffer.from(await response.arrayBuffer())
    assert.equal(response.status, expected, role + ' ' + path.split('?')[0] + ' ' + response.status + ' ' + (data.error || ''))
    return data
  }
  const passwords = new Map()
  async function login(role) {
    const account = auth.accounts.find(a => a.id === roles[role])
    assert(account, '缺少本地角色 ' + role)
    if (!passwords.has(role)) {
      const password = randomBytes(18).toString('base64url') + '9a'
      passwords.set(role, password)
      auth.setPassword(account, password)
      auth.persist()
    }
    if (account.activationStatus === 'pending') {
      const request = { phone: account.phone, purpose: 'login' }
      await call(role, '/api/auth/otp/send', request)
      const { proof } = await call(role, '/api/auth/otp/verify', { ...request, code: outbox.get(account.phone) })
      await call(role, '/api/auth/login/sms', { proof, accepted: true })
    } else {
      await call(role, '/api/auth/login/password', { phone: account.phone, password: passwords.get(role), accepted: true })
    }
    assert.equal((await call(role, '/api/auth/session')).user?.id, account.id)
  }

  await login('sales')
  const doctor = (await call('sales', 'directory')).orderDoctors.find(d => d.id === 'DEMO-R3-DOCTOR-east')
  assert(doctor)
  roles.doctor = admin.shared.state.doctorBindings.find(b => b.doctorId === doctor.id && b.status === 'verified')?.accountId
  roles.leader = admin.institutions.snapshot().hospitals.find(h => h.id === doctor.hospitalId).leaderId
  for (const role of ['admin', 'doctor', 'leader', 'engineer', 'fea']) await login(role)
  if (!testDesigner || !includePrint) await login('other')
  const person = admin.state.people.find(p => p.id === roles.doctor)
  await call('admin', '/api/admin/command', {
    action: 'doctor-review-grant', id: roles.doctor, version: person.version,
    accountVersion: auth.accounts.find(a => a.id === roles.doctor).authorizationVersion || 1,
    enabled: true, reviewStages: reviewPrint ? [0, 1, 2, 3] : includePrint ? [0, 1, 2] : [0, 1],
    reason: reviewPrint ? '仅隔离开发测试，验证四阶段正式成果交接与打印准备审核' : '隔离测试核验重建和 CAD 成果版本及交接'
  })
  // Use Vite only for front-end assets. API requests never fall back to the default backend.
  async function browserClient(browser, role, options = {}) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ...options, serviceWorkers: 'block' })
    contexts.push(c)
    const [name, value] = sessions.get(role).split('=')
    await c.addCookies([{ name, value, url: origin, httpOnly: true, sameSite: 'Lax' }])
    await c.route('**/api/**', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return route.abort()
      try {
        const response = await route.fetch({ url: api + url.pathname + url.search, maxRedirects: 0 })
        await route.fulfill({ response })
      } catch {
        await route.abort().catch(() => {})
      }
    })
    const p = await c.newPage()
    return {
      id: roles[role], p, c, call: (...args) => call(role, ...args),
      go: async path => { await p.goto(origin + '/#' + path); await p.locator('.global-header').waitFor() }
    }
  }
  return { roles, doctor, call, browserClient, login }
}

async function createOrder({ roles, doctor, call }, shared, file, source, separateCad, includePrint) {
  const orderId = 'SO-' + randomUUID().slice(0, 8)
  const upload = await call('sales', 'uploads/init', {
    ownerId: roles.sales, orderId, name: basename(file), size: source.size, sha256: source.sha256, category: 'imaging'
  })
  const bytes = readFileSync(file)
  for (let i = 0; i < Math.ceil(bytes.length / upload.chunkSize); i++) {
    const chunk = bytes.subarray(i * upload.chunkSize, (i + 1) * upload.chunkSize)
    await call('sales', 'uploads/' + upload.id + '/chunks/' + i, chunk)
  }
  const receipt = await call('sales', 'uploads/' + upload.id + '/complete', {})
  assert.equal(receipt.sha256, source.sha256)
  const project = source.projectName
    ? (await call('sales', 'project-names')).items.find(p => p.name === source.projectName)
      || (await call('admin', 'project-name-command', { action: 'create', name: source.projectName })).item
    : { id: 'PN-surgical-guide', name: '手术导板' }
  const submitted = await call('sales', 'submit', { order: {
    id: orderId, projectNameId: project.id, name: project.name, hospitalId: doctor.hospitalId,
    doctorId: doctor.id, department: doctor.department, quantity: 1, patientName: '影像验收样本',
    patientSex: '女', patientIdentityRef: 'qa-' + randomUUID(),
    requirements: '核对重建模型、空间标注与下游工程的版本一致性。', requestedDueDate: due(12),
    plannedStages: ['三维重建', 'CAD设计', '有限元分析', ...(includePrint ? ['3D打印'] : [])], materials: [receipt]
  } })
  assert.equal(submitted.id, orderId)
  const index = await poll(() => call('sales', query('imaging', { orderId })), r => ['completed', 'failed'].includes(r.status))
  assert.equal(index.status, 'completed', index.error)
  const series = index.series.find(s => s.id === index.defaultSeriesId)
  assert(series?.usable && series.modality === 'CT' && series.format === 'DICOM')
  assert.equal(series.instanceCount, source.dicomCount)
  assert.equal(series.byteLength, series.x * series.y * series.z * 4)
  assert.deepEqual(series.attachmentIds, [receipt.id])
  assert.equal(index.attachments[0].sha256, source.sha256)
  const rows = key => {
    shared.reload()
    return structuredClone(shared.state[key].filter(r => r.orderId === orderId))
  }
  const tasks = () => rows('tasks').sort((a, b) => a.stage - b.stage)
  const results = () => rows('artifacts')
  await call('leader', 'leader-command', {
    action: 'review-order', id: orderId, version: submitted.version, result: 'approved', confirmedDeliveryDate: due(10)
  })
  const order = (await call('leader', 'leader')).orders.find(o => o.id === orderId)
  await call('leader', 'leader-command', {
    action: 'assign-order', id: orderId, version: order.version,
    assignments: tasks().map(t => ({
      id: t.id, version: t.version, assignee: t.stage === 3 ? roles.other : t.stage === 2 ? roles.fea : t.stage === 1 && separateCad ? roles.cad : roles.engineer, plannedDate: due(2 + (includePrint ? 2 : 3) * t.stage)
    }))
  })
  const start = stage => {
    const t = tasks()[stage]
    return call(stage === 3 ? 'other' : stage === 2 ? 'fea' : stage === 1 && separateCad ? 'cad' : 'engineer', 'task', { id: t.id, version: t.version, action: 'start' })
  }
  await start(0)
  const [recon, cad, fea] = tasks()
  assert.equal(recon.status, '进行中')
  assert.equal(results().length, 0)
  const review = (a, result, reason = result === 'returned' ? '请调整重建参数，重新核对标注位置。' : '已核对本次成果。') =>
    call('doctor', 'review-result', { id: a.id, resultVersion: a.version, version: a.revision, result, reason })
  const input = { taskId: recon.id, assetId: index.id, seriesId: series.id }
  const status = () => call('engineer', query('reconstruction-status', { taskId: recon.id, seriesId: series.id }))
  return { orderId, businessNo: order.businessNo, recon, cad, fea, input, series, tasks, results, start, review, status }
}

export async function withCtOrder(callback, { separateCad = false, includePrint = false, reviewPrint = false, testDesigner = false, installPrinter, inspect = inspectSource, customCreate, source: customSource } = {}) {
  assert(!process.env.VERCEL && process.env.NODE_ENV !== 'production', '仅允许本地隔离验收')
  const file = process.env.CLINIVOL_QA_CT_ZIP
  assert(customCreate && customSource || file, '请用 CLINIVOL_QA_CT_ZIP 指定获准在本机测试的 CT ZIP')
  const { source, reference } = customCreate ? { source: customSource } : inspect(readFileSync(file))
  const manager = createArtifactManager()
  return manager.withRun(reviewPrint ? 'print-flow-20261217' : includePrint ? 'fea-ct-20261214' : 'reconstruction-ct-20261214', async run => {
    const lease = manager.acquireRuntimeLease(run.directory)
    const contexts = [], outbox = new Map()
    let server, admin
    try {
      const auth = new AuthService({
        directory: join(run.directory, 'auth'), mode: 'local', demoMode: true, riskEnforced: false,
        smsProvider: async (phone, code) => outbox.set(phone, code)
      })
      auth.seedLocal()
      seedSuperAdmin(auth, { enabled: true })
      admin = new AdminService({ directory: join(run.directory, 'admin'), authService: auth, leaderExamples: true })
      server = createAuthServer(auth, { origin, adminHandler: adminHandler(auth, admin, { origin }) })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const api = 'http://127.0.0.1:' + server.address().port
      const client = await connect(api, auth, admin, outbox, contexts, includePrint, reviewPrint, testDesigner)
      if (testDesigner && includePrint) {
        // Only this temporary QA tenant is changed. Exercise the real member and task access checks.
        const snapshot = admin.snapshot(auth.accounts.find(a => a.id === client.roles.admin))
        const member = snapshot.people.find(p => p.id === 'chen-yu')
        assert.equal(member?.name, '陈屿')
        await client.call('admin', '/api/admin/command', {
          action: 'member-access-save', id: member.id, version: member.version,
          accountVersion: member.accountVersion, positionId: 'designer', accessRoles: [],
          managementPermissions: [], regions: [], regionConfigurationVersion: snapshot.regionConfiguration.version,
          designPermissions: ['reconstruction', 'cad', 'fea', 'print3d'],
          ...(installPrinter && {printExecution:true}), confirmAuthorization: true, authorizationReason: '隔离测试验证设计师打印任务工作区'
        })
        client.roles.other = member.id
        await client.login('other')
      }
      if (separateCad) {
        client.roles.cad = 'DEMO-R3-engineer'
        await client.login('cad')
      }
      const anotherOrder = () => customCreate ? customCreate(client, admin.shared) : createOrder(client, admin.shared, file, source, separateCad, includePrint)
      const order = await anotherOrder()
      return await callback({ ...client, ...order, anotherOrder, api, origin, run, source, printer: installPrinter?.(admin.shared) }, reference)
    } finally {
      await Promise.allSettled(contexts.map(c => c.close()))
      server?.closeAllConnections()
      if (server?.listening) await new Promise(done => server.close(done))
      admin?.shared.imaging.close()
      lease.release()
    }
  // Peak includes indexed 512×512×185 float32 volumes, the raw decode, ZIP and two archived STL versions.
  }, reviewPrint ? {} : { allowLargeFixture: true, maxBytes: 800 * 1024 ** 2 })
}

export async function generate(x, threshold) {
  const { job } = await x.call('engineer', 'reconstruction-generate', { ...x.input, method: 'auto', threshold })
  const final = await poll(x.status, r => r.job?.id === job.id && r.job.status !== 'processing')
  if (threshold === 10000) {
    assert.equal(final.job.status, 'failed')
    assert(final.job.error)
    return final.model
  }
  assert.equal(final.job.status, 'completed', final.job.error)
  const m = final.model, r = m.reconstruction
  assert.equal(m.fileId, final.job.fileId)
  assert.equal(m.key, final.job.fileHash)
  assert.equal(m.objectName, x.source.expectedLabel || '骨组织')
  assert.equal(r.threshold, threshold ?? 300)
  assert.equal(r.assetId, x.input.assetId)
  assert.equal(r.seriesId, x.input.seriesId)
  assert.equal(r.coordinateSystem, 'LPS')
  assert.equal(r.units, 'mm')
  assert(r.triangles > 0)
  assert.equal(final.job.size, 84 + 50 * r.triangles)
  assert.deepEqual(r.sourceShape, [x.series.x, x.series.y, x.series.z])
  assert.equal(x.series.affineCoordinateSystem, 'RAS')
  assert.deepEqual(r.affine, x.series.affine.map((row, i) => row.map(v => i < 2 && v ? -v : v)))
  return m
}

async function annotate(x, model, reference) {
  const { call, recon, status } = x
  const target = { taskId: recon.id, fileId: model.fileId }
  const mesh = (await call('engineer', query('reconstruction-model', target))).model
  assert.equal(mesh.resultKey, model.key)
  assert.equal(mesh.indices.length, model.reconstruction.triangles * 3)
  // Marching cubes on a binary mask places vertices on the half sampling grid.
  // Check against the original DICOM header independently of the server affine.
  let maxGridErrorMm = 0
  const { origin, spacing } = reference
  for (let i = 0; i < mesh.positions.length; i++) {
    const step = spacing[i % 3] * model.reconstruction.samplingStep / 2
    const delta = mesh.positions[i] - origin[i % 3]
    maxGridErrorMm = Math.max(maxGridErrorMm, Math.abs(delta - Math.round(delta / step) * step))
  }
  assert(maxGridErrorMm < 0.0001)
  const vertex = fraction => {
    const i = 3 * mesh.indices[Math.floor(mesh.indices.length * fraction)]
    return mesh.positions.slice(i, i + 3)
  }
  const a = vertex(.31), b = vertex(.72)
  const annotations = [
    { id: randomUUID(), type: 'point', name: '参考位置', points: [a], deliver: true },
    { id: randomUUID(), type: 'distance', name: '参考距离', points: [a, b], deliver: true },
    { id: randomUUID(), type: 'point', name: '工程内部参考', points: [vertex(.58)], deliver: false }
  ]
  const save = { ...target, annotations, annotationRevision: model.annotationRevision }
  await call('engineer', 'reconstruction-annotations', {
    ...save, annotations: [{ ...annotations[0], points: [[1e5, 1e5, 1e5]] }]
  }, 422)
  const { model: saved } = await call('engineer', 'reconstruction-annotations', save)
  assert.equal(saved.annotations.length, 3)
  assert.equal(saved.annotations[1].unit, 'mm')
  assert(Math.abs(saved.annotations[1].value - Math.hypot(...a.map((v, i) => v - b[i]))) < 1e-8)
  assert(saved.annotations.every(row => row.createdAt && row.updatedAt && row.fileHash === model.key))
  await call('engineer', 'reconstruction-annotations', save, 409)
  await call('engineer', '/api/auth/logout', {})
  await x.login('engineer')
  assert.deepEqual((await status()).model, saved)
  return { saved, maxGridErrorMm }
}

export async function submit(x, m, expected = 200) {
  const action = {
    id: x.recon.id, version: x.tasks()[0].version,
    artifact: { id: randomUUID(), version: 'server', fileId: m.fileId, annotationRevision: m.annotationRevision }
  }
  const submitted = await x.call('engineer', 'reconstruction-submit', action, expected)
  if (expected !== 200) return
  const result = x.results().at(-1)
  assert.equal(result.id, submitted.resultId)
  assert.equal(result.fileHash, m.key)
  assert.equal(result.reviewStatus, '待审核')
  assert.equal(result.reviewerId, x.roles.doctor)
  assert.equal(result.simulated, false)
  const selected = m.annotations.filter(row => row.deliver)
  assert.equal(result.annotations.length, selected.length)
  for (const [i, row] of result.annotations.entries()) {
    assert.equal(row.id, selected[i].id)
    assert.equal(row.fileHash, result.fileHash)
    assert.equal(row.sourceFileId, m.fileId)
    assert.equal(row.resultId, result.id)
    assert.equal(row.resultVersion, result.version)
    assert.deepEqual(row.points, selected[i].points)
  }
  return result
}

export async function checkFormal(call, role, result) {
  const { model, artifact, file } = await call(role, resultQuery('result-preview', result))
  const stl = await call(role, resultQuery('result-file', result))
  assert.equal(sha(stl), result.fileHash)
  assert.equal(file.sha256, result.fileHash)
  assert.equal(model.resultKey, result.fileHash)
  assert.equal(stl.readUInt32LE(80), model.indices.length / 3)
  assert.equal(artifact.id, result.id)
  assert.equal(artifact.version, result.version)
  assert.deepEqual(artifact.annotations, result.annotations)
  for (const row of artifact.annotations) {
    for (const point of row.points) {
      let distance = Infinity
      for (let i = 0; i < model.positions.length; i += 3) {
        const p = model.positions
        distance = Math.min(distance, Math.hypot(p[i] - point[0], p[i + 1] - point[1], p[i + 2] - point[2]))
        if (distance === 0) break
      }
      assert.equal(distance, 0, '正式标注必须保留原始 STL 顶点位置')
    }
  }
  return model
}

// Exercise the same shell operation used by CAD on a deterministic patch of the approved scan.
export async function checkCadFea(x, approved, model, pickFaces) {
  const { call, tasks, results, review } = x
  await x.start(1)
  const cad = tasks()[1]
  const { default: Module } = await import('manifold-3d')
  const kernel = await Module()
  kernel.setup()
  const geometry = await loadTsModule('src/cad/medicalGeometry.ts')
  const center = deliveryCenter(model)
  const source = geometry.weldMesh({
    positions: model.positions.map((n, i) => n - center[i % 3]), indices: model.indices
  })
  const faces = pickFaces ? pickFaces(source) : Array.from({ length: 100 }, (_, i) => 1000 + i)
  const shell = geometry.executeMedicalGeometry({
    tool: 'fit-body', values: { thickness: 2, offset: 0 }, source, faces, regionPoints: []
  }, kernel)
  const object = {
    id: randomUUID(), kind: 'generated', name: '支具壳体', mesh: shell.mesh, medical: shell.medical,
    position: [0, 0, 0], visible: true, locked: false, opacity: 1, color: '#dfd1b7', fillet: 0, holes: []
  }
  const checked = deliveryCheck(object)
  assert(checked.eligible, checked.reason)
  const cadProject = {
    schema: 1, taskId: cad.id, upstreamModelId: approved.id, upstreamVersion: approved.version,
    objects: [{ id: 'jaw', kind: 'reference', name: approved.name }, object], features: [], sketches: []
  }
  await call('cad', 'cad-submit', {
    id: cad.id, version: cad.version,
    artifact: { id: randomUUID(), version: 'server', cadProject, objectIds: [object.id] }
  })
  const result = results().at(-1)
  assert.equal(result.cad.reference.fileHash, approved.fileHash)
  assert.equal(result.fileHash, sha(deliveryStl([deliveryWorldMesh(object, center)])))
  assert.deepEqual(result.cad.submittedIds, [object.id])
  assert(!result.annotations?.length)
  const input = query('task-input-preview', { taskId: x.fea.id })
  await call('fea', input, undefined, 409)
  await review(result, 'approved')
  const received = await call('fea', input)
  const downstream = await call('fea', resultQuery('result-preview', result))
  assert.equal(downstream.cad.reference.annotations, undefined)
  assert.equal(downstream.cad.reference.models, undefined)
  assert.equal(downstream.cad.reference.reconstruction, undefined)
  const cadPreview = await call('cad', resultQuery('result-preview', result))
  assert.deepEqual(cadPreview.cad.reference.annotations, approved.annotations)
  assert.equal(received.source.resultId, result.id)
  assert.equal(received.source.version, result.version)
  assert.equal(received.source.fileHash, result.fileHash)
  assert.equal(received.model.resultKey, result.fileHash)
  assert.equal(received.models.length, 1)
  assert.equal(received.models[0].model.resultKey, result.cad.objects[0].fileHash)
  assert.equal(received.models[0].objectId, object.id)
  return { shellMetrics: checked.metrics, resultId: result.id, version: result.version, fileHash: result.fileHash, fea: received.source }
}

function summary(a) {
  return {
    id: a.id, version: a.version, fileId: a.fileId, fileHash: a.fileHash, bytes: a.size, taskId: a.taskId,
    jobId: a.reconstruction.jobId, objectName: a.objectName, triangles: a.reconstruction.triangles,
    algorithm: a.reconstruction.algorithm, threshold: a.reconstruction.threshold,
    samplingStep: a.reconstruction.samplingStep, units: a.reconstruction.units, frame: a.reconstruction.coordinateSystem,
    submittedAt: a.submittedAt, reviewedAt: a.reviewedAt, reviewStatus: a.reviewStatus, locked: !!a.locked,
    annotationRevision: a.annotationRevision,
    annotations: a.annotations.map(({ id, type, value, unit, fileHash, resultVersion, points }) =>
      ({ id, type, value, unit, fileHash, resultVersion, coordinatesSha256: sha(JSON.stringify(points)) }))
  }
}

async function verify(x, reference) {
  const { source, series, run, orderId, businessNo, input, call, tasks, results, review } = x
  const evidence = {
    source, orderId, businessNo, dimensions: [series.x, series.y, series.z], spacing: series.spacing,
    voxelBytes: series.byteLength, planeBytes: [], checks: []
  }
  const record = name => { evidence.checks.push(name); console.log('PASS', name) }
  for (const axis of [0, 1, 2]) {
    const index = Math.floor([series.z, series.y, series.x][axis] / 2)
    const plane = await call('engineer', query('imaging-plane', { orderId, ...input, axis, index }))
    assert.equal(plane.length, (axis === 2 ? series.y : series.x) * (axis === 0 ? series.y : series.z) * 4)
    assert(new Float32Array(plane.buffer, plane.byteOffset, plane.length / 4).some(v => v > 0))
    if (axis === 0) assert.equal(sha(plane), reference.planeDigest)
    evidence.planeBytes.push(plane.length)
  }
  await call('other', query('imaging', { orderId }), undefined, 403)
  assert.equal((await x.status()).model, undefined)
  record('sales chunk upload, receipt SHA-256, 185 JPEG Lossless slices, three orthogonal planes and assignment')
  const first = await generate(x)
  assert.equal(results().length, 0)
  const { saved: m1, maxGridErrorMm: error1 } = await annotate(x, first, reference)
  for (let i = 0; i < 3; i++) {
    assert(Math.abs(m1.reconstruction.affine[i][3] - reference.origin[i]) < 1e-5)
    assert(Math.abs(m1.reconstruction.affine[i][i] - reference.spacing[i]) < 1e-5)
  }
  record('independently decoded axial plane matches byte for byte, original DICOM position and spacing match STL affine')
  await submit(x, first, 409)
  const failed = await generate(x, 10000)
  assert.deepEqual(failed, m1)
  assert.deepEqual(await generate(x), m1)
  record('real surface, reload after sign-in, internal marks, stale writes, failed regeneration and cache recovery')
  const v1 = await submit(x, m1)
  assert.equal(v1.version, 'V01')
  await checkFormal(call, 'doctor', v1)
  const save = m => ({ taskId: x.recon.id, fileId: m.fileId, annotationRevision: m.annotationRevision, annotations: [] })
  await call('engineer', 'reconstruction-annotations', save(m1), 409)
  await review(v1, 'returned')
  const returned = results()[0]
  assert.equal(returned.reviewStatus, '审核退回')
  assert(!tasks()[1].inputArtifact)
  const second = await generate(x, 350)
  assert.notEqual(second.key, first.key)
  assert.deepEqual(second.annotations, [])
  await call('engineer', 'reconstruction-annotations', save(m1), 409)
  const { saved: m2, maxGridErrorMm: error2 } = await annotate(x, second, reference)
  evidence.maxVertexGridErrorMm = [error1, error2]
  const v2 = await submit(x, m2)
  assert.equal(v2.version, 'V02')
  assert.deepEqual(results()[0], returned)
  await checkFormal(call, 'doctor', returned)
  await checkFormal(call, 'doctor', v2)
  await review(v2, 'approved')
  const approved = results()[1]
  assert(approved.locked && approved.reviewStatus === '审核通过')
  assert.equal(tasks()[0].status, '已完成')
  await call('engineer', 'reconstruction-annotations', save(m2), 409)
  await call('other', resultQuery('result-preview', approved), undefined, 403)
  await call('engineer', resultQuery('result-preview', { ...v2, version: 'V01' }), undefined, 404)
  record('returned V01 preserved, new V02 geometry and annotations locked, unauthorized and mismatched requests denied')
  await call('cad', 'reconstruction-annotations', save(m2), 403)
  await call('cad', resultQuery('result-preview', returned), undefined, 403)
  const cadTask = (await call('cad', 'designer')).tasks.find(t => t.id === x.cad.id)
  assert.equal(cadTask.upstreamArtifact.id, approved.id)
  assert.equal(cadTask.upstreamArtifact.fileHash, m2.key)
  assert.equal(cadTask.upstreamArtifact.version, 'V02')
  const model = await checkFormal(call, 'cad', approved)
  evidence.versions = [summary(returned), summary(approved)]
  evidence.cadInput = cadTask.upstreamArtifact
  record('CAD receives V02 file SHA-256, LPS-mm geometry and delivered annotations at the same STL vertices')
  evidence.downstream = await checkCadFea(x, approved, model)
  assert.deepEqual(results()[1], approved)
  record('real CAD shell generated from V02, reviewed, locked and automatically received by FEA without reconstruction annotations in the generic CAD preview')
  const y = { ...x, ...await x.anotherOrder() }
  assert.notEqual(y.orderId, x.orderId)
  assert.notEqual(y.input.assetId, input.assetId)
  const other = await generate(y)
  assert.notEqual(other.fileId, first.fileId)
  assert.deepEqual(other.annotations, [])
  await call('engineer', 'reconstruction-annotations', { ...save(m2), taskId: y.recon.id }, 409)
  await submit(y, m2, 409)
  const noMarks = await submit(y, other)
  await review(noMarks, 'approved')
  const clean = (await call('cad', resultQuery('result-preview', y.results()[0]))).artifact
  assert.deepEqual(clean.annotations, [])
  assert.equal(clean.fileHash, other.key)
  assert.equal(y.tasks()[1].inputArtifact.id, clean.id)
  assert.deepEqual(results()[1], approved)
  evidence.secondOrder = summary(clean)
  record('second order isolated, foreign submission rejected and no annotations inherited')
  const name = 'ct-api-evidence.json'
  writeFileSync(join(run.directory, name), JSON.stringify(evidence, null, 2), { mode: 0o600 })
  run.keep(name)
  console.log(JSON.stringify(evidence, null, 2))
}

// Only the first axial image is made unavailable. All successful responses,
// including the retry, use the real indexed CT and the isolated HTTP service.
export async function verifyCtViews(browser) {
  return withCtOrder(async x => {
    const engineer = await x.browserClient(browser, 'engineer')
    const doctor = await x.browserClient(browser, 'doctor')
    const p = engineer.p, d = doctor.p
    const errors = [], axis0 = []
    let failAxial = true, autoGenerations = 0
    for (const page of [p, d]) page.on('pageerror', error => errors.push(error.message))
    p.on('response', response => {
      const url = new URL(response.url())
      if (url.pathname.endsWith('/imaging-plane') && url.searchParams.get('axis') === '0') axis0.push(response.status())
      if (url.pathname.endsWith('/reconstruction-generate')) autoGenerations++
    })
    await p.route('**/api/admin/business/imaging-plane?*', route => {
      if (failAxial && new URL(route.request().url()).searchParams.get('axis') === '0') {
        return route.fulfill({ status: 429, json: { error: '影像读取繁忙，请稍后重试。' } })
      }
      return route.fallback()
    })
    await engineer.go('workspace/' + x.recon.id)
    await p.locator('.view-0 [role=alert]').waitFor()
    await p.locator('[data-working-model] canvas').first().waitFor()
    const model = (await x.status()).model
    assert.equal(await p.locator('.source-slice-canvas:visible').count(), 2)
    assert.equal(await p.locator('[data-work-id]').getAttribute('data-work-id'), model.fileId)
    assert.equal(x.results().length, 0)
    assert.equal(model.annotations.length, 0)
    failAxial = false
    await p.locator('.view-0').getByRole('button', { name: '重试', exact: true }).click()
    await p.locator('.view-0 .source-slice-canvas:visible').waitFor({ timeout: 8000 })
    assert.deepEqual(axis0, [429, 200])
    assert.equal(await p.locator('.source-slice-canvas:visible').count(), 3)
    assert.equal(await p.locator('[data-working-model]').getAttribute('data-working-model'), model.fileId)
    await p.reload()
    await p.locator('[data-working-model] canvas').first().waitFor()
    assert.equal(await p.locator('[data-working-model]').getAttribute('data-working-model'), model.fileId)
    assert.equal(autoGenerations, 1)
    assert.deepEqual(await p.locator('.series-delivery-heading span').allTextContents(), ['影像序列', '分割结果', '提交成果'])
    assert.equal(await p.locator('[data-engineering-id]').count(), 0)
    console.log('PASS axial 429 recovered by retry, 3D retained, refresh uses one generation')

    await p.getByRole('button', { name: '提交审核', exact: true }).first().click()
    await p.locator('.result-submission-content').waitFor()
    assert.equal(await p.getByText(/关联标注/).count(), 0)
    await p.getByRole('button', { name: '确认提交审核', exact: true }).click()
    await p.locator('.result-submission-content').waitFor({ state: 'hidden' })
    const result = x.results().at(-1)
    assert.equal(result.fileHash, model.key)
    assert.equal(result.annotations.length, 0)
    await doctor.go('doctor/review/' + result.id + '/' + result.version)
    await d.locator('[data-tree-group=delivery] [aria-current=true]').waitFor()
    await d.locator('.professional-result-view canvas').first().waitFor()
    await d.getByRole('button', { name: '审核通过', exact: true }).click()
    await d.getByRole('button', { name: '确认通过', exact: true }).click()
    await d.locator('.t-dialog:visible').waitFor({ state: 'hidden' })
    const cadInput = x.tasks()[1].inputArtifact
    assert.equal(cadInput.id, result.id)
    assert.equal(cadInput.fileHash, model.key)
    await engineer.go('cad/' + x.cad.id)
    await p.locator('.cad-editor[data-task-id="' + x.cad.id + '"]').waitFor()
    await p.locator('.cad-webgl-host canvas').first().waitFor()
    await p.locator('.cad-load-overlay').waitFor({ state: 'hidden' })
    assert.equal(await p.locator('[data-node-kind=upstream-annotations]').count(), 0)
    await p.getByRole('button', { name: '显示', exact: true }).first().click()
    await p.getByText('显示所有对象', { exact: true }).first().waitFor()
    assert.equal(await p.getByText('上游标注', { exact: false }).count(), 0)
    assert.deepEqual(errors, [])
    console.log('PASS unannotated review and approval, CAD loaded with no empty group or switch')
    const evidence = {
      at: new Date().toISOString(), orderId: x.orderId, taskId: x.recon.id, fileId: model.fileId,
      fileHash: model.key, axis0, autoGenerations, retainedAfterRetryAndRefresh: true,
      doctorSelectedFormalModel: true, cadInput, deliveredMarks: result.annotations.length,
      upstreamGroup: false, upstreamSwitch: false, pageErrors: errors
    }
    const name = 'browser-ct-retry-unannotated.json'
    writeFileSync(join(x.run.directory, name), JSON.stringify(evidence, null, 2), { mode: 0o600 })
    x.run.keep(name)
    return evidence
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--browser')) {
    const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
    const browser = await chromium.launch({ headless: true })
    try { console.log(await verifyCtViews(browser)) } finally { await browser.close() }
  } else {
    await withCtOrder(verify, { separateCad: true })
  }
}
