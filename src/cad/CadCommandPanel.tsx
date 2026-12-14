import {useLayoutEffect,useRef,useState} from 'react'
import type {CSSProperties,ReactNode,PointerEvent as ReactPointerEvent} from 'react'
import {CloseIcon} from '../design-system/tdesign'
import {useWorkspaceStorage} from '../auth/AuthContext'
import {clampCadPanel} from './cadPanelPosition'
import type {PanelPoint} from './cadPanelPosition'
type Props={taskId:string;tool:string;title:string;onCancel:()=>void;alert?:ReactNode;children:ReactNode;actions:ReactNode}
/** Nonmodal engineering tools share one title-only drag surface and task/tool UI preference. */
export default function CadCommandPanel({taskId,tool,title,onCancel,alert,children,actions}:Props){
 const storage=useWorkspaceStorage(),key=`clinivol-cad-panel:${taskId}:${tool}`,panel=useRef<HTMLElement>(null)
 const [position,setPosition]=useState<PanelPoint|null>(()=>{try{const p=JSON.parse(storage.getItem(key)||'null');return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?p:null}catch{return null}})
 const current=useRef(position),drag=useRef<{id:number;x:number;y:number;origin:PanelPoint}>(),[dragging,setDragging]=useState(false)
 const constrain=(point:PanelPoint)=>{
  const el=panel.current,viewport=el?.closest<HTMLElement>('.cad-viewport');if(!el||!viewport)return point
  const bounds=viewport.getBoundingClientRect(),size=el.getBoundingClientRect(),cube=viewport.querySelector('.cad-view-cube')?.getBoundingClientRect(),left=viewport.querySelector('.cad-tree-handle')?.getBoundingClientRect(),right=viewport.querySelector('.cad-inspector-handle:not(.cad-tree-handle)')?.getBoundingClientRect(),inset=Math.max(viewport.dataset.coordinateRulers==='true'?28:8,left?left.width+8:8)
  return clampCadPanel(point,size,{width:bounds.width-(right?.width||0),height:bounds.height},inset,cube?{x:cube.left-bounds.left,y:cube.top-bounds.top,width:cube.width,height:cube.height}:undefined)
 }
 const move=(point:PanelPoint)=>{const next=constrain(point);current.current=next;setPosition(next)}
 const remember=()=>{if(current.current)try{storage.setItem(key,JSON.stringify(current.current))}catch{/* UI position stays usable in memory. */}}
 useLayoutEffect(()=>{
  const el=panel.current,viewport=el?.closest<HTMLElement>('.cad-viewport');if(!el||!viewport)return
  const resize=()=>{const style=getComputedStyle(el);move(current.current||{x:parseFloat(style.left),y:parseFloat(style.top)})}
  resize();const observer=new ResizeObserver(resize);observer.observe(viewport);observer.observe(el);const attributes=new MutationObserver(resize);attributes.observe(viewport,{attributes:true,attributeFilter:['data-coordinate-rulers']});return()=>{observer.disconnect();attributes.disconnect()}
 },[])
 const start=(event:ReactPointerEvent<HTMLElement>)=>{
  if(event.button!==0||(event.target as HTMLElement).closest('button,input,select,a,[role="button"]'))return
  event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId)
  drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,origin:current.current||{x:0,y:0}};setDragging(true)
 }
 const stop=(event:ReactPointerEvent<HTMLElement>)=>{if(drag.current?.id!==event.pointerId)return;event.stopPropagation();drag.current=undefined;setDragging(false);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);remember()}
 return <section ref={panel} className={'cad-command-panel'+(dragging?' cad-command-dragging':'')} role="region" aria-label={`${title}操作`} style={position?{left:position.x,top:position.y} as CSSProperties:undefined}>
  <header className="cad-panel-header cad-command-drag-handle" onPointerDown={start} onPointerMove={event=>{const active=drag.current;if(!active||active.id!==event.pointerId)return;event.preventDefault();event.stopPropagation();move({x:active.origin.x+event.clientX-active.x,y:active.origin.y+event.clientY-active.y})}} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}><h2>{title}</h2><button aria-label={`取消${title}`} onClick={onCancel}><CloseIcon size={16}/></button></header>
  {alert}
  <div className="cad-command-scroll">{children}</div>{actions&&<footer className="cad-tool-footer">{actions}</footer>}
 </section>
}
