import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,existsSync,readdirSync,appendFileSync,writeFileSync,readFileSync,openSync,closeSync,unlinkSync,createReadStream,statSync} from 'node:fs';
import {join} from 'node:path';
import {imagingReady} from './health.mjs';
import {imagingPython} from './python.mjs';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {visibleIndex} from './workingSeries.mjs'
import {indexedPlane} from './planes.mjs';
import {atomicJson,json,fail,assertUploadScope} from './storage.mjs';
import {fixtureBytes} from '../../src/sales/orderFixtures.mjs';
import {isImaging} from '../../src/sales/orderRules.mjs';
import {doctorOrder} from '../doctor/access.mjs';
const worker=fileURLToPath(new URL('./worker.py',import.meta.url));
export class ImagingService{
 constructor(service){this.service=service;this.directory=join(service.directory,'imaging');mkdirSync(this.directory,{recursive:true,mode:0o700});this.timers=new Map();this.queue=new Set();this.running=false;this.closed=false;this.planeJobs=0;this.python=imagingPython();
  for(const id of readdirSync(this.directory)){try{const current=json(join(this.directory,id,'current.json'));if(['queued','processing'].includes(current.status))this.schedule(current.orderId);}catch{}}
 }
 orderDirectory(orderId){return join(this.directory,createHash('sha256').update(orderId).digest('hex'));}
 sources(orderId){
  const order=this.service.state.orders.find(o=>o.id===orderId),materials=(order?.materials||[]).filter(isImaging);
  const files=materials.flatMap(f=>{const row=this.service.state.files?.find(row=>row.id===f.id&&row.orderId===orderId);if(row)return [{...row,path:join(this.service.directory,'files',row.id+'.bin')}];
   if(f.storage==='demo-fixture'){const dir=join(this.directory,'fixtures');mkdirSync(dir,{recursive:true,mode:0o700});const path=join(dir,createHash('sha256').update(f.id).digest('hex'));if(!existsSync(path))writeFileSync(path,fixtureBytes(/\.(dcm|dicom)$/i.test(f.name)?3:0),{mode:0o600});return [{...f,orderId,path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')}];}return [{...f,orderId,path:'',sha256:'unavailable'}];});
  // Unlinked uploads only belong to the sales draft, never to a submitted order.
  if(!order||['草稿','审核退回'].includes(order.status))
   for(const row of this.service.state.files||[])if(row.orderId===orderId&&row.category==='imaging'&&!row.linked&&!row.superseded&&!files.some(f=>f.id===row.id))files.push({...row,path:join(this.service.directory,'files',row.id+'.bin')});
  return files.sort((a,b)=>a.id.localeCompare(b.id));
 }
 fingerprint(orderId,files=this.sources(orderId)){return 'IA-'+createHash('sha256').update(JSON.stringify(['2.0.0',orderId,files.map(f=>[f.id,f.sha256])])).digest('hex').slice(0,40);}
 schedule(orderId){if(this.closed||this.timers.has(orderId)||this.queue.has(orderId))return;this.timers.set(orderId,setTimeout(()=>{this.timers.delete(orderId);if(!existsSync(this.service.directory))return;this.queue.add(orderId);void this.drain().catch(()=>{});},250));this.timers.get(orderId).unref?.();}
 async drain(){if(this.running||this.closed)return;this.running=true;try{while(this.queue.size&&!this.closed){const orderId=this.queue.values().next().value;this.queue.delete(orderId);await this.run(orderId);}}finally{this.running=false;}}
 audit(type,orderId,extra={}){appendFileSync(join(this.directory,'audit.ndjson'),JSON.stringify({id:randomUUID(),type,orderId,at:new Date(this.service.now()).toISOString(),...extra})+'\n',{mode:0o600});}
 view(orderId,{schedule=true}={}){
  const files=this.sources(orderId),id=this.fingerprint(orderId,files),directory=this.orderDirectory(orderId),manifest=join(directory,id,'manifest.json');
  if(existsSync(manifest))return json(manifest);
  if(schedule&&files.length)this.schedule(orderId);
  let current;try{current=json(join(directory,'current.json'));}catch{}
  return current?.id===id?current:{id,orderId,status:files.length?'queued':'missing',stage:files.length?'等待后台解析…':'尚无已归档医学影像。',attachments:files.map(({path,...f})=>f),series:[],usable:false};
 }
 retry(actor,{orderId,assetId}){
  const leader=actor.role==='leader';
  if(!leader)assertUploadScope(this.service,actor,orderId);
  const order=this.scope(actor,orderId);
  if(leader&&(!actor.permissions?.includes('orders:review')||order.status!=='待审核'||order.imagingSelection||order.imagingAssetId||order.projectId))
   fail('仅可重新解析本人负责且尚未受理的订单。',403);
  const files=this.sources(orderId),id=this.fingerprint(orderId,files);
  if(!files.length||id!==assetId||(!leader&&files.some(f=>f.ownerId!==actor.id)))fail('上传内容已变化或无权重新解析，请刷新订单。',409);
  const parent=this.orderDirectory(orderId),directory=join(parent,id),manifest=join(directory,'manifest.json');
  if(!existsSync(manifest)||json(manifest).status!=='failed')fail('仅解析失败的影像可重新解析。',409);
  // The worker also caches result.json. Never invalidate a successful index or the uploaded files.
  const result=join(directory,'result.json');
  if(existsSync(result))unlinkSync(result);
  const queued={id,orderId,status:'queued',stage:'等待重新解析…',series:[],usable:false};
  atomicJson(join(parent,'current.json'),queued);
  unlinkSync(manifest);
  this.schedule(orderId);
  this.audit('imaging-retry',orderId,{actorId:actor.id,assetId:id});
  return queued;
 }
 async run(orderId){
  this.service.reload();
  const files=this.sources(orderId);if(!files.length)return;const id=this.fingerprint(orderId,files),parent=this.orderDirectory(orderId),directory=join(parent,id);mkdirSync(directory,{recursive:true,mode:0o700});
  if(existsSync(join(directory,'manifest.json'))){atomicJson(join(parent,'current.json'),json(join(directory,'manifest.json')));return;}
  const state={id,orderId,status:'processing',stage:'正在校验并解析医学影像…',startedAt:new Date(this.service.now()).toISOString(),attachments:files.map(({path,...f})=>f),series:[],usable:false};atomicJson(join(parent,'current.json'),state);
  let result;
  try{
   if(!this.python)throw Error('影像服务尚未配置。');
   atomicJson(join(directory,'request.json'),{orderId,attachments:files});
   const child=spawn(this.python,[worker,'index',join(directory,'request.json')],{stdio:['ignore','ignore','ignore']});this.child=child;
   const timer=setTimeout(()=>child.kill('SIGKILL'),15*60*1000);timer.unref();
   try{await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',()=>resolve());});}finally{clearTimeout(timer);this.child=null;}
   result=existsSync(join(directory,'result.json'))?json(join(directory,'result.json')):{ok:false,error:'影像解析任务被中断或超时，请重新上传后重试。'};
  }catch(error){result={ok:false,error:error.message||'影像解析服务不可用。'};}
  if(!result.ok&&!existsSync(join(directory,'result.json'))){
   const ready=await imagingReady(this.python);
   result.error=ready?'影像解析进程异常结束，请检查可用内存和磁盘空间后重新解析。':'影像服务未就绪，请检查 Python 环境并安装影像依赖后重新解析。';
  }
  if(!existsSync(directory)||this.closed)return;
  const manifest={...state,...result,status:result.ok?'completed':'failed',stage:result.ok?'影像技术检查与序列索引已完成。':'影像解析失败。',completedAt:new Date(this.service.now()).toISOString()};delete manifest.ok;
  atomicJson(join(directory,'manifest.json'),manifest);
  this.service.reload();if(this.fingerprint(orderId)===id)atomicJson(join(parent,'current.json'),manifest);else this.schedule(orderId);
  this.audit(result.ok?'imaging-parsed':'imaging-failed',orderId,{assetId:id,seriesCount:manifest.series?.length||0});
 }
 syncOrder(order){const ids=new Set(order.materials.map(f=>f.id));for(const f of this.service.state.files||[])if(f.orderId===order.id&&f.purpose==='order'){if(ids.has(f.id)){f.linked=true;f.superseded=false;}else if(f.linked)f.superseded=true;}this.schedule(order.id);}
 summary(order){const view=this.view(order.id,{schedule:false});return {assetId:view.id,status:view.status,usable:view.usable,stage:view.stage,error:view.error,completedAt:view.completedAt};}
 attach(order){const summary=this.summary(order);return {...order,imaging:summary,materials:(order.materials||[]).map(f=>isImaging(f)?{...f,imaging:summary}:f)};}
 guard(order){
  const view=this.view(order.id);
  if(['queued','processing'].includes(view.status))fail('医学影像尚未解析完成，暂不能审核受理。',409);
  if(view.status!=='completed'||!view.usable)fail('暂无可用于三维重建的影像，请退回销售补充医学影像。',view.status==='failed'?409:422);
  return view;
 }
 confirmSelection(order,actor,{imagingAssetId,selectedSeriesIds}){
  const view=this.guard(order);
  if(order.imagingSelection)fail('订单已经确认过影像，请刷新后查看。',409);
  if(view.orderId!==order.id||imagingAssetId!==undefined&&imagingAssetId!==view.id)
   fail('医学影像已更新，请刷新后重新确认。',409);
  const available=new Map(view.series.filter(s=>s.usable).map(s=>[s.id,s]));
  // Old clients can approve a single default. An explicitly empty choice never defaults.
  const ids=selectedSeriesIds===undefined&&available.size===1?[...available.keys()]:selectedSeriesIds;
  if(!Array.isArray(ids)||!ids.length)fail('请至少选择一组用于三维重建的医学影像。',422);
  if(selectedSeriesIds!==undefined&&!imagingAssetId)fail('缺少医学影像版本，请刷新后重新选择。',409);
  if(ids.length!==new Set(ids).size||ids.some(id=>!available.has(id)))fail('所选影像不存在、重复或不可用于重建。',422);
  const sources=new Map(this.sources(order.id).map(f=>[f.id,f]));
  const intact=(path,size)=>{try{return statSync(path).size===size;}catch{return false;}};
  const series=ids.map(id=>{
   const s=available.get(id);
   if(!s.attachmentIds?.length||s.attachmentIds.some(a=>!sources.has(a)||!intact(sources.get(a).path,sources.get(a).size))||
      !intact(join(this.orderDirectory(order.id),view.id,s.file),s.x*s.y*s.z*4))
    fail('所选序列的原始文件或影像数据不完整，请核对后再受理。',409);
   return {id,attachmentIds:[...s.attachmentIds]};
  });
  if(view.patientKeys?.length>1||new Set(ids.map(id=>available.get(id).patientKey).filter(Boolean)).size>1)
   fail('包含不同患者的医学影像，不能混合用于重建。',422);
  return {orderId:order.id,assetId:view.id,seriesIds:[...ids],series,confirmedAt:new Date(this.service.now()).toISOString(),confirmedBy:actor.id};
 }
 scope(actor,orderId,{taskId}={}){
  this.service.reload();const order=this.service.state.orders.find(o=>o.id===orderId);if(!order){if(actor.role==='sales'&&this.service.state.files?.some(f=>f.orderId===orderId&&f.ownerId===actor.id)){this.service.sales(actor);return {id:orderId};}fail('订单不存在。',404);}
  if(actor.role==='designer'){this.service.actor(actor,'designer','projects:own');const task=this.service.state.tasks.find(t=>t.orderId===orderId&&t.assignee===actor.id&&(!taskId||t.id===taskId));if(!task)fail('无此订单影像访问权限。',403);const pinned=task.imagingAssetId||order.imagingAssetId;if(pinned&&pinned!==this.fingerprint(orderId))fail('任务源影像引用与受理版本不一致，请联系负责组长核对。',409);}
  else if(actor.role==='doctor'){doctorOrder(this.service,actor,orderId);if(order.imagingAssetId&&order.imagingAssetId!==this.fingerprint(orderId))fail('病例源影像引用与受理版本不一致，请联系负责组长核对。',409);}
  else this.service.order(actor,orderId);
  return order;
 }
 snapshot(actor,orderId,taskId){this.scope(actor,orderId,{taskId});const view=visibleIndex(this.service,actor,taskId,this.view(orderId));const safe={...view,series:(view.series||[]).map(({file,...s})=>s)};
  if(view.status==='processing'){try{safe.stage=json(join(this.orderDirectory(orderId),view.id,'progress.json')).stage;}catch{}}
  this.audit('imaging-metadata-read',orderId,{actorId:actor.id,assetId:view.id});return safe;
 }
 async acquirePlane(response){
  if(response?.destroyed)return null;
  if(this.planeJobs<4)this.planeJobs++;
  else{
   this.planeWaiters||=[];
   if(this.planeWaiters.length>=32)fail('影像读取繁忙，请稍后重试。',429);
   const granted=await new Promise((resolve,reject)=>{
    const cleanup=()=>{
     clearTimeout(entry.timer);
     response?.off('close',cancel);
     const pos=this.planeWaiters.indexOf(entry);
     if(pos!==-1)this.planeWaiters.splice(pos,1);
    };
    const cancel=()=>{cleanup();resolve(false);};
    const entry={
     resolve:()=>{cleanup();resolve(true);},
     reject:error=>{cleanup();reject(error);}
    };
    entry.timer=setTimeout(()=>entry.reject(Object.assign(Error('影像读取繁忙，请稍后重试。'),{status:429})),15000);
    response?.once('close',cancel);
    this.planeWaiters.push(entry);
   });
   if(!granted)return null;
  }
  let held=true;
  return()=>{
   if(!held)return;
   held=false;
   const next=this.planeWaiters?.shift();
   if(next)next.resolve();else this.planeJobs--;
  };
 }
 async streamPlane(actor,params,response,request){
  const orderId=params.get('orderId'),taskId=params.get('taskId');this.scope(actor,orderId,{taskId});const view=visibleIndex(this.service,actor,taskId,this.view(orderId)),series=view.series?.find(s=>s.id===params.get('seriesId'));
  if(view.id!==params.get('assetId')||!['completed','failed'].includes(view.status)||!series)fail('影像引用已更新或尚未就绪，请重新加载当前序列。',409);
  const axis=Number(params.get('axis')),index=Number(params.get('index'));if(!Number.isInteger(axis)||axis<0||axis>2||!Number.isInteger(index)||index<0||index>=[series.z,series.y,series.x][axis])fail('切片位置无效。');
  const release=await this.acquirePlane(response);
  if(!release)return;
  try{
   if(response.destroyed)return;
   if(this.closed)fail('影像读取服务正在重启，请重试。',503);
   const directory=join(this.orderDirectory(orderId),view.id);
   const width=axis===2?series.y:series.x,height=axis===0?series.y:series.z,expected=width*height*4;
   const source=indexedPlane(directory,series,axis,index,()=>response.destroyed||this.closed);
   let output=source;
   // A slow or abandoned browser must not monopolize a disk reader after
   // a normal MPR slice has been read. Avoid whole-plane buffers for large scans.
   if(expected<=4*1024*1024){
    const bytes=Buffer.allocUnsafe(expected);
    let offset=0;
    for await(const part of source){
     if(offset+part.length>expected)fail('影像切片尺寸不正确。',409);
     part.copy(bytes,offset);
     offset+=part.length;
    }
    release();
    if(response.destroyed)return;
    if(offset!==expected)fail('影像切片数据不完整。',409);
    output=[bytes];
   }
   response.setHeader('Content-Type','application/octet-stream');
   response.setHeader('Content-Length',expected);
   response.setHeader('X-Image-Width',width);
   response.setHeader('X-Image-Height',height);
   // Bound inactive connections, including streamed oversized planes.
   const idle=()=>response.destroy();
   response.setTimeout?.(30000,idle);
   try{await pipeline(Readable.from(output),response);}
   finally{response.off('timeout',idle);}
   this.audit('imaging-plane-read',orderId,{actorId:actor.id,assetId:view.id,seriesId:series.id});
  }finally{release();}
 }
 async streamVolumePreview(actor,params,response){
  const orderId=params.get('orderId');const taskId=params.get('taskId');this.scope(actor,orderId,{taskId});const view=visibleIndex(this.service,actor,taskId,this.view(orderId)),series=view.series?.find(s=>s.id===params.get('seriesId'));
  if(view.id!==params.get('assetId')||!series||!['completed','failed'].includes(view.status))fail('影像引用已更新或尚未就绪。',409);
  const path=join(this.orderDirectory(orderId),view.id,series.id+'.preview');response.setHeader('Content-Type','application/octet-stream');response.setHeader('Content-Length',statSync(path).size);this.audit('imaging-volume-preview-read',orderId,{actorId:actor.id,assetId:view.id,seriesId:series.id});
  const {pipeline}=await import('node:stream/promises');await pipeline(createReadStream(path),response);
 }
 close(){this.closed=true;for(const entry of this.reconstructionJobs?.values()||[])entry.child.kill();for(const timer of this.timers.values())clearTimeout(timer);for(const entry of this.planeWaiters?.splice(0)||[]){clearTimeout(entry.timer);entry.reject(Object.assign(Error('影像读取服务正在重启，请重试。'),{status:503}));}this.planeWaiters=[];this.child?.kill();}
}
