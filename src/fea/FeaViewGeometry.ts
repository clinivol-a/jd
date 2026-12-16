import { Triangle, Vector3 } from 'three'
import type { ColorRange, Extreme, FeaObject, Mesh, Solution, Vec3 } from './types'

export type Field = 'stress' | 'displacement'
export type Source = FeaObject['model']

// Equal intervals in sRGB, shared with the report. A constant field has one colour.
export const palette = ['#313695', '#4575B4', '#74ADD1', '#FEE090', '#FDAE61', '#F46D43', '#A50026']
export function fieldRange(solution: Solution, field: Field, range?: ColorRange) {
  const stress = field === 'stress'
  const min = range?.min ?? (stress ? solution.minStress : solution.minDisplacement)
  const max = range?.max ?? (stress ? solution.maxStress : solution.maxDisplacement)
  return {
    min,
    max,
    uniform: max - min <= 1e-12 * Math.max(1, Math.abs(max)),
    name: stress ? '等效应力 · von Mises' : '总位移',
    unit: stress ? 'MPa' : 'mm',
  }
}
// TET4 stresses are cell values. Locate the cell centre, never a nearest surface vertex.
export function extremePoint(mesh: Mesh, solution: Solution, key: Extreme, scale: number) {
  const stress = key.endsWith('Stress')
  const maximum = key.startsWith('max')
  const n = stress ? solution.stress.length : solution.displacement.length / 3
  const d = solution.displacement
  let index = 0, best = maximum ? -Infinity : Infinity
  for (let i = 0; i < n; ++i) {
    const value = stress ? solution.stress[i] : Math.hypot(d[3*i], d[3*i+1], d[3*i+2])
    if (maximum ? value > best : value < best) {
      best = value
      index = i
    }
  }
  const ids = stress ? mesh.elements.slice(index*4, index*4+4) : [index]
  const centre = (values: number[]) => ids.reduce((v, i) => v.add(vertex(values, i)), new Vector3()).divideScalar(ids.length)
  const original = centre(mesh.nodes)
  const position = original.clone().addScaledVector(centre(d), scale)
  const inside = !(stress ? mesh.surfaceElements : mesh.surface).includes(index)
  const label = (maximum ? '最大' : '最小') + (stress ? '等效应力' : '总位移')
  const location = (inside ? '内部' : '表面') + (stress ? '单元中心' : '节点')
  return { position, label, location, point: original.toArray(), value: solution[key], unit: stress ? 'MPa' : 'mm' }
}

export function formatValue(n: number) {
  if (n === 0) return '0'
  return Math.abs(n) < 0.001 || Math.abs(n) >= 1e5 ? n.toExponential(3) : String(Number(n.toPrecision(5)))
}

export const vertex = (positions: number[], index: number) => new Vector3().fromArray(positions, index * 3)
export function triangle(model: Source, face: number) {
  const at = (i: number) => vertex(model.positions, model.indices[face * 3 + i])
  return new Triangle(at(0), at(1), at(2))
}
export function weights(tri: Triangle, point: Vector3): Vec3 {
  const v = tri.getBarycoord(point, new Vector3())
  if (!v) throw new Error('选中面退化，请重新选择。')
  v.clampScalar(0, 1)
  return v.divideScalar(v.x + v.y + v.z).toArray()
}
export function sample(tri: Triangle, w: Vec3) {
  return tri.a.clone().multiplyScalar(w[0]).addScaledVector(tri.b, w[1]).addScaledVector(tri.c, w[2])
}

