import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,statSync,readdirSync,openSync,closeSync,unlinkSync,createReadStream,createWriteStream,fsyncSync} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Transform,Readable} from 'node:stream';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ORDER_FILE_LIMIT,ORDER_UPLOAD_QUOTA,ORDER_FILE_COUNT,UPLOAD_CHUNK_BYTES,FILE_TOO_LARGE} from '../../src/imaging/limits.mjs';

export const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
export const atomicJson=(path,value)=>{const temp=path+'.'+randomUUID()+'.tmp';writeFileSync(temp,JSON.stringify(value),{mode:0o600});renameSync(temp,path);};
export const json=path=>JSON.parse(readFileSync(path,'utf8'));
const lockFile=path=>{
 try{const fd=openSync(path,'wx',0o600);writeFileSync(fd,String(process.pid));return fd;}
 catch(error){if(error.code!=='EEXIST')throw error;let pid;try{pid=Number(readFileSync(path,'utf8'));if(pid>0){process.kill(pid,0);fail('上传记录正在更新，请稍后重试。',409);}}catch(check){if(check.status)throw check;if(check.code!=='ESRCH')fail('上传记录正在更新，请稍后重试。',409);}try{unlinkSync(path);}catch{}const fd=openSync(path,'wx',0o600);writeFileSync(fd,String(process.pid));return fd;}
};
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(id);
const shaPattern=/^[a-f0-9]{64}$/;
export function assertUploadScope(service,actor,orderId){
 service.reload();service.sales(actor);
 if(!validId(orderId))fail('订单标识无效。');
 const order=service.state.orders.find(o=>o.id===orderId);
 if(order){service.order(actor,orderId);if(!['草稿','审核退回'].includes(order.status))fail('当前订单不可替换医学影像或附件，请按订单变更流程处理。',409);}
}
export class OrderUploadStore{
 constructor(service){this.service=service;this.directory=join(service.directory,'uploads');mkdirSync(this.directory,{recursive:true,mode:0o700});}
 path(id){if(!validId(id))fail('上传记录不存在。',404);return join(this.directory,id);}
 session(actor,id){let s;try{s=json(join(this.path(id),'session.json'));}catch{fail('上传记录不存在或已过期。',404);}if(s.ownerId!==actor.id)fail('无上传记录访问权限。',403);assertUploadScope(this.service,actor,s.orderId);return s;}
 save(s){atomicJson(join(this.path(s.id),'session.json'),s);}
 async initialize(actor,{ownerId,orderId,name,size,sha256,category,relativePath=''}){
  assertUploadScope(this.service,actor,orderId);
  if(ownerId&&ownerId!==actor.id)fail('登录账号已变化，请重新选择文件。',409);
  if(this.service.state.uploadOrderOwners?.[orderId]&&this.service.state.uploadOrderOwners[orderId]!==actor.id)fail('无该订单上传权限。',403);
  if(!Number.isSafeInteger(size)||size<=0)fail('文件为空或大小无效，请重新选择。');if(size>ORDER_FILE_LIMIT)fail(FILE_TOO_LARGE,413);
  if(typeof name!=='string'||!name.trim()||/[\x00-\x1f/\\]/.test(name)||name.length>180||!shaPattern.test(sha256||''))fail('文件名称或完整性校验值无效。');
  if(!['imaging','order-other'].includes(category))fail('文件分类无效。');
  if(relativePath&&(typeof relativePath!=='string'||relativePath.length>600||relativePath.startsWith('/')||relativePath.includes('\\')||relativePath.split('/').some(x=>x==='..'||x==='.')||/^[A-Za-z]:/.test(relativePath)))fail('文件夹路径无效。');
  const extension=name.toLowerCase().endsWith('.nii.gz')?'nii.gz':name.split('.').at(-1).toLowerCase();
  if(category==='imaging'?!['dcm','dicom','nii','nii.gz','zip'].includes(extension)&&name.includes('.'):!['pdf','png','jpg','jpeg','txt'].includes(extension))fail(category==='imaging'?'请选择 DICOM、NIfTI 或影像 ZIP 文件。':'请选择 PDF、图片或文本附件。',415);
  const sessions=readdirSync(this.directory).flatMap(id=>{try{return [json(join(this.path(id),'session.json'))];}catch{return [];}});
  const existing=sessions.find(s=>s.ownerId===actor.id&&s.orderId===orderId&&s.sha256===sha256&&s.size===size&&s.name===name&&s.relativePath===relativePath&&s.category===category&&!this.service.state.files?.find(f=>f.id===s.fileId)?.superseded);
  if(existing)return this.status(actor,existing.id);
  const own=sessions.filter(s=>s.ownerId===actor.id&&s.orderId===orderId&&s.status!=='expired');
  if(own.length>=ORDER_FILE_COUNT||own.reduce((n,s)=>n+s.size,0)+size>ORDER_UPLOAD_QUOTA)fail('该订单上传总量不得超过8 GB、文件不得超过12000个。',413);
  if(sessions.filter(s=>s.ownerId===actor.id&&s.status!=='expired').reduce((n,s)=>n+s.size,0)+size>20_000_000_000)fail('当前账号的未归档上传配额不足，请联系管理员。',413);
  this.service.transaction(()=>{const owners=this.service.state.uploadOrderOwners||={};if(owners[orderId]&&owners[orderId]!==actor.id)fail('无该订单上传权限。',403);owners[orderId]=actor.id;});
  const s={id:randomUUID(),orderId,ownerId:actor.id,name,size,sha256,category,relativePath,extension,chunkSize:UPLOAD_CHUNK_BYTES,status:'uploading',uploadStatus:'uploading',createdAt:new Date(this.service.now()).toISOString()};
  mkdirSync(this.path(s.id),{mode:0o700});this.save(s);return this.status(actor,s.id);
 }
 status(actor,id){const s=this.session(actor,id),dir=this.path(id),chunks=[];for(let i=0;i<Math.ceil(s.size/s.chunkSize);i++){const path=join(dir,i+'.part');if(existsSync(path)&&statSync(path).size===Math.min(s.chunkSize,s.size-i*s.chunkSize))chunks.push(i);}return {...s,receivedChunks:chunks,...(s.fileId?{file:this.receipt(this.service.state.files?.find(f=>f.id===s.fileId))}:{})};}
 async chunk(actor,id,index,request){
  const s=this.session(actor,id);if(s.status!=='uploading')fail('上传已完成，不能修改分片。',409);
  if(!Number.isInteger(index)||index<0||index>=Math.ceil(s.size/s.chunkSize))fail('分片编号无效。');
  const expected=Math.min(s.chunkSize,s.size-index*s.chunkSize),declared=Number(request.headers['content-length']),digest=request.headers['x-chunk-sha256'];
  if(declared!==expected||!shaPattern.test(digest||''))fail('分片大小或校验值无效。',422);
  const path=join(this.path(id),index+'.part'),lockPath=path+'.lock';let lock;
  lock=lockFile(lockPath);
  const temp=path+'.'+randomUUID()+'.partial';let count=0;const hash=createHash('sha256');
  try{
   await pipeline(request,new Transform({transform(chunk,_encoding,done){count+=chunk.length;if(count>expected)return done(Object.assign(new Error('分片超过声明大小。'),{status:413}));hash.update(chunk);done(null,chunk);}}),createWriteStream(temp,{flags:'wx',mode:0o600}));
   if(count!==expected||hash.digest('hex')!==digest)fail('分片校验失败，请重新上传该分片。',422);
   this.session(actor,id);renameSync(temp,path);s.uploadStatus='uploading';delete s.error;this.save(s);return {ok:true,index,receivedBytes:count};
  }catch(error){s.uploadStatus='failed';s.error=error.status?error.message:'上传已中断，可重新上传继续已保存的分片。';this.save(s);throw error;
  }finally{try{unlinkSync(temp);}catch{}closeSync(lock);unlinkSync(lockPath);}
 }
 receipt(row){if(!row)return undefined;return {id:row.id,name:row.name,type:row.type,size:row.size,sha256:row.sha256,storage:'shared-order',status:'success',uploadStatus:'completed',uploadedAt:row.uploadedAt,uploadedBy:row.ownerId,uploadedByName:row.uploadedByName,storageOwner:row.ownerId,orderId:row.orderId,category:row.category,relativePath:row.relativePath,imagingAssetId:row.imagingAssetId};}
 async complete(actor,id){
  const s=this.session(actor,id);if(s.status==='completed')return this.receipt(this.service.state.files.find(f=>f.id===s.fileId));
  const dir=this.path(id),lockPath=join(dir,'complete.lock'),lock=lockFile(lockPath);
  const fileId=s.fileId||randomUUID();s.fileId=fileId;const fileDir=join(this.service.directory,'files'),temp=join(fileDir,fileId+'.partial'),final=join(fileDir,fileId+'.bin');
  try{
   this.save(s);mkdirSync(fileDir,{recursive:true,mode:0o700});
   const hash=createHash('sha256');let size=0;
   async function* parts(){for(let i=0;i<Math.ceil(s.size/s.chunkSize);i++){
    const part=join(dir,i+'.part');if(!existsSync(part)||statSync(part).size!==Math.min(s.chunkSize,s.size-i*s.chunkSize))fail('文件尚未完整上传，请继续上传缺失分片。',409);
    for await(const bytes of createReadStream(part)){size+=bytes.length;hash.update(bytes);yield bytes;}
   }}
   await pipeline(Readable.from(parts()),createWriteStream(temp,{flags:'w',mode:0o600}));
   if(size!==s.size||hash.digest('hex')!==s.sha256)fail('文件完整性校验失败，请重新上传。',422);
   await checkContent(temp,s,this.service.imaging?.python);assertUploadScope(this.service,actor,s.orderId);
   // Windows FlushFileBuffers needs a writable handle. r+ preserves merged bytes.
   const fd=openSync(temp,'r+');
   try{fsyncSync(fd);}finally{closeSync(fd);}
   renameSync(temp,final);
   const type=({'nii.gz':'application/gzip',dcm:'application/dicom',dicom:'application/dicom',nii:'application/octet-stream',zip:'application/zip',pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',txt:'text/plain'})[s.extension]||'application/dicom';
   const row={id:fileId,orderId:s.orderId,ownerId:actor.id,uploadedByName:actor.name,taskId:null,purpose:'order',name:s.name,type,size:s.size,sha256:s.sha256,uploadedAt:new Date(this.service.now()).toISOString(),category:s.category,relativePath:s.relativePath,streamed:true,linked:false};
   this.service.transaction(()=>{const files=this.service.state.files||=[];const existing=files.find(f=>f.id===fileId);if(!existing)files.push(row);});
   s.status='completed';s.uploadStatus='completed';s.fileId=fileId;delete s.error;this.save(s);
   for(let i=0;i<Math.ceil(s.size/s.chunkSize);i++)try{unlinkSync(join(dir,i+'.part'));}catch{}
   this.service.imaging?.schedule(s.orderId);
   this.service.imaging?.audit('attachment-uploaded',s.orderId,{actorId:actor.id,fileId,size:s.size,sha256:s.sha256});
   return this.receipt(row);
  }catch(error){
   s.uploadStatus='failed';s.error=error.status?error.message:'文件合并被中断，可继续已保存的上传。';
   try{this.save(s);}catch{} // Preserve the original failure, including out-of-space.
   throw error;
  }finally{try{unlinkSync(temp);}catch{}closeSync(lock);unlinkSync(lockPath);}
 }
}
async function checkContent(path,s,python){
 const head=Buffer.alloc(352),fd=openSync(path,'r');try{const {readSync}=await import('node:fs');readSync(fd,head,0,head.length,0);}finally{closeSync(fd);}
 const ext=s.extension;
 if(s.category==='imaging'){
  if(ext==='zip'&&head.subarray(0,4).toString('hex')!=='504b0304')fail('ZIP 文件头无效，请重新选择。',415);
  if(ext==='nii.gz'&&head.subarray(0,2).toString('hex')!=='1f8b')fail('NIfTI 压缩文件头无效。',415);
  if(ext==='nii'&&head.readInt32LE(0)!==348&&head.readInt32BE(0)!==348)fail('NIfTI 文件头无效。',415);
  if(!['zip','nii','nii.gz'].includes(ext)&&head.subarray(128,132).toString()!=='DICM')fail('未识别到有效 DICOM 文件头。',415);
 }else{
  if(ext==='pdf'&&head.subarray(0,5).toString()!=='%PDF-')fail('PDF 文件内容无效。',415);
  if(ext==='png'&&head.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')fail('PNG 文件内容无效。',415);
  if(['jpg','jpeg'].includes(ext)&&head.subarray(0,3).toString('hex')!=='ffd8ff')fail('JPEG 文件内容无效。',415);
  if(['pdf','png','jpg','jpeg'].includes(ext)){
   if(!python||!existsSync(python))fail('文件内容校验服务尚未配置，请联系管理员。',503);
   const worker=fileURLToPath(new URL('./worker.py',import.meta.url));let output='';
   const child=spawn(python,[worker,'validate',path,ext],{stdio:['ignore','pipe','ignore']}),timer=setTimeout(()=>child.kill('SIGKILL'),60000);timer.unref();
   try{await new Promise((resolve,reject)=>{child.once('error',reject);child.stdout.on('data',bytes=>{output+=bytes;if(output.length>4096)child.kill();});child.once('exit',code=>{if(code)reject(Object.assign(Error('文件内容损坏、加密或校验失败，请重新选择。'),{status:415}));else resolve();});});const result=JSON.parse(output);if(!result.ok)fail(result.error||'文件内容校验失败。',415);}finally{clearTimeout(timer);child.kill();}
  }
  if(ext==='txt'){
   const decoder=new TextDecoder('utf-8',{fatal:true});try{for await(const bytes of createReadStream(path)){if(bytes.includes(0))fail('文本附件包含二进制内容。',415);decoder.decode(bytes,{stream:true});}decoder.decode();}catch(error){if(error.status)throw error;fail('文本附件不是有效 UTF-8 文本。',415);}
  }
 }
}
