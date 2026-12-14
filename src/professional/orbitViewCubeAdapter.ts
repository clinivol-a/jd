import {Matrix4, Quaternion, Vector3} from 'three'
import type {PerspectiveCamera, OrthographicCamera} from 'three'
import type {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import type {CubeTurn, CubeVector, ViewCubeAdapter} from './viewCubeGeometry'
import {stopOrbitInertia, syncOrbitUp, ViewCubeMotion} from './viewCubeMotion'

/** Reconstruction and read-only viewers share the CAD arrow motion but own their world axes. */
export function orbitViewCubeAdapter(camera: PerspectiveCamera | OrthographicCamera, controls: OrbitControls, render: () => void, worldUp: CubeVector) {
  let frame = 0, disposed = false
  let motion: ViewCubeMotion | undefined

  function stop() {
    cancelAnimationFrame(frame)
    frame = 0
    motion = undefined
  }

  function move(next: ViewCubeMotion, smooth: boolean) {
    if (!motion && smooth) stopOrbitInertia(controls)
    stop()
    motion = next
    const target = controls.target.clone(), distance = camera.position.distanceTo(target)
    const animate = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const update = () => {
      if (disposed || motion !== next) return
      const {rotation, done} = next.sample(animate ? performance.now() : Infinity)
      camera.position.copy(target).add(new Vector3(0, 0, distance).applyQuaternion(rotation))
      camera.up.set(0, 1, 0).applyQuaternion(rotation)
      syncOrbitUp(controls)
      camera.lookAt(target)
      if (done) {
        frame = 0
        motion = undefined
        controls.update()
      } else frame = requestAnimationFrame(update)
      camera.updateMatrixWorld()
      render()
    }
    update()
  }

  function rotate(direction: CubeTurn, degrees: number, smooth: boolean) {
    move((motion ?? new ViewCubeMotion(camera)).turn(direction, degrees), smooth)
  }

  controls.addEventListener('start', stop)
  const adapter: ViewCubeAdapter = {
    direction: vector => {
      const normal = new Vector3(...vector).normalize()
      if (!normal.lengthSq()) return
      const up = new Vector3(...worldUp)
      if (Math.abs(normal.dot(up)) > .9999) up.set(1, 0, 0)
      const face = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(normal, new Vector3(), up))
      move(new ViewCubeMotion(camera, face), true)
    },
    turn: (direction, degrees) => rotate(direction, degrees, true),
    beginDrag: stop,
    drag: (dx, dy) => {rotate('left', dx * .5, false); rotate('up', dy * .5, false)},
    endDrag: () => {controls.update(); render()},
  }
  return {adapter, dispose: () => {disposed = true; stop(); controls.removeEventListener('start', stop)}}
}
