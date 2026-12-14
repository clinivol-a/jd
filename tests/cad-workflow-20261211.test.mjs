import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {createRequire} from 'node:module'
import Module from 'manifold-3d'
import * as T from 'three'
const require=createRequire(import.meta.url)
async function load(path){const r=await build({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'});const m={exports:{}};new Function('require','module','exports',r.outputFiles[0].text)(require,m,m.exports);return m.exports}
const geo=await load('src/cad/medicalGeometry.ts'),codec=await load('src/cad/medicalMesh.ts'),patterns=await load('src/cad/medicalPatterns.ts'),tree=await load('src/cad/cadTree.ts'),store=await load('src/cad/cadProject.ts'),date=await load('src/dateTime.ts')
const k=await Module();k.setup()
const plane={positions:[-20,-20,0,20,-20,0,20,20,0,-20,20,0],indices:[0,1,2,0,2,3]}
const run=(tool,values={},result,extra={})=>geo.executeMedicalGeometry({tool,values,source:plane,target:result?.mesh&&codec.unpackMesh(result.mesh),medical:result?.medical,faces:[0,1],regionPoints:[],...extra},k)
const shell=()=>run('fit-body',{thickness:2,offset:0})
const label=(name,x,pattern=patterns.medicalPatternPresets[0].pattern)=>({name,pattern,_patternSource:'rectangle',_patternName:'矩形',position:`${x},0,2`,axis:'0,0,1',width:4,length:4,rotation:0,height:.5,relief:'凸起'})
const object=r=>({...store.initialCadProject('test','source','V1').objects[0],id:'body',name:'支具壳体',kind:'generated',locked:false,mesh:r.mesh,medical:r.medical})
const volume=r=>{const m=codec.unpackMesh(r.mesh),solid=new k.Manifold(new k.Mesh({numProp:3,vertProperties:new Float32Array(m.positions),triVerts:new Uint32Array(m.indices)}));try{assert.equal(solid.status(),'NoError');return solid.volume()}finally{solid.delete()}}
test('all four selectable preset contours create intersecting real emboss geometry',()=>{
 for(const preset of patterns.medicalPatternPresets){const s=shell(),r=run('label',label(preset.name,0,preset.pattern),s);assert(volume(r)>volume(s),preset.id);assert(r.medical.steps[0].values._patternId)}
 assert.throws(()=>run('label',{...label('离体',0),position:'100,100,100'},shell()),/未与实体相交/)
})
test('multiple patterns survive replay editing and deleting one without altering source or the other pattern',()=>{
 const source=JSON.stringify(plane),s=shell(),a=run('label',label('标签A',-8),s),b=run('label',label('标签B',8),a),list=patterns.medicalPatterns([object(b)])
 assert.equal(list.length,2);assert.notEqual(list[0].id,list[1].id)
 const edited=tree.editedMedicalRecipe(b.medical,{...list[0].values,position:'-6,0,2',rotation:45},0),c=run('replay',{thickness:2},b,{medical:edited})
 assert.equal(c.medical.steps[0].values.rotation,45);assert.deepEqual(c.medical.steps[1],b.medical.steps[1]);assert.notEqual(c.mesh.data,b.mesh.data)
 const medical={...c.medical,steps:c.medical.steps.slice(1)},d=run('replay',{thickness:2},c,{medical})
 assert.equal(patterns.medicalPatterns([object(d)])[0].name,'标签B');assert.equal(patterns.medicalPatterns([object(d)]).length,1);assert(volume(d)<volume(c));assert.equal(JSON.stringify(plane),source)
})
test('placed pattern reuse carries outline, location, dimensions, orientation and source without sharing identity',()=>{
 const b=run('label',{...label('星标',0,patterns.medicalPatternPresets[3].pattern),rotation:30},shell()),p=patterns.medicalPatterns([object(b)])[0],copy=patterns.reuseMedicalPattern(p,'hollow')
 for(const key of ['pattern','position','axis','length','width','rotation','_patternSource'])assert.deepEqual(copy[key],p.values[key])
 assert.equal(copy._patternRef,p.id);assert.equal(copy._patternId,undefined)
 const c=run('hollow',{...copy,depth:4},b);assert(volume(c)<volume(shell()));assert.equal(c.medical.steps.length,2);assert.equal(c.medical.steps[1].values._patternRef,p.id)
 const project=store.initialCadProject('test','source','V1');project.objects.push(object(c));const memory=new Map(),storage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};store.saveCadProject(project,storage);assert.deepEqual(store.readCadProject('test','source','V1',storage).objects[1].medical,JSON.parse(JSON.stringify(c.medical)))
})
test('through cuts actually open the shell while shallow engraving leaves a floor',()=>{
 const hit=r=>{const m=codec.unpackMesh(r.mesh),g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(m.positions,3));g.setIndex(m.indices);const mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));mesh.updateMatrixWorld();const hits=new T.Raycaster(new T.Vector3(0,0,10),new T.Vector3(0,0,-1)).intersectObject(mesh);g.dispose();mesh.material.dispose();return hits}
 const values={...label('切削',0),depth:4},engraved=run('label',{...values,height:.5,relief:'凹陷'},shell()),cut=run('hollow',values,shell()),shallow=run('hollow',{...values,depth:.5},shell()),embossed=run('label',{...values,height:3},shell()),reused=run('hollow',values,embossed)
 assert(hit(engraved).length>0);assert.equal(hit(cut).length,0);assert.equal(hit(reused).length,0,'reusing a raised label must not leave an embossed cap above the cut');assert(hit(shallow).length>0);assert(volume(cut)<volume(shallow));assert(Math.abs(volume(engraved)-volume(shallow))<.001)
})
test('pattern placement resolves thickness anchors and object transforms before reuse',()=>{
 const a=run('label',label('标签',0),shell()),thick=run('thickness',{thickness:4},a),o={...object(thick),position:[10,0,5]},p=patterns.medicalPatterns([o])[0]
 assert.deepEqual(geo.parseGeometryPoints(p.values.position)[0],[10,0,9]);assert.equal(a.medical.steps[0].values.position,'0,0,2')
})
test('removed features remain in history but cannot shift another pattern recipe binding',()=>{
 const a=run('label',label('A',-8),shell()),b=run('label',label('B',8),a),o=object(b),features=b.medical.steps.map((step,i)=>({id:String(i),name:String(i),objectId:o.id,tool:'medical:label',parameters:{_patternId:step.values._patternId}})),p={objects:[o],features}
 features[0].parameters._removed=1;o.medical={...b.medical,steps:b.medical.steps.slice(1)}
 assert.equal(tree.objectFeatureGroups(p,o.id)[0].features.length,1);assert.equal(tree.recipeStepForFeature(p,o,features[0]),undefined);assert.equal(tree.recipeStepForFeature(p,o,features[1]).index,0);assert.equal(features.length,2)
})
test('whole reference can create a shell without replacing its mesh',()=>{
 const cube=geo.weldMesh(geo.geometryBuffer(new T.BoxGeometry(20,20,20))),before=JSON.stringify(cube),r=run('fit-body',{thickness:2,offset:0},undefined,{source:cube,faces:[]})
 assert(volume(r)>0);assert(r.medical.patch);assert.equal(JSON.stringify(cube),before)
})
test('saved time uses local today, same-year date and cross-year date; invalid records stay blank',()=>{
 const at=new Date(2026,11,11,9,17).toISOString()
 assert.equal(date.formatSavedTime(at,new Date(2026,11,11,23,59)),'09:17');assert.equal(date.formatSavedTime(at,new Date(2026,11,12,0,0)),'12-11 09:17');assert.equal(date.formatSavedTime(at,new Date(2027,0,1)),'2026-12-11 09:17');assert.equal(date.formatSavedTime('bad'),'')
})
