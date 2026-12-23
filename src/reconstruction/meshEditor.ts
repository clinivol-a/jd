import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {bytes} from './useBench'
import {orbitViewCubeAdapter} from '../professional/orbitViewCubeAdapter'
import {syncOrbitUp} from '../professional/viewCubeMotion'
import type {CubeQuaternion} from '../professional/viewCubeGeometry'

export type BrushOptions={
  tool:string; radius:number; visible:boolean; mode:string; diameter:number; depth:number; cone:number; wire:boolean; dark:boolean; grid:boolean
}
export type MeshStatus={selection:number;area:number;dirty:boolean;undo:boolean;redo:boolean;
  selectionUndo:boolean;selectionRedo:boolean;preview:boolean;points:number;faces:number
}
export type SelectionReport={regions:number;boundary:number;vertices:number;degenerate:number;nonManifold:number}
type Change={kind:'selection';data:Uint8Array}|{kind:'geometry';data:Float32Array}
export function createMeshEditor(canvas:HTMLCanvasElement,source:string,options:()=>BrushOptions,notify:(state:MeshStatus)=>void,orient:(q:CubeQuaternion)=>void){
  const original=bytes(source)
  const view=new DataView(original.buffer)
  const faces=view.getUint32(80,true)
  const indices=new Uint32Array(faces*3)
  // Preserve exact STL face ordering for the server's source and connectivity checks.
  const unique=new Map<string,number>(),numbers:number[]=[]
  for(let i=0;i<indices.length;i++){
    const offset=96+50*Math.floor(i/3)+12*(i%3)
    const x=view.getFloat32(offset,true),y=view.getFloat32(offset+4,true),z=view.getFloat32(offset+8,true)
    const key=x+','+y+','+z
    let index=unique.get(key)
    if(index===undefined){index=numbers.length/3;unique.set(key,index);numbers.push(x,y,z)}
    indices[i]=index
  }
  unique.clear()
  const start=Float32Array.from(numbers),coords=start.slice()
  const selection=new Uint8Array(faces)
  // Deformation leaves triangle indices unchanged. Keep both histories independent
  // so reverting a brush stroke never discards a later selection, and vice versa.
  const histories={selection:{undo:[] as Change[],redo:[] as Change[]},
                   geometry:{undo:[] as Change[],redo:[] as Change[]}}
  let preview:Change|undefined
  const renderer=new T.WebGLRenderer({canvas,antialias:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,10000)
  camera.up.set(0,0,1)
  const controls=new OrbitControls(camera,canvas)
  controls.minZoom=.08
  controls.maxZoom=120
  controls.mouseButtons.RIGHT=T.MOUSE.ROTATE
  controls.mouseButtons.MIDDLE=T.MOUSE.PAN
  const geometry=new T.BufferGeometry()
  const points=new T.BufferAttribute(new Float32Array(indices.length*3),3)
  const colors=new T.BufferAttribute(new Float32Array(indices.length*3),3)
  const codes=new T.BufferAttribute(new Uint8Array(indices.length*3),3,true)
  const color=new T.Color('#d1c0a1'),selected=new T.Color('#0d9570')
  geometry.setAttribute('position',points)
  geometry.setAttribute('color',colors)
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.84})
  const surface=new T.Mesh(geometry,material)
  const lamp=new T.DirectionalLight(0xffffff,2)
  scene.add(surface,lamp,new T.HemisphereLight(0xffffff,0xaeb9ce,1.65))
  let grid:T.GridHelper
  const previous=new T.Quaternion(0,0,0,0)
  const ray=new T.Raycaster(),mouse=new T.Vector2()
  const draw=()=>{
    scene.background=new T.Color(options().dark?'#121718':'#f5f7f9')
    material.wireframe=options().wire
    grid.visible=options().grid
    if(!camera.quaternion.equals(previous)){
      previous.copy(camera.quaternion)
      orient(camera.quaternion.clone().invert().toArray() as CubeQuaternion)
    }
    lamp.position.copy(camera.position).sub(controls.target)
    renderer.render(scene,camera)
  }
  function update(){
    for(let i=0;i<indices.length;i++){
      const n=indices[i]*3
      points.setXYZ(i,coords[n],coords[n+1],coords[n+2])
    }
    points.needsUpdate=true
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
  }
  update()
  const center=geometry.boundingSphere!.center.clone()
  const span=Math.max(1,geometry.boundingSphere!.radius*2.6)
  const cube=orbitViewCubeAdapter(camera,controls,draw,[0,0,1])
  grid=new T.GridHelper(span*2,40,0x84909a,0x98a4ae)
  grid.rotation.x=Math.PI/2
  grid.position.copy(center)
  grid.position.z=geometry.boundingBox!.min.z-span*.045
  grid.material.transparent=true
  grid.material.opacity=.22
  grid.material.depthWrite=false
  scene.add(grid)
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    renderer.setSize(w,h,false)
    camera.right=span*Math.max(1,w/h)/2;camera.left=-camera.right
    camera.top=span*Math.max(1,h/w)/2;camera.bottom=-camera.top
    camera.updateProjectionMatrix()
    draw()
  }
  function reset(){
    cube.adapter.beginDrag()
    controls.target.copy(center)
    camera.position.copy(center).add(new T.Vector3(.35,-.72,1).multiplyScalar(span*2))
    camera.up.set(0,0,1);camera.zoom=1;camera.far=span*16
    syncOrbitUp(controls);controls.update();resize()
  }
  const resizeWatch=new ResizeObserver(resize)
  resizeWatch.observe(canvas)
  controls.addEventListener('change',draw)
  reset()
  const tri=new T.Triangle(),mid=new T.Vector3()
  function triangle(i:number){return tri.setFromAttributeAndIndices(points,3*i,3*i+1,3*i+2)}
  function paint(report=true){
    let count=0,area=0
    for(let i=0;i<faces;i++){
      const c=selection[i]?selected:color
      if(selection[i]){count++;area+=triangle(i).getArea()}
      for(let j=3*i;j<3*i+3;j++)colors.setXYZ(j,c.r,c.g,c.b)
    }
    colors.needsUpdate=true;draw()
    if(report)notify({selection:count,area,dirty:coords.some((x,i)=>x!==start[i]),
      undo:!!histories.geometry.undo.length,redo:!!histories.geometry.redo.length,
      selectionUndo:!!histories.selection.undo.length,selectionRedo:!!histories.selection.redo.length,
      preview:!!preview,points:coords.length/3,faces})
  }
  const snapshot=(kind:Change['kind']):Change=>kind==='selection'?{kind,data:selection.slice()}:{kind,data:coords.slice()}
  function remember(change:Change){
    const current=change.kind==='selection'?selection:coords
    if(change.data.some((v,i)=>v!==current[i])){
      const history=histories[change.kind]
      history.undo.push(change);history.redo.length=0
      if(history.undo.length>12)history.undo.shift()
    }
    paint()
  }
  function undo(kind:Change['kind'],redo=false){
    if(preview)return
    const history=histories[kind]
    const state=(redo?history.redo:history.undo).pop()
    if(!state)return
    const reverse=redo?history.undo:history.redo
    reverse.push(snapshot(state.kind))
    if(state.kind==='selection')selection.set(state.data)
    else{coords.set(state.data);update()}
    paint()
  }
  function region(action:string){
    if(preview)return
    const before=snapshot('selection')
    if(action==='清除选区')selection.fill(0)
    if(action==='反选')for(let i=0;i<faces;i++)selection[i]^=1
    if(action==='扩张一圈'||action==='收缩一圈'){
      const from=action==='扩张一圈'?1:0
      const touched=new Uint8Array(coords.length/3)
      for(let i=0;i<indices.length;i++)if(selection[Math.floor(i/3)]===from)touched[indices[i]]=1
      for(let i=0;i<indices.length;i++)if(touched[indices[i]])selection[Math.floor(i/3)]=from
    }
    remember(before)
  }
  // Rasterise triangle IDs once per selection stroke. Visibility uses the actual
  // depth buffer, so a brush on the near surface never selects a hidden sheet.
  const target=new T.WebGLRenderTarget(1,1)
  const picking=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  for(let i=0;i<indices.length;i++){
    const id=Math.floor(i/3)+1
    codes.setXYZ(i,(id&255)/255,((id>>8)&255)/255,(id>>16)/255)
  }
  function renderIds(){
    target.setSize(canvas.clientWidth,canvas.clientHeight)
    grid.visible=false
    geometry.setAttribute('color',codes)
    scene.overrideMaterial=picking
    scene.background=new T.Color(0)
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    scene.overrideMaterial=null
    geometry.setAttribute('color',colors)
  }
  const scale=()=>(camera.top-camera.bottom)/(camera.zoom*canvas.clientHeight)
  function select(x:number,y:number,hit:T.Intersection,erase:boolean){
    const {tool,radius,visible}=options()
    const flag=erase?0:1
    if(hit.faceIndex!=null)selection[hit.faceIndex]=flag
    if(tool==='点选')return
    if(visible){
      const r=radius/scale(),cx=x,cy=target.height-y
      const left=Math.max(0,Math.floor(cx-r)),bottom=Math.max(0,Math.floor(cy-r))
      const w=Math.min(target.width-left,Math.ceil(2*r+1)),h=Math.min(target.height-bottom,Math.ceil(2*r+1))
      if(w<=0||h<=0)return
      const data=new Uint8Array(w*h*4)
      renderer.readRenderTargetPixels(target,left,bottom,w,h,data)
      for(let k=0;k<w*h;k++){
        if((k%w+left-cx)**2+(Math.floor(k/w)+bottom-cy)**2>r*r)continue
        const id=data[4*k]+256*data[4*k+1]+65536*data[4*k+2]
        if(id>0&&id<=faces)selection[id-1]=flag
      }
    }else{
      const normal=camera.getWorldDirection(new T.Vector3())
      for(let i=0;i<faces;i++){
        triangle(i).getMidpoint(mid).sub(hit.point)
        if(mid.lengthSq()-mid.dot(normal)**2<=radius**2)selection[i]=flag
      }
    }
  }
  function smooth(weights:Float32Array,strength=.5){
    const sums=new Float64Array(coords.length),n=new Uint32Array(weights.length)
    for(let i=0;i<indices.length;i++){
      const a=indices[i],b=indices[i%3===2?i-2:i+1]
      if(!weights[a])continue
      n[a]++
      for(let j=0;j<3;j++)sums[3*a+j]+=coords[3*b+j]
    }
    for(let i=0;i<coords.length;i++){
      const j=Math.floor(i/3)
      if(n[j])coords[i]+=strength*weights[j]*(sums[i]/n[j]-coords[i])
    }
  }
  function selectedPoints(){
    const active=new Float32Array(coords.length/3)
    for(let i=0;i<indices.length;i++)if(selection[Math.floor(i/3)])active[indices[i]]=1
    return active
  }
  // Detect connected patches by shared edges, not by coincident corner points.
  // Integer edge keys stay exact for the supported 300k-face STL limit.
  function detect():SelectionReport{
    const vertices=coords.length/3
    const seen=new Uint8Array(vertices),parent=new Int32Array(faces)
    const edges=new Map<number,number>()
    const root=(f:number)=>{
      while(parent[f]!==f){parent[f]=parent[parent[f]];f=parent[f]}
      return f
    }
    let regions=0,degenerate=0,boundary=0,nonManifold=0,vertexCount=0
    for(let i=0;i<faces;i++){
      if(!selection[i])continue
      if(triangle(i).getArea()<1e-10)degenerate++
      parent[i]=i
      regions++
      for(let j=0;j<3;j++){
        const a=indices[3*i+j],b=indices[3*i+(j+1)%3]
        if(!seen[a]){seen[a]=1;vertexCount++}
        const key=Math.min(a,b)*vertices+Math.max(a,b)
        const first=edges.get(key)
        if(first===undefined){edges.set(key,i);boundary++;continue}
        const f=first%faces
        const r=root(i),other=root(f)
        if(r!==other){parent[r]=other;regions--}
        if(first<faces)boundary--
        else if(first<2*faces)nonManifold++
        edges.set(key,first+faces)
      }
    }
    return {regions,degenerate,boundary,nonManifold,vertices:vertexCount}
  }
  function optimize(strength:number,passes:number,preserveBoundary:boolean){
    if(!selection.some(Boolean))return false
    if(preview?.kind==='geometry')coords.set(preview.data)
    const before=snapshot('geometry')
    const weights=selectedPoints()
    if(preserveBoundary){
      for(let i=0;i<indices.length;i++)if(!selection[Math.floor(i/3)])weights[indices[i]]=0
    }
    for(let i=0;i<passes;i++)smooth(weights,strength)
    const changed=coords.some((value,i)=>value!==before.data[i])
    preview=changed?before:undefined
    update();paint()
    return changed
  }
  function finishPreview(commit:boolean){
    if(preview?.kind!=='geometry')return
    const before=preview
    preview=undefined
    if(commit)remember(before)
    else{coords.set(before.data);update();paint()}
  }
  function sculpt(point:T.Vector3,dx:number,dy:number){
    const {diameter,depth,mode,cone}=options()
    const weights=selectedPoints(),limited=selection.some(Boolean)
    const radius=diameter*scale()/2,normal=camera.getWorldDirection(new T.Vector3())
    const direction=new T.Vector3(dx,-dy,0).applyQuaternion(camera.quaternion).multiplyScalar(scale())
    const difference=new T.Vector3()
    for(let i=0;i<weights.length;i++){
      if(limited&&!weights[i])continue
      difference.fromArray(coords,3*i).sub(point)
      const z=difference.dot(normal)
      const dist=Math.sqrt(Math.max(0,difference.lengthSq()-z*z))
      const weight=Math.abs(z)>depth?0:Math.pow(Math.max(0,1-dist/radius),cone)
      weights[i]=weight
      if(weight===0||mode==='平滑')continue
      for(let j=0;j<3;j++)coords[3*i+j]+=weight*(mode==='抓取'?direction.getComponent(j):-.18*difference.getComponent(j))
    }
    if(mode==='平滑')smooth(weights)
    update()
  }
  let stroke:Change|undefined,lastX=0,lastY=0,anchor:T.Vector3|undefined
  const marker=canvas.nextElementSibling as HTMLElement
  const hideCursor=()=>{marker.hidden=true}
  function pointer(e:PointerEvent){
    const tool=preview?'旋转视图':options().tool
    const down=e.type==='pointerdown'
    const diameter=tool==='轮廓画笔'?options().diameter:tool==='画刷'?2*options().radius/scale():0
    if(diameter>0&&!e.buttons){
      marker.hidden=false
      marker.style.width=marker.style.height=diameter+'px'
      marker.style.left=e.offsetX+'px'
      marker.style.top=e.offsetY+'px'
    }else hideCursor()
    if(down){
      cube.adapter.beginDrag()
      controls.mouseButtons.LEFT=tool==='平移'?T.MOUSE.PAN:T.MOUSE.ROTATE
      if(e.button!==0||tool==='平移'||tool==='旋转视图')return
      e.stopImmediatePropagation()
      if(stroke)return
      canvas.setPointerCapture(e.pointerId)
      lastX=e.clientX;lastY=e.clientY
      stroke=snapshot(tool==='轮廓画笔'?'geometry':'selection')
      if(tool==='画刷'&&options().visible)renderIds()
    }
    if(!stroke)return
    const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top
    mouse.set(2*x/box.width-1,1-2*y/box.height)
    ray.setFromCamera(mouse,camera)
    const hit=ray.intersectObject(surface,false)[0]
    if(down)anchor=hit?.point
    if(stroke.kind==='geometry'){
      const point=options().mode==='抓取'?anchor:hit?.point
      if(point){
        const dx=e.clientX-lastX,dy=e.clientY-lastY
        sculpt(point,dx,dy)
        if(options().mode==='抓取')point.add(new T.Vector3(dx,-dy,0).applyQuaternion(camera.quaternion).multiplyScalar(scale()))
      }
    }else if(hit&&(down||tool!=='点选'))select(x,y,hit,e.ctrlKey||e.metaKey)
    lastX=e.clientX;lastY=e.clientY
    paint(false)
  }
  function up(){if(stroke){const before=stroke;stroke=undefined;remember(before)}}
  function exportMesh(){
    const result=original.slice(),data=new DataView(result.buffer),normal=new T.Vector3()
    for(let i=0;i<faces;i++){
      const offset=84+i*50
      triangle(i).getNormal(normal)
      for(let j=0;j<3;j++)data.setFloat32(offset+j*4,normal.getComponent(j),true)
      for(let j=0;j<9;j++)data.setFloat32(offset+12+j*4,points.array[i*9+j],true)
    }
    return result
  }
  canvas.addEventListener('pointerleave',hideCursor)
  canvas.addEventListener('pointerdown',pointer,true)
  canvas.addEventListener('pointermove',pointer)
  canvas.addEventListener('lostpointercapture',up)
  paint()
  return {draw,undo,region,reset,detect,optimize,finishPreview,exportMesh,adapter:cube.adapter,dispose(){
    canvas.removeEventListener('pointerleave',hideCursor)
    canvas.removeEventListener('pointerdown',pointer,true)
    canvas.removeEventListener('pointermove',pointer)
    canvas.removeEventListener('lostpointercapture',up)
    resizeWatch.disconnect();cube.dispose();grid.dispose();controls.dispose();target.dispose();picking.dispose()
    renderer.dispose();material.dispose();geometry.dispose()
  }}
}
