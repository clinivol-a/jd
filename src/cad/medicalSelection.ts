import * as THREE from 'three'
import {Octree} from 'three/addons/math/Octree.js'
export type SurfacePoint=[number,number,number]
export type SurfaceSelection={faces:number[];points:SurfacePoint[];closed:boolean;error:string;canUndo?:boolean;canRedo?:boolean}
export type SelectionMode='brush'|'lasso'|'contour'
export const emptySurfaceSelection=():SurfaceSelection=>({faces:[],points:[],closed:false,error:''})
export function insidePolygon(point:[number,number],polygon:[number,number][]){
 let inside=false
 for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
  const a=polygon[i],b=polygon[j]
  if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside
 }return inside
}
const cross=(a:[number,number],b:[number,number],c:[number,number])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
export function polygonCrosses(p:[number,number][]){for(let i=0;i<p.length;i++)for(let j=i+2;j<p.length;j++){if(i===0&&j===p.length-1)continue;const a=p[i],b=p[(i+1)%p.length],c=p[j],d=p[(j+1)%p.length];if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return true}return false}
export function selectionFaceIds(current:number[],picked:number[],remove=false){const ids=new Set(current);for(const id of picked)if(Number.isInteger(id)&&id>=0){if(remove)ids.delete(id);else ids.add(id)}return [...ids].sort((a,b)=>a-b)}

