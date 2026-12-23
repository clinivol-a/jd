import * as T from 'three'
import type {SourceVolume} from './sourceImaging.mjs'
import type {SourceCamera} from './sourceCamera'
import {vertex,fragment} from './volumeShader'
import type {Bench} from './useBench'
import {layerColor} from './layerColor'
import {bytes} from './useBench'

// Match surface.py: the source affine maps voxel centres to RAS, while models use LPS.
function voxelToScene(v:SourceVolume,origin=new T.Vector3()){
 const a=v.affine
 const matrix=a?.length===4
  ?new T.Matrix4().makeScale(-1,-1,1).multiply(new T.Matrix4().fromArray(a.flat()).transpose())
  :new T.Matrix4().makeScale(v.spacing[0],v.spacing[1],v.spacing[2]).setPosition(new T.Vector3().fromArray(v.position))
 return new T.Matrix4().makeTranslation(-origin.x,-origin.y,-origin.z).multiply(matrix)
}
// Keep the selected side of each MPR plane. Indices are Z/Y/X, surfaces are LPS-mm.
export function slicePlanes(v:SourceVolume,origin:T.Vector3,cut?:{slices:number[];directions:number[]}){
 const localToScene=voxelToScene(v,origin)
 const low=new T.Vector3(),high=new T.Vector3(1,1,1)
 const planes:T.Plane[]=[]
 cut?.directions.forEach((sign,i)=>{
  if(!sign)return
  const axis=2-i
  planes.push(new T.Plane(new T.Vector3().setComponent(axis,sign),-sign*cut.slices[i]).applyMatrix4(localToScene))
  ;(sign>0?low:high).setComponent(axis,(cut.slices[i]+.5)/[v.x,v.y,v.z][axis])
 })
 return {planes,low,high}
}
export type Part={id:string;count:number;mask:boolean}
export function buildMesh(b:Bench,v:SourceVolume){
 const positions:number[]=[],indices:number[]=[],parts:Part[]=[]
 const sources:{id:string;surface:string;mask:boolean}[]=[]
 for(const row of [...b.models,...b.masks]){
  const asset=b.assets[row.fileId]
  if(asset&&row.fileId!==b.preview?.replace&&!b.preview?.replaceOthers?.includes(row.fileId))sources.push({id:row.fileId,surface:asset.surface,mask:!!row.reconstruction?.maskOnly})
 }
 if(b.preview)sources.push({id:'preview',surface:b.preview.asset.surface,mask:true})
 const count=sources.reduce((n,s)=>n+Math.floor((s.surface.length*.75-84)/50)*3,0)
 const packed=count?new Float32Array(count*3):undefined
 let next=0
 function add(id:string,surface:string,mask:boolean){
  const view=new DataView(bytes(surface).buffer)
  const count=view.getUint32(80,true)*3
  for(let i=0;i<count;i++){

   const off=96+Math.floor(i/3)*50+(i%3)*12
   for(let j=0;j<3;j++)packed![next++]=view.getFloat32(off+4*j,true)
  }
  parts.push({id,count,mask})
 }
 for(const s of sources)add(s.id,s.surface,s.mask)
 if(!parts.length){
  const frame=voxelToScene(v)
  for(const x of [0,v.x-1])for(const y of [0,v.y-1])for(const z of [0,v.z-1])
   positions.push(...new T.Vector3(x,y,z).applyMatrix4(frame).toArray())
 }
 return {positions,indices,packed,parts,kind:'stl',variant:0,resultKey:b.key}
}
export function paintMasks(b:Bench,v:SourceVolume,pixels:Uint8ClampedArray,w:number,axis:number,index:number,shadow?:number){
 const active=b.selected?.reconstruction?.maskOnly?b.selected.fileId:b.masks.find(m=>m.style.visible!==false)?.fileId
 const layers=b.masks.filter(m=>m.style.visible!==false&&m.fileId!==b.preview?.replace&&!b.preview?.replaceOthers?.includes(m.fileId)&&(shadow!==2||m.fileId===active))
  .map(m=>({asset:b.assets[m.fileId],color:m.style.color||layerColor('蒙版'),opacity:shadow===1?1:shadow===0?.5:m.style.opacity??.5})).reverse()
 if(shadow===3&&layers.length)for(let i=0;i<pixels.length;i+=4)pixels[i]=pixels[i+1]=pixels[i+2]=0
 if(b.preview?.asset.data)layers.push({...b.preview,opacity:.55})
 for(const {asset,color,opacity} of layers){
  if(!asset?.data||!asset.mask)continue
  const bits=atob(asset.data),[nx,ny,nz]=asset.mask.shape,s=asset.step||1
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
  for(let i=0;i<pixels.length/4;i++){
   const col=i%w,row=Math.floor(i/w)
   const x=Math.min(nx-1,Math.round((axis===2?index:col)/s)),y=Math.min(ny-1,Math.round((axis===0?row:axis===1?index:col)/s)),z=Math.min(nz-1,Math.round((axis===0?index:v.z-1-row)/s))
   const p=x+nx*(y+ny*z)
   if(bits.charCodeAt(p>>3)&(1<<(p&7)))for(let k=0;k<3;k++)pixels[i*4+k]=shadow===3?255:pixels[i*4+k]*(1-opacity)+opacity*rgb[k]
  }
 }
}
export function attachVolume(v:SourceVolume,scene:T.Scene,origin:T.Vector3,render:()=>void,report:(s:string)=>void){
 const abort=new AbortController()
 let dispose=()=>{}
 const uniforms={cutLow:{value:new T.Vector3()},cutHigh:{value:new T.Vector3(1,1,1)},center:{value:v.windowCenter??0},width:{value:v.windowWidth??1}}
 void fetch('/api/admin/business/imaging-volume-preview?'+new URLSearchParams(v.remote),{signal:abort.signal}).then(async res=>{
  if(!res.ok)throw Error('体数据加载失败')
  const data=await res.arrayBuffer(),[x,y,z]=v.previewShape!
  if(abort.signal.aborted)return
  if(data.byteLength!==x*y*z*4)throw Error('预览体数据不完整')
  const texture=new T.Data3DTexture(new Float32Array(data),x,y,z)
  texture.format=T.RedFormat;texture.type=T.FloatType;texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true
  const shader=new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader:vertex,fragmentShader:fragment,side:T.BackSide,transparent:true,depthWrite:false,uniforms:{...uniforms,sourceData:{value:texture}}})
  const box=new T.BoxGeometry(),mesh=new T.Mesh(box,shader)
  const size=[v.x,v.y,v.z]
  mesh.matrixAutoUpdate=false
  mesh.matrix.copy(voxelToScene(v,origin))
   .multiply(new T.Matrix4().makeTranslation((v.x-1)/2,(v.y-1)/2,(v.z-1)/2))
   .scale(new T.Vector3().fromArray(size))
  mesh.matrixWorldNeedsUpdate=true
  scene.add(mesh)
  dispose=()=>{scene.remove(mesh);texture.dispose();box.dispose();shader.dispose()}
  render()
 }).catch(e=>{if(!abort.signal.aborted)report(e.message)})
 return {uniforms,dispose:()=>{abort.abort();dispose()}}
}
export function drawRuler(canvas:HTMLCanvasElement,camera:SourceCamera,target:T.Vector3,dark:boolean){
 const w=canvas.parentElement!.clientWidth,h=canvas.parentElement!.clientHeight
 if(!w||!h)return
 const ratio=window.devicePixelRatio||1
 canvas.width=w*ratio;canvas.height=h*ratio;canvas.style.width=w+'px';canvas.style.height=h+'px'
 const ctx=canvas.getContext('2d')!
 ctx.scale(ratio,ratio)
 const height=camera instanceof T.OrthographicCamera?camera.top-camera.bottom:2*camera.position.distanceTo(target)*Math.tan(camera.fov*Math.PI/360)
 const mm=height/camera.zoom/h
 if(!Number.isFinite(mm)||mm<=0)return
 const unit=mm*60>=10?10:1,power=10**Math.floor(Math.log10(mm*60)),major=[1,2,5,10].find(k=>k*power>=mm*60)!*power
 canvas.dataset.mmPerPixel=String(mm)
 canvas.setAttribute('aria-label',camera instanceof T.OrthographicCamera?'正交标尺':'透视焦平面标尺')
 ctx.strokeStyle=ctx.fillStyle=dark?'#dde5e9':'#526269';ctx.font='11px sans-serif'
 for(const vertical of [true,false]){
  const length=vertical?h:w,offset=target.dot(new T.Vector3().setFromMatrixColumn(camera.matrixWorld,vertical?1:0))
  const delta=major/5,first=Math.ceil((offset-length*mm/2)/delta)
  for(let j=0;j<Math.ceil(length*mm/delta)+2;j++){
   const k=first+j,n=k*delta,p=length/2+(vertical?-1:1)*(n-offset)/mm
   if(p<15||p>length-(vertical?35:26))continue
   const tick=k%5?4:9
   ctx.beginPath();ctx.moveTo(vertical?0:p,vertical?p:h);ctx.lineTo(vertical?tick:p,vertical?p:h-tick);ctx.stroke()
   if(!(k%5)){ctx.textAlign=vertical?'left':'center';ctx.fillText(String(Number((n/unit).toPrecision(5))),vertical?12:p,vertical?p+4:h-13)}
  }
 }
 ctx.textAlign='left';ctx.fillText(unit===10?'cm':'mm',w-22,h-12)
}

