import {OrthographicCamera,Plane,Raycaster,Vector2,Vector3} from 'three'
import type {Camera} from 'three'
export type RulerFrame={origin:Vector3;u:Vector3;v:Vector3;uName:string;vName:string}
export type RulerAxis={name:string;start:number;unitsPerPixel:number;length:number;ticks:{pixel:number;value:number;major:boolean;label:string}[]}
export type CoordinateRulers={horizontal:RulerAxis;vertical:RulerAxis;origin:number[];plane:string}
const axes=[new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)],names=['X','Y','Z']
function rulerAxis(name:string,start:number,unitsPerPixel:number,length:number):RulerAxis{
 const approximate=Math.abs(unitsPerPixel)*64,decade=10**Math.floor(Math.log10(approximate))
 const step=([1,2,5,10].find(n=>n*decade>=approximate)||10)*decade,minor=step/5
 const end=start+length*unitsPerPixel,lo=Math.min(start,end),hi=Math.max(start,end),ticks:RulerAxis['ticks']=[]
 const decimals=Math.max(0,-Math.floor(Math.log10(step)))
 for(let i=Math.ceil(lo/minor);i<=Math.floor(hi/minor)&&ticks.length<1000;i++){
  const value=i*minor,major=((i%5)+5)%5===0
  ticks.push({pixel:(value-start)/unitsPerPixel,value,major,label:major?Number(value.toFixed(Math.min(12,decimals))).toString():''})
 }
 return {name,start,unitsPerPixel,length,ticks}
}
/** CSS-pixel rays intersect the actual engineering plane. Camera target is never the coordinate origin. */
export function coordinateRulers(camera:Camera,width:number,height:number,work?:RulerFrame):CoordinateRulers|null{
 if(!(camera instanceof OrthographicCamera)||width<=0||height<=0)return null
 camera.updateMatrixWorld(true)
 const right=new Vector3().setFromMatrixColumn(camera.matrixWorld,0).normalize(),up=new Vector3().setFromMatrixColumn(camera.matrixWorld,1).normalize(),forward=camera.getWorldDirection(new Vector3())
 let frame=work
 if(!frame){
  const n=axes.findIndex(axis=>Math.abs(forward.dot(axis))>1-1e-8)
  if(n<0)return null
  const ij=[0,1,2].filter(i=>i!==n)
  frame={origin:new Vector3(),u:axes[ij[0]],v:axes[ij[1]],uName:names[ij[0]],vName:names[ij[1]]}
 }
 const normal=new Vector3().crossVectors(frame.u,frame.v).normalize()
 if(Math.abs(forward.dot(normal))<1-1e-8)return null
 const candidates=[{axis:frame.u,name:frame.uName},{axis:frame.v,name:frame.vName}],h=candidates.find(a=>Math.abs(right.dot(a.axis))>1-1e-8),v=candidates.find(a=>Math.abs(up.dot(a.axis))>1-1e-8)
 if(!h||!v||h===v)return null
 const plane=new Plane().setFromNormalAndCoplanarPoint(normal,frame.origin),ray=new Raycaster()
 const point=(x:number,y:number)=>{ray.setFromCamera(new Vector2(x/width*2-1,1-y/height*2),camera);return ray.ray.intersectPlane(plane,new Vector3())}
 const p0=point(0,0),px=point(1,0),py=point(0,1)
 if(!p0||!px||!py)return null
 const start=p0.clone().sub(frame.origin),dx=px.sub(p0).dot(h.axis),dy=py.sub(p0).dot(v.axis)
 if(![dx,dy].every(n=>Number.isFinite(n)&&Math.abs(n)>1e-12))return null
 return {horizontal:rulerAxis(h.name,start.dot(h.axis),dx,width),vertical:rulerAxis(v.name,start.dot(v.axis),dy,height),origin:frame.origin.toArray(),plane:frame.uName+frame.vName}
}
