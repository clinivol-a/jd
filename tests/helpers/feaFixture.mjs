import { feaProject, feaSave, feaRun, feaStatus } from '../../server/unified/fea.mjs'
// Isolated engineering regression only. Never inject QA fixtures into a live service.
import { randomUUID } from 'node:crypto'
import { zlibSync } from 'fflate'
import { deliveryWorldMesh, deliveryStl } from '../../src/cad/cadDelivery.mjs'
import { uploadBusinessFile } from '../../server/unified/files.mjs'
import { reviewResult } from '../../server/unified/professionalReview.mjs'

export function boxObject(id = 'body', offset = 0) {
  const xyz = [-15, -5, -4, 15, -5, -4, 15, 5, -4, -15, 5, -4, -15, -5, 4, 15, -5, 4, 15, 5, 4, -15, 5, 4]
  // The first two faces are -X, the next two +X. 30 x 10 x 8 mm.
  const indices = [
    0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2,
  ]
  const bytes = Buffer.alloc(8 + 4 * (xyz.length + indices.length))
  bytes.writeUInt32LE(xyz.length)
  bytes.writeUInt32LE(indices.length, 4)
  xyz.forEach((x, i) => bytes.writeFloatLE(x, 8 + i * 4))
  indices.forEach((x, i) => bytes.writeUInt32LE(x, 8 + (i + xyz.length) * 4))
  return {
    id,
    name: offset ? '独立样件' : '拉伸试件',
    kind: 'generated',
    position: [0, offset, 0],
    rotation: [0, 0, 0],
    visible: true,
    locked: false,
    opacity: 1,
    color: '#dfd1b7',
    fillet: 0,
    holes: [],
    mesh: {
      format: 'cv-mesh-1',
      data: Buffer.from(zlibSync(bytes)).toString('base64'),
      positions: xyz.length,
      indices: indices.length,
    },
  }
}
export function axialConfig(objectId = 'body') {
  return {
    name: '轴向拉伸',
    objectId,
    size: 3,
    solver: 'direct',
    purpose: '线弹性静力回归验证',
    notes: '非临床工程测试',
    material: { name: '塑料', E: 1000, nu: 0 },
    loads: [{ id: 'force', name: '表面力', type: 'force', value: 80, direction: [1, 0, 0], faces: [2, 3] }],
    supports: [{ id: 'fixed', name: '固定约束', faces: [0, 1] }],
  }
}

export function prepareFeaOrder(
  service,
  {
    orderId = 'fea-order',
    businessNo = 'CV-2026-8001',
    designer,
    engineer,
    doctor,
    printer = engineer,
    doctorId,
    hospitalId,
    objects = [boxObject()],
    pendingStage,
  },
) {
  const projectId = orderId + '-project',
    taskIds = [0, 1, 2, 3].map((n) => orderId + '-t' + n)
  const now = new Date(service.now()).toISOString(),
    deadline = new Date(service.now() + 86400000 * 7).toISOString().slice(0, 10)
  const binding = service.state.doctorBindings.find((b) => b.accountId === doctor.id && b.status === 'verified')
  service.transaction(() => {
    if (service.state.orders.some((o) => o.id === orderId)) throw Error('需要新的隔离验收订单')
    service.state.orders.push({
      id: orderId,
      projectId,
      businessNo,
      doctorId: doctorId ?? binding.doctorId,
      hospitalId: hospitalId ?? binding.hospitalId,
      status: '处理中',
      version: 1,
      name: '工程样件验证',
      projectNameSnapshot: '工程样件验证',
      patientName: '非临床工程样件',
      plannedStages: ['三维重建', 'CAD设计', '有限元分析', '3D打印'],
      materials: [],
      created: now,
      updated: now,
      businessDate: now,
      confirmedDeliveryDate: deadline,
      quantity: 1,
    })
    service.state.projects.push({ id: projectId, orderId, taskIds, createdAt: now })
    taskIds.forEach((id, stage) =>
      service.state.tasks.push({
        id,
        orderId,
        projectId,
        stage,
        assignee: [designer.id, designer.id, engineer.id, printer.id][stage],
        upstreamId: taskIds[stage - 1] || null,
        status: stage ? '未开始' : '进行中',
        version: 1,
        plannedDate: deadline,
        updatedAt: now,
        review: [],
      }),
    )
  })
  const source = uploadBusinessFile(service, designer, {
    taskId: taskIds[0],
    file: {
      name: '源样件.stl',
      content: Buffer.from(deliveryStl([deliveryWorldMesh(boxObject())])).toString('base64'),
    },
  })
  function approve(stage, fields) {
    const id = taskIds[stage]
    const { resultId, resultVersion } = service.taskCommand(
      designer,
      {
        id,
        action: 'submit',
        version: service.state.tasks.find((t) => t.id === id).version,
        artifact: { id: randomUUID(), version: 'server', ...fields },
      },
      { requireFile: true },
    )
    if (stage === pendingStage) return { id: resultId, version: resultVersion }
    reviewResult(
      service,
      doctor,
      { id: resultId, resultVersion, version: 1, result: 'approved', reason: '隔离测试核对样件' },
      { authenticationEventId: 'isolated-fixture-auth' },
    )
    return { id: resultId, version: resultVersion }
  }
  const up = approve(0, { fileId: source.id })
  if (pendingStage === 0) return { orderId, taskIds }
  const start = (actor, stage) => {const t=service.state.tasks.find(t=>t.id===taskIds[stage]);service.taskCommand(actor,{id:t.id,action:'start',version:t.version})}
  start(designer,1)
  const cad = approve(1, {
    cadProject: {
      schema: 1,
      taskId: taskIds[1],
      upstreamModelId: up.id,
      upstreamVersion: up.version,
      objects: [{
        id: 'jaw', kind: 'reference', name: '参考模型', position: [0, 0, 0],
        locked: true, visible: true, color: '#dfd1b7', opacity: 1, material: '原始 STL 网格', fillet: 0, holes: [],
      }, ...objects],
      features: [],
      sketches: [],
      regions: [],
    },
    objectIds: objects.map((o) => o.id),
  })
  if(pendingStage!==1)start(engineer,2)
  return { orderId, businessNo, projectId, taskIds, taskId: taskIds[2], printTaskId: taskIds[3], cad }
}

export async function runAnalysis(service, actor, project, action, reportText) {
  const { taskId, revision } = project
  const { job } = feaRun(service, actor, { taskId, revision, action, reportText })
  const deadline = Date.now() + 125000
  for (;;) {
    const { job: next } = feaStatus(service, actor, { taskId })
    if (next.id !== job.id) throw Error('unexpected job')
    if (!['preparing', 'running'].includes(next.status)) break
    if (Date.now() > deadline) throw Error('analysis timeout')
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  return feaProject(service, actor, { taskId })
}
export async function solveAnalysis(service, actor, taskId) {
  const checked = await runAnalysis(service, actor, feaProject(service, actor, { taskId }), 'check')
  let p = feaSave(service, actor, { taskId, revision: checked.revision, config: axialConfig() })
  for (const action of ['mesh', 'solve', 'report']) {
    p = await runAnalysis(service, actor, p, action)
    if (p.job.status !== 'completed') throw Error(p.job.error || p.job.status)
  }
  return p
}
