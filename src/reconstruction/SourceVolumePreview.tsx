import ViewCube from '../professional/ViewCube';
import type {CubeQuaternion,ViewCubeAdapter} from '../professional/viewCubeGeometry';
import {configureSourceCamera,useSourceScene,type SourceCamera} from './sourceCamera';
import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {Button} from 'tdesign-react';
import type {SourceVolume} from './sourceImaging.mjs';
const vertex=`in vec3 position;uniform mat4 modelMatrix;uniform mat4 modelViewMatrix;uniform mat4 projectionMatrix;uniform vec3 cameraPosition;out vec3 origin;out vec3 direction;void main(){
  if(projectionMatrix[3][3]==1.0){
    direction=normalize(vec3(inverse(modelViewMatrix)*vec4(0.,0.,-1.,0.)));
    origin=position-4.0*direction;
  }else{
    origin=vec3(inverse(modelMatrix)*vec4(cameraPosition,1.0));
    direction=position-origin;
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const fragment=`precision highp float;precision highp sampler3D;uniform sampler3D sourceData;uniform float center;uniform float width;in vec3 origin;in vec3 direction;out vec4 color;void main(){vec3 ray=normalize(direction);vec3 lo=(-vec3(.5)-origin)/ray;vec3 hi=(vec3(.5)-origin)/ray;vec3 nearV=min(lo,hi),farV=max(lo,hi);float start=max(max(nearV.x,nearV.y),nearV.z);float end=min(min(farV.x,farV.y),farV.z);if(start>end)discard;start=max(start,0.0);float stepSize=(end-start)/128.0;vec4 accumulated=vec4(0.0);for(int i=0;i<128;i++){vec3 p=origin+ray*(start+(float(i)+.5)*stepSize)+vec3(.5);float value=texture(sourceData,p).r;float level=clamp((value-center+width*.5)/max(width,1.0),0.0,1.0);float alpha=level*level*.08;vec3 shade=vec3(.2+.55*level);accumulated.rgb+=(1.0-accumulated.a)*alpha*shade;accumulated.a+=(1.0-accumulated.a)*alpha;if(accumulated.a>.98)break;}if(accumulated.a<.005)discard;color=vec4(accumulated.rgb/max(accumulated.a,.001),accumulated.a);}`;
/** Displays a reduced source voxel volume. It does not create a mask, segmentation or STL. */
export function SourceVolumePreview({volume,center,width}:{volume:SourceVolume;center:number;width:number}){
 const surface=useSourceScene();
 const root=useRef<HTMLDivElement>(null),material=useRef<THREE.RawShaderMaterial|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[attempt,setAttempt]=useState(0);
 const [cubeQuaternion,setCubeQuaternion]=useState<CubeQuaternion>([0,0,0,1]),cubeAdapter=useRef<ViewCubeAdapter|null>(null);
 const windowRef=useRef({center,width});windowRef.current={center,width};
 const key=JSON.stringify(volume.remote),shapeKey=JSON.stringify(volume.previewShape);
 useEffect(()=>{
  if(!volume.remote||!volume.previewShape||!root.current)return;
  const abort=new AbortController();let dispose:()=>void=()=>{},active=true;setError('');setLoading(true);
  void (async()=>{
   const response=await fetch('/api/admin/business/imaging-volume-preview?'+new URLSearchParams(volume.remote),{credentials:'same-origin',signal:abort.signal});if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'源影像体显示加载失败。');}
   const buffer=await response.arrayBuffer(),[x,y,z]=volume.previewShape!;if(buffer.byteLength!==x*y*z*4)throw Error('源影像体数据不完整。');if(!active||!root.current)return;
   const texture=new THREE.Data3DTexture(new Float32Array(buffer),x,y,z);texture.format=THREE.RedFormat;texture.type=THREE.FloatType;texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.unpackAlignment=1;texture.needsUpdate=true;
   const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setClearColor(0xffffff,0);root.current.appendChild(renderer.domElement);
   const scene=new THREE.Scene(),initial=new THREE.PerspectiveCamera(35,1,.01,100);let camera:SourceCamera=initial;camera.position.set(1.6,1.1,1.7);
   const shader=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:vertex,fragmentShader:fragment,side:THREE.BackSide,transparent:true,uniforms:{sourceData:{value:texture},center:{value:windowRef.current.center},width:{value:windowRef.current.width}}});material.current=shader;
   const geometry=new THREE.BoxGeometry(1,1,1),mesh=new THREE.Mesh(geometry,shader),physical=[volume.x,volume.y,volume.z].map((n,i)=>n*volume.spacing[i]),longest=Math.max(...physical);mesh.scale.set(...physical.map(n=>n/longest) as [number,number,number]);scene.add(mesh);
   const controls=new OrbitControls<SourceCamera>(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.6;controls.maxDistance=6;
   const updateCube=()=>{const q=camera.quaternion.clone().invert().toArray() as CubeQuaternion;setCubeQuaternion(previous=>previous.every((n,i)=>Math.abs(n-q[i])<1e-5)?previous:q)};
   const controller=configureSourceCamera({
     initial,axis:'y',controls,adapter:cubeAdapter,surface,
     render:()=>{renderer.render(scene,camera);updateCube()},
     selectCamera:next=>{camera=next},
     locate:()=>{controls.reset();updateCube()},
   })
   controls.addEventListener('change',updateCube);updateCube();
   const resize=()=>{if(!root.current)return;const {width:w,height:h}=root.current.getBoundingClientRect();renderer.setSize(Math.max(1,w),Math.max(1,h));controller.resize(Math.max(1,w)/Math.max(1,h));};const observer=new ResizeObserver(resize);observer.observe(root.current);resize();
   renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});setLoading(false);
   dispose=()=>{controller.dispose();controls.removeEventListener('change',updateCube);observer.disconnect();renderer.setAnimationLoop(null);controls.dispose();geometry.dispose();shader.dispose();texture.dispose();renderer.dispose();renderer.domElement.remove();material.current=null;};
  })().catch(e=>{if(active){setError((e as Error).message||'当前设备无法显示源影像体数据。');setLoading(false);}});
  return()=>{active=false;abort.abort();dispose();};
 },[key,shapeKey,attempt]);
 useEffect(()=>{if(material.current){material.current.uniforms.center.value=center;material.current.uniforms.width.value=width;}},[center,width]);
 return <><div ref={root} className="source-volume-preview" aria-label="实际源影像体显示">{!loading&&!error&&surface.current?.navigation!==false&&cubeAdapter.current&&<ViewCube surface="light" quaternion={cubeQuaternion} adapter={cubeAdapter.current}/>}</div>{loading&&<div className="source-view-empty" role="status">正在加载源影像体预览…</div>}{error&&<div className="source-view-empty" role="alert"><p>{error}</p><Button variant="outline" onClick={()=>setAttempt(n=>n+1)}>重试</Button></div>}<span className="source-volume-caption">源影像体显示（预览），非分割成果</span></>;
}
