import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import Module from 'manifold-3d'
import {BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3} from 'three'
import {adminHandler} from '../server/admin/http.mjs'
import {stlModel} from '../server/unified/files.mjs'
import {UnifiedBusinessService} from '../server/unified/service.mjs'
import {deliveryCandidate, deliveryStl, deliveryWorldMesh} from '../src/cad/cadDelivery.mjs'
import {loadTsModule} from './helpers/loadTsModule.mjs'

const engineer = {id:'engineer', role:'designer', name:'工程师', status:'approved', permissions:['projects:own','reconstruction','cad','fea']}
const doctor = {id:'doctor', role:'doctor', name:'医生', status:'approved', permissions:['professional:review'], reviewStages:[0,1]}
const outsider = {...doctor, id:'other-doctor'}
const api = '/api/admin/business/'

// The service has no backing directory. Only sessions and the HTTP transport are synthetic.
function fixture(t) {
  const doctors = [doctor, outsider]
  const service = new UnifiedBusinessService({directoryProvider:()=>({
    hospitals:[{id:'h', status:'已启用'}],
    doctors:doctors.map(d=>({id:'profile-'+d.id, hospitalId:'h', status:'审核通过'})),
    people:doctors.map(d=>({...d, role:'医生', status:'已启用'}))
  })})
  const state = service.state
  state.doctorBindings = doctors.map(d=>({id:'bind-'+d.id, accountId:d.id, doctorId:'profile-'+d.id, hospitalId:'h', status:'verified', verifiedBy:'admin', verifiedAt:new Date().toISOString()}))
  state.orders = [{id:'o', businessNo:'CV-2026-0099', projectId:'p', doctorId:'profile-doctor', hospitalId:'h', status:'处理中', version:1, materials:[], plannedStages:['三维重建','CAD设计','有限元分析']}]
  state.projects = [{id:'p', orderId:'o', taskIds:['t0','t1','t2']}]
  state.tasks = [0,1,2].map(stage=>({id:'t'+stage, orderId:'o', projectId:'p', stage, assignee:engineer.id, upstreamId:stage?'t'+(stage-1):null, status:stage?'未开始':'进行中', version:1, review:[]}))
  const accounts = [engineer, ...doctors]
  const auth = {
    mode:'local', demoMode:true, device:id=>({id}), require:device=>accounts.find(a=>a.id===device.id),
    audit:accounts.map(a=>({id:'login-'+a.id, type:'login', accountId:a.id, deviceId:a.id}))
  }
  const origin = 'http://localhost'
  const handle = adminHandler(auth, {shared:service}, {origin})
  let actor = engineer
  t.mock.method(globalThis, 'fetch', async (url, options={})=>{
    const req = {
      method:options.method||'GET', url,
      headers:{...Object.fromEntries(new Headers(options.headers)), origin, cookie:'cv_auth_device='+actor.id},
      async *[Symbol.asyncIterator](){if(options.body) yield options.body}
    }
    const headers = new Headers()
    let payload
    const res = {statusCode:200, setHeader:(k,v)=>headers.set(k,v), end:data=>{payload=data}}
    await handle(req, res)
    return new Response(payload, {headers, status:res.statusCode})
  })
  return {service, as:account=>{actor=account}}
}

async function post(action, body) {
  const response = await fetch(api+action, {method:'POST', headers:{'X-CliniVol-Request':'1'}, body:JSON.stringify(body)})
  const result = await response.json()
  assert.equal(response.status, 200, action+': '+result.error)
  return result
}

// Probe the actual material. Three holes must be open, with bridges and the disabled fourth site intact.
function checkHoles(mesh, [x,y,z], cut=true) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(mesh.positions,3))
  geometry.setIndex(mesh.indices)
  const object = new Mesh(geometry, new MeshBasicMaterial({side:DoubleSide}))
  const solid = (dx,dy)=>new Raycaster(new Vector3(x+dx,y+dy,z+10), new Vector3(0,0,-1)).intersectObject(object).length>0
  try {
    for(const dx of [-15,0,15]) assert.equal(solid(dx,0), !cut, 'cut site '+dx)
    for(const dx of [-8,8]) assert.ok(solid(dx,0), 'intervening material')
    assert.ok(solid(0,12), 'disabled site')
  } finally {geometry.dispose(); object.material.dispose()}
}

