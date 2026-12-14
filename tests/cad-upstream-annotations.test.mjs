import assert from 'node:assert/strict'
import * as T from 'three'
import test from 'node:test'
import {build} from 'esbuild'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {stlModel} from '../server/unified/files.mjs'
import {deliveryCenter, deliveryStl} from '../src/cad/cadDelivery.mjs'

// Bundle TS in memory so the checks need no QA database or temporary runtime.
async function load(file) {
  const result = await build({entryPoints:['src/cad/'+file], bundle:true, write:false,
    platform:'node', format:'esm', jsx:'automatic', loader:{'.css':'empty'}, define:{'import.meta.env.DEV':'false'},
    plugins:[{name:'esm-imports',setup(builder){
      builder.onResolve({filter:/^[a-z]/},args=>args.kind==='entry-point'?null:{path:import.meta.resolve(args.path),external:true})
    }}]})
  return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
}
const {readCadReference,readCadReview} = await load('cadLoading.ts')
const {CadScene} = await load('CadScene.ts')
const {annotationAt,AnnotationOverlay} = await load('AnnotationOverlay.tsx')
const {annotationDisplay,annotationInfo,CadUpstreamAnnotations} = await load('CadUpstreamAnnotations.tsx')

// An asymmetric, off-origin engineering triangle. Re-read the binary STL as served.
const points = [[-142.25,52.125,312],[-122.25,52.125,312],[-118,83,337]]
const mesh = stlModel(Buffer.from(deliveryStl([{positions:points.flat(),indices:[0,1,2]}])))
const source = {id:'approved',version:'V02',taskId:'reconstruction',projectId:'project',orderId:'order',fileId:'stl',fileHash:mesh.resultKey}
const reconstruction = {assetId:'ct', seriesId:'series', coordinateSystem:'LPS', units:'mm'}
const item = {id:'mark',name:'距离测量',type:'distance',points:points.slice(0,2),value:20,unit:'mm',deliver:true,
  ...reconstruction,taskId:source.taskId,fileId:source.fileId,fileHash:source.fileHash,resultId:source.id,resultVersion:source.version,
  sourceFileId:'original',sourceFileHash:'original-hash'}
const approved = {...source, locked:true,reviewStatus:'审核通过',reconstruction,
  models:[{fileId:item.sourceFileId,fileHash:item.sourceFileHash,name:'原始模型.stl',reconstruction}],annotations:[item]}

test('CAD loads only delivered annotations of this locked order, version, file, source object and series', async t=>{
  const signal = new AbortController().signal
  const data={artifact:structuredClone(approved),file:{id:source.fileId,sha256:mesh.resultKey,name:'正式成果.stl'},model:mesh}
  t.mock.method(globalThis,'fetch',async()=>Response.json(data))
  const result=await readCadReference(source,signal)
  assert.deepEqual(result.model,mesh)
  assert.equal(result.name,data.file.name)
  assert.deepEqual(result.annotations,[{...item,sourceName:'原始模型.stl'}])
  for(const mismatch of [{deliver:false},{resultVersion:'V01'},{resultId:'old'},{taskId:'other'},
      {fileHash:'old'},{fileId:'old'},{sourceFileHash:'other'},{seriesId:'other'},
      {coordinateSystem:'RAS'},{units:'cm'},{unit:'cm'},{points:[[1,2]]}]){
    data.artifact.annotations=[{...item,...mismatch}]
    const loaded=await readCadReference(source,signal)
    assert.deepEqual(loaded.annotations,[])
    assert.deepEqual(loaded.model,mesh)
  }
  delete data.artifact.annotations
  assert.deepEqual((await readCadReference(source,signal)).annotations,[])
  for(const mismatch of [{orderId:'other'},{version:'V01'},{locked:false},{reviewStatus:'待审核'}]){
    data.artifact={...approved,...mismatch}
    await assert.rejects(readCadReference(source,signal),e=>e.issue.code==='source-mismatch')
  }
})

test('reopening a CAD submission verifies its exact upstream reference without treating marks as CAD objects',async t=>{
  const signal=new AbortController().signal,artifact={id:'cad',version:'V01'}
  const cad={reference:approved,referenceModel:mesh,project:{upstreamModelId:source.id,upstreamVersion:source.version,objects:[]}}
  t.mock.method(globalThis,'fetch',async()=>Response.json({artifact,cad,model:mesh}))
  const loaded=await readCadReview(artifact,signal,source)
  assert.deepEqual(loaded.annotations[0].points,item.points)
  assert.deepEqual(loaded.cad.project,cad.project)
  assert.deepEqual((await readCadReview(artifact,signal)).annotations,[])
  cad.project.upstreamVersion='V01'
  await assert.rejects(readCadReview(artifact,signal,source),e=>e.issue.code==='source-mismatch')
})

