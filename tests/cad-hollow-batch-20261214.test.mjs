import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createRequire} from 'node:module'
import {build} from 'esbuild'
import Module from 'manifold-3d'
import * as THREE from 'three'

const require=createRequire(import.meta.url)
async function load(path){
 const result=await build({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'})
 const m={exports:{}}
 new Function('require','module','exports',result.outputFiles[0].text)(require,m,m.exports)
 return m.exports
}
const geo=await load('src/cad/medicalGeometry.ts'),codec=await load('src/cad/medicalMesh.ts')
const {medicalPatternPresets:presets}=await load('src/cad/medicalPatterns.ts')
const {editedMedicalRecipe}=await load('src/cad/cadTree.ts')
const k=await Module()
k.setup()
const plane={positions:[-30,-30,0,30,-30,0,30,30,0,-30,30,0],indices:[0,1,2,0,2,3]}
const run=(tool,values,object,extra={})=>geo.executeMedicalGeometry({tool,values,source:plane,faces:[0,1],regionPoints:[],target:object&&codec.unpackMesh(object.mesh),medical:object?.medical,...extra},k)
const shell=()=>run('fit-body',{thickness:2,offset:0})
const item=(id,x,preset=0,patch={})=>({id,enabled:true,values:{position:[x,0,2].join(','),axis:'0,0,1',width:6,length:4,rotation:0,depth:4,pattern:presets[preset].pattern,_patternName:presets[preset].name,...patch}})
const batch=(base,...hollowBatch)=>run('hollow',{},base,{hollowBatch})
const three=()=>[item('a',-15),item('b',0,1,{width:9,length:8,rotation:30}),item('c',15,2,{width:8,length:9,rotation:-17})]
function volume(object){
 const m=codec.unpackMesh(object.mesh),solid=new k.Manifold(new k.Mesh({numProp:3,vertProperties:new Float32Array(m.positions),triVerts:new Uint32Array(m.indices)}))
 try{assert.equal(solid.status(),'NoError');return solid.volume()}finally{solid.delete()}
}
function isThrough(object,x,y=0){
 const m=codec.unpackMesh(object.mesh),geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(m.positions,3))
 geometry.setIndex(m.indices)
 const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}))
 try{return !new THREE.Raycaster(new THREE.Vector3(x,y,10),new THREE.Vector3(0,0,-1)).intersectObject(mesh).length}
 finally{geometry.dispose();mesh.material.dispose()}
}

test('one three-pattern cut changes the actual solid, carries individual placements and leaves its source untouched',()=>{
 const base=shell(),items=three(),before=structuredClone({base,items}),result=batch(base,...items)
 assert.deepEqual({base,items},before)
 assert.deepEqual(result.medical.steps.map(s=>s.values._featureId),['a','b','c'])
 assert.deepEqual(result.medical.steps.map(s=>s.values.pattern),items.map(i=>i.values.pattern))
 assert.equal(result.medical.steps[1].values.rotation,30)
 assert(volume(result)<volume(base))
 for(const x of [-15,0,15])assert(isThrough(result,x))
 for(const x of [-25,-8,8,25])assert(!isThrough(result,x))
 const replay=run('replay',{thickness:2},result,{medical:JSON.parse(JSON.stringify(result.medical))})
 assert.equal(replay.mesh.data,result.mesh.data)
})

