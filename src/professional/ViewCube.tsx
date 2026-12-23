import {useId,useRef} from 'react'
import type {KeyboardEvent,MouseEvent,PointerEvent} from 'react'
import {Vector3} from 'three'
import {cubeAxisLayout,cubeLabelMatrix,cubeOutline,cubeProjection,yUpFaces} from './viewCubeGeometry'
import type {CubeFace,CubeQuaternion,CubeVector,ViewCubeAdapter} from './viewCubeGeometry'
import './view-cube.css'

type Props={quaternion:CubeQuaternion;adapter:ViewCubeAdapter;faces?:CubeFace[];disabled?:boolean;surface?:'theme'|'light';className?:string}
const half=36,inner=32
function rounded(points:[number,number][],radius=6){
 const toward=(a:number[],b:number[])=>{const d=Math.hypot(b[0]-a[0],b[1]-a[1]);const t=d?Math.min(radius/d,.25):0;return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]}
 return points.map((p,i)=>{const a=toward(p,points[(i+points.length-1)%points.length]),b=toward(p,points[(i+1)%points.length]);return `${i?'L':'M'}${a}Q${p} ${b}`}).join('')+'Z'
}
/** Faces and the axis triad share the same world-to-view rotation. */
export default function ViewCube({quaternion,adapter,faces=yUpFaces,disabled=false,surface='theme',className=''}:Props){
 const gesture=useRef<{x:number;y:number;distance:number;normal?:CubeVector}|null>(null)
 const clipPrefix=useId().replace(/:/g,'')
 const {rotate,project}=cubeProjection(quaternion)
 const axes=cubeAxisLayout(quaternion).sort((a,b)=>Math.abs(a.depth)-Math.abs(b.depth))
 const activate=(event:KeyboardEvent<SVGGElement>,normal:CubeVector)=>{if(!disabled&&(event.key==='Enter'||event.key===' ')){event.preventDefault();adapter.direction(normal)}}
 const pointerDown=(e:PointerEvent<SVGSVGElement>)=>{if(disabled||e.button!==0)return;gesture.current={x:e.clientX,y:e.clientY,distance:0,normal:(e.target as SVGElement).closest('[data-cube-normal]')?.getAttribute('data-cube-normal')?.split(',').map(Number) as CubeVector|undefined};adapter.beginDrag();e.currentTarget.setPointerCapture(e.pointerId);e.stopPropagation()}
 const pointerMove=(e:PointerEvent<SVGSVGElement>)=>{const g=gesture.current;if(!g)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;g.distance+=Math.hypot(dx,dy);g.x=e.clientX;g.y=e.clientY;if(g.distance>3){adapter.drag(dx,dy)}}
 const pointerUp=(e:PointerEvent<SVGSVGElement>)=>{if(gesture.current){const g=gesture.current;if(g.distance<=3&&g.normal)adapter.direction(g.normal);gesture.current=null;adapter.endDrag();if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)}}
 const parts:{depth:number;node:React.ReactNode}[]=[]
 for(const face of faces){
  const normal=rotate(face.normal);if(normal.z<=.001)continue
  const n=new Vector3(...face.normal),u=new Vector3(...face.u),v=new Vector3(...face.v)
  const corners=(size:number)=>[[-size,-size],[size,-size],[size,size],[-size,size]].map(([x,y])=>project(n.clone().multiplyScalar(half).addScaledVector(u,x).addScaledVector(v,y).toArray() as CubeVector))
  const panel=rounded(corners(inner),3.5),label=cubeLabelMatrix(face,quaternion,half),clipId=`${clipPrefix}-${face.name}`
  parts.push({depth:normal.z,node:<g key={face.name} role="button" tabIndex={disabled?-1:0} aria-disabled={disabled} aria-label={face.name+'视图'} data-face={face.name} data-cube-normal={face.normal.join(',')} data-normal-z={normal.z} className={`cv-cube-hit cv-cube-face ${face.name==='上'?'cv-cube-top':face.name==='右'?'cv-cube-side-right':''}`} onClick={event=>{if(event.detail===0&&!disabled)adapter.direction(face.normal)}} onKeyDown={e=>activate(e,face.normal)}>
   <defs><clipPath id={clipId}><path d={panel}/></clipPath></defs>
   <path className="cv-cube-panel" d={panel}/>
   {label.visible&&<g clipPath={`url(#${clipId})`} className="cv-cube-label"><text data-label-matrix={label.matrix.join(',')} transform={`matrix(${label.matrix.join(' ')})`} textAnchor="middle" dominantBaseline="central">{face.name}</text></g>}
  </g>})
 }
 const turn=(direction:Parameters<ViewCubeAdapter['turn']>[0],event:MouseEvent)=>adapter.turn(direction,event.shiftKey?90:event.ctrlKey||event.metaKey?5:15)
 const labels={up:'向上',down:'向下',left:'向左',right:'向右','roll-left':'逆时针','roll-right':'顺时针'} as const
 return <div className={'cv-viewcube '+className} role="group" aria-label="视图方向导航" data-surface={surface} data-frame-interaction="none" data-quaternion={quaternion.join(',')}>
  <svg className="cv-cube-shape" viewBox="0 0 200 200" aria-label="方向立方体，可拖动旋转" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={e=>{gesture.current=null;adapter.endDrag();if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)}}>
   <path className="cv-cube-outline" d={rounded(cubeOutline(quaternion),6)}/>
   {parts.sort((a,b)=>a.depth-b.depth).map(p=>p.node)}
  </svg>
  <svg className="cv-cube-axes" viewBox="20 32 160 160" aria-hidden="true">
   {axes.map(p=><g key={p.axis} className={'cv-cube-axis cv-cube-axis-'+p.axis.toLowerCase()} data-axis={p.axis} data-axis-projection={p.raw.join(',')}>
    <line x1={100} y1={112} x2={p.endX} y2={p.endY}/>
    <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central">{p.axis}</text>
   </g>)}
  </svg>
  {(['up','down','left','right','roll-left','roll-right'] as const).map(direction=><button key={direction} type="button" className={'cv-cube-control cv-cube-'+direction} disabled={disabled} title={labels[direction]+'旋转视角'} aria-label={labels[direction]+'旋转视角'} onClick={event=>turn(direction,event)}>{direction.startsWith('roll')?<svg viewBox="0 0 60 32"><path d="M54 6C35 5 17 12 7 25M6 14l1 11 11-2"/></svg>:<svg viewBox="0 0 24 24"><path d="m12 6 7 11H5Z"/></svg>}</button>)}
 </div>
}
