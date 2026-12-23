import type {Attachment} from '../sales/model';
import {unifiedRequest} from '../business/unifiedClient';
import {ORDER_FILE_LIMIT,FILE_TOO_LARGE} from './limits.mjs';
const waiters:(()=>void)[]=[];let active=0;
async function slot(){if(active>=2)await new Promise<void>(resolve=>waiters.push(resolve));else active++;return()=>{const next=waiters.shift();if(next)next();else active--;};}
export type UploadProgress={percent:number;phase:'queued'|'checking'|'uploading'|'merging'|'completed'};
type UploadSession={id:string;size:number;chunkSize:number;status:string;receivedChunks:number[];file?:Attachment};
function fileHash(file:Blob):Promise<string>{
 return new Promise((resolve,reject)=>{const worker=new Worker(new URL('./hashWorker.ts',import.meta.url),{type:'module'});
  const stop=()=>worker.terminate();worker.onerror=()=>{stop();reject(Error('文件校验失败，请重新选择。'));};
  worker.onmessage=(e:MessageEvent<{sha256?:string;error?:string}>)=>{if(e.data.sha256){stop();resolve(e.data.sha256);}else if(e.data.error){stop();reject(Error(e.data.error));}};worker.postMessage(file);
 });
}
async function chunkRequest(id:string,index:number,blob:Blob,progress:(loaded:number)=>void){
 const hash=crypto.subtle
   ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')
   : await fileHash(blob);
 return new Promise<void>((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('PUT',`/api/admin/business/uploads/${id}/chunks/${index}`);xhr.withCredentials=true;xhr.setRequestHeader('Content-Type','application/octet-stream');xhr.setRequestHeader('X-CliniVol-Request','1');xhr.setRequestHeader('X-Chunk-SHA256',hash);xhr.timeout=180000;xhr.upload.onprogress=e=>progress(e.loaded);xhr.onload=()=>{if(xhr.status>=200&&xhr.status<300)resolve();else{let message='分片上传失败，请重试。';try{message=JSON.parse(xhr.responseText).error||message;}catch{}reject(Error(message));}};xhr.onerror=()=>reject(Error('网络中断，重新上传后可继续已保存的进度。'));xhr.ontimeout=()=>reject(Error('上传超时，重新上传后可继续已保存的进度。'));xhr.send(blob);});
}
export async function uploadOrderFile(ownerId:string,orderId:string,file:File,category:'imaging'|'order-other',onProgress?:(progress:UploadProgress)=>void):Promise<Attachment>{
 if(!file.size)throw Error('文件为空，请重新选择。');if(file.size>ORDER_FILE_LIMIT)throw Error(FILE_TOO_LARGE);
 onProgress?.({percent:0,phase:'queued'});const release=await slot();
 try{
  onProgress?.({percent:0,phase:'checking'});const sha256=await fileHash(file);
  const session=await unifiedRequest<UploadSession>('uploads/init',{ownerId,orderId,name:file.name,size:file.size,sha256,category,relativePath:file.webkitRelativePath||''});
  if(session.status==='completed'&&session.file){onProgress?.({percent:100,phase:'completed'});return session.file;}
  const received=new Set(session.receivedChunks);let complete=Array.from(received).reduce((n,i)=>n+Math.min(session.chunkSize,file.size-i*session.chunkSize),0);
  onProgress?.({percent:Math.min(99,complete/file.size*100),phase:'uploading'});
  for(let index=0;index<Math.ceil(file.size/session.chunkSize);index++){
   if(received.has(index))continue;const blob=file.slice(index*session.chunkSize,Math.min(file.size,(index+1)*session.chunkSize));
   let failure:unknown;
   for(let attempt=0;attempt<3;attempt++){try{await chunkRequest(session.id,index,blob,loaded=>onProgress?.({percent:Math.min(99,(complete+loaded)/file.size*100),phase:'uploading'}));failure=null;break;}catch(error){failure=error;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));}}
   if(failure)throw failure;complete+=blob.size;
  }
  onProgress?.({percent:99,phase:'merging'});const receipt=await unifiedRequest<Attachment>('uploads/'+session.id+'/complete',{});
  onProgress?.({percent:100,phase:'completed'});return receipt;
 }finally{release();}
}