// Welding the same STL and rebuilding all shared edges on each mouse move stalls large models.
const neighbors = new WeakMap<Source, Int32Array>()
function faceNeighbors(model: Source) {
  const cached = neighbors.get(model)
  if (cached) return cached
  const { positions, indices } = model
  const vertexCount = positions.length / 3
  const ids = new Map<string, number>()
  const canonical = new Uint32Array(vertexCount)
  for (let i = 0; i < vertexCount; i++) {
    const key = positions[i * 3] + ',' + positions[i * 3 + 1] + ',' + positions[i * 3 + 2]
    if (!ids.has(key)) ids.set(key, ids.size)
    canonical[i] = ids.get(key)!
  }
  const edgeKey = (i: number) => {
    const a = canonical[indices[i]],
      b = canonical[indices[i % 3 === 2 ? i - 2 : i + 1]]
    return Math.min(a, b) * vertexCount + Math.max(a, b)
  }
  const edges = new Map<number, number>()
  const adjacent = new Int32Array(indices.length).fill(-1)
  for (let j = 0; j < indices.length; j++) {
    const key = edgeKey(j),
      other = edges.get(key)
    if (other === undefined) edges.set(key, j)
    else {
      adjacent[j] = Math.floor(other / 3)
      adjacent[other] = Math.floor(j / 3)
      edges.delete(key)
    }
  }
  neighbors.set(model, adjacent)
  return adjacent
}

/** Compare each connected face to the seed normal, never propagate around a curve. */
export function planarRegion(model: Source, seed: number) {
  const adjacent = faceNeighbors(model)
  const normal = triangle(model, seed).getNormal(new Vector3())
  const threshold = Math.cos((12 * Math.PI) / 180)
  const candidate = new Vector3()
  const visited = new Set([seed])
  for (const f of visited)
    for (let j = 0; j < 3; j++) {
      const next = adjacent[f * 3 + j]
      if (next >= 0 && !visited.has(next) && triangle(model, next).getNormal(candidate).dot(normal) >= threshold)
        visited.add(next)
    }
  return [...visited]
}

// A pick on a visually amplified shape still reports undeformed LPS coordinates.
// The displacement vector is interpolated before taking the norm (linear tetrahedra).
export function probe(mesh: Mesh, solution: Solution, face: number, bary: Vec3, field: Field) {
  const onSurface = (positions: number[]) => sample(triangle({ positions, indices: mesh.surface }, face), bary)
  const point = onSurface(mesh.nodes)
  const element = mesh.surfaceElements[face]
  const value = field === 'stress' ? solution.stress[element] : onSurface(solution.displacement).length()
  return { point, value, element }
}

/** Find the original CAD triangle even where a remeshed face spans STL seams. */
export function nearestFace(model: Source, point: Vector3, hint?: number) {
  const tri = new Triangle(),
    p = new Vector3()
  let face = -1,
    best = Infinity
  function consider(f: number) {
    tri.a.fromArray(model.positions, model.indices[f * 3] * 3)
    tri.b.fromArray(model.positions, model.indices[f * 3 + 1] * 3)
    tri.c.fromArray(model.positions, model.indices[f * 3 + 2] * 3)
    const d = tri.closestPointToPoint(point, p).distanceToSquared(point)
    if (d < best) {
      best = d
      face = f
    }
  }
  if (hint != null && hint >= 0 && hint * 3 < model.indices.length) consider(hint)
  for (let i = 0; i < model.indices.length && best > 1e-18; i += 3) consider(i / 3)
  if (face < 0) throw new Error('无法定位原始表面，请重新选择。')
  const closest = triangle(model, face)
  closest.closestPointToPoint(point, p)
  return { face, bary: weights(closest, p), point: p }
}

/** Actual tetrahedral connectivity, including internal edges. */
export function tetraEdges(mesh: Mesh) {
  const edges = new Set<number>(),
    out: number[] = [],
    stride = mesh.nodes.length / 3
  for (let i = 0; i < mesh.elements.length; i += 4) {
    for (let j = i; j < i + 3; j++)
      for (let k = j + 1; k < i + 4; k++) {
        const a = mesh.elements[j],
          b = mesh.elements[k],
          key = Math.min(a, b) * stride + Math.max(a, b)
        if (!edges.has(key)) {
          edges.add(key)
          out.push(a, b)
        }
      }
  }
  return out
}
