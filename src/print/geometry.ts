import { Box3, Euler, Matrix4, Quaternion, Vector3 } from 'three'
import type { Instance, Plan, SourceModel, XYZ } from './types'

export const axes = ['X', 'Y', 'Z']
export const round = (v: number) => Math.round(v * 1000) / 1000
const radians = Math.PI / 180
export function orientation(rotation: XYZ) {
  return new Quaternion().setFromEuler(
    new Euler(rotation[0] * radians, rotation[1] * radians, rotation[2] * radians, 'XYZ'),
  )
}
export function angles(rotation: Quaternion): XYZ {
  const a = new Euler().setFromQuaternion(rotation, 'XYZ')
  return [a.x, a.y, a.z].map((x) => round(x / radians)) as XYZ
}
export function placeFace(inst: Instance, normal: Vector3) {
  return angles(
    new Quaternion()
      .setFromUnitVectors(normal.clone().normalize(), new Vector3(0, 0, -1))
      .multiply(orientation(inst.rotation)),
  )
}
// Keep the approved vertex buffers immutable. Translation is defined in the
// rotated bounds so tilted and asymmetrical instances rest on the build plane.
const boundsCache = new WeakMap<number[], Map<string, Box3>>()
export function placement(source: SourceModel, inst: Instance) {
  const positions = source.model.positions,
    key = inst.rotation.join(',')
  let cache = boundsCache.get(positions)
  if (!cache) boundsCache.set(positions, (cache = new Map()))
  const matrix = new Matrix4().makeRotationFromQuaternion(orientation(inst.rotation))
  let bounds = cache.get(key)
  if (!bounds) {
    bounds = new Box3()
    const v = new Vector3()
    for (let i = 0; i < positions.length; i += 3)
      bounds.expandByPoint(v.fromArray(positions, i).applyMatrix4(matrix))
    if (cache.size > 60) cache.clear()
    cache.set(key, bounds)
  }
  const offset = bounds.getCenter(new Vector3())
  offset.z = bounds.min.z
  offset.negate().add(new Vector3(...inst.position))
  matrix.setPosition(offset)
  return { matrix, size: bounds.getSize(new Vector3()).toArray() as XYZ, box: bounds.clone().translate(offset) }
}
export function suggest(src: SourceModel, inst: Instance, plan: Plan) {
  const vertices = src.model.positions,
    indices = src.model.indices
  const { angle, bed } = plan.settings
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  return (
    [
      [0, 0, 0],
      [90, 0, 0],
      [0, 90, 0],
      [180, 0, 0],
      [-90, 0, 0],
      [0, -90, 0],
    ] as XYZ[]
  )
    .map((rotation) => {
      const { matrix, size } = placement(src, { ...inst, position: [0, 0, 0], rotation })
      let overhang = 0
      for (let i = 0; i < indices.length; i += 3) {
        a.fromArray(vertices, indices[i] * 3).applyMatrix4(matrix)
        b.fromArray(vertices, indices[i + 1] * 3).applyMatrix4(matrix)
        c.fromArray(vertices, indices[i + 2] * 3).applyMatrix4(matrix)
        if (Math.max(a.z, b.z, c.z) <= plan.settings.layer + 1e-6) continue
        const n = b.sub(a).cross(c.sub(a)),
          area = n.length() / 2
        if (n.normalize().z < -Math.cos(angle * radians) - 1e-7) overhang += area
      }
      const footprint = size[0] * size[1],
        fits = size.every((v, i) => v <= bed[i])
      return {
        rotation,
        size,
        overhang,
        footprint,
        fits,
        score: (fits ? 0 : 1e6) + size[2] / bed[2] + overhang / (footprint || 1) + footprint / (bed[0] * bed[1]),
      }
    })
    .sort((a, b) => a.score - b.score)
}

export function layout(plan: Plan, models: SourceModel[], margin = 4): Instance[] {
  const [w, d, h] = plan.settings.bed
  const items = plan.instances.map((i) => ({ i, ...placement(models.find((m) => m.objectId === i.objectId)!, i) }))
  const fixed = items.filter((a) => a.i.locked)
  const free = items.filter((a) => !a.i.locked).sort((a, b) => b.size[1] - a.size[1])
  const spots = new Map<string, XYZ>()
  const obstacles = fixed.map((o) => o.box.clone().expandByScalar(margin))
  let maxX = 0,
    maxY = 0
  for (const {
    i,
    size: [x, y, z],
  } of free) {
    const xs = [margin, ...obstacles.map((b) => b.max.x)].sort((a, b) => a - b)
    const ys = [margin, ...obstacles.map((b) => b.max.y)].sort((a, b) => a - b)
    let found = false
    rows: for (const v of ys)
      for (const u of xs) {
        if (u + x > w - margin || v + y > d - margin || z > h) continue
        const box = new Box3(new Vector3(u, v, 0), new Vector3(u + x, v + y, z))
        if (
          obstacles.some(
            (b) => box.max.x > b.min.x && box.max.y > b.min.y && box.min.x < b.max.x && box.min.y < b.max.y,
          )
        )
          continue
        obstacles.push(box.expandByScalar(margin))
        maxX = Math.max(maxX, u + x)
        maxY = Math.max(maxY, v + y)
        spots.set(i.id, [u + x / 2, v + y / 2, 0])
        found = true
        break rows
      }
    if (!found) throw new Error('平台空间不足，请减少件数、调整方向或选择更大的平台。')
  }
  return plan.instances.map((i) => {
    const p = spots.get(i.id)
    if (!p) return i
    if (!fixed.length) {
      p[0] += (w - maxX - margin) / 2
      p[1] += (d - maxY - margin) / 2
    }
    return { ...i, position: p.map(round) as XYZ }
  })
}
export function cloneInstance(i: Instance): Instance {
  return { ...i, id: crypto.randomUUID(), locked: false, visible: true }
}
export function reconfigure(plan: Plan, instances: Instance[]): Plan {
  const changed =
    instances.length !== plan.instances.length ||
    instances.some((i, n) => {
      const o = plan.instances[n]
      return (
        i.id !== o.id || String(i.rotation) !== String(o.rotation) || String(i.position) !== String(o.position)
      )
    })
  return { ...plan, instances, ...(changed ? { add: [], block: [] } : {}) }
}
