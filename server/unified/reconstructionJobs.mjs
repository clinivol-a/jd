import {workingIndex} from '../imaging/workingSeries.mjs'
import{reconstructionModels,sourceAttachments,verifyReconstructionSource}from'./reconstruction.mjs';
import{storedFile,archiveGeneratedFile,discardGeneratedFiles}from'./files.mjs';
import{assertTaskDesignAccess}from'./designAccess.mjs';import{taskExecutionReady}from'./orderAssignment.mjs';
import{createHash}from'node:crypto';import{mkdirSync,readFileSync,writeFileSync,renameSync,rmSync}from'node:fs';import{join}from'node:path';import{fileURLToPath}from'node:url';import{spawn}from'node:child_process';
const worker=fileURLToPath(new URL('../imaging/worker.py',import.meta.url));
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const atomic=(path,value)=>{writeFileSync(path+'.tmp',JSON.stringify(value),{mode:0o600});renameSync(path+'.tmp',path)};
export function scope(service,actor,taskId,edit=false){
 service.reload();service.actor(actor,'designer','projects:own');const t=service.state.tasks.find(t=>t.id===taskId&&t.assignee===actor.id&&t.stage===0);
 if(!t)fail('无此重建任务权限。',403);assertTaskDesignAccess(service,actor,t);
 if(edit&&!taskExecutionReady(service.state,t))fail('请先开始当前重建任务再生成成果。',409);
 if(!service.imaging)fail('重建计算服务尚未配置。',503);service.imaging.scope(actor,t.orderId,{taskId});return service.state.tasks.find(row=>row.id===t.id);
}
export const taskDir=(service,id)=>join(service.imaging.directory,'reconstruction',createHash('sha256').update(id).digest('hex'));
const read=path=>{try{return JSON.parse(readFileSync(path))}catch{return undefined}};
export function selectModel(state,task,row){
 // Some existing single-series workspaces only store the active file pointer.
 // Preserve that first series when a second one is generated for the first time.
 const bySeries=task.reconstructionModelIds??={};
 if(task.reconstructionModelId&&!Object.values(bySeries).includes(task.reconstructionModelId)){
  const previous=state.files.find(f=>f.id===task.reconstructionModelId&&f.taskId===task.id&&f.ownerId===task.assignee);
  if(previous?.reconstruction?.assetId===row.reconstruction.assetId)
   bySeries[previous.reconstruction.seriesId]=previous.id;
 }
 task.reconstructionModelId=row.id;
 bySeries[row.reconstruction.seriesId]=row.id;
}
function objectName(series,index,method){
 if(series.derived)return series.name+' · 重建';
 const names=[series.name,...index.attachments.filter(a=>series.attachmentIds?.includes(a.id)).map(a=>a.name)];
 if(names.some(name=>/synthetic|phantom|体模|合成/i.test(name))||method==='bone'&&series.modality!=='CT')return '基础重建模型';
 return method==='bone'?'骨组织':'组织外形';
}
import {workingModel} from './reconstruction.mjs';
export function reconstructionStatus(service,actor,taskId,seriesId){
 const t=scope(service,actor,taskId),index=workingIndex(service,t,service.imaging.view(t.orderId,{schedule:false}));
 if(seriesId&&!index.series?.some(s=>s.id===seriesId))fail('该序列未关联当前重建任务。',409);
 const waitingForSeries=!!seriesId&&[...service.imaging.reconstructionJobs?.values()||[]].some(({job})=>job.taskId===taskId&&job.seriesId!==seriesId);
 let job=read(join(taskDir(service,taskId),'current.json'));
 if(job?.assetId!==index.id||seriesId&&job?.seriesId!==seriesId)job=undefined;
 if(job?.status==='processing'&&!service.imaging.reconstructionJobs?.has(job.id))job={...job,status:'failed',error:'计算服务已重启，请重新生成。'};
 const models=[];
 for(const m of reconstructionModels(service.state,t)){
  try{verifyReconstructionSource(service,t,storedFile(service,m.fileId),index);models.push(m)}
  catch(e){if(!seriesId||seriesId===m.reconstruction?.seriesId)job={...job,status:'failed',error:e.message}}
 }
 const model=seriesId?models.find(m=>m.reconstruction?.seriesId===seriesId):models[0];
 // A confirmed mask edit can supersede the last automatic surface job.
 // Polling must identify the surface that is actually open, including on reload.
 if(model?.reconstruction?.operation&&(!job||job.status==='completed'||job.status==='failed'&&job.startedAt<model.reconstruction.generatedAt)){
  const r=model.reconstruction;
  job={id:r.jobId,taskId,assetId:r.assetId,seriesId:r.seriesId,method:r.method,status:'completed',fileId:model.fileId,fileHash:model.key,reconstruction:r,completedAt:r.generatedAt};
 }
 if(job?.status==='completed'&&!model)job=undefined;
 const masks=(t.bench?.masks||[]).flatMap(id=>{
  const row=service.state.files.find(f=>f.id===id&&f.taskId===t.id&&f.ownerId===actor.id&&f.reconstruction?.assetId===index.id);
  return row?[workingModel(service.state,row)]:[]
 });
 return {job,model,models,masks,revision:t.bench?.revision||0,canUndo:!!t.bench?.past?.length,canRedo:!!t.bench?.future?.length,...(waitingForSeries?{waitingForSeries}: {})};
}
export function generateReconstruction(service,actor,input){
 const t=scope(service,actor,input.taskId,true),index=workingIndex(service,t,service.imaging.view(t.orderId)),s=index.series?.find(s=>s.id===(input.seriesId??index.defaultSeriesId));
 if(index.status!=='completed'||!index.usable||!s?.usable||input.assetId&&input.assetId!==index.id)fail('源影像尚未就绪或引用已更新。',409);
 const method=input.method||'auto',threshold=input.threshold;
 if(!['auto','bone','outer'].includes(method)||threshold!==undefined&&(typeof threshold!=='number'||!Number.isFinite(threshold)||Math.abs(threshold)>1e7))fail('重建参数无效。',422);
 const excludeSlab=s.modality==='CT'&&method!=='outer'
 const id=createHash('sha256').update(JSON.stringify([excludeSlab?'surface-lps-v3':'surface-lps-v2',t.id,actor.id,index.id,s.id,method,threshold??null])).digest('hex'),parent=taskDir(service,t.id),directory=join(parent,id),pointer=join(parent,'current.json');mkdirSync(directory,{recursive:true,mode:0o700});
 service.imaging.reconstructionJobs??=new Map();
 if(service.imaging.reconstructionJobs.has(id))return {job:service.imaging.reconstructionJobs.get(id).job};
 if([...service.imaging.reconstructionJobs.values()].some(e=>e.job.taskId===t.id))fail('当前任务还有模型正在生成，请稍后再试。',429);
 const cached=read(join(directory,'job.json'));
 let cacheHit;
 if(cached?.status==='completed'&&service.state.files?.some(f=>f.id===cached.fileId&&f.sha256===cached.fileHash&&f.reconstruction?.jobId===id)){
  try{cacheHit=storedFile(service,cached.fileId)}catch(e){if(e.status!==404&&e.status!==409)throw e}
 }
 if(cacheHit){
  service.transaction(()=>{
   const current=scope(service,actor,t.id,true),saved=storedFile(service,cached.fileId);
   verifyReconstructionSource(service,current,saved);
   selectModel(service.state,current,saved.row);
  });
  atomic(pointer,cached);
  return reconstructionStatus(service,actor,t.id,s.id);
 }
 if(service.imaging.reconstructionJobs.size>=2)fail('重建计算繁忙，请稍后再试。',429);
 // A retry interrupted before writing its output must not consume a stale result.
 rmSync(join(directory,'result.json'),{force:true});
 const job={id,taskId:t.id,assetId:index.id,seriesId:s.id,method,threshold,status:'processing',startedAt:new Date(service.now()).toISOString()};atomic(pointer,job);atomic(join(directory,'job.json'),job);
 writeFileSync(join(directory,'request.json'),JSON.stringify({sourceDirectory:join(service.imaging.orderDirectory(t.orderId),index.id),seriesId:s.id,sourceSeries:s.derived?s:undefined,method,threshold,excludeSlab}),{mode:0o600});
 const child=spawn(service.imaging.python,[worker,'reconstruct',join(directory,'request.json')],{stdio:['ignore','ignore','ignore']});service.imaging.reconstructionJobs.set(id,{job,child});
 const timer=setTimeout(()=>child.kill('SIGKILL'),120000);timer.unref();let ended=false;
 const finish=(error)=>{if(ended)return;ended=true;clearTimeout(timer);const created=[];
  try{
   if(error)throw Error('重建计算服务无法启动，请检查解析依赖。');const result=read(join(directory,'result.json'));if(!result?.ok)throw Error(result?.error||'计算已中断或超时，请重新生成。');
   const bytes=readFileSync(join(directory,'surface.stl'));let saved;
   service.transaction(()=>{
    const current=scope(service,actor,t.id,true);if(service.imaging.view(t.orderId).id!==index.id)fail('源影像已有更新，计算结果未应用。',409);
    const label=objectName(s,index,result.method);
    const reconstruction={...result,jobId:id,objectName:label,assetId:index.id,seriesId:s.id,seriesName:s.name,...(s.derived?{derived:s.derived}:{}),frameOfReferenceId:s.frameOfReferenceId,sourceSpatialUnit:s.sourceSpatialUnit,
     attachmentScope:'series',sourceAttachments:sourceAttachments(index,s),generatedAt:new Date(service.now()).toISOString()};
    saved=archiveGeneratedFile(service,actor,current,bytes,label+(label==='基础重建模型'?'.stl':'重建.stl'),{reconstruction},created);
    verifyReconstructionSource(service,current,{row:saved,bytes});
    selectModel(service.state,current,saved);service.event(actor,service.state.orders.find(o=>o.id===current.orderId),'重建模型已生成','reconstruction-generated',{taskId:current.id,fileId:saved.id,fileHash:saved.sha256,assetId:index.id,seriesId:s.id});
   });
   Object.assign(job,{status:'completed',fileId:saved.id,fileHash:saved.sha256,size:saved.size,reconstruction:saved.reconstruction,completedAt:new Date(service.now()).toISOString()});
  }catch(e){discardGeneratedFiles(service,created);Object.assign(job,{status:'failed',error:e.message||'重建计算失败，请重试。'})}
  finally{atomic(join(directory,'job.json'),job);if(read(pointer)?.id===id)atomic(pointer,job);service.imaging.reconstructionJobs.delete(id)}
 };
 child.once('error',finish);child.once('exit',()=>finish());return {job};
}
