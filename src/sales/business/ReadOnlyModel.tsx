import {AnnotationOverlay} from '../../cad/AnnotationOverlay'
import type {AnnotationView} from '../../reconstruction/engineeringAnnotations'
import ViewCube from '../../professional/ViewCube';
import {zUpFaces} from '../../professional/viewCubeGeometry';
import type {CubeQuaternion,ViewCubeAdapter} from '../../professional/viewCubeGeometry';
import {orbitViewCubeAdapter} from '../../professional/orbitViewCubeAdapter';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'tdesign-react';
import * as THREE from 'three';
import type {SpatialReview,Vec3} from '../../review/types';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
export type PreviewModel = {
    positions: number[];
    indices: number[];
    kind: string;
    variant: number;
    resultKey: string;
};
export function ReadOnlyModel({ model,onReady,pageScrollWheel=false,zoom=1,review,engineering,navigation=false,fitRequest=0 }: {
    model: PreviewModel;onReady?:()=>void;pageScrollWheel?:boolean;zoom?:number;review?:SpatialReview;engineering?:AnnotationView;navigation?:boolean;fitRequest?:number;
}) {
    const navigationRef=useRef(navigation);navigationRef.current=navigation;
    const [cubeQuaternion,setCubeQuaternion]=useState<CubeQuaternion>([0,0,0,1]),cubeAdapter=useRef<ViewCubeAdapter|null>(null);
    const host = useRef<HTMLDivElement>(null), [error, setError] = useState('');
    const reviewRef=useRef(review);reviewRef.current=review;
    const engineeringRef=useRef(engineering);engineeringRef.current=engineering
    const projection=useRef<(p:Vec3)=>[number,number]|null>(()=>null)
    const [,redraw]=useState(0)
    const locate=useRef<()=>void>()
    useEffect(()=>{if(engineering?.focusRequest)locate.current?.()},[engineering?.focusRequest])
    const [pins,setPins]=useState<{id:string;label:string;x:number;y:number;selected:boolean}[]>([]);
    const spatial=useRef<{update:()=>void;focus:()=>void}|null>(null);
    useEffect(()=>{spatial.current?.update()},[review?.placing,review?.marks,review?.selectedId,!!engineering?.onPick]);
    useEffect(()=>{spatial.current?.focus()},[review?.selectedId,review?.focusRequest]);
    const view=useRef<{camera:THREE.PerspectiveCamera;target:THREE.Vector3;render:()=>void;zoom:number;fit:()=>void}|null>(null),zoomRef=useRef(zoom);zoomRef.current=zoom;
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
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, .1, 5000), geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(model.positions, 3));
        geometry.setIndex(model.indices);
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const center = geometry.boundingSphere!.center.clone();
        geometry.translate(-center.x, -center.y, -center.z);
        const material = new THREE.MeshStandardMaterial({ color: 0xe3d7bc, roughness: .85, metalness: 0, side: THREE.DoubleSide }), mesh = new THREE.Mesh(geometry, material);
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
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = false;
        controls.enableZoom = !pageScrollWheel;
        projection.current=(p)=>{
            const q=new THREE.Vector3(...p).sub(center).project(camera)
            if(q.z < -1 || q.z > 1) return null
            return [(1+q.x)*el.clientWidth/2,(1-q.y)*el.clientHeight/2]
        }
        const render = () => {renderer.render(scene,camera);if(engineeringRef.current?.annotations.length)redraw(n=>n+1);if(navigationRef.current){const q=camera.quaternion.clone().invert().toArray() as CubeQuaternion;setCubeQuaternion(previous=>previous.every((n,i)=>Math.abs(n-q[i])<1e-5)?previous:q)}if(reviewRef.current){const rect=renderer.domElement.getBoundingClientRect();setPins(reviewRef.current.marks.flatMap(mark=>{if(mark.anchor.kind!=='model'||!mark.anchor.point)return [];const point=new THREE.Vector3(...mark.anchor.point).sub(center).project(camera);return point.z>=-1&&point.z<=1&&Math.abs(point.x)<=1&&Math.abs(point.y)<=1?[{id:mark.id,label:mark.label,x:(point.x+1)*rect.width/2,y:(1-point.y)*rect.height/2,selected:mark.id===reviewRef.current?.selectedId}]:[]}));}};
        const focus=()=>{const mark=reviewRef.current?.marks.find(m=>m.id===reviewRef.current?.selectedId);if(mark?.anchor.kind==='model'){camera.position.fromArray(mark.anchor.camera);controls.target.fromArray(mark.anchor.target);controls.update();render();}};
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
        const pick=(event:MouseEvent)=>{const review=reviewRef.current;const pickEngineering=engineeringRef.current?.onPick;if(!review?.placing&&!pickEngineering)return;const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera);const hit=ray.intersectObject(mesh)[0];if(!hit?.face||hit.faceIndex==null){setError('请在模型表面选择位置。');return;}setError('');
            if(!review?.placing){pickEngineering?.(hit.point.clone().add(center).toArray() as Vec3);return}
            const attr=geometry.getAttribute('position'),a=new THREE.Vector3().fromBufferAttribute(attr,hit.face.a),b=new THREE.Vector3().fromBufferAttribute(attr,hit.face.b),c=new THREE.Vector3().fromBufferAttribute(attr,hit.face.c),bary=new THREE.Vector3();THREE.Triangle.getBarycoord(hit.point,a,b,c,bary);review.onPick({kind:'model',face:hit.faceIndex,barycentric:bary.toArray() as Vec3,point:hit.point.clone().add(center).toArray() as Vec3,camera:camera.position.toArray() as Vec3,target:controls.target.toArray() as Vec3});};renderer.domElement.addEventListener('click',pick);
        const fit=()=>{const direction=camera.position.clone().sub(controls.target).normalize();controls.target.set(0,0,0);camera.position.copy(direction.multiplyScalar(radius/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*Math.max(1,1/camera.aspect)*1.08));controls.update();render()};
        view.current={camera,target:controls.target,render,zoom:zoomRef.current,fit};
        const cube=orbitViewCubeAdapter(camera,controls,render,[0,0,1]);cubeAdapter.current=cube.adapter;
        controls.addEventListener('change', render);
        let firstSize=true;
        const resize = new ResizeObserver(() => { if(!el.clientWidth||!el.clientHeight)return;camera.aspect = el.clientWidth / el.clientHeight; camera.position.setLength(radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(1, 1 / camera.aspect) * 1.08 / zoomRef.current); camera.updateProjectionMatrix(); renderer.setSize(el.clientWidth, el.clientHeight); render();if(firstSize){firstSize=false;focus();} });
        resize.observe(el);
        render();
        onReady?.();
        return () => { locate.current=undefined;cube.dispose();cubeAdapter.current=null;view.current=null;spatial.current=null;renderer.domElement.removeEventListener('click',pick);resize.disconnect(); controls.removeEventListener('change', render); controls.dispose(); geometry.dispose(); material.dispose(); if (plate) {
            plate.geometry.dispose();
            (plate.material as THREE.Material).dispose();
        } renderer.dispose(); renderer.domElement.remove(); };
    }, [model,onReady,pageScrollWheel]);
    return <>{error && <Alert theme="error" message={error}/>}<div ref={host} onDoubleClick={()=>{if(navigation)view.current?.fit()}} className={'business-model-viewer'+(navigation?' cv-navigable':'')+(review?' spatial-model-viewer':'')} aria-label={pageScrollWheel?'只读三维成果，可拖动旋转和平移，使用按钮缩放':'只读三维成果，可旋转平移和缩放'}>{navigation&&cubeAdapter.current&&<ViewCube surface="light" quaternion={cubeQuaternion} adapter={cubeAdapter.current} faces={zUpFaces}/>}
{engineering&&<AnnotationOverlay annotations={engineering.annotations} selectedId={engineering.selectedId}
  project={projection.current} onSelect={review?.placing||engineering.onPick?undefined:engineering.onSelect}/>}
{review&&pins.map(pin=><button key={pin.id} className={'review-marker'+(pin.selected?' is-selected':'')} style={{left:pin.x,top:pin.y}} aria-label={'定位建议 '+pin.label} onClick={()=>review.onSelect(pin.id)}>{pin.label}</button>)}</div></>;
}
