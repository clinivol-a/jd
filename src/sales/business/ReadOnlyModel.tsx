import {useContext} from 'react'
import {seedOnMask} from '../../reconstruction/seedOnMask'
import {MaskDrawingLayer} from '../../reconstruction/MaskDrawing'
import {BenchContext} from '../../reconstruction/useBench'
import {layerColor} from '../../reconstruction/layerColor'
import {slicePlanes,referencePlanes,attachVolume,drawRuler,type Part} from '../../reconstruction/benchScene'
import {CadPointerGesture} from '../../cad/cadMouse'
import {AnnotationOverlay} from '../../cad/AnnotationOverlay'
import type {AnnotationView} from '../../reconstruction/engineeringAnnotations'
import ViewCube from '../../professional/ViewCube';
import {zUpFaces} from '../../professional/viewCubeGeometry';
import type {CubeQuaternion,ViewCubeAdapter} from '../../professional/viewCubeGeometry';
import {configureSourceCamera,useSourceScene,type SourceCamera} from '../../reconstruction/sourceCamera';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'tdesign-react';
import * as THREE from 'three';
import type {SpatialReview,Vec3} from '../../review/types';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
export type PreviewModel = {
    packed?:Float32Array;parts?:Part[];positions: number[];
    indices: number[];
    kind: string;
    variant: number;
    resultKey: string;
};
export function ReadOnlyModel({ model,onReady,pageScrollWheel=false,zoom=1,review,engineering,navigation=false,fitRequest=0 }: {
    model: PreviewModel;onReady?:()=>void;pageScrollWheel?:boolean;zoom?:number;review?:SpatialReview;engineering?:AnnotationView;navigation?:boolean;fitRequest?:number;
}) {
    const surface=useSourceScene()
    const bench=useContext(BenchContext)
    const active=surface.current?bench:null
    const benchRef=useRef(active);benchRef.current=active
    const repaint=useRef<()=>void>()
    const palette=active&&JSON.stringify([active.dark,active.ids,active.models.map(m=>m.style),active.masks.map(m=>m.style),active.preview?.color,active.volumeOn,surface.current?.window,surface.current?.reference,surface.current?.cut])
    useEffect(()=>{repaint.current?.()},[palette])
    const navigationRef=useRef(navigation);navigationRef.current=navigation;
    const [cubeQuaternion,setCubeQuaternion]=useState<CubeQuaternion>([0,0,0,1]),cubeAdapter=useRef<ViewCubeAdapter|null>(null);
    const host = useRef<HTMLDivElement>(null), [error, setError] = useState('');
    const reviewRef=useRef(review);reviewRef.current=review;
    const engineeringRef=useRef(engineering);engineeringRef.current=engineering
    const captureProjection=useRef<()=>number[]>(()=>[])
    const projection=useRef<(p:Vec3)=>[number,number]|null>(()=>null)
    const [,redraw]=useState(0)
    const locate=useRef<()=>void>()
    useEffect(()=>{if(engineering?.focusRequest)locate.current?.()},[engineering?.focusRequest])
    const [pins,setPins]=useState<{id:string;label:string;x:number;y:number;selected:boolean}[]>([]);
    const spatial=useRef<{update:()=>void;focus:()=>void}|null>(null);
    useEffect(()=>{spatial.current?.update()},[review?.placing,review?.marks,review?.selectedId,!!engineering?.onPick]);
    useEffect(()=>{spatial.current?.focus()},[review?.selectedId,review?.focusRequest]);
    const view=useRef<{camera:SourceCamera;target:THREE.Vector3;render:()=>void;zoom:number;fit:()=>void}|null>(null),zoomRef=useRef(zoom);zoomRef.current=zoom;
    useEffect(()=>{const current=view.current;if(current){current.camera.position.sub(current.target).multiplyScalar(current.zoom/zoom).add(current.target);current.zoom=zoom;current.render();}},[zoom]);
    useEffect(()=>{view.current?.fit()},[fitRequest]);
    useEffect(() => {
        const el = host.current;
        if (!el)
            return;
        let renderer: THREE.WebGLRenderer;
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        }
        catch {
            setError('当前设备无法启动三维视图，请使用支持WebGL的浏览器。');
            return;
        }
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        renderer.setClearColor(0xffffff);
        el.append(renderer.domElement);
        const scene=new THREE.Scene(),initial=new THREE.PerspectiveCamera(35,1,.1,5000),geometry=new THREE.BufferGeometry()
        let camera:SourceCamera=initial
        geometry.setAttribute('position',model.packed?new THREE.BufferAttribute(model.packed.slice(),3):new THREE.Float32BufferAttribute(model.positions,3))
        if(!model.packed)geometry.setIndex(model.indices)
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const center = geometry.boundingSphere!.center.clone();
        geometry.translate(-center.x, -center.y, -center.z);
        const material = new THREE.MeshStandardMaterial({ color: 0xe3d7bc, roughness: .85, metalness: 0, side: THREE.DoubleSide }), mesh = new THREE.Mesh(geometry, material);
        const parts=model.parts??(active?.formal?active.models.map(m=>({id:m.fileId,count:(m.reconstruction?.triangles||0)*3,mask:false})):[])
        const materials=parts.map(()=>material.clone())
        const ruler=document.createElement('canvas')
        let volumeLayer:ReturnType<typeof attachVolume>|undefined
        if(active){
            ruler.className='bench-ruler';el.append(ruler)
            if(parts.length&&parts.reduce((n,p)=>n+p.count,0)===(model.packed?model.packed.length/3:model.indices.length)){
                let start=0
                parts.forEach((part,i)=>{geometry.addGroup(start,part.count,i);start+=part.count})
                ;(mesh as THREE.Mesh).material=materials
            }
        }
        scene.add(mesh);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x8d9296, 2.6));
        const light = new THREE.DirectionalLight(0xffffff, 1.4);
        light.position.set(100, 120, 200);
        scene.add(light);
        const radius = geometry.boundingSphere!.radius;
        camera.up.set(0, 0, 1);
        camera.position.set(radius * (1.2 + model.variant), -radius * 2.7, radius * (.8 + model.variant * .5));
        camera.lookAt(0, 0, 0);
        // CAD fixture adds a read-only display plate, never an editable engineering artifact.
        let plate: THREE.Mesh | undefined;
        if (model.kind === 'cad'&&!reviewRef.current) {
            const g = new THREE.TorusGeometry(radius * .52, radius * .035, 8, 28, Math.PI * .9), m = new THREE.MeshStandardMaterial({ color: 0x518caf, roughness: .5, metalness: .25 });
            plate = new THREE.Mesh(g, m);
            plate.rotation.z = Math.PI * .55;
            plate.position.set(0, -radius * .15, -radius * .23);
            scene.add(plate);
        }
        const controls = new OrbitControls<SourceCamera>(camera, renderer.domElement);
        if(active)controls.mouseButtons={LEFT:null,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.ROTATE}
        controls.enableDamping = false;
        controls.enableZoom = !pageScrollWheel;
        captureProjection.current=()=>camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)
            .multiply(new THREE.Matrix4().makeTranslation(-center.x,-center.y,-center.z)).toArray()
        projection.current=(p)=>{
            const q=new THREE.Vector3(...p).sub(center).project(camera)
            if(q.z < -1 || q.z > 1) return null
            return [(1+q.x)*el.clientWidth/2,(1-q.y)*el.clientHeight/2]
        }
        const render = () => {renderer.render(scene,camera);if(active)drawRuler(ruler,camera,controls.target,!!benchRef.current?.dark);if(engineeringRef.current?.annotations.length)redraw(n=>n+1);if(navigationRef.current){const q=camera.quaternion.clone().invert().toArray() as CubeQuaternion;setCubeQuaternion(previous=>previous.every((n,i)=>Math.abs(n-q[i])<1e-5)?previous:q)}if(reviewRef.current){const width=el.clientWidth,height=el.clientHeight;setPins(reviewRef.current.marks.flatMap(mark=>{if(mark.anchor.kind!=='model'||!mark.anchor.point)return [];const point=new THREE.Vector3(...mark.anchor.point).sub(center).project(camera);return point.z>=-1&&point.z<=1&&Math.abs(point.x)<=1&&Math.abs(point.y)<=1?[{id:mark.id,label:mark.label,x:(point.x+1)*width/2,y:(1-point.y)*height/2,selected:mark.id===reviewRef.current?.selectedId}]:[]}));}};
        const planes=active?.volume&&referencePlanes(active.volume,scene,center)
        const paint=()=>{
            const b=benchRef.current
            if(!b)return
            planes?.update(surface.current?.reference)
            const cut=b.volume&&!b.formal?slicePlanes(b.volume,center,surface.current?.cut):undefined
            renderer.localClippingEnabled=!!cut?.planes.length
            for(const layer of [...materials,...wireMaterials])layer.clippingPlanes=cut?.planes??null
            renderer.setClearColor(b.dark?0x101517:0xffffff)
            parts.forEach(({id,mask},i)=>{
                const row=[...b.models,...b.masks].find(m=>m.fileId===id)
                const mat=materials[i]
                mat.color.set(row?.style.color||(mask?b.preview?.color||layerColor('蒙版'):'#dccbab'))
                mat.visible=row?.style.visible!==false
                if(wireMaterials[i])wireMaterials[i].visible=mat.visible&&!!(row?.style.opacity??1)
                mat.opacity=row?.style.opacity??(mask?.5:1)
                mat.transparent=mat.opacity<1;mat.depthWrite=!mat.transparent
                mat.emissive.set(b.ids.includes(id)?0x112821:0x000000)
            })
            if(b.volumeOn&&b.volume?.remote&&!volumeLayer)volumeLayer=attachVolume(b.volume,scene,center,render,setError)
            if(!b.volumeOn){volumeLayer?.dispose();volumeLayer=undefined}
            if(volumeLayer&&surface.current?.window){
                if(cut){
                    volumeLayer.uniforms.cutLow.value.copy(cut.low)
                    volumeLayer.uniforms.cutHigh.value.copy(cut.high)
                }
                volumeLayer.uniforms.center.value=surface.current.window.center
                volumeLayer.uniforms.width.value=surface.current.window.width
            }
            render()
        }
        repaint.current=paint
        const focus=()=>{
            const anchor=reviewRef.current?.marks.find(m=>m.id===reviewRef.current?.selectedId)?.anchor
            if(anchor?.kind!=='model')return
            if(surface.current){
                const {projection,zoom,up,frustumHeight}=anchor.cameraView??{projection:'perspective',zoom:1}
                const pose={position:anchor.camera,target:anchor.target,up:up??[0,0,1] as Vec3,zoom,frustumHeight}
                controller.project(projection,pose)
                surface.current?.onPose(pose,projection)
            }else{
                camera.position.fromArray(anchor.camera)
                controls.target.fromArray(anchor.target)
                controls.update()
                render()
            }
        }
        locate.current=()=>{
            const current=engineeringRef.current
            const row=current?.annotations.find(a=>a.id===current.selectedId)
            if(!row?.points.length)return
            const target=new THREE.Vector3()
            for(const point of row.points)target.add(new THREE.Vector3(...point))
            target.divideScalar(row.points.length).sub(center)
            camera.position.add(target.clone().sub(controls.target))
            controls.target.copy(target)
            controls.update();render()
        }
        // OrbitControls writes an inline cursor, so keep it in sync with review placement.
        const updateInteraction=()=>{const placing=!!reviewRef.current?.placing||!!engineeringRef.current?.onPick;controls.enabled=!placing;renderer.domElement.style.cursor=placing?'crosshair':'auto';};
        spatial.current={update:()=>{updateInteraction();render()},focus};updateInteraction();
        const gesture=new CadPointerGesture()
        const down=(event:PointerEvent)=>gesture.down(event)
        const rightZoom=(event:PointerEvent)=>{
            if(active&&event.button===2)controls.mouseButtons.RIGHT=event.ctrlKey||event.metaKey?THREE.MOUSE.DOLLY:THREE.MOUSE.ROTATE
        }
        renderer.domElement.addEventListener('pointerdown',rightZoom,true)
        const move=(event:PointerEvent)=>gesture.move(event)
        const cancel=()=>gesture.cancel()
        const intersect=(event:MouseEvent)=>{
            const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster()
            ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera)
            return ray.intersectObject(mesh).find(h=>{
                const idx=h.face?.materialIndex??0,part=parts[idx]
                return !part||!materials[idx].clippingPlanes?.some(p=>p.distanceToPoint(h.point)<0)&&materials[idx].visible&&materials[idx].opacity>0&&(!engineeringRef.current?.onPick||!part.mask&&part.id===benchRef.current?.g.model?.fileId)
            })
        }
        const selectModel=(event:PointerEvent)=>{
            if(!gesture.click(event)||event.button!==0||reviewRef.current?.placing||engineeringRef.current?.onPick)return
            const hit=intersect(event),part=hit&&parts[hit.face?.materialIndex??0]
            const b=benchRef.current
            if(b?.maskPick){
                if(!b.busy&&!b.maskPick.paused&&b.maskPick.id&&hit&&part?.mask){
                    const source=b.assets[b.maskPick.id]
                    const seed=source&&b.volume&&seedOnMask(hit.point.clone().add(center),source,b.volume)
                    if(seed)b.setSeed(seed)
                    else b.setError('点击位置不在所选源蒙版内，请重新选点。')
                }
                return
            }
            if(part&&part.id!=='preview')benchRef.current?.select(part.mask?'蒙版':'对象',[part.id])
            else engineeringRef.current?.onModel?.(!!hit)
        }
        const pick=(event:MouseEvent)=>{
            const review=reviewRef.current
            const pickEngineering=engineeringRef.current?.onPick
            if(!review?.placing&&!pickEngineering)return
            const hit=intersect(event)
            if(!hit?.face||hit.faceIndex==null){setError('请在模型表面选择位置。');return}
            setError('')
            if(!review?.placing){pickEngineering?.(hit.point.clone().add(center).toArray() as Vec3);return}
            const attr=geometry.getAttribute('position'),a=new THREE.Vector3().fromBufferAttribute(attr,hit.face.a),b=new THREE.Vector3().fromBufferAttribute(attr,hit.face.b),c=new THREE.Vector3().fromBufferAttribute(attr,hit.face.c),bary=new THREE.Vector3();THREE.Triangle.getBarycoord(hit.point,a,b,c,bary);review.onPick({kind:'model',face:hit.faceIndex,barycentric:bary.toArray() as Vec3,point:hit.point.clone().add(center).toArray() as Vec3,camera:camera.position.toArray() as Vec3,target:controls.target.toArray() as Vec3,...(surface.current?{
                cameraView:{projection:camera instanceof THREE.OrthographicCamera?'orthographic' as const:'perspective' as const,
                 zoom:camera.zoom,up:camera.up.toArray() as Vec3,...(camera instanceof THREE.OrthographicCamera?{frustumHeight:camera.top-camera.bottom}:{})}
            }:{})});}
        renderer.domElement.addEventListener('pointerdown',down)
        renderer.domElement.addEventListener('pointermove',move)
        renderer.domElement.addEventListener('pointercancel',cancel)
        renderer.domElement.addEventListener('pointerup',selectModel)
        renderer.domElement.addEventListener('click',pick)
        let wire:THREE.Mesh|undefined
        const wireMaterials:THREE.MeshBasicMaterial[]=[]
        function triangles(visible:boolean){
            if(visible&&!wire){
                // Share the exact indexed geometry and transforms with the shaded STL.
                const grouped=Array.isArray(mesh.material)
                for(const mat of grouped?materials:[material]){
                    const line=new THREE.MeshBasicMaterial({wireframe:true,color:0x463f32})
                    line.clippingPlanes=mat.clippingPlanes
                    line.visible=mat.visible&&mat.opacity>0
                    wireMaterials.push(line)
                }
                wire=new THREE.Mesh(geometry,grouped?wireMaterials:wireMaterials[0])
                wire.renderOrder=1
                scene.add(wire)
            }
            if(wire)wire.visible=visible
            for(const m of materials){m.polygonOffset=visible;m.polygonOffsetFactor=1;m.polygonOffsetUnits=1}
            material.polygonOffset=visible
            material.polygonOffsetFactor=1
            material.polygonOffsetUnits=1
            render()
        }
        const fit=()=>{
            const direction=camera.position.clone().sub(controls.target).normalize()
            controls.target.set(0,0,0)
            const aspect=el.clientWidth/Math.max(1,el.clientHeight)||1
            const extent=radius*Math.max(1,1/aspect)*1.08/zoomRef.current
            camera.position.copy(direction.multiplyScalar(extent/Math.sin(THREE.MathUtils.degToRad(initial.fov/2))))
            if(camera instanceof THREE.OrthographicCamera){
                camera.zoom=1
                camera.top=extent
                camera.bottom=-extent
                camera.left=-extent*aspect
                camera.right=extent*aspect
                camera.updateProjectionMatrix()
            }
            controls.update()
            render()
        }
        view.current={camera,target:controls.target,render,zoom:zoomRef.current,fit:()=>{fit();controller.persist()}}
        const controller=configureSourceCamera({
            initial,axis:'z',controls,adapter:cubeAdapter,surface,render,triangles,
            selectCamera:next=>{camera=next;if(view.current)view.current.camera=next},
            locate:target=>{
                if(target==='review')focus()
                else if(target==='annotation')locate.current?.()
                else fit()
            }
        })
        paint()
        controls.addEventListener('change',render)
        let firstSize=true
        const resize=new ResizeObserver(()=>{
            if(!el.clientWidth||!el.clientHeight)return
            controller.resize(el.clientWidth/el.clientHeight)
            renderer.setSize(el.clientWidth,el.clientHeight)
            if(!surface.current){
                initial.position.setLength(radius/Math.sin(THREE.MathUtils.degToRad(initial.fov/2))*Math.max(1,1/initial.aspect)*1.08/zoomRef.current)
                render()
            }else if(firstSize&&!surface.current.camera)fit()
            else render()
            if(firstSize){firstSize=false;focus()}
        })
        resize.observe(el);
        render();
        onReady?.();
        return () => { locate.current=undefined;renderer.domElement.removeEventListener('pointerdown',rightZoom,true);controller.dispose();repaint.current=undefined;planes?.dispose();volumeLayer?.dispose();ruler.remove();materials.forEach(m=>m.dispose());wireMaterials.forEach(m=>m.dispose());view.current=null;spatial.current=null;
            renderer.domElement.removeEventListener('pointerdown',down)
            renderer.domElement.removeEventListener('pointermove',move)
            renderer.domElement.removeEventListener('pointercancel',cancel)
            renderer.domElement.removeEventListener('pointerup',selectModel)
            renderer.domElement.removeEventListener('click',pick)
            resize.disconnect(); controls.removeEventListener('change', render); controls.dispose(); geometry.dispose(); material.dispose(); if (plate) {
            plate.geometry.dispose();
            (plate.material as THREE.Material).dispose();
        } renderer.dispose(); renderer.domElement.remove(); };
    }, [model,onReady,pageScrollWheel]);
    return <>{error && <Alert theme="error" message={error}/>}<div ref={host} onDoubleClick={()=>{if(navigation)view.current?.fit()}} className={'business-model-viewer'+(navigation?' cv-navigable':'')+(review?' spatial-model-viewer':'')} aria-label={pageScrollWheel?'只读三维成果，可拖动旋转和平移，使用按钮缩放':'只读三维成果，可旋转平移和缩放'}>{navigation&&surface.current?.navigation!==false&&cubeAdapter.current&&<ViewCube surface="light" quaternion={cubeQuaternion} adapter={cubeAdapter.current} faces={zUpFaces}/>}
{active?.drawing?.kind==='projected'&&active.volume&&<MaskDrawingLayer drawing={active.drawing} volume={active.volume} axis={3} projection={()=>captureProjection.current()}/>}
{engineering&&<AnnotationOverlay annotations={engineering.annotations} selectedId={engineering.selectedId}
  project={projection.current} onSelect={review?.placing||engineering.onPick?undefined:engineering.onSelect}/>}
{review&&pins.map(pin=><button key={pin.id} className={'review-marker'+(pin.selected?' is-selected':'')} style={{left:pin.x,top:pin.y}} aria-label={'定位建议 '+pin.label} onClick={()=>review.onSelect(pin.id)}>{pin.label}</button>)}</div></>;
}
