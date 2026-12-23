import * as T from 'three'
import { CadPointerGesture } from '../cad/cadMouse'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { orbitViewCubeAdapter } from '../professional/orbitViewCubeAdapter'
import type { ViewCubeAdapter, CubeQuaternion } from '../professional/viewCubeGeometry'
import type { SpatialReview } from '../review/types'
import { angles, placement, round } from './geometry'
import type { Check, Instance, Issue, Kind, Layer, Plan, PrintAnchor, SourceModel, XYZ } from './types'

export const paths: Record<Kind, [string, string]> = {
  outer: ['外壁', '#007c72'],
  inner: ['内壁', '#218ad4'],
  fill: ['填充', '#e79721'],
  skin: ['顶底面', '#7360ca'],
  support: ['支撑', '#dd5377'],
  travel: ['空移动', '#93a6b5'],
}
export const kinds = Object.keys(paths) as Kind[]
export type Hit = {
  point: XYZ
  normal: T.Vector3
  id: string
  face: number
  support?: number
  mark?: number
  block?: boolean
  camera: XYZ
  target: XYZ
}
export type Frame = {
  adapter: ViewCubeAdapter
  quaternion: CubeQuaternion
  scale: number
  mm: number
  marks: { label: string; id: string; x: number; y: number }[]
}
export type Stage = {
  plan: Plan
  models: SourceModel[]
  selected: string
  tool: string
  preview: boolean
  supportMode: boolean
  check?: Check
  issue?: Issue
  grid: boolean
  axes: boolean
  bodies: boolean
  envelope: boolean
  ruler: boolean
  liveLayer?: number
  wire: boolean
  platform: boolean
  supportVisible: boolean
  showOverhang: boolean
  supportIndex?: number
  perspective: boolean
  layers: Layer[]
  layer: number
  cumulative: boolean
  fraction: number
  hidden: Kind[]
  review?: SpatialReview
  points: XYZ[]
  onPick: (hit: Hit | null) => void
  onDrag: (item: Instance) => void
  onContext: (id: string, x: number, y: number) => void
}
function clear(g: T.Group) {
  g.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.LineSegments) {
      o.geometry.dispose()
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose()
    }
  })
  g.clear()
}
function lines(points: number[], color: string, opacity = 1) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  return new T.LineSegments(
    geo,
    new T.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 }),
  )
}
function bedGeometry(stage: Stage, host: HTMLElement) {
  const [w, d, h] = stage.plan.settings.bed
  const css = getComputedStyle(host)
  const token = (name: string) => css.getPropertyValue(name).trim()
  const g = new T.Group()
  if (stage.platform) {
    const plate = new T.Mesh(
      new T.BoxGeometry(w, d, 1.6),
      new T.MeshBasicMaterial({ color: token('--print-plate') }),
    )
    plate.position.set(w / 2, d / 2, -0.85)
    g.add(plate)
    g.add(
      lines([0, 0, 0, w, 0, 0, w, 0, 0, w, d, 0, w, d, 0, 0, d, 0, 0, d, 0, 0, 0, 0], token('--print-grid'), 0.65),
    )
  }
  if (stage.envelope) {
    const uprights: number[] = [],
      rim: number[] = []
    for (const x of [0, w]) for (const y of [0, d]) uprights.push(x, y, 0, x, y, h)
    for (const x of [0, w]) rim.push(x, 0, h, x, d, h)
    for (const y of [0, d]) rim.push(0, y, h, w, y, h)
    g.add(lines(uprights, token('--print-grid'), 0.25), lines(rim, token('--print-grid'), 0.42))
  }
  if (stage.grid) {
    const major: number[] = [],
      minor: number[] = []
    for (let x = 10; x < w; x += 10) (x % 50 === 0 ? major : minor).push(x, 0, 0, x, d, 0)
    for (let y = 10; y < d; y += 10) (y % 50 === 0 ? major : minor).push(0, y, 0, w, y, 0)
    g.add(lines(minor, token('--print-grid'), 0.15), lines(major, token('--print-grid'), 0.37))
  }
  if (stage.axes) {
    const axes = new T.AxesHelper(21)
    axes.setColors(token('--cv-axis-x'), token('--cv-axis-y'), token('--cv-axis-z'))
    axes.position.set(0, 0, 0.3)
    g.add(axes)
  }
  return g
}
function compile(data: Layer[], group: T.Group) {
  const ranges = new Map<Kind, { line: T.LineSegments; end: number[]; order: number[] }>()
  const buffers = new Map(
    kinds.map((k) => [k, { pos: [] as number[], end: [] as number[], order: [] as number[] }]),
  )
  let lastZ = 0
  for (const layer of data) {
    let ordinal = 0
    for (const [type, xy] of layer.paths) {
      const b = buffers.get(type)
      if (!b) continue
      for (let i = 2; i < xy.length; i += 2) {
        b.pos.push(xy[i - 2], xy[i - 1], type === 'travel' && i === 2 ? lastZ : layer.z, xy[i], xy[i + 1], layer.z)
        b.order.push(ordinal++)
      }
      lastZ = layer.z
    }
    for (const b of buffers.values()) b.end.push(b.order.length)
  }
  for (const [k, { pos, end, order }] of buffers) {
    const line = lines(pos, paths[k][1], k === 'travel' ? 0.5 : 1)
    line.frustumCulled = false
    group.add(line)
    ranges.set(k, { line, end, order })
  }
  // A single GPU buffer per category. Binary search the chronological segment
  // index when scrubbing instead of rebuilding the polylines every frame.
  return (p: Stage) => {
    const idx = Math.min(data.length, p.layer) - 1
    let total = 0
    for (const { end } of ranges.values()) total += (end[idx] || 0) - (end[idx - 1] || 0)
    for (const [k, { line, end, order }] of ranges) {
      const start = end[idx - 1] || 0
      let lo = start,
        hi = end[idx] || 0
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (order[mid] < total * p.fraction) lo = mid + 1
        else hi = mid
      }
      const first = p.cumulative ? 0 : start
      line.geometry.setDrawRange(first * 2, (lo - first) * 2)
      line.visible = idx >= 0 && !p.hidden.includes(k)
    }
  }
}
export type SceneHandle = ReturnType<typeof createScene>
export function createScene(host: HTMLElement, frame: (f: Frame) => void, perspective: boolean) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
  renderer.localClippingEnabled = true
  const canvas = renderer.domElement
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  host.append(canvas)
  const scene = new T.Scene(),
    work = new T.Group(),
    plate = new T.Group(),
    slices = new T.Group(),
    currentPath = new T.Group(),
    measures = new T.Group()
  const sun = new T.DirectionalLight(0xffffff, 2.1)
  sun.position.set(-130, -210, 350)
  scene.add(work, plate, slices, currentPath, measures, sun, new T.HemisphereLight(0xffffff, 0xc5d3e4, 1.9))
  const camera = perspective
    ? new T.PerspectiveCamera(34, 1, 0.1, 15000)
    : new T.OrthographicCamera(-150, 150, 150, -150, 0.1, 15000)
  camera.up.set(0, 0, 1)
  const defaultDirection = new T.Vector3(118, -380, 318).normalize()
  camera.position.copy(defaultDirection).multiplyScalar(550)
  let autoFit = true
  const controls = new OrbitControls(camera, canvas)
  controls.mouseButtons = { LEFT: null, MIDDLE: T.MOUSE.PAN, RIGHT: T.MOUSE.ROTATE }
  controls.minZoom = 0.05
  controls.maxZoom = 160
  controls.minDistance = 2
  controls.maxDistance = 6000
  const gizmo = new TransformControls(camera, canvas)
  gizmo.setSize(0.74)
  scene.add(gizmo.getHelper())
  let p: Stage,
    attrs: Stage | undefined,
    dirty = 0,
    width = 1,
    height = 1,
    stopped = false
  let pathRender: ReturnType<typeof compile> | undefined
  let dark = document.documentElement.dataset.theme === 'dark'
  const gesture = new CadPointerGesture()
  const move = (e: PointerEvent) => gesture.move(e)
  const cancel = () => gesture.cancel()
  let drag = false
  const ray = new T.Raycaster()
  const cube = orbitViewCubeAdapter(camera, controls, request, [0, 0, 1])
  function request() {
    if (!dirty && !stopped) dirty = requestAnimationFrame(draw)
  }
  function draw() {
    dirty = 0
    if (!p || stopped) return
    renderer.render(scene, camera)
    const mmAcross =
      camera instanceof T.OrthographicCamera
        ? (camera.right - camera.left) / camera.zoom
        : 2 * camera.position.distanceTo(controls.target) * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect
    const goal = (mmAcross * 106) / width
    const d = 10 ** Math.floor(Math.log10(goal)),
      mm = d * (goal / d >= 5 ? 5 : goal / d >= 2 ? 2 : 1)
    const marks = (p.review?.marks || []).flatMap((m) => {
      const a = m.anchor
      if (
        a.kind !== 'print' ||
        !a.point ||
        a.field !== (p.preview ? 'layer' : 'model') ||
        (p.preview && a.layer !== p.layer)
      )
        return []
      const v = new T.Vector3(...a.point).project(camera)
      return Math.abs(v.z) > 1
        ? []
        : [{ id: m.id, label: m.label, x: ((v.x + 1) * width) / 2, y: ((1 - v.y) * height) / 2 }]
    })
    frame({
      adapter: cube.adapter,
      quaternion: camera.quaternion.clone().invert().toArray() as CubeQuaternion,
      scale: (mm * width) / mmAcross,
      mm,
      marks,
    })
  }
  function resize() {
    const firstSize = !(width > 1 && height > 1)
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
    renderer.setSize(width, height, false)
    if (camera instanceof T.PerspectiveCamera) camera.aspect = width / height
    else {
      camera.left = (-150 * width) / height
      camera.right = -camera.left
    }
    camera.updateProjectionMatrix()
    if (p && autoFit && firstSize && width > 1 && height > 1) fit()
    request()
  }
  function look(point: T.Vector3, span: number) {
    autoFit = false
    const dir = camera.position.clone().sub(controls.target).normalize()
    controls.target.copy(point)
    const size = Math.max(2, span)
    camera.position
      .copy(point)
      .addScaledVector(
        dir,
        camera instanceof T.PerspectiveCamera
          ? size / 2 / Math.tan((camera.fov * Math.PI) / 360)
          : Math.max(550, size * 2),
      )
    if (camera instanceof T.OrthographicCamera) camera.zoom = 300 / size
    camera.updateProjectionMatrix()
    controls.update()
    request()
  }
  // Fit the projected corners, including depth in perspective. Never rescale a part.
  function fit(id?: string) {
    if (!id) {
      camera.position.copy(controls.target).addScaledVector(defaultDirection, 550)
      controls.update()
    }
    const [w, d, h] = p.plan.settings.bed
    const box = new T.Box3()
    for (const item of p.plan.instances) {
      if (id ? item.id !== id : !item.visible) continue
      const src = p.models.find((m) => m.objectId === item.objectId)
      if (src) box.union(placement(src, item).box)
    }
    if (!id || box.isEmpty()) {
      box.expandByPoint(new T.Vector3(0, 0, -1.65))
      box.expandByPoint(new T.Vector3(w, d, p.envelope ? h : 0))
    }
    const center = box.getCenter(new T.Vector3())
    const inverse = camera.quaternion.clone().invert()
    const ratio = height / width
    let span = 2
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const v = new T.Vector3(x, y, z).sub(center).applyQuaternion(inverse)
          const margin = id ? 1.26 : 1.1
          const depth = camera instanceof T.PerspectiveCamera ? v.z * Math.tan((camera.fov * Math.PI) / 360) : 0
          span = Math.max(span, 2 * (Math.max(Math.abs(v.x) * ratio, Math.abs(v.y)) * margin + depth))
        }
    look(center, span)
    autoFit = !id
  }
  function focusIssue(issue: Issue) {
    const item = p.plan.instances.find((i) => i.id === issue.instanceId)
    const src = p.models.find((m) => m.objectId === item?.objectId)
    if (item && src) {
      const f = issue.faces?.[0]
      if (f !== undefined) {
        const { matrix } = placement(src, item)
        const vertex = (i: number) =>
          new T.Vector3().fromArray(src.model.positions, src.model.indices[3 * f + i] * 3).applyMatrix4(matrix)
        const direction = T.Triangle.getNormal(vertex(0), vertex(1), vertex(2), new T.Vector3())
        if (direction.lengthSq() > 0) {
          direction.addScaledVector(new T.Vector3(0.22, -0.55, 0.25), 0.6).normalize()
          camera.position.copy(controls.target).addScaledVector(direction, 550)
          controls.update()
        }
      }
    }
    fit(issue.instanceId)
  }
  function locate(a: PrintAnchor) {
    autoFit = false
    if (a.target && a.camera) {
      controls.target.fromArray(a.target)
      camera.position.fromArray(a.camera)
      controls.update()
    } else if (a.point) look(new T.Vector3(...a.point), 85)
    request()
  }
  const completePlane = new T.Plane(new T.Vector3(0, 0, -1), 0)
  const remainingPlane = new T.Plane(new T.Vector3(0, 0, 1), 0)
  // Only device-supplied layer indices may drive these clipping planes.
  function progress() {
    clear(currentPath)
    const idx = (p.liveLayer ?? 0) - 1
    const layer = p.layers[idx]
    if (!layer) return
    completePlane.constant = p.layers[idx - 1]?.z ?? 0
    remainingPlane.constant = -completePlane.constant
    const points: number[] = []
    for (const [kind, xy] of layer.paths) {
      if (kind === 'travel') continue
      for (let i = 2; i < xy.length; i += 2) points.push(xy[i - 2], xy[i - 1], layer.z, xy[i], xy[i + 1], layer.z)
    }
    const current = lines(points, dark ? '#ffd67e' : '#f19116')
    current.renderOrder = 2
    currentPath.add(current)
  }
  function rebuild() {
    gizmo.detach()
    clear(work)
    for (const item of p.plan.instances) {
      const src = p.models.find((m) => m.objectId === item.objectId)
      if (!src || (!item.visible && p.issue?.instanceId !== item.id) || !p.bodies) continue
      const { matrix, box } = placement(src, item),
        geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(src.model.positions, 3))
      geo.setIndex(src.model.indices)
      geo.applyMatrix4(matrix)
      geo.computeVertexNormals()
      const selected = item.id === p.selected,
        bad = p.check?.issues.some((i) => i.instanceId === item.id && i.severity === 'error')
      const color = p.issue?.message
        ? dark
          ? 0x8dabc1
          : 0x65889e
        : bad
          ? 0xd56554
          : selected
            ? 0x42a68d
            : dark
              ? 0x8dabc1
              : 0x65889e
      const mat = new T.MeshStandardMaterial({
        color,
        roughness: 0.74,
        metalness: 0.09,
        side: T.DoubleSide,
        transparent: p.supportMode,
        opacity: p.supportMode ? 0.74 : 1,
      })
      const center = box.getCenter(new T.Vector3())
      geo.translate(-center.x, -center.y, -center.z)
      const mesh = new T.Mesh(geo, mat)
      mesh.position.copy(center)
      mesh.userData.id = item.id
      work.add(mesh)
      if (p.liveLayer && p.layers.length) {
        mat.clippingPlanes = [completePlane]
        const ghost = new T.Mesh(
          geo,
          new T.MeshStandardMaterial({
            color,
            transparent: true,
            opacity: 0.2,
            depthWrite: false,
            side: T.DoubleSide,
            clippingPlanes: [remainingPlane],
          }),
        )
        mesh.add(ghost)
      }
      if (p.wire)
        mesh.add(
          new T.LineSegments(
            new T.WireframeGeometry(geo),
            new T.LineBasicMaterial({ color: dark ? 0xe3ecef : 0x284752, transparent: true, opacity: 0.32 }),
          ),
        )
      const highlight = (faces: number[] | undefined, color: number) => {
        if (!faces?.length) return
        const h = new T.BufferGeometry()
        h.setAttribute('position', geo.getAttribute('position'))
        h.setIndex(faces.flatMap((f) => src.model.indices.slice(f * 3, f * 3 + 3)))
        mesh.add(
          new T.Mesh(
            h,
            new T.MeshBasicMaterial({
              color,
              side: T.DoubleSide,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -3,
            }),
          ),
        )
      }
      if (p.issue?.instanceId === item.id) {
        highlight(p.issue.faces, p.issue.severity === 'error' ? 0xe34438 : 0xf49822)
        if (p.issue.point && !p.issue.faces?.length) {
          const dot = new T.Mesh(
            new T.SphereGeometry(1.1),
            new T.MeshBasicMaterial({ color: 0xe34438, depthTest: false }),
          )
          dot.position.set(...p.issue.point)
          dot.renderOrder = 5
          work.add(dot)
        }
      } else if (p.showOverhang) highlight(p.check?.overhangs?.[item.id], 0xed9935)
      if (selected && !item.locked && !p.preview && ['move', 'rotate'].includes(p.tool)) {
        gizmo.setMode(p.tool === 'move' ? 'translate' : 'rotate')
        gizmo.attach(mesh)
      }
    }
    if (p.supportVisible && !p.issue) {
      for (const [index, bar] of (p.check?.supports || []).entries()) {
        const [x, y, z0, z1, size] = bar
        const s = new T.Mesh(
          new T.BoxGeometry(size, size, Math.max(0.05, z1 - z0)),
          new T.MeshStandardMaterial({ color: p.supportIndex === index ? 0xff9c27 : 0x4b96d9 }),
        )
        s.position.set(x, y, (z0 + z1) / 2)
        s.userData.support = index
        work.add(s)
      }
    }
    if (p.supportMode)
      for (const block of [true, false]) {
        for (const [index, point] of (block ? p.plan.block : p.plan.add).entries()) {
          const r = block ? Math.max(2, p.plan.settings.spacing / 2) : 1.5
          const dot = new T.Mesh(
            new T.SphereGeometry(r, 14, 12),
            new T.MeshBasicMaterial({
              color: block ? 0xe54e40 : 0x2392d6,
              opacity: 0.68,
              transparent: true,
              depthTest: false,
            }),
          )
          dot.position.set(...point)
          dot.userData.mark = index
          dot.userData.block = block
          work.add(dot)
        }
      }
  }
  function update(next: Stage) {
    const old = attrs
    p = next
    if (
      !old ||
      old.grid !== p.grid ||
      old.axes !== p.axes ||
      old.platform !== p.platform ||
      old.envelope !== p.envelope ||
      String(old.plan.settings.bed) !== String(p.plan.settings.bed)
    ) {
      clear(plate)
      plate.add(bedGeometry(p, host))
    }
    plate.visible = !p.issue || p.issue.message === ''
    work.visible = !p.preview
    slices.visible = p.preview
    if (!old || old.layers !== p.layers) {
      clear(slices)
      pathRender = compile(p.layers, slices)
    }
    if (!old || old.liveLayer !== p.liveLayer || old.layers !== p.layers) progress()
    currentPath.visible = p.bodies
    pathRender?.(p)
    if (
      !old ||
      !!old.liveLayer !== !!p.liveLayer ||
      (p.liveLayer && old.layers !== p.layers) ||
      (
        [
          'models',
          'plan',
          'selected',
          'tool',
          'wire',
          'bodies',
          'check',
          'showOverhang',
          'supportVisible',
          'supportMode',
          'issue',
          'supportIndex',
          'preview',
        ] as const
      ).some((k) => p[k] !== old[k])
    )
      rebuild()
    if (!old || old.points !== p.points) {
      clear(measures)
      p.points.forEach((v, i) => {
        const s = new T.Mesh(
          new T.SphereGeometry(0.65),
          new T.MeshBasicMaterial({ color: 0xe66b28, depthTest: false }),
        )
        s.position.set(...v)
        measures.add(s)
        if (i) measures.add(lines([...p.points[i - 1], ...v], '#de5717'))
      })
    }
    if (
      !old ||
      old.envelope !== p.envelope ||
      old.plan.id !== p.plan.id ||
      (old.issue?.message && !p.issue) ||
      String(old.plan.settings.bed) !== String(p.plan.settings.bed)
    )
      fit()
    attrs = next
    if (!dirty) request()
  }
  function hit(e: PointerEvent): Hit | null {
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2(((e.clientX - rect.left) / width) * 2 - 1, 1 - ((e.clientY - rect.top) / height) * 2),
      camera,
    )
    const pose = { camera: camera.position.toArray() as XYZ, target: controls.target.toArray() as XYZ }
    if (p.preview) {
      const z = p.layers[p.layer - 1]?.z
      const point = z && ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), -z), new T.Vector3())
      if (point) return { ...pose, id: '', point: point.toArray() as XYZ, normal: new T.Vector3(0, 0, 1), face: 0 }
      return null
    }
    const hits = ray.intersectObjects(work.children, false)
    const x =
      (p.supportMode && p.tool === '删除支撑'
        ? hits.find((h) => h.object.userData.mark !== undefined || h.object.userData.support !== undefined)
        : undefined) || hits.find((h) => h.object.userData.id || p.supportMode)
    if (!x) return null
    return {
      point: x.point.toArray() as XYZ,
      id: '',
      ...x.object.userData,
      face: x.faceIndex || 0,
      normal: x.face?.normal.clone() || new T.Vector3(),
      ...pose,
    }
  }
  function down(e: PointerEvent) {
    gesture.down(e)
    drag = !!gizmo.dragging
  }
  function up(e: PointerEvent) {
    if (!gesture.click(e) || drag) return
    const x = hit(e)
    if (e.button === 0) p.onPick(x)
    if (e.button === 2 && x?.id) p.onContext(x.id, e.clientX, e.clientY)
  }
  function context(e: Event) {
    e.preventDefault()
  }
  gizmo.addEventListener('change', request)
  gizmo.addEventListener('dragging-changed', (e) => {
    controls.enabled = !e.value
    if (e.value) drag = true
  })
  gizmo.addEventListener('mouseUp', () => {
    const o = gizmo.object
    if (!o) return
    const i = p.plan.instances.find((x) => x.id === o.userData.id)
    if (!i) return
    const [x, y, z] = o.position.toArray(),
      src = p.models.find((m) => m.objectId === i.objectId)!
    const rotation = angles(
      o.quaternion
        .clone()
        .multiply(
          new T.Quaternion().setFromEuler(new T.Euler(...(i.rotation.map((v) => (v * Math.PI) / 180) as XYZ))),
        ),
    )
    const next = { ...i, rotation }
    const original = placement(src, i).box.getCenter(new T.Vector3())
    const offset = new T.Vector3(x, y, z).sub(original)
    next.position = i.position.map((v, n) => round(v + offset.getComponent(n))) as XYZ
    if (gizmo.mode === 'rotate') next.position[2] = 0
    p.onDrag(next)
  })
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointercancel', cancel)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('contextmenu', context)
  controls.addEventListener('start', () => {
    autoFit = false
  })
  controls.addEventListener('change', request)
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(host)
  resize()
  const theme = new MutationObserver(() => {
    dark = document.documentElement.dataset.theme === 'dark'
    attrs = undefined
    if (p) update(p)
  })
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'theme-mode'] })
  return {
    update,
    fit,
    focusIssue,
    locate,
    adapter: cube.adapter,
    dispose() {
      stopped = true
      cancelAnimationFrame(dirty)
      theme.disconnect()
      resizeObserver.disconnect()
      cube.dispose()
      controls.dispose()
      gizmo.dispose()
      ;[plate, work, slices, measures, currentPath].forEach(clear)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointercancel', cancel)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('contextmenu', context)
      renderer.dispose()
      canvas.remove()
    },
  }
}
