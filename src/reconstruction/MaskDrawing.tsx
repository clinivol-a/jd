import {useRef,useState,type PointerEvent} from 'react'
import type {SliceState} from './sourceView'
import type {SourceVolume} from './sourceImaging.mjs'
import './maskDrawing.css'

type XY=[number,number]
export type MaskMark={axis:number;slice:number;points:XY[];remove:boolean;projection?:number[];diameter?:number}
export type MaskDrawing={
  kind:'lasso'|'rectangle'|'stroke'|'projected'
  remove:boolean
  diameter:number
  marks:MaskMark[]
  append:(mark:MaskMark)=>void
}
const clamp=(n:number,max:number)=>Math.min(max-1,Math.max(0,Math.floor(n)))
const path=(points:XY[])=>points.map(p=>p.join(',')).join(' ')
const simplify=(points:XY[])=>points.length<=512?points:Array.from({length:512},(_,i)=>points[Math.round(i*(points.length-1)/511)])

// Screen coordinates are inverted through the live SVG viewport transform.
// Points are stored on the original index grid, never as window coordinates.
export function MaskDrawingLayer({drawing,volume,state,axis,projection}:{
  drawing:MaskDrawing;volume:SourceVolume;state?:SliceState;axis:number;projection?:()=>number[]
}){
  const draft=useRef<XY[]>([])
  const [active,show]=useState<XY[]>([])
  const projected=!!projection
  const width=projected?1024:axis===2?volume.y:volume.x,height=projected?1024:axis===0?volume.y:volume.z
  const ratio=volume.spacing[axis===2?1:0]*width/(volume.spacing[axis===0?1:2]*height)
  const layer=state?.slices[axis]??0
  const flip=axis!==0&&!projected
  const xy=(event:PointerEvent<SVGSVGElement>):XY=>{
    const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(event.currentTarget.getScreenCTM()!.inverse())
    return [clamp(point.x,width),clamp(point.y,height)]
  }
  const update=(event:PointerEvent<SVGSVGElement>)=>{
    const line=draft.current
    if(!line.length||!event.currentTarget.hasPointerCapture(event.pointerId))return
    const next=xy(event),prev=line[line.length-1]
    if(next[0]!==prev[0]||next[1]!==prev[1])line.push(next)
    const [x,y]=line[0],[u,v]=next
    const points=drawing.kind==='rectangle'?[[x,y],[x,v],[u,v],[u,y]] as XY[]:simplify(line.slice())
    show(points)
    return points
  }
  const cancel=()=>{draft.current=[];show([])}
  const finish=(event:PointerEvent<SVGSVGElement>)=>{
    const points=update(event)
    cancel()
    if(!points)return
    drawing.append({axis,slice:layer,points:flip?points.map(([x,y])=>[x,height-y-1]):points,
      remove:drawing.remove,diameter:drawing.diameter,projection:projection?.()})
  }
  const shape=(points:XY[],remove:boolean,diameter:number,key:number)=>{
    const stroke=drawing.kind==='stroke'
    return <polyline key={key} className={remove?'mask-drawing-alt':''}
      points={path(points.length===1?[...points,...points]:points)} transform="translate(.5 .5)"
      strokeWidth={stroke?diameter:2} strokeLinecap="round" strokeLinejoin="round"
      vectorEffect={stroke?'none':'non-scaling-stroke'} fillOpacity={stroke?0:.17} strokeOpacity={stroke?.75:1}/>
  }
  return <svg className="mask-drawing-layer" aria-label={projected?'三维套索':'切面选区'}
    style={state?{width:'min(100cqw,calc(100cqh * '+ratio+'))',aspectRatio:ratio,
      transform:'translate('+state.pan[0]+'px,'+state.pan[1]+'px) scale('+state.zoom+') rotate('+state.rotation+'deg)'}:{inset:0,width:'100%',height:'100%'}}
    viewBox={'0 0 '+width+' '+height} preserveAspectRatio="none"
    onPointerDown={e=>{
      if(e.button!==0||!e.isPrimary)return
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      draft.current=[xy(e)]
      show([...draft.current])
    }} onPointerMove={update} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onContextMenu={e=>e.preventDefault()}>
    {!projected&&drawing.marks.filter(m=>m.axis===axis&&m.slice===layer).map((m,i)=>
      shape(flip?m.points.map(([x,y])=>[x,height-y-1]):m.points,m.remove,m.diameter??1,i))}
    {active.length>0&&shape(active,drawing.remove,drawing.diameter,-1)}
  </svg>
}