test('editing only the middle hole, deleting it and changing shell thickness preserve the other through cuts',()=>{
 const initial=batch(shell(),...three())
 const changed=editedMedicalRecipe(initial.medical,{...initial.medical.steps[1].values,position:'0,15,2',length:6,width:5},1)
 const edited=run('replay',{thickness:2},initial,{medical:changed})
 for(const x of [-15,15])assert(isThrough(edited,x))
 assert(!isThrough(edited,0));assert(isThrough(edited,0,15))
 assert.equal(edited.medical.steps[1].anchors.position.outer,true)
 const thickEdited=run('thickness',{thickness:3.5},edited)
 assert(isThrough(thickEdited,0,15));assert(isThrough(thickEdited,15))
 assert.deepEqual([edited.medical.steps[0],edited.medical.steps[2]],[initial.medical.steps[0],initial.medical.steps[2]])
 const removed=run('replay',{thickness:2},edited,{medical:{...edited.medical,steps:edited.medical.steps.filter(s=>s.values._featureId!=='b')}})
 assert(!isThrough(removed,0,15))
 assert.deepEqual(removed.medical.steps.map(s=>s.values._featureId),['a','c'])
 const thicker=run('thickness',{thickness:3},removed)
 assert(isThrough(thicker,-15));assert(isThrough(thicker,15));assert(!isThrough(thicker,0))
 assert(volume(thicker)>volume(removed))
})

test('disabled rows skip validation and never become geometry or recipes, including duplicate names',()=>{
 const base=shell(),items=three()
 items[1]={id:'disabled',enabled:false,values:{}}
 const result=batch(base,...items)
 assert.equal(result.medical.steps.length,2);assert(!isThrough(result,0))
 assert.throws(()=>batch(base),/至少启用/)
 assert.throws(()=>batch(base,items[1]),/至少启用/)
 assert.throws(()=>batch(base,items[0],items[0]),/第 2 项.*重复/)
 assert.throws(()=>batch(result,item('a',8)),/标识无效或重复/)
})

test('failed row reports the original list position and rolls the entire batch back',()=>{
 const base=shell(),before=structuredClone(base)
 const first=item('a',-15),disabled={...item('off',5),enabled:false}
 for(const [bad,reason] of [
  [item('b',-12),/第 3 项.*第 1 项重叠/],
  [item('b',-15),/第 3 项.*重叠/],
  [item('b',29),/第 3 项.*边界/],
  [item('b',50),/第 3 项.*未与实体相交/],
  [item('b',0,0,{position:'0,0,-100'}),/第 3 项.*实体表面/],
  [item('b',0,0,{pattern:'mask:3:3:111101111'}),/第 3 项.*孤立碎片/],
  [item('b',0,0,{pattern:''}),/第 3 项.*图案/],
  [item('b',0,0,{pattern:'0,0,0;1,1,0;2,2,0'}),/第 3 项.*面积/],
  [item('b',0,0,{width:-1}),/第 3 项.*尺寸/],
  [item('b',0,0,{axis:'0,0,0'}),/第 3 项.*方向/]
 ]){
  assert.throws(()=>batch(base,first,disabled,bad),reason)
  assert.deepEqual(base,before)
 }
 const valid=batch(base,first,item('b',15))
 const invalidEdit=editedMedicalRecipe(valid.medical,{...valid.medical.steps[1].values,position:'-14,0,2'},1)
 assert.throws(()=>run('replay',{thickness:2},valid,{medical:invalidEdit}),/重叠/)
 assert(isThrough(valid,15))
})

test('mask contours have no internal stripe edges, preserve holes and match actual cut volume',()=>{
 const base=shell(),mask=item('mask',0,0,{pattern:'mask:3:3:100100111',width:9,length:9,rotation:34})
 const loops=geo.patternPolygons(mask.values)
 assert.equal(loops.length,1)
 assert.equal(loops[0].length,6)
 assert.equal(geo.patternPolygons({...mask.values,pattern:'mask:3:3:111101111'}).length,2)
 const cut=batch(base,mask)
 assert(Math.abs(volume(base)-volume(cut)-90)<1e-3)
 const matrix=geo.patternPlacement(mask.values)
 assert.deepEqual(new THREE.Vector3().applyMatrix4(matrix).toArray(),[0,0,2])
})

