import { useLayoutEffect, useRef, useState } from 'react'
import { Button, Dialog, Input, Radio } from 'tdesign-react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cadMouseButtons } from '../cad/cadMouse'
import { fieldRange, formatValue as fmt, palette, type Field } from './FeaViewGeometry'
import { fieldSurface } from './FeaViewLayers'
import type { ColorRange, Project } from './types'

type Range = ColorRange & { mode: '锁定' | '自定义' }

// Display preferences and one immutable solved snapshot live outside the keyed case editor.
export function useComparison() {
  const [ranges, setRanges] = useState<Partial<Record<Field, Range>>>({})
  const [reference, pin] = useState<Project>()
  return { ranges, setRanges, reference, pin }
}
type Props = { project: Project; field: Field; comparison: ReturnType<typeof useComparison> }

function RangeDialog({ project, field, comparison, close }: Props & { close: () => void }) {
  const current = comparison.ranges[field]
  const auto = fieldRange(project.solution!, field)
  const [mode, setMode] = useState<'自动' | Range['mode']>(current?.mode || '自动')
  const [lo, setLo] = useState(String(current?.min ?? auto.min))
  const [hi, setHi] = useState(String(current?.max ?? auto.max))
  const min = Number(lo), max = Number(hi)
  const invalid = mode === '自定义' && (!lo.trim() || !hi.trim() || !Number.isFinite(max) ||
    !(min >= 0 && min < max) || !Number.isFinite(Math.fround(max)) || Math.fround(min) === Math.fround(max) ||
    max - min <= 1e-12 * Math.max(1, max))
  function apply() {
    if (invalid) return
    if (mode === '锁定' && current?.mode === mode) return close()
    const range = mode === '自动' ? undefined : mode === '自定义' ? { min, max, mode } :
      { min: auto.uniform ? 0 : auto.min, max: auto.max || 1, mode }
    comparison.setRanges(prev => ({ ...prev, [field]: range }))
    close()
  }
  return (
    <Dialog visible width={440} header={'色标设置 · ' + auto.name} onClose={close} onConfirm={apply}
      confirmBtn={{ tag: 'button', content: '应用', disabled: invalid }}>
      <div className="fea-range-options">
        <Radio.Group value={mode} onChange={value => setMode(value as typeof mode)}>
          <Radio value="自动">自动范围</Radio>
          <Radio value="锁定">锁定范围</Radio>
          <Radio value="自定义">自定义</Radio>
        </Radio.Group>
        <div>当前结果范围　{fmt(auto.min)} – {fmt(auto.max)} {auto.unit}</div>
        {mode === '自定义' && <>
          <div className="fea-range-inputs">
            <label>下限 / {auto.unit}<Input value={lo} onChange={setLo} /></label>
            <label>上限 / {auto.unit}<Input value={hi} onChange={setHi} /></label>
          </div>
          {invalid && <span role="alert">请输入有效范围，下限须非负且小于上限。</span>}
        </>}
        <span>{mode === '自动' ? '随当前结果的最小值和最大值调整。' :
          (mode === '锁定' ? '锁定 ' + fmt(current?.mode === '锁定' ? current.min : auto.uniform ? 0 : auto.min) +
            ' – ' + fmt(current?.mode === '锁定' ? current.max : auto.max || 1) + ' ' + auto.unit + '。' : '') + '切换工况或重新求解时保留，超出范围的数值使用端点颜色。'}</span>
      </div>
    </Dialog>
  )
}

