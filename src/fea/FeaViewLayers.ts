import * as T from 'three'
import type { ColorRange, FeaObject, Load, Mesh, Solution, Support, ViewProps } from './types'
import { fieldRange, palette, tetraEdges, triangle } from './FeaViewGeometry'
import type { Field, Source } from './FeaViewGeometry'

function indexed(positions: number[], indices: number[]) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function fieldSurface(mesh: Mesh, solution: Solution, field: Field, deform: number, range?: ColorRange, animate = false) {
  const { surface, nodes, surfaceElements } = mesh
  const xyz = new Float32Array(surface.length * 3),
    base = animate ? new Float32Array(xyz.length) : undefined,
    values = new Float32Array(xyz.length)
  // Split vertices so shared nodes cannot smooth stress across a tetrahedron boundary.
  for (let i = 0; i < surface.length; i++) {
    for (let d = 0; d < 3; d++) {
      const k = surface[i] * 3 + d
      if (base) base[3 * i + d] = nodes[k]
      xyz[3 * i + d] = nodes[k] + deform * solution.displacement[k]
      if (field === 'displacement') values[3 * i + d] = solution.displacement[k]
    }
    if (field === 'stress') values[3 * i] = solution.stress[surfaceElements[Math.floor(i / 3)]]
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(xyz, 3))
  geometry.setAttribute('field', new T.BufferAttribute(values, 3))
  if (base) geometry.setAttribute('restPosition', new T.BufferAttribute(base, 3))
  const { min, max, uniform } = fieldRange(solution, field, range)
  // Interpolate vectors with the element shape functions; do not interpolate colours.
  // The palette already stores sRGB components, so output to the screen without lighting.
  const material = new T.ShaderMaterial({
    uniforms: {
      phase: { value: 1 },
      lo: { value: min },
      invSpan: { value: uniform ? 0 : 1 / (max - min) },
      scale: { value: palette.map((hex) => new T.Color(hex).convertLinearToSRGB()) },
    },
    vertexShader: `
      ${animate ? 'attribute vec3 restPosition; uniform float phase;' : ''}
      attribute vec3 field;
      varying vec3 vField;
      void main() {
        vField = field;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(${animate ? 'mix(restPosition,position,phase)' : 'position'},1.0);
      }`,
    fragmentShader: `
      varying vec3 vField;
      uniform vec3 scale[7];
      uniform float lo, invSpan;
      void main() {
        float x = invSpan == 0.0 ? 3.0 : clamp((length(vField)-lo)*invSpan,0.0,1.0)*6.0;
        int i = min(int(floor(x)),5);
        gl_FragColor = vec4(mix(scale[i],scale[i+1],x-float(i)),1.0);
      }`,
    side: T.DoubleSide,
  })
  return new T.Mesh(geometry, material)
}

function regionGeometry(model: Source, faces: number[]) {
  const xyz = new Float32Array(faces.length * 9)
  for (let i = 0; i < faces.length; i++)
    for (let k = 0; k < 3; k++) {
      const pos = model.indices[3 * faces[i] + k] * 3
      for (let d = 0; d < 3; d++) xyz[9 * i + 3 * k + d] = model.positions[pos + d]
    }
  return new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(xyz, 3))
}

export function highlight(group: T.Group, model: Source, faces: number[], color: number, order: number) {
  const geometry = regionGeometry(model, faces)
  const fill = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: order === 3 ? 0.78 : 0.55,
      side: T.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -order,
      polygonOffsetUnits: -order,
    }),
  )
  fill.renderOrder = order
  group.add(fill)
}