test('annotation projection follows the same centered mesh and camera, and focus puts its anchor at the viewport center',()=>{
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(mesh.positions,3))
  geometry.setIndex(mesh.indices)
  geometry.computeBoundingSphere()
  const modelCenter=geometry.boundingSphere.center.clone()
  assert.deepEqual(modelCenter.toArray(),deliveryCenter(mesh))
  geometry.translate(...modelCenter.clone().negate().toArray())
  const jaw=new T.Mesh(geometry)
  jaw.position.set(2,-3,4)
  jaw.rotation.set(.3,.4,.2)
  const host={clientWidth:800,clientHeight:600}
  for (const camera of [new T.OrthographicCamera(-100,100,75,-75,.1,3000),new T.PerspectiveCamera(40,4/3,.1,3000)]) {
    const target=new T.Vector3()
    camera.position.set(120,-205,115)
    camera.up.set(0,0,1)
    const controls={target,update:()=>camera.lookAt(target)}
    controls.update()
    const scene=Object.assign(Object.create(CadScene.prototype),{host,jaw,camera,controls,modelCenter,views:[],frustumHeight:150,
      renderer:{setSize(){}},cameraChanged(){}})
    const project=scene.referenceProjection()
    for(const [i,p] of points.entries()){
      const visible=jaw.localToWorld(new T.Vector3().fromBufferAttribute(geometry.getAttribute('position'),i)).project(camera)
      const [x,y]=project(p)
      assert.ok(Math.hypot(x-(visible.x+1)*400,y-(1-visible.y)*300)<1e-8)
    }
    scene.focusReferenceAnnotation([points[0]])
    const [x,y]=scene.referenceProjection()(points[0])
    assert.ok(Math.hypot(x-400,y-300)<1e-8)
    scene.focusReferenceAnnotation(item.points)
    const midpoint=points[0].map((n,i)=>(n+points[1][i])/2)
    const [mx,my]=scene.referenceProjection()(midpoint)
    assert.ok(Math.hypot(mx-400,my-300)<1e-8)
    assert.equal(scene.views.length,2)
  }
  geometry.dispose()
  jaw.material.dispose()
})

test('shared overlay draws partial drafts, measurements and closed boundaries, with read-only CAD tree selection',()=>{
  const project=([x,y])=>[x+200,y+100]
  const annotations=[item,{...item,id:'region',type:'boundary',points,value:undefined,unit:undefined}]
  const draw=rows=>renderToStaticMarkup(createElement(AnnotationOverlay,{annotations:rows,project,selectedId:item.id}))
  assert.equal(draw([]),'')
  assert.match(draw(annotations),/20 mm/)
  assert.match(draw(annotations),/Z"/)
  assert.match(draw([{...item,points:[points[0]],value:undefined}]),/data-point-index="0"/)
  assert.equal(annotationAt([item],project,68,152).id,item.id)
  assert.equal(annotationAt([item],project,68,200),undefined)
  const tree=rows=>renderToStaticMarkup(createElement(CadUpstreamAnnotations,{annotations:rows,enabled:true,expanded:true,hiddenIds:[],selectedId:item.id}))
  assert.equal(tree([]),'')
  assert.match(tree([item]),/隐藏距离测量/)
  assert.doesNotMatch(tree([item]),/input|编辑|删除|重命名/)
  assert.deepEqual(Object.fromEntries(annotationInfo(item).fields)['来源'],'三维重建 · V02')
})

test('CAD view toggles preserve per-item choices across reloads and reset on a new upstream version',()=>{
  const rows=[item,{...item,id:'other'}], snapshot=structuredClone(rows)
  const display=(saved,scope='v2')=>annotationDisplay(rows,scope,saved)
  const oneHidden=display().toggle(item.id)
  assert.deepEqual(display(oneHidden).visible,[rows[1]])
  const off=display(oneHidden).toggle()
  assert.deepEqual(display(off).visible,[])
  assert.deepEqual(display(JSON.parse(JSON.stringify(off))).toggle(),oneHidden)
  assert.deepEqual(display(off,'v3').visible,rows)
  const bothHidden=display(off).toggle('other')
  assert.deepEqual(display(display(bothHidden).toggle()).visible,[])
  assert.deepEqual(rows,snapshot)
  assert.deepEqual(Object.keys(bothHidden).sort(),['enabled','hiddenIds','scope'])
})
