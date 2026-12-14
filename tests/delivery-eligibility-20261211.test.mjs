import test from 'node:test'
import assert from 'node:assert/strict'
import Module from 'manifold-3d'
import {loadTsModule} from './helpers/loadTsModule.mjs'
import {deliveryCheck,deliveryStl,deliveryWorldMesh} from '../src/cad/cadDelivery.mjs'
const geo=await loadTsModule('src/cad/medicalGeometry.ts'),codec=await loadTsModule('src/cad/medicalMesh.ts'),kernel=await Module();kernel.setup()
const source={positions:[-20,-20,0,20,-20,0,20,20,0,-20,20,0],indices:[0,1,2,0,2,3]}
const object=mesh=>({id:'body',kind:'generated',name:'支具壳体',mesh,position:[0,0,0]})
test('a confirmed shell is eligible before any optional processing; a cut changes the delivered STL',()=>{
 const initial=geo.executeMedicalGeometry({tool:'fit-body',values:{thickness:2,offset:0},source,faces:[0,1],regionPoints:[]},kernel),a=object(initial.mesh),check=deliveryCheck(a)
 assert(check.eligible);assert.equal(check.metrics.openEdges,0);assert.equal(check.metrics.nonManifoldEdges,0);assert.equal(initial.medical.steps,undefined)
 const cut=geo.executeMedicalGeometry({tool:'hollow',values:{position:'0,0,2',axis:'0,0,1',width:4,length:4,depth:4,rotation:0},source,target:codec.unpackMesh(a.mesh),medical:initial.medical,faces:[],regionPoints:[]},kernel),b=object(cut.mesh)
 assert(deliveryCheck(b).eligible);assert(deliveryCheck(b).metrics.volume<check.metrics.volume);assert.notDeepEqual(deliveryStl([deliveryWorldMesh(a)]),deliveryStl([deliveryWorldMesh(b)]));assert.equal(a.mesh,initial.mesh)
})
test('invalid entities retain a specific diagnostic without weakening topology validation',()=>{
 const tetra={positions:[0,0,0,10,0,0,0,10,0,0,0,10],indices:[0,2,1,0,1,3,0,3,2,1,2,3]}
 assert(deliveryCheck(object(codec.packMesh(tetra))).eligible)
 const degenerate=object(codec.packMesh({...tetra,indices:[...tetra.indices,0,0,1]}));assert.match(deliveryCheck(degenerate).reason,/退化面/)
 const nonmanifold=object(codec.packMesh({...tetra,indices:[...tetra.indices,0,2,1]}));assert.match(deliveryCheck(nonmanifold).reason,/非流形/)
 const open=object(codec.packMesh({...source,indices:[0,1,2,0,2,3,0,1,2,0,2,3]}));assert.equal(deliveryCheck(open).eligible,false)
 assert.match(deliveryCheck({...object(undefined)}).reason,/有效实体网格/)
 assert.match(deliveryCheck({...object(codec.packMesh(tetra)),id:'preview-body'}).reason,/预览/)
 assert.match(deliveryCheck({...object(codec.packMesh(tetra)),scale:[0,1,1]}).reason,/变换/)
})
test('duplicate STL seams remain valid after welding without collapsing a valid indexed solid',()=>{
 const tetra={positions:[0,0,0,10,0,0,0,10,0,0,0,10],indices:[0,2,1,0,1,3,0,3,2,1,2,3]},positions=tetra.indices.flatMap(i=>tetra.positions.slice(i*3,i*3+3)),check=deliveryCheck(object(codec.packMesh({positions,indices:positions.filter((_,i)=>i%3===0).map((_,i)=>i)})))
 assert(check.eligible);assert(check.metrics.welded);assert.equal(check.metrics.openEdges,0)
})
