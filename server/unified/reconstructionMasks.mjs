import {spawn} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {archiveGeneratedFile, discardGeneratedFiles, storedFile} from './files.mjs';
import {scope, selectModel, taskDir} from './reconstructionJobs.mjs';
import {reconstructionModels, verifyReconstructionSource} from './reconstruction.mjs';

import {workingIndex} from '../imaging/workingSeries.mjs'
const worker=fileURLToPath(new URL('../imaging/worker.py',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=(message,status=422)=>{throw Object.assign(Error(message),{status})};
const labels={ai:'灰度聚类',assist:'辅助分割',fill:'智能填充',maskFilter:'过滤蒙版'};

function context(service,actor,input){
 const task=scope(service,actor,input.taskId,true),index=workingIndex(service,task,service.imaging.view(task.orderId,{schedule:false}));
 const series=index.series?.find(s=>s.id===input.seriesId);
 if(index.status!=='completed'||!index.usable||!series?.usable||index.id!==input.assetId||Math.min(series.x,series.y,series.z)<2)
  fail('当前影像已更新或缺少可用的三维序列。',409);
 const previous=reconstructionModels(service.state,task).find(m=>m.reconstruction?.seriesId===series.id);
 if(previous?.fileId!==input.fileId||previous&&(previous.annotationRevision!==input.annotationRevision))
  fail('当前模型或标注已更新，请重新打开分割工具。',409);
 if(previous)verifyReconstructionSource(service,task,storedFile(service,previous.fileId),index);
 return {task,index,series,previous};
}

function operationFor(input,series){
 const valid=p=>Array.isArray(p)&&p.length===3&&p.every((v,i)=>Number.isSafeInteger(v)&&v>=0&&v<[series.x,series.y,series.z][i]);
 const {tool,target,foreground,background,point}=input;
 if(tool==='ai'&&['bright','dark'].includes(target))return {tool,target};
 if(tool==='assist'&&[foreground,background].every(points=>Array.isArray(points)&&points.length>0&&points.length<=64&&points.every(valid)))
  return {tool,foreground,background};
 if(tool==='fill'&&valid(point))return {tool,point};
 if(tool==='maskFilter'){
  const {filter,minVoxels}=input;
  if(filter==='median'||filter==='largest')return {tool,filter};
  if(filter!=='minimum')fail('请选择有效的蒙版过滤方式。');
  if(!Number.isSafeInteger(minVoxels)||minVoxels<2||minVoxels>192**3)fail('最小体素数应为 2 至 7,077,888 之间的整数。');
  return {tool,filter,minVoxels};
 }
 fail('请选择有效的分割区域或定位点。');
}

function run(imaging,job,directory,params){
 const request=join(directory,'request.json');
 writeFileSync(request,JSON.stringify(params),{mode:0o600});
 const child=spawn(imaging.python,[worker,'reconstruct',request],{stdio:'ignore'});
 imaging.reconstructionJobs.set(job.id,{job,child});
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>child.kill('SIGKILL'),120000);
  child.once('error',()=>reject(Object.assign(Error('无法启动本地分割服务，请检查影像计算环境。'),{status:503})));
  child.once('close',()=>{
   clearTimeout(timer);
   try{
    if(!statSync(join(directory,'result.json'),{throwIfNoEntry:false}))fail('分割计算超时或中断，请检查本地计算服务。',503);
    const result=JSON.parse(readFileSync(join(directory,'result.json')));
    if(!result.ok)fail(result.error||'分割计算失败。');
    resolve(result);
   }catch(error){reject(error)}
  });
 });
}

function checkedBytes(path,meta,series,step){
 if(!Number.isSafeInteger(step)||step<1||!meta||!Array.isArray(meta.shape)||meta.shape.length!==3||
   [series.x,series.y,series.z].some((n,i)=>Math.ceil(n/step)!==meta.shape[i]||meta.shape[i]>192))
  fail('蒙版尺寸与影像序列不匹配。',409);
 const length=meta.shape.reduce((a,b)=>a*b,1);
 if(meta.bytes!==Math.ceil(length/8)||!Number.isSafeInteger(meta.voxels)||meta.voxels<1||meta.voxels>=length||
   statSync(path,{throwIfNoEntry:false})?.size!==meta.bytes)fail('工作蒙版缺失或尺寸错误，请恢复保存的工程。',409);
 const bytes=readFileSync(path);
 if(sha(bytes)!==meta.sha256)fail('工作蒙版校验失败，请恢复保存的工程。',409);
 return bytes;
}

async function baseMask(imaging,job,parent,scratch,source,previous,series){
 const r=previous?.reconstruction;
 if(!r||!/^[a-f0-9]{64}$/.test(r.jobId))fail('请先选中有效蒙版。');
 let mask=r.mask,path=join(parent,r.jobId,'mask.bin');
 if(!mask){
  // Older threshold jobs do not have a sidecar. Replay exactly on the same
  // grid and require a matching archived surface before allowing any edits.
  if(r.algorithm!=='threshold-largest-component-marching-cubes-v1'||!['bone','outer'].includes(r.method)||
     !Number.isFinite(r.threshold)||!Number.isSafeInteger(r.samplingStep)||r.samplingStep<1)
   fail('此工作对象没有可复原的体素蒙版。');
  const replay=join(scratch,'replay');
  mkdirSync(replay,{mode:0o700});
  const result=await run(imaging,job,replay,{...source,method:r.method,threshold:r.threshold,samplingStep:r.samplingStep});
  if(sha(readFileSync(join(replay,'surface.stl')))!==previous.key)fail('恢复蒙版与原始表面不一致，已保留原模型。',409);
  mask=result.mask;
  path=join(replay,'mask.bin');
 }
 const bytes=checkedBytes(path,mask,series,r.samplingStep);
 return {basePath:path,baseMask:mask,samplingStep:r.samplingStep,bytes};
}