type Pair = { baseline: Project; project: Project; field: Field }
// Render two original-shape fields with the same camera and scalar mapping.
function ComparePlots({ baseline, project, field }: Pair) {
  const host = useRef<HTMLDivElement>(null)
  const reset = useRef<() => void>()
  const [failed, setFailed] = useState(false)
  const a = fieldRange(baseline.solution!, field), b = fieldRange(project.solution!, field)
  const min = Math.min(a.min, b.min), max = Math.max(a.max, b.max)
  const range = fieldRange(project.solution!, field, { min, max })
  useLayoutEffect(() => {
    const root = host.current!
    let renderer: T.WebGLRenderer
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setFailed(true)
      return
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setScissorTest(true)
    root.append(renderer.domElement)
    const plots = [baseline, project].map(p => fieldSurface(p.mesh!, p.solution!, field, 0, { min, max }))
    const scenes = plots.map(plot => new T.Scene().add(plot))
    const box = new T.Box3().setFromObject(plots[0]).expandByObject(plots[1])
    const centre = box.getCenter(new T.Vector3())
    const diameter = box.getSize(new T.Vector3()).length()
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, diameter * 100)
    camera.up.set(0, 0, 1)
    camera.position.copy(centre).add(new T.Vector3(1.25,-2,1.1).setLength(diameter * 2))
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.copy(centre)
    controls.mouseButtons = cadMouseButtons()
    controls.update()
    controls.saveState()
    reset.current = () => controls.reset()
    let w = 0, h = 0
    function draw() {
      if (!w || !h) return
      scenes.forEach((scene,i) => {
        renderer.setViewport(i*w, 0, w, h)
        renderer.setScissor(i*w, 0, w, h)
        renderer.render(scene, camera)
      })
    }
    function resize() {
      w = Math.floor(root.clientWidth / 2)
      h = root.clientHeight
      if (!w || !h) return
      renderer.setSize(w*2, h)
      const span = diameter * 0.53 / Math.min(w,h)
      camera.right = w * span
      camera.left = -camera.right
      camera.top = h * span
      camera.bottom = -camera.top
      camera.updateProjectionMatrix()
      draw()
    }
    controls.addEventListener('change', draw)
    const observer = new ResizeObserver(resize)
    observer.observe(root)
    resize()
    return () => {
      observer.disconnect()
      controls.removeEventListener('change', draw)
      controls.dispose()
      plots.forEach(p => { p.geometry.dispose(); p.material.dispose() })
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [baseline, project, field, min, max])
  return <>
    <div className="fea-compare-key">
      <strong>{range.name} / {range.unit}</strong>
      {fmt(min)} <i style={{ background: range.uniform ? palette[3] : 'linear-gradient(to right,' + palette.join(',') + ')' }} /> {fmt(max)}
      <Button variant="text" size="small" onClick={() => reset.current?.()}>重置视角</Button>
    </div>
    <div className="fea-compare-pair">
      {[baseline, project].map((p,i) => {
        const r = i ? b : a
        const loads = p.config.loads.map(l => l.value + (l.type === 'force' ? ' N' : ' MPa')).join('、')
        return <section key={i}>
          <strong>{i ? '当前' : '基准'} · {p.config.name}</strong>
          <div>载荷 {loads}　{p.config.material?.name}　网格 {p.config.size} mm</div>
          <div>最大 {fmt(r.max)} {r.unit}　最小 {fmt(r.min)} {r.unit}</div>
        </section>
      })}
    </div>
    <div className="fea-compare-canvas" ref={host}>{failed && '无法打开对比视图，请检查 WebGL 支持。'}</div>
    <span>两图采用原始形状，色标覆盖两组结果的完整范围。右键旋转 · 中键平移 · 滚轮缩放</span>
  </>
}

export default function ResultControls(props: Props) {
  const { project, field, comparison } = props
  const [dialog, open] = useState<'range' | 'compare'>()
  const close = () => open(undefined)
  const { reference, pin } = comparison
  const hash = (p: Project) => p.objects.find(o => o.objectId === p.config.objectId)?.fileHash
  const baseline = reference && reference.taskId === project.taskId && reference.config.objectId === project.config.objectId &&
    hash(reference) === hash(project) ? reference : undefined
  const range = comparison.ranges[field]
  const actual = fieldRange(project.solution!, field)
  const clipped = range && (range.max < actual.max || range.min > actual.min)
  return <div className="fea-legend-actions">
    <button type="button" aria-label="色标设置" onClick={() => open('range')}>色标 · {range?.mode || '自动'}</button>
    {clipped && <span>超出色标范围</span>}
    <button type="button" onClick={() => open('compare')}>工况对比{baseline ? ' · 已设基准' : ''}</button>
    {dialog === 'range' && <RangeDialog {...props} close={close} />}
    {dialog === 'compare' && <Dialog visible placement="center" header="工况对比" width={baseline ? 'min(980px, 92vw)' : 480}
      onClose={close} footer={false}>
      <div className="fea-compare">
        {baseline ? <ComparePlots baseline={baseline} project={project} field={field} /> :
          <div>将当前结果设为基准。调整载荷后重新求解，或切换到同一实体的另一项分析，再打开此处并排查看云图。</div>}
        <div className="fea-compare-footer">
          <span>基准仅在当前工作区保留，刷新后清除。</span>
          {reference && <Button variant="outline" onClick={() => { pin(undefined); close() }}>清除基准</Button>}
          <Button theme="primary" onClick={() => { pin(project); close() }}>{reference ? '替换为当前结果' : '设为对比基准'}</Button>
        </div>
      </div>
    </Dialog>}
  </div>
}