/** Place symbols at real face centroids, using the mesh's outward winding if available. */
function symbols(
  group: T.Group,
  model: Source,
  item: Load | Support,
  color: number,
  radius: number,
  boundary?: Mesh,
  displacement?: number[],
  factor = 0,
) {
  const faceSet = new Set(item.faces)
  const faces = boundary ? boundary.faceMap.flatMap((f, i) => (faceSet.has(f) ? [i] : [])) : item.faces
  const surface = boundary ? { positions: boundary.nodes, indices: boundary.surface } : model
  if (!faces.length) return
  const load = 'type' in item
  const length = radius * (load ? 0.28 : 0.073)
  const axis = new T.Vector3(0, 1, 0)
  const material = new T.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true })
  const head = load ? new T.ConeGeometry(length * 0.08, length * 0.3, 16) : new T.ConeGeometry(length * 0.62, length, 4)
  const base = load
    ? new T.CylinderGeometry(length * 0.024, length * 0.024, length * 0.7, 10)
    : new T.BoxGeometry(length * 1.05, length * 0.18, length * 1.05)
  // Spread a small number of symbols over actual face centroids. Reject nearby
  // arrows along their common axis as they would overlap even at full zoom.
  const force = load && item.type === 'force' ? new T.Vector3(...item.direction).normalize() : undefined
  const candidates = Array.from({ length: Math.min(faces.length, 1024) }, (_, i) => {
    const face = faces[Math.floor(((i + 0.5) * faces.length) / Math.min(faces.length, 1024))]
    const tri = triangle(surface, face)
    const center = tri.getMidpoint(new T.Vector3())
    if (boundary && displacement && factor) {
      const u = triangle({ positions: displacement, indices: boundary.surface }, face).getMidpoint(new T.Vector3())
      center.addScaledVector(u, factor)
    }
    return { center, outward: tri.getNormal(new T.Vector3()), distance: Infinity }
  })
  const centerOfPatch = candidates
    .reduce((sum, c) => sum.add(c.center), new T.Vector3())
    .divideScalar(candidates.length)
  let current = candidates.reduce((a, c) =>
    a.center.distanceToSquared(centerOfPatch) < c.center.distanceToSquared(centerOfPatch) ? a : c,
  )
  const spacing = radius * (load ? 0.15 : 0.18)
  const delta = new T.Vector3()
  for (let n = 0; n < 7 && current.distance >= spacing * spacing; n++) {
    const { center, outward } = current
    for (const candidate of candidates) {
      delta.subVectors(candidate.center, center)
      const d2 = delta.lengthSq() - (force ? 0.83 * delta.dot(force) ** 2 : 0)
      candidate.distance = Math.min(candidate.distance, d2)
    }
    current = candidates.reduce((a, c) => (a.distance > c.distance ? a : c))
    const dir = force ? force.clone() : outward.clone().negate()
    if (load && item.value < 0) dir.negate()
    // An outward force should point away from its attachment; an inward force points at it.
    const tip = load && dir.dot(outward) > 0 ? center.addScaledVector(dir, length) : center
    for (const [shape, offset] of [
      [head, load ? 0.15 : 0.5],
      [base, load ? 0.65 : 1],
    ] as const) {
      const mark = new T.Mesh(shape, material)
      mark.position.copy(tip).addScaledVector(dir, -offset * length)
      mark.quaternion.setFromUnitVectors(axis, dir)
      mark.renderOrder = 5
      group.add(mark)
    }
  }
}

export function boundaryLayer(props: ViewProps, object: FeaObject, size: number) {
  const out = new T.Group()
  const { config, faces, mesh, display, showBC } = props
  const visible = (ids: number[]) =>
    ids.filter((f) => Number.isInteger(f) && f >= 0 && f * 3 + 2 < object.model.indices.length)
  const field = display === 'stress' || display === 'displacement'
  if (showBC && object.objectId === config.objectId) {
    for (const bc of [...config.loads, ...config.supports]) {
      const tint = 'type' in bc ? 0xd94920 : 0x1262ce
      const ids = visible(bc.faces)
      if (!ids.length) continue
      if (!field) highlight(out, object.model, ids, tint, 2)
      symbols(
        out,
        object.model,
        { ...bc, faces: ids },
        tint,
        size,
        mesh ?? undefined,
        field ? props.solution?.displacement : undefined,
        props.deform,
      )
    }
  }
  if (faces.length && display === 'geometry') highlight(out, object.model, visible(faces), 0x0d7a5d, 3)
  return out
}

export function makeObject(object: FeaObject, props: ViewProps) {
  const { mesh, solution, display, deform, config } = props
  const active = object.objectId === config.objectId
  const group = new T.Group()
  let body: T.Mesh
  if (active && mesh && solution && (display === 'stress' || display === 'displacement')) {
    body = fieldSurface(mesh, solution, display, deform, props.colorRange, props.animating)
    if (deform && props.outline) {
      const original = indexed(mesh.nodes, mesh.surface)
      const silhouette = new T.Mesh(original, new T.MeshBasicMaterial({
        color: 0x82909e, transparent: true, opacity: 0.20, depthWrite: false, side: T.DoubleSide,
      }))
      // Mark feature edges even where the deformed surface covers the reference.
      const edges = new T.LineSegments(new T.EdgesGeometry(original, 18),
        new T.LineBasicMaterial({ color: 0x667788, transparent: true, opacity: 0.72, depthTest: false, depthWrite: false }))
      edges.renderOrder = 2
      group.add(silhouette, edges)
    }
    body.userData.surface = true
  } else if (active && mesh && display === 'mesh') {
    const surface = indexed(mesh.nodes, mesh.surface)
    body = new T.Mesh(
      surface,
      new T.MeshStandardMaterial({
        color: 0xb7cfe4,
        roughness: 0.95,
        flatShading: true,
        side: T.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    )
    body.userData.surface = true
    const edges = new T.BufferGeometry().setAttribute('position', surface.getAttribute('position'))
    edges.setIndex(tetraEdges(mesh))
    group.add(new T.LineSegments(edges, new T.LineBasicMaterial({ color: 0x365370 })))
  } else {
    const geometry = indexed(object.model.positions, object.model.indices)
    body = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({
        color: active ? 0xdfd1b7 : 0xaab7c2,
        roughness: 0.85,
        flatShading: true,
        side: T.DoubleSide,
      }),
    )
  }
  body.userData.objectId = object.objectId
  body.geometry.computeBoundingSphere()
  group.add(body)
  return { group, body }
}

export function release(group: T.Group) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>()
  group.traverse((obj) => {
    if (obj instanceof T.Mesh || obj instanceof T.LineSegments) {
      geometries.add(obj.geometry)
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(mat)
    }
  })
  for (const item of [...geometries, ...materials]) item.dispose()
  group.removeFromParent()
}
