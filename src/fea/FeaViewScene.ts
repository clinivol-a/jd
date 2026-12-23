import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cadMouseButtons, CadPointerGesture } from '../cad/cadMouse'
import { cadMeasureValue } from '../cad/CadMeasurements'
import { cadScale } from '../cad/cadScale'
import { orbitViewCubeAdapter } from '../professional/orbitViewCubeAdapter'
import { syncOrbitUp } from '../professional/viewCubeMotion'
import type { CubeQuaternion, ViewCubeAdapter } from '../professional/viewCubeGeometry'
import { separateReviewMarkers } from '../review/sliceMarkers'
import type { ReviewAnchor } from '../review/types'
import { extremePoint, fieldRange, formatValue, nearestFace, planarRegion, probe, sample, triangle, weights } from './FeaViewGeometry'
import { boundaryLayer, highlight, makeObject, release } from './FeaViewLayers'
import type { Hit, Vec3, ViewProps } from './types'

type ModelAnchor = Extract<ReviewAnchor, { kind: 'model' }>
type ScreenPoint = { x: number; y: number }
export type ProbePreview = ScreenPoint & { reading: string }
type Pin = ScreenPoint & { id: string; label: string; anchorX: number; anchorY: number }
export type Frame = {
  quaternion: CubeQuaternion
  adapter: ViewCubeAdapter
  scale: ReturnType<typeof cadScale>
  points: ScreenPoint[]
  pins: Pin[]
  reading?: string
}
const iso: Vec3 = [1.25, -2, 1.1]
const standard: Record<string, Vec3> = {
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  top: [0, 0, 1],
  bottom: [0, 0, -1],
  iso,
}
const fov = 40,
  tangent = 2 * Math.tan(T.MathUtils.degToRad(fov / 2))
const vec = (a: Vec3) => new T.Vector3(...a)
const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i])

export class FeaViewScene {
  private renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  private scene = new T.Scene()
  private camera: T.OrthographicCamera | T.PerspectiveCamera
  private controls!: OrbitControls
  private cube!: ReturnType<typeof orbitViewCubeAdapter>
  private resizeObserver = new ResizeObserver(() => this.resize())
  private props: ViewProps
  private models = new T.Group()
  private bodies: T.Mesh[] = []
  private boundary = new T.Group()
  private hover?: { group: T.Group; seed: number; faces: number[] }
  private hoverFrame = 0
  private span = 1
  private gesture = new CadPointerGesture()
  private points: T.Vector3[] = []
  private reading?: string
  private markers: { id: string; label: string; position: T.Vector3 }[] = []

