import * as THREE from 'three'
export type CadMeasureMode='distance'|'angle'
export type CadMeasureState={points:[number,number,number][];value:number|null;error:string;canUndo:boolean;canRedo:boolean}
export const emptyCadMeasure=():CadMeasureState=>({points:[],value:null,error:'',canUndo:false,canRedo:false})
export function cadMeasureValue(mode:CadMeasureMode,points:[number,number,number][]):number|null{
 const v=points.map(p=>new THREE.Vector3(...p));if(mode==='distance')return v.length===2?v[0].distanceTo(v[1]):null
 if(v.length!==3)return null;const a=v[0].sub(v[1]),b=v[2].sub(v[1]);return a.lengthSq()&&b.lengthSq()?THREE.MathUtils.radToDeg(a.angleTo(b)):null
}
/** Mesh ray picks and world-coordinate measurements; no changes to source geometry. */
export class CadMeasurements{
 private mode:CadMeasureMode|null=null;private points:[number,number,number][]=[];private past:[number,number,number][][]=[];private future:[number,number,number][][]=[];private overlay=new THREE.Group();private down?:[number,number]
 constructor(private canvas:HTMLCanvasElement,private camera:()=>THREE.Camera,private meshes:()=>THREE.Object3D[],scene:THREE.Scene,private navigation:()=>void,private change:(state:CadMeasureState)=>void){scene.add(this.overlay);canvas.addEventListener('pointerdown',this.pointerDown,true);canvas.addEventListener('pointerup',this.pointerUp,true)}
 private navigationOverride=false
 setNavigationOverride(enabled:boolean){this.navigationOverride=enabled}
 get active(){return this.mode!==null}
 activate(mode:CadMeasureMode|null){if(mode===this.mode)return;this.mode=mode;this.points=[];this.past=[];this.future=[];this.navigation();this.publish()}
 reset(){this.past.push(structuredClone(this.points));this.future=[];this.points=[];this.publish()}
 undo(){const last=this.past.pop();if(last){this.future.push(this.points);this.points=last;this.publish()}}
 redo(){const next=this.future.pop();if(next){this.past.push(this.points);this.points=next;this.publish()}}
 private pointerDown=(e:PointerEvent)=>{if(!this.navigationOverride&&this.mode&&e.button===0){this.down=[e.clientX,e.clientY];e.preventDefault();e.stopImmediatePropagation()}}
 private pointerUp=(e:PointerEvent)=>{if(this.navigationOverride||!this.mode||e.button!==0)return;e.preventDefault();e.stopImmediatePropagation();if(!this.down||Math.hypot(e.clientX-this.down[0],e.clientY-this.down[1])>5)return;const box=this.canvas.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-box.left)/box.width*2-1,1-(e.clientY-box.top)/box.height*2),this.camera());const hit=ray.intersectObjects(this.meshes(),true).find(h=>{let o:THREE.Object3D|null=h.object;while(o){if(!o.visible)return false;o=o.parent}return h.object instanceof THREE.Mesh});if(!hit){this.publish('请在可见模型表面取点。');return}this.past.push(structuredClone(this.points));this.future=[];if(this.points.length===(this.mode==='distance'?2:3))this.points=[];this.points.push(hit.point.toArray() as [number,number,number]);this.publish()}
 private clearOverlay(){for(const o of this.overlay.children.slice()){this.overlay.remove(o);const m=o as THREE.Mesh;m.geometry.dispose();(m.material as THREE.Material).dispose()}}
 private publish(error=''){
 this.clearOverlay();const color=getComputedStyle(this.canvas.parentElement!).getPropertyValue('--td-warning-color').trim();const bounds=new THREE.Box3();this.meshes().forEach(m=>bounds.expandByObject(m));const radius=Math.max(.05,bounds.getSize(new THREE.Vector3()).length()*.002);
 for(const p of this.points){const dot=new THREE.Mesh(new THREE.SphereGeometry(radius,10,8),new THREE.MeshBasicMaterial({color,depthTest:false}));dot.position.set(...p);this.overlay.add(dot)}
 if(this.points.length>1){const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(this.points.map(p=>new THREE.Vector3(...p))),new THREE.LineBasicMaterial({color,depthTest:false}));line.renderOrder=9;this.overlay.add(line)}
 const value=this.mode?cadMeasureValue(this.mode,this.points):null;if(this.mode==='angle'&&this.points.length===3&&value===null)error='测量点重复，无法确定角度，请重新取点。';this.change({points:structuredClone(this.points),value,error,canUndo:this.past.length>0,canRedo:this.future.length>0})
 }
 dispose(){this.canvas.removeEventListener('pointerdown',this.pointerDown,true);this.canvas.removeEventListener('pointerup',this.pointerUp,true);this.clearOverlay();this.overlay.removeFromParent()}
}
