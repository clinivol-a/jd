import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {build} from 'esbuild'
import {OrthographicCamera, PerspectiveCamera, Vector3} from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'

// Run the production scene methods and both adapters with a deterministic animation clock.
const runtime = await build({
  stdin: {contents: `
    export {CadScene} from './src/cad/CadScene'
    export {orbitViewCubeAdapter} from './src/professional/orbitViewCubeAdapter'
    export {yUpFaces,zUpFaces} from './src/professional/viewCubeGeometry'
  `, resolveDir: process.cwd()},
  bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external',
  define: {'import.meta.env.DEV': 'false'}
})
const load = new Function('require','module','exports','window','matchMedia','performance','requestAnimationFrame','cancelAnimationFrame',runtime.outputFiles[0].text)
const require = createRequire(import.meta.url)
const variants = ['CAD', 'reconstruction', 'read-only']
const projections = ['orthographic','perspective']
const origins = [[0,0,1], [3,5,7], [-4,-8,-2]]
function viewer(kind, projection, origin, reduced = false) {
  let now = 1000, nextFrame = 0
  const frames = new Map(), module = {exports:{}}
  const matchMedia = () => ({matches: reduced})
  load(require, module, module.exports, {matchMedia}, matchMedia, {now:()=>now}, fn => {frames.set(++nextFrame,fn); return nextFrame}, id => frames.delete(id))
  const {CadScene,orbitViewCubeAdapter,yUpFaces,zUpFaces} = module.exports
  const camera = projection === 'orthographic' ? new OrthographicCamera(-5,5,3,-3,.01,100) : new PerspectiveCamera(48,5/3,.01,100)
  const worldUp = kind === 'read-only' ? [0,0,1] : [0,1,0]
  camera.up.fromArray(worldUp)
  const controls = new OrbitControls(camera)
  const target = new Vector3(2,-3,1)
  controls.target.copy(target)
  camera.position.copy(target).addScaledVector(new Vector3(...origin).normalize(),4)
  controls.update()
  const scene = Object.assign(Object.create(CadScene.prototype),{camera,controls,views:[],cameraChanged:()=>{}})
  const adapter = kind === 'CAD' ? {turn:(d,n)=>scene.rotateView(d,n),direction:n=>scene.setDirection(n)} : orbitViewCubeAdapter(camera,controls,()=>{}, worldUp).adapter
  const tick = ms => {
    now += ms
    if (kind === 'CAD') {scene.advanceView(); controls.update()}
    else {
      const pending = [...frames.values()]
      frames.clear()
      for (const frame of pending) frame()
    }
    camera.updateMatrixWorld()
    assert.ok(controls.target.distanceTo(target) < 1e-8, 'orbit center stays fixed')
    assert.ok(Math.abs(camera.position.distanceTo(target)-4) < 1e-8, 'distance stays fixed even when zoomed in')
    const center = target.clone().project(camera)
    assert.ok(Math.hypot(center.x,center.y) < 1e-8, 'target stays at viewport center')
  }
  const screen = point => {
    const p = point.clone().project(camera)
    return [p.x*500,-p.y*300] // 1000 × 600 viewport, Y increases downwards
  }
  const marker = (x,y,z) => new Vector3(x,y,z).applyQuaternion(camera.quaternion).add(target)
  tick(0)
  return {camera,controls,target,adapter,tick,screen,marker,faces:kind==='read-only'?zUpFaces:yUpFaces}
}

for (const kind of variants) for (const projection of projections) {
  test(kind+' '+projection+': both arcs move a right-hand model point in the indicated direction throughout the turn', () => {
    for (const origin of origins) for (const [direction,sign] of [['roll-left',-1],['roll-right',1]]) for (const degrees of [5,15,90]) {
      const {adapter,marker,screen,tick} = viewer(kind,projection,origin)
      const point = marker(1,0,.2)
      const radius = screen(point)[0]
      adapter.turn(direction,degrees)
      let previous = 0
      for (let i=1;i<=8;i++) {
        tick(30)
        const [x,y] = screen(point)
        const angle = Math.atan2(y,x)*180/Math.PI*sign
        assert.ok(angle>previous, direction+' never reverses mid-animation')
        assert.ok(Math.abs(Math.hypot(x,y)-radius)<.001,'roll cannot move the orbit center or change the projected radius')
        previous=angle
      }
      assert.ok(Math.abs(previous-degrees)<.001)
    }
  })

  test(kind+' '+projection+': arrow triangles move the nearest point along screen axes, including a rolled oblique view', () => {
    for (const origin of origins) for (const [direction,axis,sign] of [['left',0,-1],['right',0,1],['up',1,-1],['down',1,1]]) {
      const {adapter,marker,screen,tick} = viewer(kind,projection,origin)
      adapter.turn('roll-right',35)
      tick(240)
      const front = marker(0,0,1)
      adapter.turn(direction,15)
      tick(240)
      const p = screen(front)
      assert.ok(p[axis]*sign>1, direction+' moves toward arrow')
      assert.ok(Math.abs(p[1-axis])<.001, direction+' has no transverse motion')
    }
  })

  test(kind+' '+projection+': four 90° clicks, rapid clicks, inverse turns and reduced motion restore the same pose', () => {
    for (const wait of [0,55,240]) for (const reduced of [true,false]) for (const dir of ['roll-left','roll-right']) {
      const {camera,adapter,tick} = viewer(kind,projection,origins[1],reduced)
      const start = camera.quaternion.clone()
      for (let i=0;i<4;i++) {adapter.turn(dir,90); tick(wait)}
      if (!reduced) tick(240)
      assert.ok(camera.quaternion.angleTo(start)<1e-6)
      for (const [a,b] of [['roll-left','roll-right'],['left','right'],['up','down']]) {
        adapter.turn(a,15);tick(wait);adapter.turn(b,15);tick(reduced ? 0 : 240)
        assert.ok(camera.quaternion.angleTo(start)<1e-6)
      }
    }
  })

  test(kind+' '+projection+': roll immediately after a mouse pan and orbit keeps the visible center and distance', () => {
    const {camera,controls,target,adapter,tick} = viewer(kind,projection,origins[1])
    controls.enableDamping = true
    controls.domElement = {clientWidth:1000,clientHeight:600}
    controls.pan(24,12)
    controls.rotateLeft(.4)
    target.copy(controls.target)
    const position = camera.position.clone()
    adapter.turn('roll-left',90)
    for (let i=0;i<10;i++) {
      tick(30)
      assert.ok(camera.position.distanceTo(position)<1e-7, 'no residual camera motion during or after roll')
    }
    assert.equal(controls.enableDamping,true)
  })

  test(kind+' '+projection+': right-drag orbit remains responsive after a switch onto the old up axis', () => {
    const {camera,controls,adapter,tick}=viewer(kind,projection,origins[1])
    const pole=camera.up.clone()
    adapter.direction(pole.toArray())
    tick(250)
    const start=camera.quaternion.clone()
    controls.rotateLeft(.2)
    controls.rotateUp(.09)
    controls.update()
    assert.ok(start.angleTo(camera.quaternion)>.18)
  })

  test(kind+' '+projection+': all six faces retain the viewer’s world normals', () => {
    const {camera,adapter,faces,tick} = viewer(kind,projection,origins[2])
    assert.equal(faces.length,6)
    for (const face of faces) {
      adapter.direction(face.normal)
      tick(240)
      const outward = camera.getWorldDirection(new Vector3()).negate()
      assert.ok(outward.distanceTo(new Vector3(...face.normal))<2e-6, face.name)
    }
  })
}