// Build the doctor's visible Three.js geometry with the real scene updater, excluding DOM styling and WebGL.
function verifyReviewScene(CadScene, cad, origin, bytes) {
  const scene = Object.assign(Object.create(CadScene.prototype), {
    designs:new Group(), sketches:new Group(), selection:new Group(), applyEdges(){}
  })
  const objects = cad.project.objects.map(o=>({...o, locked:true, visible:cad.submittedIds.includes(o.id)}))
  scene.update({...cad.project,objects}, null)
  scene.designs.updateMatrixWorld(true)
  const visible = []
  scene.designs.traverseVisible(node=>{if(node.isMesh) visible.push(node)})
  assert.deepEqual(visible.map(m=>m.userData.objectId),cad.submittedIds)
  const [mesh] = visible
  const geometry = mesh.geometry.applyMatrix4(mesh.matrixWorld)
  try {
    checkHoles({positions:geometry.attributes.position.array, indices:Array.from(geometry.index.array)}, [0,0,0])
    // Keep the origin offset at full precision until STL encoding, as in deliveryWorldMesh.
    const positions = Array.from(geometry.attributes.position.array, (n,i)=>n+origin[i%3])
    const stl = deliveryStl([{positions, indices:geometry.index.array}])
    assert.deepEqual(Buffer.from(stl),bytes)
  } finally {geometry.dispose(); mesh.material.dispose()}
}

