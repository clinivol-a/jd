// Optional authorized STL, otherwise a reproducible dense engineering test piece.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { BoxGeometry, Mesh } from 'three'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { localFea } from '../server/unified/feaLocal.mjs'
import { UnifiedBusinessService } from '../server/unified/service.mjs'

const sample = process.env.CLINIVOL_QA_FEA_STL
const bytes = sample
  ? readFileSync(sample)
  : Buffer.from(new STLExporter().parse(new Mesh(new BoxGeometry(24, 12, 6, 80, 80, 80)), { binary: true }).buffer)
const service = new UnifiedBusinessService()
const actor = {
  id: 'local-dense-qa',
  name: '大模型验证',
  role: 'designer',
  status: 'approved',
  permissions: ['projects:own'],
  designPermissions: ['fea'],
}
const original = structuredClone(service.state)
const call = (action, body) =>
  localFea(service, actor, ['project', 'status'].includes(action) ? 'GET' : 'POST', 'fea-local-' + action, body)
let p = call('import', { name: sample ? basename(sample) : 'dense-box.stl', base64: bytes.toString('base64') })
const taskId = p.taskId
try {
  assert.ok(p.objects[0].triangles > 50000)
  assert.equal(p.previewReason, undefined)
  assert.equal(p.config.solver, 'cg')
  async function run(action) {
    call('run', { taskId, revision: p.revision, action })
    let job
    while (['preparing', 'running'].includes((job = call('status', { taskId }).job).status)) await wait(250)
    p = call('project', { taskId })
    if(p.job.status!=='completed')console.error(p.job.logs.join('\n'))
    assert.equal(p.job.status, 'completed', p.job.error)
    console.log(
      JSON.stringify({
        action,
        triangles: p.objects[0].triangles,
        check: p.check,
        job: p.job.status,
        nodes: p.mesh?.nodes.length / 3,
        tets: p.mesh?.elements.length / 4,
      }),
    )
  }
  await run('check')
  if (!sample || process.env.CLINIVOL_QA_FEA_MESH === '1') {
    assert.ok(p.check.valid, p.check.message)
    await run('mesh')
    assert.ok(p.mesh.nodes.length / 3 > 5000)
    assert.ok(p.mesh.elements.length / 4 > 25000)
  }
  assert.deepEqual(service.state, original)
} finally {
  call('close', { taskId })
}
