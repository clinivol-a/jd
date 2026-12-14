import {STLLoader} from 'three/addons/loaders/STLLoader.js'
import type {PreviewModel} from '../sales/business/ReadOnlyModel'
export type CadLocalModel={name:string;hash:string;model:PreviewModel}
export async function readCadLocalModel(file:Pick<File,'name'|'size'|'arrayBuffer'>):Promise<CadLocalModel>{
 if(!/\.stl$/i.test(file.name))throw Error('目前支持STL模型，请选择.stl文件。')
 if(!file.size||file.size>80*1024**2)throw Error('请选择80MB以内的非空STL文件。')
 const buffer=await file.arrayBuffer();let geometry
 try{geometry=new STLLoader().parse(buffer);const positions=geometry.getAttribute('position');if(!positions||positions.count<3||positions.count%3||positions.count>3600000)throw Error('模型为空或超过120万三角面，请简化后重试。');const values=Array.from(positions.array);if(!values.every(Number.isFinite))throw Error('模型含无效坐标。');geometry.computeBoundingBox();
 const box=geometry.boundingBox!;if(box.min.equals(box.max))throw Error('模型没有有效尺寸。');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');return {name:file.name,hash,model:{positions:values,indices:Array.from({length:positions.count},(_,i)=>i),kind:'local-stl',variant:0,resultKey:'local:'+hash}}
 }catch(error){throw new Error(error instanceof Error&&/模型/.test(error.message)?error.message:'STL解析失败，请检查文件是否完整。')}finally{geometry?.dispose()}
}
/** Separate engineering only; task-scoped UI preferences continue to use existing keys. */
export function cadLocalStorage(base:Storage,hash:string):Storage{
 const key=(k:string)=>/^clinivol-cad-(project|snapshots|view)-/.test(k)?`local-model-${hash}:${k}`:k
 return {get length(){return base.length},key:i=>base.key(i),getItem:k=>base.getItem(key(k)),setItem:(k,v)=>base.setItem(key(k),v),removeItem:k=>base.removeItem(key(k)),clear:()=>{throw Error('不得清空账号存储。')}}
}
