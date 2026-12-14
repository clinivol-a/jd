import{unzlibSync}from'fflate';
import{Matrix4,Quaternion,Euler,Vector3,MathUtils}from'three';
const fail=message=>{throw Error(message)};
export function deliveryMesh(object){
 const s=object.mesh;if(!s||s.line||s.format!=='cv-mesh-1'||typeof s.data!=='string'||s.data.length>32*1024*1024||!Number.isInteger(s.positions)||!Number.isInteger(s.indices)||s.positions<9||s.positions>3600000||s.indices<12||s.indices>1200000||s.positions%3||s.indices%3)fail('对象未包含可交付的实体网格。');
 const b=Uint8Array.from(atob(s.data),c=>c.charCodeAt(0)),raw=unzlibSync(b,{out:new Uint8Array(8+(s.positions+s.indices)*4)}),view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
 if(view.getUint32(0,true)!==s.positions||view.getUint32(4,true)!==s.indices||raw.length!==8+(s.positions+s.indices)*4)fail('对象网格长度无效。');
 const positions=Array.from({length:s.positions},(_,i)=>view.getFloat32(8+i*4,true)),indices=Array.from({length:s.indices},(_,i)=>view.getUint32(8+s.positions*4+i*4,true));
 if(!positions.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)||!indices.every(i=>i<positions.length/3))fail('对象网格坐标或索引无效。');
 return {positions,indices};
}
export const deliveryKinds=new Set(['generated','plate','guide','extrusion','screws']);
/** Shared, feature-independent eligibility with diagnostics for the confirmation UI. */
export function deliveryCheck(object){
 const reject=reason=>({eligible:false,reason});
 if(!deliveryKinds.has(object.kind)||object.mesh?.line)return reject('不是可交付的设计实体');
 if(String(object.id||'').startsWith('preview-'))return reject('当前仍为未确认的预览对象');
 try{
  const m=deliveryMesh(object),vertices=m.positions.length/3,triangles=m.indices.length/3,origin=m.positions.slice(0,3);let signedVolume=0,degenerateFaces=0;
  for(let i=0;i<m.indices.length;i+=3){
   const [a,b,c]=m.indices.slice(i,i+3).map(n=>m.positions.slice(n*3,n*3+3)),u=b.map((v,d)=>v-a[d]),v=c.map((v,d)=>v-a[d]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   if(cross.every(n=>n===0))degenerateFaces++;
   const p=a.map((v,d)=>v-origin[d]),q=b.map((v,d)=>v-origin[d]),r=c.map((v,d)=>v-origin[d]);signedVolume+=p[0]*(q[1]*r[2]-q[2]*r[1])+p[1]*(q[2]*r[0]-q[0]*r[2])+p[2]*(q[0]*r[1]-q[1]*r[0]);
  }
  const topology=remap=>{const edges=new Map();let collapsedFaces=0;for(let i=0;i<m.indices.length;i+=3){const [a,b,c]=m.indices.slice(i,i+3).map(n=>remap[n]);if(a===b||b===c||a===c)collapsedFaces++;for(const[u,v]of[[a,b],[b,c],[c,a]]){if(u===v)continue;const key=u<v?u+':'+v:v+':'+u,e=edges.get(key)||[0,0];e[0]++;e[1]+=u<v?1:-1;edges.set(key,e)}}const list=[...edges.values()];return{openEdges:list.filter(e=>e[0]===1).length,nonManifoldEdges:list.filter(e=>e[0]>2).length,inconsistentEdges:list.filter(e=>e[0]===2&&e[1]!==0).length,collapsedFaces}};
  const indexed=topology(Array.from({length:vertices},(_,i)=>i)),isClosed=t=>!t.openEdges&&!t.nonManifoldEdges&&!t.inconsistentEdges&&!t.collapsedFaces;
  // First honor a valid indexed solid; only weld duplicated STL seams as fallback.
  let result=indexed,welded=false;
  if(!isClosed(indexed)){const ids=new Map(),remap=[];for(let i=0;i<m.positions.length;i+=3){const key=m.positions.slice(i,i+3).map(n=>Math.round(n*1e5)).join(',');if(!ids.has(key))ids.set(key,ids.size);remap.push(ids.get(key))}result=topology(remap);welded=true}
  const metrics={vertices,triangles,volume:Math.abs(signedVolume)/6,openEdges:result.openEdges,nonManifoldEdges:result.nonManifoldEdges,inconsistentEdges:result.inconsistentEdges,degenerateFaces:Math.max(degenerateFaces,result.collapsedFaces),welded};
  const reason=metrics.degenerateFaces?'网格存在退化面，暂不可提交':metrics.nonManifoldEdges?'网格存在非流形边，暂不可提交':metrics.openEdges?'网格存在开放边，暂不可提交':metrics.inconsistentEdges?'网格面方向不一致，暂不可提交':Math.abs(signedVolume)<=1e-8?'未生成有效实体体积，暂不可提交':'';
  if(reason)return {eligible:false,reason,metrics};
  const position=object.position||[0,0,0],rotation=object.rotation||[0,0,0],scale=object.scale||[1,1,1];
  if(![position,rotation,scale].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||scale.some(n=>Math.abs(n)<1e-8))return{eligible:false,reason:'模型空间变换无效，暂不可提交',metrics};
  return {eligible:true,reason:'',metrics};
 }catch{return reject('未生成有效实体网格')}
}
export function deliveryCandidate(object){return deliveryCheck(object).eligible;}
export function deliveryCenter(model){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<model.positions.length;i++) {const d=i%3;lo[d]=Math.min(lo[d],model.positions[i]);hi[d]=Math.max(hi[d],model.positions[i])}return lo.map((n,i)=>(n+hi[i])/2)}
export function deliveryWorldMesh(object,origin=[0,0,0]){
 const m=deliveryMesh(object),position=object.position||[0,0,0],rotation=object.rotation||[0,0,0],scale=object.scale||[1,1,1];
 if(![position,rotation,scale,origin].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||scale.some(n=>Math.abs(n)<1e-8))fail('模型空间变换无效。');
 const matrix=new Matrix4().compose(new Vector3(...position),new Quaternion().setFromEuler(new Euler(...rotation.map(MathUtils.degToRad))),new Vector3(...scale)),p=new Vector3(),center=new Vector3(...origin);
 for(let i=0;i<m.positions.length;i+=3){p.fromArray(m.positions,i).applyMatrix4(matrix);p.add(center).toArray(m.positions,i)}
 if(matrix.determinant()<0)for(let i=0;i<m.indices.length;i+=3)[m.indices[i+1],m.indices[i+2]]=[m.indices[i+2],m.indices[i+1]];
 return m;
}
export function deliveryStl(meshes){
 const count=meshes.reduce((n,m)=>n+m.indices.length/3,0);if(!count||count>400000)fail('交付成果须为非空模型，合计不超过40万面。');
 const bytes=new Uint8Array(84+count*50),view=new DataView(bytes.buffer);bytes.set(new TextEncoder().encode('CliniVol CAD / LPS mm'));view.setUint32(80,count,true);let at=84;
 const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3();
 for(const m of meshes)for(let i=0;i<m.indices.length;i+=3){a.fromArray(m.positions,m.indices[i]*3);b.fromArray(m.positions,m.indices[i+1]*3);c.fromArray(m.positions,m.indices[i+2]*3);normal.copy(b).sub(a).cross(c.clone().sub(a)).normalize();for(const [j,v]of[normal,a,b,c].entries())for(let d=0;d<3;d++)view.setFloat32(at+j*12+d*4,v.getComponent(d),true);at+=50}
 return bytes;
}