// Planes in the same LPS-mm frame as the model. The MPR cursor is stored z,y,x.
export function referencePlanes(v:SourceVolume,scene:T.Scene,origin:T.Vector3){
 const size=[v.x,v.y,v.z]
 const midpoint=size.map(n=>(n-1)/2)
 const frame=new T.Group()
 frame.matrixAutoUpdate=false
 frame.matrix.copy(voxelToScene(v,origin))
 scene.add(frame)
 const planes=[0x32ac73,0xe59743,0xe65b58].map((color,axis)=>{
  const geometry=new T.PlaneGeometry(size[axis===0?2:0],size[axis===1?2:1])
  const plane=new T.Mesh(geometry,new T.MeshBasicMaterial({color,transparent:true,opacity:.15,depthWrite:false,side:T.DoubleSide}))
  const edge=new T.LineSegments(new T.EdgesGeometry(geometry),new T.LineBasicMaterial({color}))
  if(axis===0)plane.rotateY(Math.PI/2)
  if(axis===1)plane.rotateX(Math.PI/2)
  plane.add(edge)
  frame.add(plane)
  return {plane,edge}
 })
 return {
  update(slices?:number[]){
   planes.forEach(({plane},axis)=>{
    plane.visible=!!slices
    if(slices)plane.position.fromArray(midpoint).setComponent(axis,slices[2-axis])
   })
  },
  dispose(){
   scene.remove(frame)
   for(const {plane,edge} of planes){
    plane.geometry.dispose();plane.material.dispose();edge.geometry.dispose();edge.material.dispose()
   }
  }
 }
}
