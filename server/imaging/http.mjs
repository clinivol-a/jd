import {createReadStream,statSync} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {fail,assertUploadScope} from './storage.mjs';
async function body(req){let raw='';for await(const bytes of req){raw+=bytes;if(Buffer.byteLength(raw)>20000)fail('请求内容过大。',413);}try{return JSON.parse(raw||'{}');}catch{fail('请求格式不正确。');}}
export async function imagingHttp(service,actor,action,req,res,url){
 const uploads=service.uploads,imaging=service.imaging;
 if(!imaging||!uploads&&!['imaging','imaging-plane','imaging-volume-preview'].includes(action))return false;
 let result;
 if(action==='uploads/init'&&req.method==='POST')result=await uploads.initialize(actor,await body(req));
 else if(/^uploads\/[A-Za-z0-9_-]+\/chunks\/\d+$/.test(action)&&req.method==='PUT'){const [,id,,index]=action.split('/');result=await uploads.chunk(actor,id,Number(index),req);}
 else if(/^uploads\/[A-Za-z0-9_-]+$/.test(action)&&req.method==='GET')result=uploads.status(actor,action.split('/')[1]);
 else if(/^uploads\/[A-Za-z0-9_-]+\/complete$/.test(action)&&req.method==='POST')result=await uploads.complete(actor,action.split('/')[1]);
 else if(action==='uploads/discard'&&req.method==='POST'){
  const data=await body(req);assertUploadScope(service,actor,data.orderId);
  service.transaction(()=>{const file=service.state.files?.find(f=>f.id===data.fileId&&f.orderId===data.orderId&&f.ownerId===actor.id);if(!file)fail('文件不存在。',404);file.superseded=true;file.linked=true;});imaging.schedule(data.orderId);imaging.audit('attachment-discarded',data.orderId,{actorId:actor.id,fileId:data.fileId});result={ok:true};
 }
 else if(action==='imaging-retry'&&req.method==='POST')result=imaging.retry(actor,await body(req));
 else if(action==='imaging'&&req.method==='GET')result=imaging.snapshot(actor,url.searchParams.get('orderId'),url.searchParams.get('taskId'));
 else if(action==='imaging-plane'&&req.method==='GET'){await imaging.streamPlane(actor,url.searchParams,res,req);return true;}
 else if(action==='imaging-volume-preview'&&req.method==='GET'){await imaging.streamVolumePreview(actor,url.searchParams,res);return true;}
 else if(['order-file','task-file'].includes(action)&&req.method==='GET'){
  service.reload();const file=service.state.files?.find(f=>f.id===url.searchParams.get(action==='order-file'?'id':'fileId')&&f.streamed);
  if(!file)return false;
  const orderId=url.searchParams.get('orderId')||file.orderId;if(orderId!==file.orderId)fail('无文件访问权限。',403);
  if(!service.state.orders.some(o=>o.id===orderId)){if(actor.id!==file.ownerId)fail('无文件访问权限。',403);service.sales(actor);}else imaging.scope(actor,orderId);
  const path=join(service.directory,'files',file.id+'.bin'),size=statSync(path).size;if(size!==file.size)fail('归档文件不完整。',409);
  let start=0,end=size-1;const range=req.headers.range;
  if(range){const match=/^bytes=(\d+)-(\d*)$/.exec(range);if(!match)fail('文件范围无效。',416);start=Number(match[1]);end=match[2]?Number(match[2]):end;if(start>end||end>=size)fail('文件范围超出大小。',416);res.statusCode=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);}
  const inline=url.searchParams.get('inline')==='1'&&['application/pdf','image/png','image/jpeg','text/plain'].includes(file.type);
  res.setHeader('Content-Type',file.type);res.setHeader('Content-Length',end-start+1);res.setHeader('Accept-Ranges','bytes');res.setHeader('Content-Disposition',`${inline?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
  imaging.audit('attachment-read',orderId,{actorId:actor.id,fileId:file.id});await pipeline(createReadStream(path,{start,end}),res);return true;
 }else return false;
 res.end(JSON.stringify(result));return true;
}