test('angled shells and a reused embossed contour use the actual cutter frame',()=>{
 const base=shell(),pattern=item('logo',0,3,{rotation:30}),emboss=run('label',{...pattern.values,height:1,relief:'凸起'},base)
 const cut=batch(emboss,{...pattern,values:{...pattern.values,_patternRef:emboss.medical.steps[0].values._patternId}})
 assert(isThrough(cut,0));assert(volume(cut)<volume(base))
 const rotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(.56,-.37,.2))
 const rotate=p=>new THREE.Vector3(...p).applyQuaternion(rotation).toArray()
 const source={positions:[0,3,6,9].flatMap(i=>rotate(plane.positions.slice(i,i+3))),indices:plane.indices}
 const tilted=run('fit-body',{thickness:2,offset:0},undefined,{source})
 const placed=item('tilted',0,0,{position:rotate([0,0,2]).join(','),axis:rotate([0,0,1]).join(','),rotation:43})
 const result=run('hollow',{},tilted,{hollowBatch:[placed],source})
 assert(Math.abs(volume(tilted)-volume(result)-48)<1e-3)
})


test('opening a closed shell must not mask a detached island by joining its two skins',()=>{
 const outer=k.Manifold.cube([20,20,20],true),inner=k.Manifold.cube([16,16,16],true),body=outer.subtract(inner)
 try{
  const mesh=body.getMesh()
  const target={positions:Array.from(mesh.vertProperties),indices:Array.from(mesh.triVerts)}
  const cut=item('hole',0,0,{position:'0,0,10',pattern:'mask:3:3:111101111'})
  assert.throws(()=>run('hollow',{},undefined,{target,hollowBatch:[cut]}),/孤立碎片/)
  const good=run('hollow',{},undefined,{target,hollowBatch:[item('hole',0,0,{position:'0,0,10'})]})
  const restored=run('replay',{},good)
  assert.equal(restored.mesh.data,good.mesh.data)
 }finally{body.delete();inner.delete();outer.delete()}
})


test('a depth equal to wall thickness opens the shell, while shallower cuts leave their exact floor',()=>{
 const base=shell()
 const through=batch(base,item('wall',0,0,{depth:2}))
 const shallow=batch(base,item('floor',0,0,{depth:.5}))
 assert(isThrough(through,0));assert(!isThrough(shallow,0))
 assert(Math.abs(volume(base)-volume(shallow)-6*4*.5)<1e-5)
})

const {hollowBatchFeatures,hollowFeatureValues,hollowInputError}=await load('src/cad/hollowBatch.ts')
test('only an exact ordered set of enabled items can become features',()=>{
 const base=shell(),items=three(),result=batch(base,...items)
 const features=hollowBatchFeatures('shell',items,result)
 assert.deepEqual(features.map(f=>f.id),items.map(row=>row.id))
 assert.throws(()=>hollowBatchFeatures('shell',items.toReversed(),result),/不一致/)
 assert.throws(()=>hollowBatchFeatures('shell',items,{...result,medical:{steps:result.medical.steps.slice(0,2)}}),/不一致/)
 assert.throws(()=>hollowBatchFeatures('shell',items,{medical:result.medical}),/不一致/)
 assert.match(hollowInputError({...items[0].values,axis:'0,0,0.00000001'}),/轴向/)
 assert.match(hollowInputError({...items[0].values,rotation:''}),/旋转/)
 assert.equal(hollowInputError(items[1].values),'')
})

test('feature editor positions follow the changed shell thickness and object transform',()=>{
 const cut=batch(shell(),...three()),thicker=run('thickness',{thickness:3},cut)
 const step=thicker.medical.steps[1],snapshot=structuredClone(step)
 const object={medical:thicker.medical,position:[0,0,0]}
 assert.deepEqual(geo.parseGeometryPoints(hollowFeatureValues(object,step).position),[[0,0,3]])
 assert.deepEqual(geo.parseGeometryPoints(hollowFeatureValues({...object,position:[5,0,1]},step).position),[[5,0,4]])
 assert.deepEqual(step,snapshot)
})