test('confirmed batch delivers one real three-hole shell unchanged to the assigned doctor and downstream task', async t=>{
  const {as,service} = fixture(t)
  const {readCadPreview,readCadReview} = await loadTsModule('src/cad/cadLoading.ts')
  const signal = new AbortController().signal
  const origin = [100,200,300]
  const plane = {positions:[70,180,300,130,180,300,130,220,300,70,220,300], indices:[0,1,2,0,2,3]}
  const file = await post('result-upload', {taskId:'t0',file:{name:'sample.stl', content:Buffer.from(deliveryStl([plane])).toString('base64')}})
  await post('task', {id:'t0', version:1, action:'submit', artifact:{id:'source',version:'server',fileId:file.id}})
  async function approve(artifact) {
    as(doctor)
    await post('review-result', {id:artifact.id, resultVersion:artifact.version, version:artifact.revision, result:'approved'})
  }
  await approve(service.state.artifacts.at(-1))
  as(engineer)
  const reference = service.state.tasks[1].inputArtifact
  const source = await readCadPreview(reference, signal)
  source.positions = source.positions.map((n,i)=>n-origin[i%3])

  const {executeMedicalGeometry} = await loadTsModule('src/cad/medicalGeometry.ts')
  const {unpackMesh} = await loadTsModule('src/cad/medicalMesh.ts')
  const {medicalPatternPresets} = await loadTsModule('src/cad/medicalPatterns.ts')
  const kernel = await Module()
  kernel.setup()
  const base = {source, faces:[0,1], regionPoints:[]}
  const shell = executeMedicalGeometry({...base,tool:'fit-body',values:{thickness:2,offset:0}}, kernel)
  const items = ['rectangle','circle','heart','star'].map((id,i)=>{
    const {pattern,name} = medicalPatternPresets.find(p=>p.id===id)
    return {id:'cut-'+id, enabled:i!==3, values:{pattern, _patternSource:id, _patternName:name, position:['-15,0,2','0,0,2','15,0,2','0,12,2'][i], axis:'0,0,1', width:4+i, length:5+i, depth:4, rotation:i*15}}
  })
  const cut = executeMedicalGeometry({...base, tool:'hollow', values:{}, hollowBatch:items, target:unpackMesh(shell.mesh), medical:shell.medical}, kernel)
  checkHoles(unpackMesh(shell.mesh), [0,0,0], false)
  checkHoles(unpackMesh(cut.mesh), [0,0,0])

  const {hollowBatchFeatures} = await loadTsModule('src/cad/hollowBatch.ts')
  const {objectFeatureGroups,featureDisplayName,recipeStepForFeature} = await loadTsModule('src/cad/cadTree.ts')
  const {cadHistoryReducer} = await loadTsModule('src/cad/useCadHistory.ts')
  const {initialCadProject,saveCadProject,readCadProject} = await loadTsModule('src/cad/cadProject.ts')
  const before = initialCadProject('t1',reference.id,reference.version)
  const body = {...before.objects[0], id:'body', name:'支具壳体', kind:'generated', locked:false, mesh:shell.mesh, medical:shell.medical}
  before.objects.push(body)
  const confirmed = {...body, mesh:cut.mesh, medical:cut.medical}
  assert.ok(deliveryCandidate(confirmed))
  const after = {...before, objects:[before.objects[0],confirmed], features:hollowBatchFeatures(body.id,items,cut), selectedId:body.id}
  const history = cadHistoryReducer({present:before,past:[],future:[]}, {type:'commit',update:after,at:1})
  const undo = cadHistoryReducer(history, {type:'undo'})
  assert.deepEqual(undo.present,before)
  const redo = cadHistoryReducer(undo, {type:'redo'})
  const values = new Map()
  const storage = {getItem:k=>values.get(k)??null, setItem:(k,v)=>values.set(k,v)}
  saveCadProject(redo.present,storage)
  const cadProject = readCadProject('t1',reference.id,reference.version,storage)
  const ids = items.filter(i=>i.enabled).map(i=>i.id)
  assert.deepEqual(cadProject.features.map(f=>f.id),ids)
  assert.equal(cadProject.objects[1].mesh.data,cut.mesh.data)
  const groups = objectFeatureGroups(cadProject,body.id)
  assert.deepEqual(groups.map(g=>g.name),['透气镂空'])
  assert.deepEqual(groups[0].features.map(f=>featureDisplayName(cadProject,f)),['透气孔','透气孔','透气孔'])
  for(const feature of groups[0].features) {
    const {step} = recipeStepForFeature(cadProject,cadProject.objects[1],feature)
    assert.equal(step.values._featureId,feature.id)
    assert.deepEqual(step.values,feature.parameters)
  }
  const submitted = await post('cad-submit', {id:'t1',version:service.state.tasks[1].version, artifact:{id:'batch',version:'server',cadProject,objectIds:[body.id]}})
  const result = {id:submitted.resultId, version:submitted.resultVersion}
  const artifact = service.state.artifacts.at(-1)
  assert.equal(artifact.reviewerId,doctor.id)
  assert.ok(!artifact.simulated)
  const query = '?resultId='+result.id+'&version='+result.version
  const downstream = api+'task-input-preview?taskId=t2'
  assert.equal((await fetch(downstream)).status,409)
  as(doctor)
  assert.equal((await fetch(api+'result-preview'+query+'-missing')).status,404)
  const response = await fetch(api+'result-file'+query)
  assert.equal(response.status,200)
  const bytes = Buffer.from(await response.arrayBuffer())
  const hash = createHash('sha256').update(bytes).digest('hex')
  assert.equal(hash,artifact.fileHash)
  assert.deepEqual(bytes, Buffer.from(deliveryStl([deliveryWorldMesh(confirmed,origin)])))
  const formal = stlModel(bytes)
  checkHoles(formal,origin)
  const {CadScene} = await loadTsModule('src/cad/CadScene.ts')
  for(const locked of [false,true]) {
    if(locked) await approve(artifact)
    as(outsider)
    for(const action of ['result-preview','result-file']) assert.equal((await fetch(api+action+query)).status,403)
    as(doctor)
    const {cad} = await readCadReview(result,signal)
    assert.equal(cad.locked,locked)
    assert.equal(cad.reviewStatus,locked?'审核通过':'待审核')
    assert.deepEqual(cad.origin,origin)
    assert.deepEqual(cad.submittedIds,[body.id])
    assert.deepEqual(cad.objects.map(o=>[o.objectId,o.fileHash]),[[body.id,hash]])
    const reviewed = cad.project.objects.find(o=>o.id===body.id)
    assert.deepEqual(reviewed.medical.steps.filter(s=>s.tool==='hollow').map(s=>s.values._featureId),ids)
    verifyReviewScene(CadScene,cad,origin,bytes)
  }
  as(engineer)
  const unlocked = await fetch(downstream)
  assert.equal(unlocked.status,200)
  const input = await unlocked.json()
  assert.equal(input.source.fileHash,hash)
  assert.equal(input.models.length,1)
  assert.deepEqual(input.models[0].model,formal)
  t.diagnostic('Three enabled cuts, one submitted shell, '+formal.indices.length/3+' STL triangles, SHA-256 '+hash)
})
