import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {build} from 'esbuild'

const require=createRequire(import.meta.url)
const {Vector3,PerspectiveCamera,OrthographicCamera}=require('three')
const {OrbitControls}=await import('three/addons/controls/OrbitControls.js')
const packed=await build({
  stdin:{contents:`
    export * from './src/reconstruction/sourceView'
    export * from './src/reconstruction/sourceCamera'
    export {slicePixels} from './src/reconstruction/sourceImaging.mjs'
  `,resolveDir:process.cwd()},
  bundle:true,write:false,platform:'node',format:'cjs',packages:'external',
})
const mod={exports:{}}
new Function('require','module','exports','matchMedia','cancelAnimationFrame',packed.outputFiles[0].text)(
  require,mod,mod.exports,()=>({matches:true}),()=>{})
const {canvasCoordinates,crosshairOnPlane,voxelFromPlane,defaults,filterDisplay,restore,
  directionFor,projectCamera,configureSourceCamera,readPose,slicePixels}=mod.exports

const volume={x:8,y:6,z:4,spacing:[.45,.625,3.2],windowCenter:100,windowWidth:300,values:new Float32Array(8*6*4)}
const remote={...volume,remote:{assetId:'a',seriesId:'s'}}
const almost=(actual,expected)=>assert(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`)

test('anisotropic remote LPS and local voxel planes share a single [x,y,z] cursor',()=>{
  for(const v of [remote,volume])for(const position of [[2,3,1],[0,0,0],[7,5,3]]){
    const slices=[...position].reverse()
    for(const axis of [0,1,2]){
      const [u,w]=crosshairOnPlane(v,axis,slices)
      assert.deepEqual(voxelFromPlane(v,axis,slices,u,w),position)
    }
  }
  assert.deepEqual(voxelFromPlane(remote,1,[1,1,1],.99,.01),[7,1,3])
  assert.deepEqual(voxelFromPlane(remote,2,[1,1,1],.85,.99),[1,5,0])
  assert.deepEqual(voxelFromPlane(volume,1,[1,1,1],.99,.01),[7,1,0])
})

test('picking inverts 90 degree rotation, pan, and zoom before finding the three indices',()=>{
  const state={...defaults(remote),rotation:90,pan:[42,-20],zoom:2}
  const [u,v]=canvasCoordinates([281,230],{left:100,top:80,width:240,height:400},200,120,state)
  almost(u,.375);almost(v,.5-61/240)
  assert.deepEqual(voxelFromPlane(remote,0,state.slices,u,v),[3,1,2])
})

test('real display smoothing and median agree with edge-clamped windows and never touch voxels',()=>{
  const voxels=Float32Array.from({length:8*6*4},(_,i)=>(i*7)%97)
  const original=voxels.slice()
  for(const type of ['smooth','median'])for(const radius of [1,2]){
    const {pixels,width,height}=slicePixels({...volume,values:voxels},0,2,50,100)
    const before=pixels.slice()
    filterDisplay(pixels,width,height,{type,radius})
    assert.notDeepEqual(pixels,before)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const values=[]
      for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
        const a=Math.max(0,Math.min(width-1,x+dx)),b=Math.max(0,Math.min(height-1,y+dy))
        values.push(before[(b*width+a)*4])
      }
      const expected=type==='median'?values.sort((a,b)=>a-b)[values.length>>1]:Math.round(values.reduce((a,b)=>a+b)/values.length)
      const i=(y*width+x)*4
      assert.deepEqual([...pixels.slice(i,i+4)],[expected,expected,expected,255])
    }
    assert.deepEqual(voxels,original)
  }
})

test('real orthographic and perspective cameras preserve span through the orbit target with nonzero pan',()=>{
  const target=new Vector3(5,-2,1),camera=new PerspectiveCamera(35,2,.1,5000)
  camera.position.set(10,3,11);camera.lookAt(target);camera.updateMatrixWorld()
  const world=target.clone().add(new Vector3(1,0,0).applyQuaternion(camera.quaternion))
  const x=world.clone().project(camera).x
  const ortho=projectCamera(camera,target,'orthographic',2,35)
  assert(ortho instanceof OrthographicCamera)
  almost(world.clone().project(ortho).x,x)
  ortho.zoom=3;ortho.updateProjectionMatrix()
  const perspective=projectCamera(ortho,target,'perspective',2,35)
  assert(perspective instanceof PerspectiveCamera)
  almost(world.clone().project(perspective).x,3*x)
  almost(perspective.quaternion.angleTo(camera.quaternion),0)
  const restored=projectCamera(perspective,target,'orthographic',2,35,readPose(ortho,target))
  almost(world.clone().project(restored).x,3*x)
})

test('viewpoint commands reuse the viewer coordinate conventions and rebind ViewCube after projection changes',()=>{
  for(const axis of ['y','z']){
    let active=new PerspectiveCamera(35,1,.1,100)
    active.position.set(4,3,2)
    const controls=new OrbitControls(active)
    const surface={current:{controller:{},projection:'perspective',onPose:()=>{}}}
    const adapter={}
    const handle=configureSourceCamera({axis,initial:active,controls,surface,adapter,render:()=>{},locate:()=>{},selectCamera:c=>{active=c}})
    const controller=surface.current.controller.current
    for(const mode of ['orthographic','perspective']){
      controller.projection(mode)
      assert.equal(controls.object,active)
      for(const side of ['front','back','left','right','top','bottom','iso']){
        controller.direction(side)
        const unit=new Vector3(...directionFor(side,axis)).normalize()
        almost(active.position.clone().normalize().dot(unit),1)
        almost(active.getWorldDirection(new Vector3()).dot(unit),-1)
      }
    }
    handle.dispose()
    assert.equal(surface.current.controller.current,undefined)
  }
})

test('saved display preferences and camera round-trip, old and invalid preferences fall back safely',()=>{
  const view={...defaults(volume),slices:[1,2,3],filter:{type:'median',radius:2},navigation:false,triangles:true,
    projection:'orthographic',linked:true,camera:{position:[1,2,3],target:[0,0,0],up:[0,0,1],zoom:1,frustumHeight:40}}
  assert.deepEqual(restore(JSON.stringify(view),volume),view)
  const old={slices:[-2,20,3],pan:[0,0],rotation:0,zoom:1,width:300,center:100}
  const restored=restore(JSON.stringify(old),volume)
  assert.deepEqual(restored.slices,[0,5,3]);assert.equal(restored.navigation,true)
  assert.deepEqual(restore('bad',volume),defaults(volume))
  const malformed=restore(JSON.stringify({...view,camera:{position:[1,2]},filter:{type:'median',radius:500}}),volume)
  assert.equal(malformed.camera,undefined)
  assert.equal(malformed.filter,undefined)
})

test('ordered filters, layer cuts and display-only enhancement persist and sanitize invalid drafts',()=>{
 const settings={...defaults(volume),cuts:[1,0,-1],filter:{type:'median',radius:2,then:[{type:'smooth',radius:1}]},
  enhancement:{median:true,radius:1,multiscale:true,diffusion:true,rate:.17,iterations:3,limit:12}}
 const restored=restore(JSON.stringify(settings),volume)
 assert.deepEqual(restored.cuts,settings.cuts)
 assert.deepEqual(restored.filter,settings.filter)
 assert.equal(restored.enhancement.rate,.17)
 const voxels=Float32Array.from({length:8*6*4},(_,i)=>(i*61)%155),original=voxels.slice()
 const {pixels,width,height}=slicePixels({...volume,values:voxels},0,2,70,150)
 const before=pixels.slice()
 mod.exports.enhanceDisplay(pixels,width,height,restored.enhancement,.45,.625,150)
 assert.notDeepEqual(pixels,before)
 assert.deepEqual(voxels,original)
 const invalid=restore(JSON.stringify({...settings,cuts:[1,2,0],enhancement:{iterations:1e6,rate:-1},
  filter:{type:'smooth',radius:1,then:Array(40).fill({type:'median',radius:2})}}),volume)
 assert.equal(invalid.cuts,undefined)
 assert.equal(invalid.filter.then,undefined)
 assert.equal(invalid.enhancement.iterations,4)
 assert.equal(invalid.enhancement.rate,.1)
})

test('ordered display filters match a binomial impulse, local gradient and curvature, and restore only valid parameters',()=>{
 const original=new Uint8ClampedArray(5*5*4)
 for(let i=0;i<25;i++)original.set([0,0,0,255],i*4)
 original[12*4]=160
 const binomial={type:'binomial',radius:1,iterations:1}
 const gradient={type:'gradient',radius:1}
 const curvature={type:'curvature',radius:1,timeStep:.125,iterations:1}
 const impulse=original.slice()
 filterDisplay(impulse,5,5,binomial)
 assert.deepEqual([impulse[48],impulse[52],impulse[72]],[40,20,10])
 const edge=original.slice()
 filterDisplay(edge,5,5,gradient)
 assert.deepEqual([edge[48],edge[52],edge[55]],[0,80,255])
 filterDisplay(impulse,5,5,curvature)
 assert.equal(impulse[52],18)
 const serialize=filter=>JSON.stringify({...defaults(volume),filter})
 const stack={...binomial,then:[curvature,gradient]}
 assert.deepEqual(restore(serialize(stack),volume).filter,stack)
 assert.equal(restore(serialize({...curvature,timeStep:10}),volume).filter,undefined)
})