/** Browser-side selection only. No shell, boolean, smoothing or medical algorithm. */
export class MedicalSelectionController{
 private mode:SelectionMode|null=null
 private diameter=10
 private state=emptySurfaceSelection()
 private ray=new THREE.Raycaster()
 private overlay=new THREE.Group()
 private svg:SVGSVGElement
 private path:SVGPathElement
 private brush:SVGCircleElement
 private drag=false
 private movingPoint=-1
 private trail:[number,number][]=[]
 private lastTick=0
 private undoStates:SurfaceSelection[]=[]
 private redoStates:SurfaceSelection[]=[]
 private spatial?:Octree
 private indexedMesh?:THREE.Mesh
 private centers?:Float32Array
 constructor(private canvas:HTMLCanvasElement,private camera:()=>THREE.Camera,private mesh:()=>THREE.Mesh|undefined,scene:THREE.Scene,private enableNavigation:(enabled:boolean)=>void,private change:(state:SurfaceSelection)=>void){
  scene.add(this.overlay)
  this.svg=document.createElementNS('http://www.w3.org/2000/svg','svg');this.svg.classList.add('cad-surface-overlay');this.svg.setAttribute('aria-hidden','true')
  this.path=document.createElementNS(this.svg.namespaceURI,'path') as SVGPathElement;this.path.classList.add('cad-lasso-path')
  this.brush=document.createElementNS(this.svg.namespaceURI,'circle') as SVGCircleElement;this.brush.classList.add('cad-brush-ring');this.brush.style.display='none'
  this.svg.append(this.path,this.brush);canvas.parentElement!.append(this.svg)
  canvas.addEventListener('pointerdown',this.down,true);canvas.addEventListener('pointermove',this.move,true);canvas.addEventListener('pointerup',this.up,true);canvas.addEventListener('pointercancel',this.cancel,true)
 }
 // A hidden reference must not paint its selected faces across open holes.
 setSourceVisible(visible:boolean){this.overlay.visible=visible}
 private navigationOverride=false
 setNavigationOverride(enabled:boolean){this.navigationOverride=enabled}
 get active(){return this.mode!==null}
 get selection(){return {...structuredClone(this.state),canUndo:this.undoStates.length>0,canRedo:this.redoStates.length>0}}
 activate(mode:SelectionMode|null,diameter=10){this.mode=mode;this.diameter=diameter;this.brush.style.display='none';this.path.setAttribute('d','');this.enableNavigation(!mode);this.canvas.style.cursor=mode?'crosshair':'default'}
 clear(){this.remember();this.state=emptySurfaceSelection();this.publish()}
 restore(state:SurfaceSelection){this.remember();this.state=structuredClone(state);this.publish()}
 undo(){const previous=this.undoStates.pop();if(previous){this.redoStates.push(structuredClone(this.state));this.state=previous;this.publish()}}
 redo(){const next=this.redoStates.pop();if(next){this.undoStates.push(structuredClone(this.state));this.state=next;this.publish()}}
 removePoint(){if(this.mode!=='contour'||!this.state.points.length)return;this.remember();const points=[...this.state.points];points.splice(this.movingPoint>=0?this.movingPoint:points.length-1,1);this.state={faces:[],points,closed:false,error:''};this.publish()}
 private remember(){this.redoStates=[];this.undoStates.push(structuredClone(this.state));if(this.undoStates.length>20)this.undoStates.shift()}
 private xy(e:PointerEvent):[number,number]{const r=this.canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
 private project(p:THREE.Vector3):[number,number]{const v=p.clone().project(this.camera());return [(v.x+1)*this.canvas.clientWidth/2,(1-v.y)*this.canvas.clientHeight/2]}
 private hit(x:number,y:number){const mesh=this.mesh();if(!mesh||!mesh.visible)return;this.ray.setFromCamera(new THREE.Vector2(x/this.canvas.clientWidth*2-1,1-y/this.canvas.clientHeight*2),this.camera());return this.ray.intersectObject(mesh)[0]}
 private stop(e:PointerEvent){e.preventDefault();e.stopImmediatePropagation()}
 private down=(e:PointerEvent)=>{
  if(this.navigationOverride||!this.mode||e.button!==0)return;this.stop(e);const xy=this.xy(e),hit=this.hit(...xy);this.remember();this.drag=true;this.canvas.setPointerCapture(e.pointerId)
  if(this.mode==='brush'){this.paint(e);return}
  if(this.mode==='lasso'){this.trail=[xy];return}
  const near=this.state.points.findIndex(p=>Math.hypot(...this.project(new THREE.Vector3(...p)).map((n,i)=>n-xy[i]) as [number,number])<8)
  if(this.state.closed&&near>=0){this.movingPoint=near;return}
  if(this.state.closed){this.state.error='轮廓已闭合；拖动控制点调整，或重新开始。';this.publish();return}
  if(near===0&&this.state.points.length>=3){this.closeContour(e.shiftKey);return}
  if(hit){this.state={faces:[],points:[...this.state.points,hit.point.toArray() as SurfacePoint],closed:false,error:''};this.publish()}
 }
 private move=(e:PointerEvent)=>{
  if(this.navigationOverride||!this.mode)return
  const xy=this.xy(e)
  if(this.mode==='brush'){
   const hit=this.hit(...xy);this.brush.style.display=hit?'':'none'
   if(hit){const right=new THREE.Vector3(1,0,0).applyQuaternion(this.camera().quaternion).multiplyScalar(this.diameter/2),edge=this.project(hit.point.clone().add(right)),center=this.project(hit.point);this.brush.setAttribute('cx',String(center[0]));this.brush.setAttribute('cy',String(center[1]));this.brush.setAttribute('r',String(Math.hypot(edge[0]-center[0],edge[1]-center[1])))}
  }
  if(!this.drag)return;this.stop(e)
  if(this.mode==='brush'){if(performance.now()-this.lastTick>35){this.lastTick=performance.now();this.paint(e)}}
  else if(this.mode==='lasso'){if(Math.hypot(xy[0]-this.trail.at(-1)![0],xy[1]-this.trail.at(-1)![1])>3)this.trail.push(xy);this.path.setAttribute('d',this.trail.map((p,i)=>(i?'L':'M')+p.join(',')).join(' ')+'Z')}
  else if(this.movingPoint>=0){const hit=this.hit(...xy);if(hit){this.state.points[this.movingPoint]=hit.point.toArray() as SurfacePoint;this.state.faces=[];this.state.error='';this.draw()}}
 }
 private up=(e:PointerEvent)=>{
  if(this.navigationOverride||!this.mode||!this.drag||e.button!==0)return;this.stop(e);this.drag=false;if(this.canvas.hasPointerCapture(e.pointerId))this.canvas.releasePointerCapture(e.pointerId)
  if(this.mode==='lasso'&&this.trail.length>=3){const faces=this.pickPolygon(this.trail,e.shiftKey);this.state={faces:selectionFaceIds(this.state.faces,faces,e.ctrlKey||e.metaKey),points:[],closed:false,error:faces.length?'':'圈选范围内没有可见三角面，请调整视角后重试。'};this.path.setAttribute('d','');this.publish()}
  else if(this.mode==='contour'&&this.movingPoint>=0){if(this.state.closed)this.closeContour(e.shiftKey);else this.publish()}
  this.movingPoint=-1
 }
 private cancel=()=>{this.drag=false;this.trail=[];this.path.setAttribute('d','')}
 private indexSource(){const mesh=this.mesh();if(!mesh)return;if(mesh!==this.indexedMesh){mesh.updateWorldMatrix(true,true);this.indexedMesh=mesh;this.spatial=new Octree().fromGraphNode(mesh);const geometry=mesh.geometry as THREE.BufferGeometry,p=geometry.getAttribute('position'),ix=geometry.index,count=ix?.count??p.count;this.centers=new Float32Array(count);for(let i=0;i<count;i+=3){const center=new THREE.Vector3();for(let j=0;j<3;j++)center.add(new THREE.Vector3().fromBufferAttribute(p,ix?ix.getX(i+j):i+j));center.divideScalar(3).applyMatrix4(mesh.matrixWorld).toArray(this.centers,i)}}}
 private eachFace(visit:(id:number,center:THREE.Vector3)=>void){this.indexSource();if(!this.centers)return;for(let i=0;i<this.centers.length;i+=3)visit(i/3,new THREE.Vector3().fromArray(this.centers,i))}
 private visible(_id:number,center:THREE.Vector3){this.indexSource();const [x,y]=this.project(center);this.ray.setFromCamera(new THREE.Vector2(x/this.canvas.clientWidth*2-1,1-y/this.canvas.clientHeight*2),this.camera());const hit=this.spatial?.rayIntersect(this.ray.ray);return !!hit&&Math.abs(hit.distance-this.ray.ray.origin.distanceTo(center))<Math.max(.001,hit.distance*1e-6)}
 private paint(e:PointerEvent){const xy=this.xy(e),hit=this.hit(...xy);if(!hit)return;const picked:number[]=[],normal=new THREE.Vector3();this.camera().getWorldDirection(normal);this.eachFace((id,c)=>{const d=c.clone().sub(hit.point);if(e.shiftKey)d.addScaledVector(normal,-d.dot(normal));if(d.lengthSq()<=this.diameter*this.diameter/4&&(e.shiftKey||this.visible(id,c)))picked.push(id)});if(hit.faceIndex!=null)picked.push(hit.faceIndex);this.state={faces:selectionFaceIds(this.state.faces,picked,e.ctrlKey||e.metaKey),points:[],closed:false,error:''};this.publish()}
 private pickPolygon(polygon:[number,number][],through=false){const faces:number[]=[];this.eachFace((id,c)=>{const screen=this.project(c);if(insidePolygon(screen,polygon)&&(through||this.visible(id,c)))faces.push(id)});return faces}
 private closeContour(through=false){const polygon=this.state.points.map(p=>this.project(new THREE.Vector3(...p)));if(polygonCrosses(polygon)){this.state.closed=false;this.state.error='轮廓存在自交，请移动控制点或重新绘制。';this.publish();return}const faces=this.pickPolygon(polygon,through);this.state={...this.state,faces,closed:faces.length>0,error:faces.length?'':'无法确定轮廓内部区域，请调整视角或重画。'};this.publish()}
 private publish(){this.draw();this.change(this.selection)}
 private draw(){
  this.overlay.children.slice().forEach(o=>{this.overlay.remove(o);const m=o as THREE.Mesh;m.geometry.dispose();(m.material as THREE.Material).dispose()})
  const source=this.mesh();if(!source)return;const style=getComputedStyle(this.canvas.parentElement!),geometry=source.geometry as THREE.BufferGeometry,p=geometry.getAttribute('position'),ix=geometry.index,positions:number[]=[]
  for(const face of this.state.faces)for(let j=0;j<3;j++){const i=ix?ix.getX(face*3+j):face*3+j;positions.push(p.getX(i),p.getY(i),p.getZ(i))}
  if(positions.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));const mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:style.getPropertyValue('--td-warning-color').trim(),transparent:true,opacity:.55,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));mesh.renderOrder=4;this.overlay.add(mesh)}
  if(this.state.points.length){const points=this.state.points.map(p=>new THREE.Vector3(...p));if(this.state.closed)points.push(points[0]);const color=style.getPropertyValue('--cv-stage-purple').trim();const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color,depthTest:false}));line.renderOrder=6;this.overlay.add(line);for(const point of this.state.points){const dot=new THREE.Mesh(new THREE.SphereGeometry(.6,8,6),new THREE.MeshBasicMaterial({color,depthTest:false}));dot.position.set(...point);dot.renderOrder=7;this.overlay.add(dot)}}
 }
 dispose(){this.activate(null);this.svg.remove();this.canvas.removeEventListener('pointerdown',this.down,true);this.canvas.removeEventListener('pointermove',this.move,true);this.canvas.removeEventListener('pointerup',this.up,true);this.canvas.removeEventListener('pointercancel',this.cancel,true);this.overlay.removeFromParent();this.overlay.traverse(o=>{const m=o as THREE.Mesh;m.geometry?.dispose();if(m.material)(m.material as THREE.Material).dispose()})}
}
