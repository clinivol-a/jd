import { measurement, type EngineeringAnnotation } from '../reconstruction/engineeringAnnotations'

type ScreenPoint = [number, number]
type Project = (point: [number, number, number]) => ScreenPoint | null
type Props = {
  annotations: readonly EngineeringAnnotation[]
  project: Project
  selectedId?: string | null
  onSelect?: (id: string) => void
}

function labelPoint(points: (ScreenPoint | null)[], type: EngineeringAnnotation['type']) {
  const [a,b] = points
  if (type === 'angle') return b
  if (type === 'distance' && a && b) return [(a[0]+b[0])/2, (a[1]+b[1])/2]
  return a
}

/** Project absolute STL points in CSS pixels. Partial drafts draw their available vertices. */
export function AnnotationOverlay({ annotations, project, selectedId, onSelect }: Props) {
  if (!annotations.length) return null
  return <svg className="engineering-annotations" aria-label="工程标注" width="100%" height="100%"
    style={{ position:'absolute', inset:0, overflow:'hidden', pointerEvents:'none' }}>
    {annotations.map(annotation => {
      const { id, name, type } = annotation
      const selected = id === selectedId
      const points = annotation.points.map(project)
      if (!points.some(Boolean)) return null
      const label = measurement(annotation)
      const anchor = labelPoint(points, type)
      const color = annotation.color || (selected ? 'var(--cv-brand-color)' : 'var(--cv-info)')
      const outline = 'var(--cv-palette-white-1)'
      const closed = type === 'boundary' && points.length >= 3 && points.every(Boolean)
      const path = points.map((p,i) => p ? (i && points[i-1] ? 'L' : 'M') + p.join(',') : '').join(' ') + (closed ? 'Z' : '')
      return <g key={id} data-annotation-id={id} data-selected={selected} aria-label={name}
        style={onSelect ? { pointerEvents:'visiblePainted', cursor:'pointer' } : undefined}
        onClick={onSelect ? event => { event.stopPropagation(); onSelect(id) } : undefined}>
        <title>{name}</title>
        {points.length > 1 && <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={path} stroke={outline} strokeOpacity={.85} strokeWidth={selected ? 4 : 3}/>
          <path d={path} stroke={color} strokeWidth={selected ? 2.5 : 1.5}/>
        </g>}
        {points.map((p,i) => p && <circle data-point-index={i} key={i} cx={p[0]} cy={p[1]}
          r={(type === 'point' ? 4 : 3) + (selected ? 1 : 0)}
          fill={color} stroke={outline} strokeWidth={1.5}/>)}
        {selected && type === 'point' && points[0] &&
          <circle cx={points[0][0]} cy={points[0][1]} r={9} fill="none" stroke={color} strokeWidth={1.5}/>}
        {label && anchor && <text x={anchor[0]} y={anchor[1]-10} textAnchor="middle"
          fontSize={14} fontWeight={500} paintOrder="stroke" strokeLinejoin="round" strokeWidth={3}
          stroke={outline} fill={color}>{label}</text>}
      </g>
    })}
  </svg>
}

// CAD keeps native orbit/pan/wheel over the overlay. Only completed left-clicks
// outside drawing and measurement tools reach this screen-space hit test.
export function annotationAt(annotations: readonly EngineeringAnnotation[], project: Project, x: number, y: number) {
  let nearest: EngineeringAnnotation | undefined
  let distance = 7
  for (const annotation of annotations) {
    const points = annotation.points.map(project)
    const anchor = labelPoint(points, annotation.type)
    const label = measurement(annotation)
    if (label && anchor && Math.abs(y-anchor[1]+15) <= 8 && Math.abs(x-anchor[0]) <= label.length*4) return annotation
    if (annotation.type === 'boundary' && points.length >= 3) points.push(points[0])
    points.forEach((end,i) => {
      if (!end) return
      const [ax,ay] = points[i-1] || end
      const dx = end[0]-ax, dy = end[1]-ay
      const t = Math.min(1,Math.max(0,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1)))
      const d = Math.hypot(x-ax-t*dx,y-ay-t*dy)
      if (d <= distance) { nearest = annotation; distance = d }
    })
  }
  return nearest
}
