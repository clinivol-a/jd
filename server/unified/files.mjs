import {taskExecutionReady} from './orderAssignment.mjs'
import {assertTaskDesignAccess} from './designAccess.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {fixtureBytes} from '../../src/sales/orderFixtures.mjs';
import {doctorOrder} from '../doctor/access.mjs';

const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const limit=20*1024*1024;
const types={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',mp4:'video/mp4',dcm:'application/dicom',dicom:'application/dicom',nii:'application/octet-stream',gz:'application/gzip',zip:'application/zip',txt:'text/plain',stl:'model/stl'};
export function uploadBusinessFile(service,actor,{orderId,taskId,file}={}){
 service.reload();
 const result=!!taskId,task=result&&service.state.tasks.find(t=>t.id===taskId&&t.assignee===actor.id);
 if(result){service.actor(actor,'designer','projects:own');if(!task)fail('无此任务权限。',403);assertTaskDesignAccess(service,actor,task);if(!taskExecutionReady(service.state,task))fail('当前任务不能上传成果。',409);orderId=task.orderId;}
 else {service.sales(actor);if(typeof orderId!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(orderId))fail('订单标识无效。');const o=service.state.orders.find(o=>o.id===orderId);if(o){service.order(actor,orderId);if(!['草稿','审核退回'].includes(o.status))fail('当前订单不能修改资料。',409);}}
 const extension=String(file?.name||'').split('.').at(-1).toLowerCase(),type=types[extension];
 if(!type||result&&!['stl','pdf','png','jpg','jpeg','txt','zip'].includes(extension)||!result&&extension==='stl')fail('不支持此文件格式。',415);
 if(typeof file?.content!=='string'||file.content.length>Math.ceil(limit/3)*4||!file.content.length||file.content.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(file.content))fail('请选择20MB以内的非空文件。',413);
 const bytes=Buffer.from(file.content,'base64');if(!bytes.length||bytes.length>limit)fail('请选择20MB以内的非空文件。',413);
 if(extension==='stl')stlModel(bytes);
 if(extension==='pdf'&&bytes.subarray(0,5).toString()!=='%PDF-')fail('PDF文件内容无效。',415);
 if(extension==='png'&&bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')fail('PNG文件内容无效。',415);
 const checksum=createHash('sha256').update(bytes).digest('hex');
 let created;
 try{return service.transaction(()=>{
  const existing=(service.state.files||[]).find(f=>f.ownerId===actor.id&&f.orderId===orderId&&f.taskId===(taskId||null)&&f.sha256===checksum&&f.name===file.name);
  if(existing)return publicFile(existing);
  const row={id:randomUUID(),name:String(file.name).replace(/[\r\n\0]/g,'').slice(0,180),type,size:bytes.length,sha256:checksum,ownerId:actor.id,orderId,taskId:taskId||null,purpose:result?'result':'order',uploadedAt:new Date(service.now()).toISOString()};
  if(service.directory){const dir=join(service.directory,'files');mkdirSync(dir,{recursive:true,mode:0o700});created=join(dir,row.id+'.bin');writeFileSync(created,bytes,{mode:0o600,flag:'wx'});}else{service.fileBytes??=new Map();service.fileBytes.set(row.id,bytes);}
  (service.state.files||=[]).push(row);return publicFile(row);
 });}catch(e){if(created)unlinkSync(created);throw e;}
}
export const publicFile=f=>({id:f.id,name:f.name,type:f.type,size:f.size,storage:'shared-order',status:'success',uploadedBy:f.ownerId,uploadedByName:f.uploadedByName,storageOwner:f.ownerId,uploadedAt:f.uploadedAt,orderId:f.orderId});
/** Caller owns the transaction and removes new bytes on rollback. */
export function archiveGeneratedFile(service,actor,task,bytes,name,metadata={},created=[]){
 if(!bytes?.length||bytes.length>limit)fail('生成的STL为空或超过20MB，请减少模型复杂度。',413);
 stlModel(bytes);const sha256=createHash('sha256').update(bytes).digest('hex'),old=service.state.files?.find(f=>f.ownerId===actor.id&&f.taskId===task.id&&f.orderId===task.orderId&&f.sha256===sha256&&f.name===name&&f.reconstruction?.jobId===metadata.reconstruction?.jobId&&f.reconstructionCombined===metadata.reconstructionCombined);
 if(old){
  try{storedFile(service,old.id);return old}
  catch(e){
   // A damaged cached surface is never overwritten. Archive the recomputed
   // bytes separately, leaving all historical references unchanged.
   if(!metadata.reconstruction||![404,409].includes(e.status))throw e;
  }
 }
 const row={...metadata,id:randomUUID(),name:String(name).replace(/[\r\n\0]/g,'').slice(0,180),type:'model/stl',size:bytes.length,sha256,ownerId:actor.id,orderId:task.orderId,taskId:task.id,purpose:'result',uploadedAt:new Date(service.now()).toISOString()};
 return writeGeneratedFile(service,row,bytes,created);
}

export function archiveAnalysisFile(service,actor,task,kind,bytes,created){
 const name={mesh:'有限元网格.json',data:'静力分析结果.json',report:'静力分析报告.pdf'}[kind];
 if(!name||!bytes.length||bytes.length>limit)fail('分析文件为空或超过20MB，请调整网格尺寸。',413);
 const row={id:randomUUID(),name,type:kind==='report'?'application/pdf':'application/json',size:bytes.length,
   sha256:createHash('sha256').update(bytes).digest('hex'),ownerId:actor.id,orderId:task.orderId,taskId:task.id,
   purpose:'analysis',kind,uploadedAt:new Date(service.now()).toISOString()};
 writeGeneratedFile(service,row,bytes,created);
 return {fileId:row.id,fileHash:row.sha256};
}
export function archivePrintFile(service,actor,task,kind,bytes,created){
 const [name,type]={report:['打印准备报告.pdf','application/pdf'],layers:['分层路径.json','application/json'],gcode:['打印试验文件.gcode','text/plain']}[kind];
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>128*1024*1024)fail('打印文件为空或超过128MB，请调整切片参数。',413);
 const row={id:randomUUID(),name,type,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),
  ownerId:actor.id,orderId:task.orderId,taskId:task.id,purpose:'print',kind,uploadedAt:new Date(service.now()).toISOString()};
 writeGeneratedFile(service,row,bytes,created);
 return {fileId:row.id,fileHash:row.sha256};
}
function writeGeneratedFile(service,row,bytes,created){
 if(service.directory){mkdirSync(join(service.directory,'files'),{recursive:true,mode:0o700});writeFileSync(join(service.directory,'files',row.id+'.bin'),bytes,{mode:0o600,flag:'wx'})}else{service.fileBytes??=new Map();service.fileBytes.set(row.id,bytes)}
 created.push(row.id);(service.state.files||=[]).push(row);return row;
}
export function discardGeneratedFiles(service,created){for(const id of created){try{if(service.directory)unlinkSync(join(service.directory,'files',id+'.bin'));else service.fileBytes?.delete(id)}catch{}}}
export function storedFile(service,id){const row=service.state.files?.find(f=>f.id===id);if(!row)fail('文件尚未归档或不存在。',404);let bytes;try{bytes=service.directory?readFileSync(join(service.directory,'files',row.id+'.bin')):service.fileBytes?.get(row.id);}catch{fail('归档文件暂不可用。',404)}if(!bytes||createHash('sha256').update(bytes).digest('hex')!==row.sha256)fail('文件校验失败，请重新上传。',409);return {file:publicFile(row),bytes,type:row.type,row};}
export function validateOrderFiles(service,actor,order,{submit=false,fixtureSeed=false,previous}={}){
 const files=[...(order.materials||[]),...(order.clinicalContent?.blocks||[]).flatMap(b=>b.file?[b.file]:[])];
 for(const f of files){
  if(f.storage==='shared-order'){const saved=service.state.files?.find(r=>r.id===f.id&&r.orderId===order.id&&r.ownerId===actor.id&&r.purpose==='order');if(!saved||saved.size!==f.size||saved.name!==f.name||saved.type!==f.type||saved.streamed&&saved.category!==f.category||saved.superseded)fail('订单资料关联不正确，请重新上传。',422);Object.assign(f,publicFile(saved),{sha256:saved.sha256,...(saved.streamed?{category:saved.category,relativePath:saved.relativePath,uploadStatus:'completed'}:{})});}
  else if(service.directory&&f.storage==='demo-fixture'&&!fixtureSeed&&!previous?.materials?.some(old=>old.id===f.id&&old.storage==='demo-fixture'&&old.name===f.name&&old.size===f.size))fail('请上传真实订单资料，不能提交演示附件引用。',422);
  else if(submit&&f.storage==='browser')fail('请先将订单资料归档后再提交。',422);
  else if(submit&&!['demo-fixture','shared-order'].includes(f.storage))fail('订单资料尚未归档，请重新上传。',422);
 }
}
export function orderFile(service,actor,id){
 service.reload();const saved=service.state.files?.find(f=>f.id===id&&f.purpose==='order');if(!saved)fail('文件不存在。',404);
 const o=service.state.orders.find(o=>o.id===saved.orderId);
 if(actor.role==='designer'){service.actor(actor,'designer','projects:own');if(!service.state.tasks.some(t=>t.orderId===o?.id&&t.assignee===actor.id))fail('无订单资料查看权限。',403);}
 else if(actor.role==='doctor'){doctorOrder(service,actor,o?.id);}
 else if(actor.permissions?.includes('professional:review')){reviewerFileScope(service,actor,o?.id);}
 else if(o)service.order(actor,o.id);
 else if(actor.role!=='sales'||actor.id!==saved.ownerId)fail('无文件查看权限。',403);
 return storedFile(service,id);
}
export function reviewerFileScope(service,actor,orderId){if(actor.status!=='approved'||!actor.permissions?.includes('professional:review')||!service.state.artifacts.some(a=>a.orderId===orderId&&a.reviewerId===actor.id))fail('无审核资料查看权限。',403);}
export function sourceAttachment(service,actor,orderId,fileId){
 service.reload();const order=service.state.orders.find(o=>o.id===orderId),file=order?.materials?.find(f=>f.id===fileId);if(!file)fail('订单资料不存在。',404);
 if(actor.role==='designer'){service.actor(actor,'designer','projects:own');if(!service.state.tasks.some(t=>t.orderId===orderId&&t.assignee===actor.id))fail('无订单资料查看权限。',403);}else if(actor.role==='doctor')doctorOrder(service,actor,orderId);else if(actor.permissions?.includes('professional:review'))reviewerFileScope(service,actor,orderId);else service.order(actor,orderId);
 if(file.storage==='shared-order')return orderFile(service,actor,file.id);
 if(file.storage==='demo-fixture'){const kind=/\.(dcm|dicom)$/i.test(file.name)?3:file.type==='application/pdf'?1:file.type?.startsWith('image/')?2:0;return {file,bytes:fixtureBytes(kind),type:file.type};}
 fail('原文件内容尚未归档，无法读取。',404);
}
export function stlModel(bytes,maxFaces=400000){
 const positions=[],indices=[];
 const append=(x,y,z)=>{if(![x,y,z].every(Number.isFinite)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>1e9)fail('STL坐标无效。',422);indices.push(indices.length);positions.push(x,y,z);};
 if(bytes.length>=84&&84+bytes.readUInt32LE(80)*50===bytes.length){const count=bytes.readUInt32LE(80);if(count>maxFaces)fail('模型面数超过预览上限。',413);for(let i=0;i<count;i++)for(let v=0;v<3;v++){const at=84+i*50+12+v*12;append(bytes.readFloatLE(at),bytes.readFloatLE(at+4),bytes.readFloatLE(at+8));}}
 else{const text=bytes.toString('utf8');if(!/^\s*solid\b/.test(text))fail('STL文件内容无效。',422);const pattern=/\bvertex\s+([-+\deE.]+)\s+([-+\deE.]+)\s+([-+\deE.]+)/g;for(const match of text.matchAll(pattern)){if(indices.length>=maxFaces*3)fail('模型面数超过预览上限。',413);append(Number(match[1]),Number(match[2]),Number(match[3]));}}
 if(!indices.length||indices.length%3)fail('STL文件未包含有效三角面。',422);
 return {positions,indices,kind:'stl',variant:0,resultKey:createHash('sha256').update(bytes).digest('hex')};
}
