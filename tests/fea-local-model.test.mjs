import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import { adminHandler } from '../server/admin/http.mjs'
import { UnifiedBusinessService } from '../server/unified/service.mjs'
import { feaProject } from '../server/unified/fea.mjs'
import { localFea } from '../server/unified/feaLocal.mjs'
import { deliveryStl, deliveryWorldMesh } from '../src/cad/cadDelivery.mjs'
import { boxObject, axialConfig } from './helpers/feaFixture.mjs'

const engineer = {
  id: 'analyst',
  name: '工程师',
  status: 'approved',
  role: 'designer',
  permissions: ['projects:own'],
  designPermissions: ['fea'],
}
const file = { name: '试件.STL', base64: Buffer.from(deliveryStl([deliveryWorldMesh(boxObject())])).toString('base64') }
const caseRef = ({ taskId, caseId, revision }) => ({ taskId, caseId, revision })
function setup() {
  const service = new UnifiedBusinessService()
  const call = (action, body, actor = engineer) =>
    localFea(
      service,
      actor,
      ['project', 'status', 'file'].includes(action) ? 'GET' : 'POST',
      'fea-local-' + action,
      body,
    )
  return { service, call }
}

test('demo-only HTTP import requires a designer with FEA access and cannot submit business results', async () => {
  const { service } = setup()
  const snapshot = structuredClone(service.state)
  const origin = 'http://localhost'
  const auth = { mode: 'local', demoMode: true, audit: [], device: () => ({ id: 'device' }), require: () => engineer }
  const handler = adminHandler(auth, { shared: service }, { origin })
  async function post(action, body) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      method: 'POST',
      url: '/api/admin/business/' + action,
      headers: { origin, cookie: 'cv_auth_device=local', 'x-clinivol-request': '1' },
    })
    const res = {
      statusCode: 200,
      setHeader() {},
      end(data) {
        this.data = JSON.parse(data)
      },
    }
    await handler(req, res)
    return res
  }
  auth.demoMode = false
  assert.equal((await post('fea-local-import', file)).statusCode, 404)
  auth.demoMode = true
  for (const unauthorized of [
    { role: 'doctor' },
    { permissions: [] },
    { designPermissions: ['cad'] },
    { status: 'disabled' },
  ]) {
    auth.require = () => ({ ...engineer, ...unauthorized })
    assert.equal((await post('fea-local-import', file)).statusCode, 403)
  }
  auth.require = () => engineer
  const { taskId } = (await post('fea-local-import', file)).data
  assert.match(taskId, /^local-fea-/)
  assert.equal((await post('fea-local-submit', { taskId })).statusCode, 404)
  assert.ok((await post('fea-submit', { id: taskId, revision: 0, version: 1 })).statusCode >= 400)
  assert.equal((await post('fea-local-close', { taskId })).data.closed, true)
  assert.deepEqual(service.state, snapshot)
})

test('dense local STL keeps the analysis tools and configuration editable', () => {
  const { call } = setup()
  const dense = Buffer.alloc(84 + 78506 * 50)
  dense.writeUInt32LE(78506, 80)
  const preview = call('import', { ...file, base64: dense.toString('base64') })
  const { taskId, revision } = preview
  assert.equal(preview.objects[0].triangles, 78506)
  assert.equal(preview.previewReason, undefined)
  assert.equal(preview.config.solver, 'cg')
  for (const analysisType of ['nonlinear-static', 'modal', 'harmonic', 'transient', 'unknown', null]) {
    assert.throws(() => call('save', { taskId, revision, config: { ...preview.config, analysisType } }), {
      status: 422,
    })
  }
  const saved = call('save', { taskId, revision, config: { ...preview.config, name: '大模型试算' } })
  assert.equal(saved.config.name, '大模型试算')
  call('close', { taskId })
})

test('local model accepts named drafts for known analysis types without enabling unsupported solvers', () => {
  const { call, service } = setup()
  const snapshot = structuredClone(service.state)
  let p = call('import', file)
  const add = (analysisType, name) => call('case', { ...caseRef(p), operation: 'create', analysisType, name })
  assert.throws(() => add('unknown', '无效类型'), { status: 422 })
  assert.throws(() => add('modal', '  '))
  assert.throws(() => add('modal', p.config.name))
  for (const type of ['modal', 'nonlinear-static', 'harmonic', 'transient']) {
    const prev = p
    p = add(type, type + ' 试算')
    assert.notEqual(p.caseId, prev.caseId)
    assert.ok(p.revision > prev.revision)
    assert.equal(p.config.analysisType, type)
    assert.equal(p.config.objectId, prev.config.objectId)
    assert.equal(p.cases.length, prev.cases.length + 1)
    assert.ok(p.cases.some((c) => c.caseId === p.caseId && c.analysisType === type && c.name === type + ' 试算'))
    assert.throws(() => call('run', { ...caseRef(p), action: 'solve' }), { status: 422 })
  }
  call('close', { taskId: p.taskId })
  assert.deepEqual(service.state, snapshot)
})

