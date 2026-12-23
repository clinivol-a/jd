import { useLayoutEffect, useRef, useState } from 'react'
import { Alert, Button, Loading } from 'tdesign-react'
import ViewCube from '../professional/ViewCube'
import { zUpFaces } from '../professional/viewCubeGeometry'
import { IconButton } from '../fea/FeaTools'
import { PrintIcon } from './PrintTools'
import { createScene, type Frame, type Stage } from './PrintScene'
import type { Editor } from './usePrintEditor'
import { round } from './geometry'
import '../fea/feaViewport.css'
function Scene({ stage, scene }: { stage: Stage; scene: Editor['scene'] }) {
  const host = useRef<HTMLDivElement>(null),
    [frame, set] = useState<Frame>(),
    [error, fail] = useState('')
  useLayoutEffect(() => {
    try {
      const view = createScene(host.current!, set, stage.perspective)
      scene.current = view
      return () => {
        view.dispose()
        scene.current = undefined
      }
    } catch {
      fail('三维视图无法启动，请检查 WebGL 2 和浏览器硬件加速。')
    }
  }, [stage.perspective])
  useLayoutEffect(() => {
    scene.current?.update(stage)
  }, [stage])
  return (
    <>
      <div className="fea-view-canvas" ref={host} />
      {error && <Alert className="fea-view-error" theme="error" message={error} />}
      {frame && (
        <>
          <ViewCube faces={zUpFaces} adapter={frame.adapter} quaternion={frame.quaternion} />
          {stage.ruler && (
            <div className="fea-view-scale" style={{ width: frame.scale }}>
              <span>
                {stage.perspective ? '约 ' : ''}
                {round(frame.mm)} mm
              </span>
            </div>
          )}
          {frame.marks.map((m) => (
            <button
              type="button"
              key={m.id}
              className={'review-marker' + (stage.review?.selectedId === m.id ? ' is-selected' : '')}
              style={{ left: m.x, top: m.y }}
              onClick={() => stage.review?.onSelect(m.id)}
            >
              {m.label}
            </button>
          ))}
        </>
      )}
    </>
  )
}
function Scrub({ e }: { e: Editor }) {
  const { layers, layer, playing, go } = e
  const [draft, edit] = useState<string>()
  const z = layers[layer - 1]?.z
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current!
    function scroll(event: WheelEvent) {
      event.preventDefault()
      event.stopPropagation()
      if (event.deltaY) go(layer - Math.sign(event.deltaY))
    }
    el.addEventListener('wheel', scroll, { passive: false })
    return () => el.removeEventListener('wheel', scroll)
  }, [go, layer])
  function apply() {
    if (draft && Number.isFinite(+draft)) go(Math.round(+draft))
    edit(undefined)
  }
  const button = (name: string, disabled = false) => (
    <IconButton
      name={name}
      icon={<PrintIcon name={name} />}
      run={() => e.choose(name === '暂停' ? '播放' : name)}
      disabled={disabled}
    />
  )
  return (
    <div ref={root} className="print-scrub" data-layer={layer} data-z={z}>
      <div className="print-layer-meta">
        <div>
          <input
            aria-label="当前层"
            inputMode="numeric"
            value={draft ?? String(layer)}
            onChange={(ev) => edit(ev.target.value)}
            onBlur={apply}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') ev.currentTarget.blur()
              if (ev.key === 'Escape') edit(undefined)
            }}
          />{' '}
          / {layers.length} 层
        </div>
        <span>高度 {round(z)} mm</span>
      </div>
      {e.inTask && (
        <Button
          variant="outline"
          theme="primary"
          className="print-follow"
          onClick={() => {
            e.play(false)
            e.execution.inspect(false)
          }}
        >
          {['printing', 'paused'].includes(e.execution.job?.status || '') ? '返回实时进度' : '返回任务视图'}
        </Button>
      )}
      {button('下一层', layer === layers.length)}
      <input
        type="range"
        aria-label="分层滑杆"
        min={1}
        max={layers.length}
        value={layer}
        onChange={(ev) => go(Number(ev.target.value))}
      />
      {button('上一层', layer === 1)}
      {button(playing ? '暂停' : '播放')}
    </div>
  )
}
export default function PrintView({ e }: { e: Editor }) {
  const { preview, tool, pane, blocked, spatial, check, state } = e
  const stage: Stage = {
    plan: e.displayPlan,
    models: e.p.models,
    selected: e.selected,
    tool: blocked ? '' : tool === '移动' ? 'move' : tool === '旋转' ? 'rotate' : tool,
    preview: preview && !!e.layers.length,
    supportMode: e.supportMode,
    check: pane === '上游模型' ? undefined : check,
    issue: e.face
      ? { severity: 'warning', message: '', instanceId: e.face.id, faces: [e.face.face] }
      : check?.issues[e.issue ?? -1],
    grid: e.grid,
    axes: e.axes,
    envelope: e.envelope,
    bodies: e.bodies,
    ruler: e.ruler,
    platform: e.platform,
    wire: e.wire,
    supportVisible: e.supportVisible && !e.inTask,
    showOverhang: e.showOverhang,
    supportIndex: e.supportIndex,
    perspective: e.perspective,
    layers: e.layers,
    layer: e.layer,
    liveLayer: e.liveLayer,
    cumulative: e.cumulative,
    fraction: e.fraction,
    hidden: e.hidden,
    review: spatial,
    points: e.points,
    onPick: e.onPick,
    onDrag: (o) => e.modify(o, o),
    onContext: (id, x, y) => {
      if (pane !== '上游模型') e.context({ id, x, y, kind: 'item' })
    },
  }
  const tip: Record<string, string> = {
    放置: '单击要贴合平台的模型面',
    添加支撑: '单击模型悬空面添加支撑',
    禁止支撑区域: '单击模型表面排除支撑区域',
    删除支撑: '点选支撑或标记以移除',
    两点距离: '选取两点测量距离',
    三点角度: '依次选取三点，第二点为顶点',
    选取三角面: '单击模型表面选面',
  }
  const hint =
    e.reading ||
    (e.face ? '三角面 ' + (e.face.face + 1) + ' · ' + e.face.point.map(round).join(', ') + ' mm' : tip[tool])
  return (
    <div
      className="fea-viewport print-viewport"
      data-live-layer={e.liveLayer}
      data-picking={!!(spatial?.placing || tip[tool])}
    >
      <Scene scene={e.scene} stage={stage} />
      {(e.execution.current?.mode === 'test' || e.liveLayer) && (
        <div className="print-bed-name">
          {e.execution.current?.mode === 'test' && <span className="print-environment">测试模式 · 隔离设备</span>}
          {e.liveLayer && <span>当前第 {e.liveLayer} 层</span>}
        </div>
      )}
      {e.inTask && !preview && e.layers.length > 0 && (
        <div className="print-execution-layer">
          <Button variant="outline" onClick={() => e.go(e.liveLayer || 1)}>
            查看分层路径
          </Button>
        </div>
      )}
      {preview &&
        (e.layers.length ? (
          <Scrub e={e} />
        ) : !state.error ? (
          <span className="print-loading">
            <Loading size="small" />
            正在读取切片路径
          </span>
        ) : (
          <Button
            className="print-loading"
            onClick={() => {
              state.fail('')
              e.reload((n) => n + 1)
            }}
          >
            重新读取路径
          </Button>
        ))}
      {hint && <span className="print-hint">{hint}</span>}
    </div>
  )
}
