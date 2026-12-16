import type {Vec3} from '../review/types'
import {displayWindow, type SourceVolume} from './sourceImaging.mjs'
import type {CameraPose, Projection, Viewpoint} from './sourceCamera'

export type SliceFilter = {type:'smooth'|'median';radius:1|2}
export type SliceState = {
  slices:number[];center:number;width:number;zoom:number;pan:number[];rotation:number;filter?:SliceFilter
}
export type SourceViewState = SliceState & {
  linked:boolean;navigation:boolean;triangles:boolean;projection:Projection;crosshair:boolean
  focus:number|null;info:boolean;camera?:CameraPose
}
export type SourceViewCommand =
  | {id:'viewpoint';value:Viewpoint}
  | {id:'locate'|'link'|'reset'|'navigation'|'triangles'|'filter'|'crosshair'}
  | {id:'projection';value:Projection}
  | {id:'restore';value:SourceViewState}

export const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v))
export function defaults(volume:SourceVolume):SourceViewState {
  const [center,width]=displayWindow(volume)
  return {slices:[Math.floor(volume.z/2),Math.floor(volume.y/2),Math.floor(volume.x/2)],center,width,
    zoom:1,pan:[0,0],rotation:0,linked:false,navigation:true,triangles:false,projection:'perspective',crosshair:false,focus:null,info:true}
}
const vector=(v:unknown,size:number)=>Array.isArray(v)&&v.length===size&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e8)

export function restore(value:string|null,volume:SourceVolume):SourceViewState {
  const base=defaults(volume)
  try {
    const v=JSON.parse(value||'null')
    if(!v||!vector(v.slices,3)||!v.slices.every(Number.isInteger)||!vector(v.pan,2)
      ||![v.center,v.width,v.zoom,v.rotation].every(Number.isFinite))return base
    const {filter,camera}=v
    return {
      slices:v.slices.map((n:number,i:number)=>clamp(n,0,[volume.z,volume.y,volume.x][i]-1)),
      width:Math.max(1,v.width),center:v.center,zoom:clamp(v.zoom,.25,8),pan:v.pan,rotation:v.rotation%360,
      linked:volume.z>1&&v.linked===true,navigation:v.navigation!==false,triangles:v.triangles===true,
      projection:v.projection==='orthographic'?'orthographic':'perspective',crosshair:v.crosshair===true,
      focus:[0,1,2,3].includes(v.focus)?v.focus:null,info:v.info!==false,
      filter:filter&&['smooth','median'].includes(filter.type)&&[1,2].includes(filter.radius)?{type:filter.type,radius:filter.radius}:undefined,
      camera:camera&&vector(camera.position,3)&&vector(camera.target,3)&&vector(camera.up,3)
        &&Math.hypot(...camera.up)>.001&&camera.position.some((n:number,i:number)=>n!==camera.target[i])
        &&Number.isFinite(camera.zoom)&&camera.zoom>0&&camera.zoom<=100
        &&(camera.frustumHeight===undefined||Number.isFinite(camera.frustumHeight)&&camera.frustumHeight>0&&camera.frustumHeight<1e7)
        ?camera:undefined,
    }
  }catch{return base}
}

// The server sends LPS-aligned orthogonal planes, with superior at the top.
// Local slicePixels returns ascending z. Both use the same [z, y, x] slice indices.
export function voxelFromPlane(volume:SourceVolume,axis:number,slices:number[],u:number,v:number):Vec3 {
  const {x,y,z,spacing}=volume
  const index=(ratio:number,dimension:number,step:number)=>{
    const positionMm=ratio*dimension*step
    return clamp(Math.floor(positionMm/step),0,dimension-1)
  }
  const col=axis===2?index(u,y,spacing[1]):index(u,x,spacing[0])
  if(axis===0)return [col,index(v,y,spacing[1]),slices[0]]
  const row=index(v,z,spacing[2]),k=volume.remote?z-1-row:row
  return axis===1?[col,slices[1],k]:[slices[2],col,k]
}
export function crosshairOnPlane(volume:SourceVolume,axis:number,slices:number[]):[number,number] {
  const [z,y,x]=slices
  const u=axis===2?(y+.5)/volume.y:(x+.5)/volume.x
  const v=axis===0?(y+.5)/volume.y:((volume.remote?volume.z-1-z:z)+.5)/volume.z
  return [u,v]
}

// Invert the canvas CSS transform about its actual centre, including pan and rotation.
export function canvasCoordinates(click:[number,number],rect:DOMRect,width:number,height:number,state:SliceState) {
  const dx=(click[0]-rect.left-rect.width/2)/state.zoom,dy=(click[1]-rect.top-rect.height/2)/state.zoom
  const rad=-state.rotation*Math.PI/180
  return [(dx*Math.cos(rad)-dy*Math.sin(rad))/width+.5,(dx*Math.sin(rad)+dy*Math.cos(rad))/height+.5]
}

/** One 2D display plane after windowing. The RGBA buffer is newly allocated by the renderer. */
export function filterDisplay(pixels:Uint8ClampedArray,width:number,height:number,{type,radius}:SliceFilter) {
  const stride=radius*2+1, count=stride*stride
  const source=new Uint8Array(width*height)
  for(let i=0;i<source.length;i++)source[i]=pixels[i*4]
  // A rolling window and a two-level histogram avoid one array/sort per pixel.
  const bins=new Uint16Array(256),groups=new Uint16Array(16)
  const median=type==='median'
  for(let y=0;y<height;y++){
    let sum=0
    if(median){bins.fill(0);groups.fill(0)}
    const update=(column:number,delta:number)=>{
      const x=clamp(column,0,width-1)
      for(let j=-radius;j<=radius;j++){
        const n=source[clamp(y+j,0,height-1)*width+x]
        if(median){bins[n]+=delta;groups[n>>4]+=delta}
        else sum+=delta*n
      }
    }
    for(let i=-radius;i<=radius;i++)update(i,1)
    for(let x=0;x<width;x++){
      if(x){update(x-radius-1,-1);update(x+radius,1)}
      let n=Math.round(sum/count)
      if(median){
        let remaining=count>>1,group=0
        while(remaining>=groups[group])remaining-=groups[group++]
        n=group<<4
        while(remaining>=bins[n])remaining-=bins[n++]
      }
      const i=(y*width+x)*4
      pixels[i]=pixels[i+1]=pixels[i+2]=n
    }
  }
}