test('STL validation, independent model sessions, ownership, quotas, cancellation and close', () => {
  const { service, call } = setup()
  const oversized = Buffer.alloc(84 + 1000001 * 50)
  oversized.writeUInt32LE(1000001, 80)
  for (const invalid of [
    { name: '../x.stl' },
    { name: 'a.obj' },
    { base64: '!' },
    { base64: 'YWJj' },
    { base64: oversized.toString('base64') },
    { base64: 'A'.repeat(28 * 1024 ** 2) },
  ]) {
    assert.throws(
      () => call('import', { ...file, ...invalid }),
      (e) => [413, 422].includes(e.status),
    )
  }
  const ascii = Buffer.from(
    'solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid a',
  )
  const p = call('import', { ...file, base64: ascii.toString('base64') })
  assert.equal(p.objects[0].triangles, 1)
  const { taskId } = p
  const second = call('import', file)
  assert.notEqual(second.taskId, taskId)
  assert.throws(() => feaProject(service, engineer, { taskId }))
  assert.throws(() => setup().call('project', { taskId }), { status: 404 })
  assert.throws(() => call('project', { taskId }, { ...engineer, designPermissions: [] }), { status: 403 })
  for (const key of ['project', 'status', 'file', 'close', 'save', 'cancel', 'run', 'case']) {
    assert.throws(() => call(key, { taskId }, { ...engineer, id: 'another' }), { status: 404 })
  }
  const active = call('run', { taskId, action: 'check', revision: 0 })
  assert.throws(() => call('cancel', { taskId, jobId: 'wrong' }), { status: 409 })
  assert.equal(call('cancel', { taskId, jobId: active.job.id }).job.status, 'cancelled')
  const sessions = [p, second, call('import', file), call('import', file)]
  assert.throws(() => call('import', file), { status: 429 })
  for (const s of sessions) call('close', { taskId: s.taskId })
  assert.throws(() => call('project', { taskId }), { status: 404 })
})

test(
  'local model uses the real mesh, solver and PDF pipeline without a business order',
  { timeout: 120000 },
  async () => {
    const { call, service } = setup()
    const snapshot = structuredClone(service.state)
    let p = call('import', file)
    const { taskId } = p
    assert.equal(p.source.units, 'mm')
    assert.equal(p.source.coordinateSystem, '模型坐标')
    assert.equal(p.source.version, '本地测试')
    const config = axialConfig(p.config.objectId)
    const save = () => call('save', { taskId, revision: p.revision, config })
    const run = async (action) => {
      call('run', { taskId, revision: p.revision, action })
      while (['preparing', 'running'].includes(call('status', { taskId }).job.status)) await wait(50)
      p = call('project', { taskId })
      assert.equal(p.job.status, 'completed', p.job.error)
    }
    assert.throws(save, { status: 422 })
    await run('check')
    assert.ok(p.check.valid)
    p = save()
    assert.throws(() => call('run', { taskId, revision: 0, action: 'mesh' }), { status: 409 })
    await run('mesh')
    await run('solve')
    assert.ok(Math.abs(p.solution.maxStress - 1) < 1e-6)
    assert.ok(Math.abs(p.solution.maxDisplacement - 0.03) < 1e-6)
    await run('report')
    const data = JSON.parse(call('file', { taskId, kind: 'data' }).bytes)
    assert.ok(data.meta.local && data.source.local)
    assert.equal(data.meta.cadVersion, undefined)
    const report = call('file', { taskId, kind: 'report' })
    assert.match(report.file.name, /本地测试/)
    assert.ok(report.bytes.subarray(0, 5).equals(Buffer.from('%PDF-')))
    const solved = p
    p = call('case', { ...caseRef(p), operation: 'create', analysisType: 'linear-static', name: '弯曲' })
    assert.ok(!p.mesh && !p.solution && !p.report)
    assert.throws(() => call('file', { taskId, kind: 'report' }), { status: 404 })
    const other = call('save', { ...caseRef(p), config: { ...p.config, size: 4 } })
    const activate = (current, targetId) => call('case', { ...caseRef(current), operation: 'activate', targetId })
    p = activate(other, solved.caseId)
    assert.ok(p.revision > other.revision)
    assert.deepEqual(p.solution, solved.solution)
    assert.throws(() => call('file', { taskId, kind: 'report', caseId: other.caseId }), { status: 409 })
    assert.deepEqual(call('file', { taskId, kind: 'report' }).bytes, report.bytes)
    assert.throws(() => activate(solved, other.caseId), { status: 409 })
    const remove = (current, targetId) => call('case', { ...caseRef(current), operation: 'delete', targetId })
    const draft = call('case', { ...caseRef(p), operation: 'create', analysisType: 'nonlinear-static', name: '非线性工况' })
    p = remove(draft, draft.caseId)
    assert.equal(p.caseId, other.caseId)
    p = activate(p, solved.caseId)
    const extra = call('case', { ...caseRef(p), operation: 'create', analysisType: 'linear-static', name: '另一工况' })
    p = remove(activate(extra, solved.caseId), extra.caseId)
    assert.deepEqual(p.solution, solved.solution)
    assert.deepEqual(call('file', { taskId, kind: 'report' }).bytes, report.bytes)
    assert.throws(() => activate(p, extra.caseId), { status: 404 })
    config.size = 5
    p = save()
    assert.ok(p.stale && !p.mesh && !p.solution && !p.report)
    assert.throws(() => call('file', { taskId, kind: 'data' }), { status: 404 })
    assert.equal(activate(p, other.caseId).config.size, 4)
    call('close', { taskId })
    assert.deepEqual(service.state, snapshot)
  },
)

test('session expires after one hour without use', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { call } = setup()
  const { taskId } = call('import', file)
  t.mock.timers.tick(59 * 60000)
  assert.ok(call('project', { taskId }))
  t.mock.timers.tick(61 * 60000)
  assert.throws(() => call('project', { taskId }), { status: 404 })
})
