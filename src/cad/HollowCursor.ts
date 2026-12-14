import * as THREE from 'three'
import {patternFrame,patternPolygons,type GeometryValues} from './medicalGeometry'

/** Project the cutter footprint onto the target's own triangles. No model or pick data is changed. */
export class HollowCursor {
  private texture:THREE.CanvasTexture
  private stamp:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>
  private marker:HTMLDivElement
  private inverse=new THREE.Matrix4()
  private width:number
  private length:number
  private angle:number

  constructor(host:HTMLElement,scene:THREE.Scene,values:GeometryValues) {
    this.width=Number(values.width)
    this.length=Number(values.length)
    this.angle=Number(values.rotation)
    const image=document.createElement('canvas')
    image.width=image.height=512
    const ctx=image.getContext('2d')!
    const color=getComputedStyle(host).getPropertyValue('--td-brand-color').trim()
    ctx.beginPath()
    for(const loop of patternPolygons(values)) {
      loop.forEach(([x,y],i)=>{
        const u=256+480*x/this.width,v=256-480*y/this.length
        if(i)ctx.lineTo(u,v)
        else ctx.moveTo(u,v)
      })
      ctx.closePath()
    }
    ctx.fillStyle=color
    ctx.globalAlpha=.42
    ctx.fill('nonzero')
    ctx.globalAlpha=1
    ctx.lineJoin='round'
    ctx.strokeStyle='white'
    ctx.lineWidth=20
    ctx.stroke()
    ctx.strokeStyle=color
    ctx.lineWidth=12
    ctx.stroke()
    this.texture=new THREE.CanvasTexture(image)
    this.texture.colorSpace=THREE.SRGBColorSpace
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      side:THREE.DoubleSide,clipping:true,
      uniforms:{ink:{value:this.texture},toPattern:{value:this.inverse},
        size:{value:new THREE.Vector2(this.width,this.length).multiplyScalar(512/480)}},
      vertexShader:`
        #include <clipping_planes_pars_vertex>
        uniform mat4 toPattern;
        varying vec3 localPoint;
        void main(){
          localPoint=(toPattern*modelMatrix*vec4(position,1.)).xyz;
          vec4 mvPosition=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader:`
        #include <clipping_planes_pars_fragment>
        uniform sampler2D ink;
        uniform vec2 size;
        varying vec3 localPoint;
        void main(){
          #include <clipping_planes_fragment>
          vec2 p=localPoint.xy/size;
          if(max(abs(p.x),abs(p.y))>.5 || abs(localPoint.z)>length(size)*.5) discard;
          gl_FragColor=texture2D(ink,p+vec2(.5));
          #include <colorspace_fragment>
        }`
    })
    this.stamp=new THREE.Mesh(undefined,material)
    this.stamp.visible=false
    this.stamp.matrixAutoUpdate=false
    this.stamp.renderOrder=12
    scene.add(this.stamp)
    // A small locator remains legible even when the physical cut projects to a few pixels.
    this.marker=document.createElement('div')
    this.marker.className='cad-hollow-pointer'
    this.marker.hidden=true
    const max=Math.max(this.width,this.length)
    const icon=document.createElement('img')
    icon.alt=''
    icon.style.width=24*this.width/max+'px'
    icon.style.height=24*this.length/max+'px'
    icon.style.transform='rotate('+(-this.angle)+'deg)'
    icon.hidden=true
    this.marker.appendChild(icon)
    host.appendChild(this.marker)
  }
  get visible(){return this.stamp.visible}
  move(target:THREE.Mesh,point:THREE.Vector3,normal:THREE.Vector3,camera:THREE.Camera,bounds:DOMRect,x:number,y:number){
    const frame=patternFrame(point,normal,this.angle)
    this.inverse.copy(frame).invert()
    this.stamp.geometry=target.geometry
    this.stamp.matrix.copy(target.matrixWorld)
    this.stamp.matrixWorldNeedsUpdate=true
    this.stamp.visible=true
    this.marker.hidden=false
    this.marker.style.transform='translate('+x+'px,'+y+'px)'
    const origin=point.clone().project(camera)
    const span=(col:number,size:number)=>{
      const end=new THREE.Vector3().setFromMatrixColumn(frame,col).multiplyScalar(size).add(point).project(camera)
      return Math.hypot((end.x-origin.x)*bounds.width,(end.y-origin.y)*bounds.height)/2
    }
    const icon=this.marker.firstElementChild as HTMLImageElement
    icon.hidden=Math.min(span(0,this.width),span(1,this.length))>=16
    if(!icon.hidden&&!icon.src) icon.src=this.texture.image.toDataURL()
  }
  hide(){this.stamp.visible=false;this.marker.hidden=true}
  dispose(){
    this.marker.remove()
    // The stamp borrows the model buffer. Only its material and texture belong to us.
    this.stamp.removeFromParent()
    this.stamp.material.dispose()
    this.texture.dispose()
  }
}
