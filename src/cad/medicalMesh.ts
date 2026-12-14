import {zlibSync,unzlibSync} from 'fflate'
export type MeshBuffer={positions:number[];indices:number[];line?:boolean}
export type StoredMesh={format:'cv-mesh-1';data:string;positions:number;indices:number;line?:boolean}
export type MeshHole={id:string;point:[number,number,number];axis:[number,number,number];diameter:number;depth:number}
export type GeometryStep={tool:string;values:Record<string,string|number>;anchors?:Record<string,{normal:[number,number,number];thickness:number;offset?:number;outer:boolean}>}
export type MedicalGeometry={base?:StoredMesh;steps?:GeometryStep[];patch?:StoredMesh;thickness?:number;offset?:number;rim?:number[];holes?:MeshHole[];holeBase?:StoredMesh}
const cache=new WeakMap<StoredMesh,MeshBuffer>()
export function validMesh(m:MeshBuffer){return m.positions.length>=3&&m.positions.length%3===0&&m.positions.every(Number.isFinite)&&m.indices.length>0&&(m.line||m.indices.length%3===0)&&m.indices.every(i=>Number.isInteger(i)&&i>=0&&i<m.positions.length/3)}
export function packMesh(mesh:MeshBuffer):StoredMesh{
 if(!validMesh(mesh))throw Error('生成的网格数据无效，原模型未修改。')
 if(mesh.indices.length>3_600_000)throw Error('生成网格超过120万面，请缩小处理范围。')
 const bytes=new Uint8Array(8+mesh.positions.length*4+mesh.indices.length*4),view=new DataView(bytes.buffer)
 view.setUint32(0,mesh.positions.length,true);view.setUint32(4,mesh.indices.length,true)
 mesh.positions.forEach((n,i)=>view.setFloat32(8+i*4,n,true));mesh.indices.forEach((n,i)=>view.setUint32(8+mesh.positions.length*4+i*4,n,true))
 const zipped=zlibSync(bytes,{level:6});let binary='';for(let i=0;i<zipped.length;i+=8192)binary+=String.fromCharCode(...zipped.subarray(i,i+8192))
 return {format:'cv-mesh-1',data:btoa(binary),positions:mesh.positions.length,indices:mesh.indices.length,...(mesh.line?{line:true}:{})}
}
export function unpackMesh(stored:StoredMesh):MeshBuffer{
 const previous=cache.get(stored);if(previous)return previous
 if(stored.format!=='cv-mesh-1'||typeof stored.data!=='string'||stored.data.length>32*1024*1024||!Number.isInteger(stored.positions)||!Number.isInteger(stored.indices)||stored.positions<3||stored.indices<1||stored.positions>3_600_000||stored.indices>3_600_000)throw Error('工程网格格式无效。')
 const binary=atob(stored.data),zipped=Uint8Array.from(binary,c=>c.charCodeAt(0))
 const bytes=unzlibSync(zipped,{out:new Uint8Array(8+(stored.positions+stored.indices)*4)}),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 const p=view.getUint32(0,true),n=view.getUint32(4,true),size=8+(p+n)*4
 if(p!==stored.positions||n!==stored.indices||size!==bytes.byteLength||p%3)throw Error('工程网格长度无效。')
 const mesh:MeshBuffer={positions:Array.from({length:p},(_,i)=>view.getFloat32(8+i*4,true)),indices:Array.from({length:n},(_,i)=>view.getUint32(8+p*4+i*4,true)),line:stored.line}
 if(!validMesh(mesh))throw Error('工程网格索引无效。')
 cache.set(stored,mesh);return mesh
}
