import {MathUtils, Quaternion, Vector3} from 'three'
import type {Camera} from 'three'
import type {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import type {CubeTurn} from './viewCubeGeometry'

// Local camera axes keep the arrows aligned to the screen after orbiting or rolling.
// A clockwise camera roll makes the projected model turn counterclockwise.
const axes: Record<CubeTurn, Vector3> = {
  left: new Vector3(0, 1, 0), right: new Vector3(0, -1, 0),
  up: new Vector3(1, 0, 0), down: new Vector3(-1, 0, 0),
  'roll-left': new Vector3(0, 0, -1), 'roll-right': new Vector3(0, 0, 1),
}

function progress(elapsed: number) {
  const t = MathUtils.clamp(elapsed / 240, 0, 1)
  return t * t * (3 - 2 * t)
}

const vertical=new Vector3(0,1,0)

/** OrbitControls caches the constructor's up vector in its spherical basis.
 * After a face switch that axis can now point straight at the camera, clamping
 * the next drag at the pole. Keep the two cached transforms paired.
 */
export function syncOrbitUp(controls: OrbitControls) {
  const basis=controls as OrbitControls & {_quat?:Quaternion; _quatInverse?:Quaternion}
  if (!basis._quat || !basis._quatInverse) return
  basis._quat.setFromUnitVectors(controls.object.up,vertical)
  basis._quatInverse.copy(basis._quat).invert()
}

/** Drain OrbitControls' inertia without advancing the visible camera past the click. */
export function stopOrbitInertia(controls: OrbitControls) {
  if (!controls.enableDamping) return
  const position = controls.object.position.clone(), target = controls.target.clone()
  controls.enableDamping = false
  try {
    controls.update()
    controls.object.position.copy(position)
    controls.target.copy(target)
    controls.update()
  } finally {
    controls.enableDamping = true
  }
}

/** Compose clicks in order, including those received before the last animation finished. */
export class ViewCubeMotion {
  private readonly from: Quaternion
  private readonly started = performance.now()
  private readonly turns: {axis: Vector3; angle: number; started: number}[] = []

  constructor(camera: Camera, private readonly face?: Quaternion) {
    this.from = camera.quaternion.clone()
  }

  turn(direction: CubeTurn, degrees: number) {
    this.turns.push({axis: axes[direction], angle: MathUtils.degToRad(degrees), started: performance.now()})
    return this
  }

  sample(now: number) {
    const rotation = this.from.clone()
    if (this.face) rotation.slerp(this.face, progress(now - this.started))
    const delta = new Quaternion()
    for (const {axis, angle, started} of this.turns) {
      rotation.multiply(delta.setFromAxisAngle(axis, angle * progress(now - started)))
    }
    const lastStart = this.turns.at(-1)?.started ?? this.started
    return {rotation: rotation.normalize(), done: now - lastStart >= 240}
  }
}
