import { forwardRef, useLayoutEffect, useImperativeHandle, useRef, useState } from 'react'
import { Alert } from 'tdesign-react'
import ViewCube from '../professional/ViewCube'
import { zUpFaces } from '../professional/viewCubeGeometry'
import { FeaViewScene, type Frame, type ProbePreview } from './FeaViewScene'
import { fieldRange, formatValue, palette } from './FeaViewGeometry'
import type { ViewProps } from './types'
import './feaViewport.css'

function Legend({ display, mesh, solution, config, hidden, deform, animating, colorRange, legendActions }: ViewProps) {
  if (!mesh || !solution || hidden.includes(config.objectId) || !(display === 'stress' || display === 'displacement'))
    return null
  const { min, max, name, unit, uniform } = fieldRange(solution, display, colorRange)
  const ticks = uniform
    ? [max, min]
    : palette.map((_, i) => (i === palette.length - 1 ? min : max + ((min - max) * i) / (palette.length - 1)))
  return (
    <section className="fea-legend" aria-label={name + '色标'} data-min={min} data-max={max} data-unit={unit}>
      <strong>{name}</strong>
      <span>{unit}</span>
      <div className="fea-legend-ramp" data-uniform={uniform}>
        <i style={{ background: uniform ? palette[3] : 'linear-gradient(to top, ' + palette.join(', ') + ')' }} />
        {ticks.map((value, i) => (
          <span key={i} title={String(value)}>
            {formatValue(value)}
          </span>
        ))}
      </div>
      <span>{animating ? '静力演示 · 0 – ' + deform + ' 倍' : deform ? '变形 × ' + deform : '原始形状'}</span>
      {legendActions}
    </section>
  )
}

// Keep camera-frame updates local to the overlays, not the workspace or its autosave.
type OverlayApi = { draw: (f: Frame) => void; error: (message: string) => void; preview: (value?: ProbePreview) => void }
const Overlay = forwardRef<OverlayApi, Pick<ViewProps, 'review'>>(function Overlay({ review }, ref) {
  const [frame, setFrame] = useState<Frame>()
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<ProbePreview>()
  useImperativeHandle(ref, () => ({ draw: setFrame, error: setError, preview: setPreview }), [])
  const point = frame?.points.at(-1)
  return (
    <>
      {error && <Alert className="fea-view-error" theme="error" message={error} close onClose={() => setError('')} />}
      {frame && (
        <>
          <ViewCube faces={zUpFaces} adapter={frame.adapter} quaternion={frame.quaternion} />
          {frame.scale && (
            <div className="fea-view-scale" style={{ width: frame.scale.pixels }}>
              <span>
                {frame.scale.perspective ? '约 ' : ''}
                {frame.scale.label}
              </span>
            </div>
          )}
          {(frame.points.length > 0 || frame.pins.length > 0) && (
            <svg className="fea-view-guides" aria-hidden>
              {frame.pins.map((p) => (
                <line key={p.id} x1={p.anchorX} y1={p.anchorY} x2={p.x} y2={p.y} />
              ))}
              {frame.points.length > 1 && <polyline points={frame.points.map((p) => p.x + ',' + p.y).join(' ')} />}
              {frame.points.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={4} />
              ))}
            </svg>
          )}
          {preview && (
            <div className="fea-view-reading fea-probe-preview" style={{
              left: 'clamp(64px, ' + preview.x + 'px, 100% - 64px)',
              top: preview.y < 48 ? preview.y + 32 : preview.y - 28,
            }}>
              {preview.reading}
            </div>
          )}
          {!preview && point && frame.reading && (
            <div
              className="fea-view-reading"
              style={{
                left: 'clamp(141px, ' + point.x + 'px, 100% - 141px)',
                top: point.y < 48 ? point.y + 32 : point.y - 28,
              }}
            >
              {frame.reading}
            </div>
          )}
          {frame.pins.map((m) => (
            <button
              type="button"
              key={m.id}
              aria-label={'定位建议 ' + m.label}
              className={'review-marker' + (review?.selectedId === m.id ? ' is-selected' : '')}
              style={{ left: m.x, top: m.y }}
              onClick={() => review?.onSelect(m.id)}
            >
              {m.label}
            </button>
          ))}
        </>
      )}
    </>
  )
})

export default function FeaViewport(props: ViewProps) {
  const host = useRef<HTMLDivElement>(null),
    scene = useRef<FeaViewScene>(),
    overlay = useRef<OverlayApi>(null)
  useLayoutEffect(() => {
    if (!host.current) return
    try {
      scene.current = new FeaViewScene(
        host.current,
        props,
        (f) => overlay.current?.draw(f),
        (e) => overlay.current?.error(e),
        (value) => overlay.current?.preview(value),
      )
    } catch (error) {
      overlay.current?.error(
        (error as Error).message.includes('WebGL')
          ? '当前设备无法启动三维视图，请使用支持 WebGL 的浏览器。'
          : (error as Error).message,
      )
    }
    return () => {
      scene.current?.dispose()
      scene.current = undefined
    }
  }, [])
  useLayoutEffect(() => {
    scene.current?.update(props)
  }, [props])
  const { tool, display, review, hidden, objects } = props
  const picking = review?.placing || tool !== 'select'
  return (
    <div
      className="fea-viewport"
      data-display={display}
      data-tool={tool}
      data-picking={picking}
      aria-label="有限元分析三维视图"
    >
      <div className="fea-view-canvas" ref={host} />
      {objects.length > 0 && objects.every((o) => hidden.includes(o.objectId)) && (
        <div className="fea-view-empty">没有可见的模型</div>
      )}
      <Legend {...props} />
      <Overlay ref={overlay} review={review} />
    </div>
  )
}