  constructor(
    private host: HTMLDivElement,
    props: ViewProps,
    private frame: (f: Frame) => void,
    private error: (m: string) => void,
    private preview: (value?: ProbePreview) => void,
  ) {
    this.props = props
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    const canvas = this.renderer.domElement
    this.host.append(canvas)
    const key = new T.DirectionalLight(0xffffff, 1.5)
    key.position.set(1, -1, 2)
    this.scene.add(new T.HemisphereLight(0xffffff, 0xa6b0c1, 2.5), key)
    this.camera = this.makeCamera()
    this.navigation(vec(iso), new T.Vector3(), new T.Vector3(0, 0, 1))
    this.update(props, true)
    this.resizeObserver.observe(this.host)
    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('pointerup', this.up)
    canvas.addEventListener('pointercancel', this.cancel)
    canvas.addEventListener('pointerleave', this.clearHover)
    canvas.addEventListener('wheel', this.clearHover)
  }
  private makeCamera() {
    return this.props.projection === 'orthographic'
      ? new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 1e6)
      : new T.PerspectiveCamera(fov, 1, 0.001, 1e6)
  }
  private navigation(position: T.Vector3, target: T.Vector3, up: T.Vector3) {
    this.camera.position.copy(position)
    this.camera.up.copy(up)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.copy(target)
    this.controls.mouseButtons = cadMouseButtons()
    this.controls.minZoom = 0.1
    this.controls.maxZoom = 100
    this.controls.update()
    this.controls.addEventListener('change', this.render)
    this.cube = orbitViewCubeAdapter(this.camera, this.controls, this.render, [0, 0, 1])
  }
  private stopNavigation() {
    this.cube.dispose()
    this.controls.removeEventListener('change', this.render)
    this.controls.dispose()
  }
  private get ratio() {
    return Math.max(1, this.host.clientWidth) / Math.max(1, this.host.clientHeight)
  }
  private visibleHeight() {
    return this.camera instanceof T.OrthographicCamera
      ? this.span / this.camera.zoom
      : (this.camera.position.distanceTo(this.controls.target) * tangent) / this.camera.zoom
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    if (this.camera instanceof T.OrthographicCamera) {
      this.camera.top = this.span / 2
      this.camera.bottom = -this.span / 2
      this.camera.right = (this.span / 2) * this.ratio
      this.camera.left = -this.camera.right
    } else this.camera.aspect = this.ratio
    this.camera.updateProjectionMatrix()
    this.render()
  }
  private render = () => {
    if (!this.cube) return
    const { clientWidth: w, clientHeight: h } = this.host
    this.renderer.render(this.scene, this.camera)
    const screen = (point: T.Vector3) => {
      const p = point.clone().project(this.camera)
      return { x: ((1 + p.x) * w) / 2, y: ((1 - p.y) * h) / 2, z: p.z }
    }
    const pins = this.markers
      .map((m) => ({ id: m.id, label: m.label, ...screen(m.position) }))
      .filter((p) => p.z >= -1 && p.z <= 1 && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h)
    this.frame({
      quaternion: this.camera.quaternion.clone().invert().toArray() as CubeQuaternion,
      adapter: this.cube.adapter,
      scale: cadScale(h / this.visibleHeight(), this.camera instanceof T.PerspectiveCamera),
      points: this.points.map(screen),
      reading: this.reading,
      pins: separateReviewMarkers(pins),
    })
  }

  private fit(id?: string, faces?: number[]) {
    const box = new T.Box3()
    const source = this.props.objects.find((o) => o.objectId === id)?.model
    if (source && faces?.length) {
      for (const f of faces)
        if (f >= 0 && f * 3 + 2 < source.indices.length) {
          const t = triangle(source, f)
          box.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c)
        }
    }
    if (box.isEmpty())
      for (const body of this.bodies) {
        if (!id || body.userData.objectId === id) box.expandByObject(body)
      }
    if (box.isEmpty()) {
      this.resize()
      return
    }
    this.cube.adapter.beginDrag()
    const center = box.getCenter(new T.Vector3())
    const size = box.getSize(new T.Vector3()).length() || 1
    const direction = this.camera.position.clone().sub(this.controls.target).normalize()
    this.controls.target.copy(center)
    this.span = (size * 1.24) / Math.min(1, this.ratio)
    this.camera.zoom = 1
    this.camera.position.copy(center).addScaledVector(direction, this.span / tangent + size * 0.35)
    this.controls.update()
    this.resize()
  }
  private focusReview(a: ModelAnchor) {
    const camera = this.camera,
      view = a.cameraView
    this.cube.adapter.beginDrag()
    camera.position.fromArray(a.camera)
    this.controls.target.fromArray(a.target)
    if (view) {
      if (view.up) camera.up.fromArray(view.up)
      camera.zoom = view.zoom
      if (view.frustumHeight) this.span = view.frustumHeight
      if (view.projection !== this.props.projection) {
        if (camera instanceof T.OrthographicCamera)
          this.span = camera.position.distanceTo(this.controls.target) * tangent
        else
          camera.position
            .sub(this.controls.target)
            .setLength(this.span / tangent)
            .add(this.controls.target)
      }
    }
    syncOrbitUp(this.controls)
    this.controls.update()
    this.resize()
  }
  private syncMarkers() {
    const { review, mesh, solution, display, config, deform } = this.props
    this.markers = []
    for (const m of review?.marks ?? []) {
      const a = m.anchor
      if (a.kind !== 'model' || !a.point || !this.bodies.some((b) => b.userData.objectId === a.objectId)) continue
      const object = this.props.objects.find((o) => o.objectId === a.objectId)
      if (!object || (a.objectFileHash && a.objectFileHash !== object.fileHash)) continue
      const position = vec(a.point)
      if (
        a.objectId === config.objectId &&
        mesh &&
        solution &&
        deform &&
        (display === 'stress' || display === 'displacement')
      ) {
        // Apply display-only deformation at the saved undeformed CAD location.
        const near = nearestFace(
          { indices: mesh.surface, positions: mesh.nodes },
          position,
          mesh.faceMap.indexOf(a.face),
        )
        position.addScaledVector(
          sample(triangle({ indices: mesh.surface, positions: solution.displacement }, near.face), near.bary),
          deform,
        )
      }
      this.markers.push({ id: m.id, label: m.label, position })
    }
  }
  private animationFrame = 0
  private restartDemo() {
    cancelAnimationFrame(this.animationFrame)
    if (!this.props.animating) return
    const body = this.bodies.find(b => b.userData.surface)
    if (!body || !(body.material instanceof T.ShaderMaterial)) return
    body.frustumCulled = false
    const phase = body.material.uniforms.phase
    const start = performance.now()
    const tick = (now: number) => {
      phase.value = (1 - Math.cos((now - start) * Math.PI / 1500)) / 2
      this.renderer.render(this.scene, this.camera)
      this.animationFrame = requestAnimationFrame(tick)
    }
    tick(start)
  }
  update(next: ViewProps, first = false) {
    const prev = this.props
    this.props = next
    const sourceChanged =
      prev.objects.length !== next.objects.length ||
      prev.objects.some((o, i) => o.fileHash !== next.objects[i].fileHash || o.objectId !== next.objects[i].objectId)
    const switched = prev.config.objectId !== next.config.objectId
    const mode = next.display !== prev.display || prev.deform !== next.deform
    const visibility = !same(prev.hidden, next.hidden)
    const changed =
      first ||
      sourceChanged ||
      mode ||
      prev.outline !== next.outline ||
      prev.animating !== next.animating ||
      switched ||
      visibility ||
      prev.mesh !== next.mesh ||
      prev.solution !== next.solution
    const command = next.command?.seq !== prev.command?.seq || first ? next.command : undefined
    if (changed || command || prev.projection !== next.projection || prev.tool !== next.tool ||
        prev.review?.placing !== next.review?.placing || !same(next.faces, prev.faces)) this.clearHover()
    if (
      changed ||
      prev.tool !== next.tool ||
      command?.key === 'clear' ||
      !!prev.review?.placing !== !!next.review?.placing
    ) {
      this.points = []
      this.measurements = []
      this.reading = undefined
      this.error('')
    }
    if (changed) {
      release(this.models)
      this.models = new T.Group()
      this.bodies = []
      for (const object of next.objects) {
        if (next.hidden.includes(object.objectId)) continue
        const { body, group } = makeObject(object, next)
        this.bodies.push(body)
        this.models.add(group)
      }
      this.scene.add(this.models)
      this.restartDemo()
    } else if (prev.colorRange !== next.colorRange && next.solution &&
        (next.display === 'stress' || next.display === 'displacement')) {
      const { min, max, uniform } = fieldRange(next.solution, next.display, next.colorRange)
      const body = this.bodies.find(b => b.userData.surface)
      if (body?.material instanceof T.ShaderMaterial) {
        body.material.uniforms.lo.value = min
        body.material.uniforms.invSpan.value = uniform ? 0 : 1 / (max - min)
      }
    }
    if (
      changed ||
      prev.showBC !== next.showBC ||
      !same(next.faces, prev.faces) ||
      prev.config.loads !== next.config.loads ||
      prev.config.supports !== next.config.supports
    ) {
      release(this.boundary)
      const active = this.bodies.find((b) => b.userData.objectId === next.config.objectId)
      const object = next.objects.find((o) => o.objectId === next.config.objectId)
      if (active && object) {
        this.boundary = boundaryLayer(next, object, active.geometry.boundingSphere?.radius || 1)
        this.scene.add(this.boundary)
      } else this.boundary = new T.Group()
    }
    if (changed || prev.review?.marks !== next.review?.marks) this.syncMarkers()
    if (prev.projection !== next.projection) {
      const up = this.camera.up.clone(),
        target = this.controls.target.clone(),
        direction = this.camera.position.clone().sub(target)
      this.span = this.visibleHeight()
      this.stopNavigation()
      this.camera = this.makeCamera()
      if (this.camera instanceof T.PerspectiveCamera) direction.setLength(this.span / tangent)
      this.navigation(target.clone().add(direction), target, up)
      this.resize()
    }
    if (first || sourceChanged || (!prev.objects.some((o) => !prev.hidden.includes(o.objectId)) && this.bodies.length))
      this.fit()
    if (command) {
      if (command.key === 'extreme' && command.extreme && next.mesh && next.solution) {
        const { position, location, ...hit } = extremePoint(next.mesh, next.solution, command.extreme, next.deform)
        const projected = position.clone().project(this.camera)
        if (Math.max(Math.abs(projected.x), Math.abs(projected.y), Math.abs(projected.z)) > 0.95)
          this.fit(next.config.objectId)
        this.points = [position]
        this.reading = hit.label.slice(0, 2) + ' · ' + location + ' · ' + formatValue(hit.value) + ' ' + hit.unit
        next.onHit(hit)
      }
      if (command.key === 'fit') this.fit()
      if (command.key === 'focus') this.fit(command.objectId ?? next.config.objectId, command.faces)
      if (standard[command.key]) this.cube.adapter.direction(standard[command.key])
    }
    if (
      next.review &&
      (first ||
        prev.review?.selectedId !== next.review.selectedId ||
        prev.review?.focusRequest !== next.review.focusRequest)
    ) {
      const anchor = next.review.marks.find((m) => m.id === next.review?.selectedId)?.anchor
      if (anchor?.kind === 'model') this.focusReview(anchor)
    }
    this.render()
  }

  private raycast(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(
      new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2),
      this.camera,
    )
    return ray.intersectObjects<T.Mesh>(this.bodies, false)[0]
  }
  private clearHover = () => {
    cancelAnimationFrame(this.hoverFrame)
    this.hoverFrame = 0
    this.preview()
    if (this.hover) {
      release(this.hover.group)
      this.hover = undefined
      this.renderer.render(this.scene, this.camera)
    }
  }
  private previewAt(e: PointerEvent) {
    const { config, objects, display, tool, mesh, solution } = this.props
    const hit = this.raycast(e)
    const index = hit?.faceIndex
    if (index == null || !hit.face || hit.object.userData.objectId !== config.objectId) return this.clearHover()
    if (tool === 'probe' && mesh && solution && (display === 'stress' || display === 'displacement')) {
      const { a, b, c } = hit.face
      const tri = new T.Triangle().setFromAttributeAndIndices(hit.object.geometry.getAttribute('position'), a, b, c)
      if (!tri.getArea()) return this.clearHover()
      const result = probe(mesh, solution, index, weights(tri, hit.point), display)
      const { unit } = fieldRange(solution, display)
      this.preview({ x: e.offsetX, y: e.offsetY, reading: formatValue(result.value) + ' ' + unit })
    } else if ((tool === 'region' || tool === 'face') && display === 'geometry') {
      if (this.hover?.seed === index) return
      const { model } = objects.find((o) => o.objectId === config.objectId)!
      const faces = tool === 'region' ? planarRegion(model, index) : [index]
      if (this.hover) release(this.hover.group)
      const group = new T.Group()
      highlight(group, model, faces, 0x5cc8aa, 4)
      this.hover = { group, seed: index, faces }
      this.scene.add(group)
      this.renderer.render(this.scene, this.camera)
    }
  }
  private down = (e: PointerEvent) => {
    this.gesture.down(e)
    if (e.button !== 0) this.clearHover()
  }
  private move = (e: PointerEvent) => {
    this.gesture.move(e)
    if (this.props.animating || e.buttons || this.props.review?.placing || !['region', 'face', 'probe'].includes(this.props.tool)) return
    cancelAnimationFrame(this.hoverFrame)
    this.hoverFrame = requestAnimationFrame(() => this.previewAt(e))
  }
  private cancel = () => {
    this.clearHover()
    this.gesture.cancel()
  }
  private up = (e: PointerEvent) => {
    if (!this.gesture.click(e) || e.button !== 0 || this.props.animating) return
    try {
      this.error('')
      const hit = this.raycast(e)
      if (hit?.faceIndex != null && hit.face) this.pick(hit.object as T.Mesh, hit.face, hit.faceIndex, hit.point)
      else if (this.props.tool !== 'select' || this.props.review?.placing) this.error('请在可见模型表面取点。')
      else this.props.onObject(null)
    } catch (e) {
      this.error((e as Error).message)
    }
    this.clearHover()
    this.render()
  }
  private pick(body: T.Mesh, face: T.Face, index: number, point: T.Vector3) {
    const { review, config, mesh, solution, display, tool, objects } = this.props
    const object = objects.find((o) => o.objectId === body.userData.objectId)!
    const active = object.objectId === config.objectId
    const tri = new T.Triangle().setFromAttributeAndIndices(
      body.geometry.getAttribute('position'),
      face.a,
      face.b,
      face.c,
    )
    const bary = weights(tri, point)
    const current = active && mesh && body.userData.surface ? mesh : null
    const xyz = current
      ? sample(triangle({ positions: current.nodes, indices: current.surface }, index), bary)
      : sample(triangle(object.model, index), bary)
    const field = display === 'displacement' || display === 'stress' ? display : undefined
    if (review?.placing) {
      if (!active) throw new Error('请在分析对象表面添加建议。')
      const mapped = current
        ? nearestFace(object.model, xyz, current.faceMap[index])
        : { face: index, bary, point: xyz }
      review.onPick({
        kind: 'model',
        objectId: object.objectId,
        objectFileHash: object.fileHash,
        face: mapped.face,
        barycentric: mapped.bary,
        point: mapped.point.toArray(),
        feaField: field ?? 'geometry',
        camera: this.camera.position.toArray(),
        target: this.controls.target.toArray(),
        cameraView: {
          projection: this.props.projection,
          up: this.camera.up.toArray(),
          zoom: this.camera.zoom,
          frustumHeight: this.span,
        },
      })
      return
    }
    if (tool === 'distance' || tool === 'angle') {
      if (this.points.length >= (tool === 'distance' ? 2 : 3)) {
        this.points = []
        this.measurements = []
      }
      this.points.push(point)
      this.measurements.push(xyz.toArray())
      const value = cadMeasureValue(tool, this.measurements)
      if (value === null) {
        this.reading = undefined
        this.props.onHit(null)
        if (this.points.length === 3) throw new Error('测量点重复，请重新取点。')
      } else
        this.setReading({
          point: xyz.toArray(),
          label: tool === 'distance' ? '距离' : '角度',
          value,
          unit: tool === 'distance' ? 'mm' : '°',
        })
      return
    }
    if (tool === 'region' || tool === 'face') {
      if (!active || display !== 'geometry') throw new Error('请在当前分析对象的原始几何上选区。')
      const ids = this.hover?.seed === index ? this.hover.faces : tool === 'face' ? [index] : planarRegion(object.model, index)
      const selected = new Set(this.props.faces)
      const remove = ids.every((f) => selected.has(f))
      for (const f of ids)
        if (remove) selected.delete(f)
        else selected.add(f)
      this.props.onFaces([...selected].sort((a, b) => a - b))
      return
    }
    if (field && current && solution) {
      const result = probe(current, solution, index, bary, field)
      const { unit, name } = fieldRange(solution, field)
      this.points = [point]
      this.setReading({ point: result.point.toArray(), value: result.value, label: name, unit })
    } else if (tool === 'probe') throw new Error('请在当前结果云图上取点。')
    else this.props.onObject(object.objectId)
  }
  private measurements: Vec3[] = []
  private setReading(hit: Hit) {
    this.reading = formatValue(hit.value) + ' ' + hit.unit
    this.props.onHit(hit)
  }
  dispose() {
    cancelAnimationFrame(this.animationFrame)
    const canvas = this.renderer.domElement
    canvas.removeEventListener('pointerdown', this.down)
    canvas.removeEventListener('pointermove', this.move)
    canvas.removeEventListener('pointerup', this.up)
    canvas.removeEventListener('pointercancel', this.cancel)
    canvas.removeEventListener('pointerleave', this.clearHover)
    canvas.removeEventListener('wheel', this.clearHover)
    this.clearHover()
    this.stopNavigation()
    this.resizeObserver.disconnect()
    release(this.boundary)
    release(this.models)
    this.renderer.dispose()
    canvas.remove()
  }
}