function restore(service,actor,input){
 return service.transaction(()=>{
  const {task,index,previous,series}=context(service,actor,input);
  const id=previous?.reconstruction?.previousFileId;
  if(!id)fail('没有可恢复的上一个工作对象。');
  const saved=storedFile(service,id),r=saved.row.reconstruction;
  verifyReconstructionSource(service,task,saved,index);
  if(r?.seriesId!==series.id)fail('上一个对象不属于当前序列。',409);
  selectModel(task,saved.row);
  service.event(actor,service.state.orders.find(o=>o.id===task.orderId),'已恢复分割前的模型','reconstruction-restored',{taskId:task.id,fileId:id});
  return {fileId:id};
 });
}

export async function reconstructionMask(service,actor,input){
 const {task,index,series,previous}=context(service,actor,input);
 const {imaging}=service;
 const jobs=imaging.reconstructionJobs??=new Map();
 if([...jobs.values()].some(e=>e.job.taskId===task.id)||jobs.size>=2)fail('有计算正在进行，请稍后再试。',429);
 if(input.mode==='restore')return restore(service,actor,input);
 if(!['read','preview','apply'].includes(input.mode))fail('无效的分割操作。');
 const operation=input.mode==='read'?undefined:operationFor(input,series);
 const job={id:sha(randomUUID()),taskId:task.id,seriesId:series.id,assetId:index.id,status:'processing'};
 const parent=taskDir(service,task.id),destination=join(parent,job.id);
 mkdirSync(parent,{recursive:true,mode:0o700});
 const scratch=mkdtempSync(join(parent,'.mask-')),created=[];
 const source={sourceDirectory:join(imaging.orderDirectory(task.orderId),index.id),seriesId:series.id,sourceSeries:series.derived?series:undefined};
 let archived=false;
 try{
  const params={...source,operation};
  if(input.mode==='read'||operation.tool==='fill'||operation.tool==='maskFilter'){
   const {bytes,...base}=await baseMask(imaging,job,parent,scratch,source,previous,series);
   if(input.mode==='read'){
    context(service,actor,input);
    return {mask:base.baseMask,step:base.samplingStep,data:bytes.toString('base64')};
   }
   Object.assign(params,base);
  }
  const result=await run(imaging,job,scratch,params);
  if(result.unchanged&&operation.tool==='maskFilter'){
   context(service,actor,input);
   if(input.mode==='preview')return {unchanged:true};
   fail('蒙版未发生变化，已保留当前模型。',409);
  }
  const maskPath=join(scratch,'mask.bin'),bytes=checkedBytes(maskPath,result.mask,series,result.samplingStep);
  const surface=readFileSync(join(scratch,'surface.stl'));
  const previewId=sha(JSON.stringify([task.id,index.id,series.id,actor.id,previous?.fileId,operation,result.mask.sha256,sha(surface)]));
  if(input.mode==='preview'){
   context(service,actor,input);
   return {mask:result.mask,step:result.samplingStep,data:bytes.toString('base64'),previewId,triangles:result.triangles,
    algorithm:result.algorithm,samples:result.samples,iterations:result.iterations,added:result.added,removed:result.removed,slice:result.slice};
  }
  if(previewId!==input.previewId)fail('分割结果与预览不一致，请重新预览。',409);
  // Commit only after rechecking assignment, status, source and annotations.
  // Existing masks, surfaces, annotations and submitted artifacts stay intact.
  return service.transaction(()=>{
   const {task:current}=context(service,actor,input);
   const label=(series.derived?series.name+' · ':'')+labels[operation.tool];
   const reconstruction={...result,operation,previousFileId:previous?.fileId,jobId:job.id,objectName:label,assetId:index.id,seriesId:series.id,
    seriesName:series.name,...(series.derived?{derived:series.derived}:{}),frameOfReferenceId:series.frameOfReferenceId,sourceSpatialUnit:series.sourceSpatialUnit,
    sourceAttachments:index.attachments.map(f=>({id:f.id,sha256:f.sha256})),generatedAt:new Date(service.now()).toISOString()};
   const row=archiveGeneratedFile(service,actor,current,surface,label+'.stl',{reconstruction},created);
   verifyReconstructionSource(service,current,{row,bytes:surface});
   mkdirSync(destination,{mode:0o700});
   archived=true;
   renameSync(maskPath,join(destination,'mask.bin'));
   selectModel(current,row);
   service.event(actor,service.state.orders.find(o=>o.id===task.orderId),'分割蒙版已应用','reconstruction-generated',
    {taskId:task.id,fileId:row.id,fileHash:row.sha256,assetId:index.id,seriesId:series.id});
   return {fileId:row.id,mask:result.mask,triangles:result.triangles};
  });
 }catch(error){
  if(archived)rmSync(destination,{recursive:true,force:true});
  discardGeneratedFiles(service,created);
  throw error;
 }finally{
  jobs.delete(job.id);
  rmSync(scratch,{recursive:true,force:true});
 }
}
