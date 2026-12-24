import {spawn} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {archiveGeneratedFile, discardGeneratedFiles, storedFile} from './files.mjs';
import {scope, selectModel, taskDir} from './reconstructionJobs.mjs';
import {reconstructionModels, sourceAttachments, verifyReconstructionSource} from './reconstruction.mjs';

import {segmentationModels} from '../imaging/segmentationModels.mjs'
import {organModels,organPython,organWeights} from '../imaging/organModels.mjs'
import {workingIndex} from '../imaging/workingSeries.mjs'
const worker=fileURLToPath(new URL('../imaging/worker.py',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=(message,status=422)=>{throw Object.assign(Error(message),{status})};
import {maskSelection} from './maskSelection.mjs'
const maskEdits=['eraseSphere','sliceBrush','isolate','split','maskBoolean']
const labels={dynamicGrow:'动态区域生长',eraseSphere:'3D 蒙版擦除',sliceBrush:'多断层编辑',isolate:'分离蒙版',split:'拆分蒙版',maskBoolean:'布尔操作',ai:'灰度聚类',assist:'辅助分割',fill:'智能填充',maskFilter:'过滤蒙版'};

function context(service,actor,input){
 const task=scope(service,actor,input.taskId,true),index=workingIndex(service,task,service.imaging.view(task.orderId,{schedule:false}));
 const series=index.series?.find(s=>s.id===input.seriesId);
 if(index.status!=='completed'||!index.usable||!series?.usable||index.id!==input.assetId||Math.min(series.x,series.y,series.z)<2)
  fail('当前影像已更新或缺少可用的三维序列。',409);
 if(input.library){
  if(input.mode!=='fetch'&&input.mode!=='compute-progress'&&input.revision!==(task.bench?.revision||0))fail('工作区已更新，请重新加载。',409)
  let previous
  if(input.fileId){
   const valid=task.bench?.masks?.includes(input.fileId)||reconstructionModels(service.state,task).some(m=>m.fileId===input.fileId)
   if(!valid)fail('当前对象已更新。',409)
   const saved=storedFile(service,input.fileId)
   verifyReconstructionSource(service,task,saved,index)
   if(saved.row.reconstruction.seriesId!==series.id)fail('对象与序列不匹配。')
   previous=workingModel(service.state,saved.row)
  }
  return {task,index,series,previous}
 }
 const previous=reconstructionModels(service.state,task).find(m=>m.reconstruction?.seriesId===series.id);
 if(previous?.fileId!==input.fileId||previous&&(previous.annotationRevision!==input.annotationRevision))
  fail('当前模型或标注已更新，请重新打开分割工具。',409);
 if(previous)verifyReconstructionSource(service,task,storedFile(service,previous.fileId),index);
 return {task,index,series,previous};
}

function operationFor(input,series){
 const valid=p=>Array.isArray(p)&&p.length===3&&p.every((v,i)=>Number.isSafeInteger(v)&&v>=0&&v<[series.x,series.y,series.z][i]);
 const {tool,target,foreground,background,point}=input;
 if(input.library){
  const {tolerance,radius,first,last,paint,axis,cut,method,otherId}=input
  if(input.marks!==undefined)return maskSelection(input,series)
  if(tool==='dynamicGrow'&&valid(point)){
   const {lowTolerance=tolerance,highTolerance=tolerance}=input
   if([lowTolerance,highTolerance].every(v=>Number.isFinite(v)&&v>=0&&v<=1e7))
    return {tool,point,lowTolerance,highTolerance,singleSlice:input.singleSlice===true,...(input.fillHoles?{fillHoles:true}:{}),...(lowTolerance===highTolerance?{tolerance:lowTolerance}:{})}
  }
  if(tool==='isolate'&&valid(point))return {tool,point,overwrite:input.overwrite===true}
  if(tool==='split'&&[0,1,2].includes(axis)&&Number.isSafeInteger(cut)&&cut>0&&cut<[series.x,series.y,series.z][axis])
   return {tool,axis,cut}
  if(tool==='maskBoolean'&&['union','intersection','subtract'].includes(method)&&typeof otherId==='string'&&otherId&&otherId!==input.fileId)
   return {tool,method,otherId,overwrite:input.overwrite===true}
  if(valid(point)&&Number.isFinite(radius)&&radius>0&&radius<=1e4){
   if(tool==='eraseSphere')return {tool,point,radius}
   if(tool==='sliceBrush'&&[first,last].every(Number.isSafeInteger)&&first>=0&&first<=last&&last<series.z&&typeof paint==='boolean')
    return {tool,point,radius,first,last,paint}
  }
 }
 if(input.library&&tool==='grow'&&valid(point)){
  const singleSlice=input.singleSlice===true,neighbors=input.neighbors??6
  if(![6,18,26].includes(neighbors))fail('请选择有效的生长范围。')
  if(input.fileId)return {tool,point,singleSlice,neighbors,sourceMask:true,keepSource:input.keepSource!==false}
  if([input.low,input.high].every(Number.isFinite)&&input.high>=input.low)
   return {tool,point,low:input.low,high:input.high,singleSlice,neighbors}
 }
 if(input.library&&tool==='compute'&&['low','medium','high'].includes(input.quality))return {tool,quality:input.quality}
 if(input.library&&tool==='range'&&[input.low,input.high].every(Number.isFinite)&&input.high>=input.low&&['all','largest','minimum'].includes(input.filter)&&Number.isSafeInteger(input.minVoxels)&&input.minVoxels>=1)
  return {tool,low:input.low,high:input.high,filter:input.filter,minVoxels:input.minVoxels,
   ...(series.modality==='CT'&&input.excludeSlab===true?{excludeSlab:true}:{})}
 if(input.library&&tool==='ai'&&typeof input.modelId==='string'&&input.modelId&&[1.5,3].includes(input.resolution))
  return {tool,modelId:input.modelId,resolution:input.resolution}
 if(tool==='ai'&&['bright','dark'].includes(target))return {tool,target};
 if(tool==='assist'&&input.regions?.length){
  const regions=input.regions
  if(!Array.isArray(regions)||regions.length>32||!regions.every(p=>p&&['foreground','background'].includes(p.label)
   &&Array.isArray(p.nodes)&&p.nodes.length>=3&&p.nodes.length<=400&&p.nodes.every(n=>Array.isArray(n)&&n.length===2&&valid([...n,p.slice]))))
   fail('套索标记无效，请重新绘制。')
  for(const key of ['foreground','background']){
   const points=input[key]
   if(!Array.isArray(points)||points.length>64||!points.every(valid)||(!points.length&&!regions.some(r=>r.label===key)))
    fail('请分别标记前景和背景。')
  }
  return {tool,foreground,background,regions:regions.map(({label,nodes,slice})=>({label,nodes,slice}))}
 }
 if(tool==='fill'&&input.fillMode){
  const {fillMode,gap,diameter,protect,points,erasures}=input
  if(fillMode==='global'&&Number.isInteger(gap)&&gap>=0&&gap<=12)
   return {tool,fillMode,gap,protect:protect!==false}
  if(fillMode==='local'&&Number.isInteger(diameter)&&diameter>=1&&diameter<=64&&
    [points,erasures].every(a=>Array.isArray(a)&&a.length<=4096&&a.every(valid))&&points.length)
   return {tool,fillMode,diameter,points,erasures,protect:protect!==false}
  fail('请检查填充模式、范围和标记位置。')
 }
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

// Reuse a reviewed inference exactly once on apply. The normal preview
// digest below still binds it to the actor, source, task, operation and STL.
// Keep at most two results per service, only in memory, for five minutes.
const anatomyPreviews=new WeakMap()
function rememberAnatomy(imaging,id,entry){
 let cache=anatomyPreviews.get(imaging)
 if(!cache){cache=new Map();anatomyPreviews.set(imaging,cache)}
 cache.delete(id)
 if(cache.size>=2)cache.delete(cache.keys().next().value)
 cache.set(id,entry)
 const timer=setTimeout(()=>{if(cache.get(id)?.timer===timer)cache.delete(id)},300000)
 timer.unref()
 entry.timer=timer
}

function run(imaging,job,directory,params,signal){
 const request=join(directory,'request.json');
 writeFileSync(request,JSON.stringify(params),{mode:0o600});
 const compute=params.operation?.tool==='compute'
 const anatomy=!!params.anatomy
 if(signal?.aborted)fail('已取消推理。',409)
 const child=spawn(anatomy?organPython:imaging.python,[worker,'reconstruct',request],{
  stdio:['ignore',compute?'pipe':'ignore','ignore'],
  ...(anatomy?{env:{...process.env,TOTALSEG_WEIGHTS_PATH:organWeights}}:{})
 })
 const running={job,child,completed:0}
 imaging.reconstructionJobs.set(job.id,running)
 if(compute){
  let partial=''
  child.stdout.setEncoding('utf8').on('data',text=>{
   const lines=(partial+text).split('\n')
   partial=lines.pop().slice(-16)
   for(const line of lines)if(/^step [1-4]$/.test(line))running.completed=Number(line.at(-1))
  })
 }
 return new Promise((resolve,reject)=>{
  const stop=()=>child.kill('SIGKILL')
  signal?.addEventListener('abort',stop,{once:true})
  const timer=setTimeout(stop,anatomy?900000:120000);
  child.once('error',()=>reject(Object.assign(Error('无法启动本地分割服务，请检查影像计算环境。'),{status:503})));
  child.once('close',()=>{
   clearTimeout(timer);
   signal?.removeEventListener('abort',stop)
   try{
    if(signal?.aborted)fail('已取消推理。',409)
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
  selectModel(service.state,task,saved.row);
  service.event(actor,service.state.orders.find(o=>o.id===task.orderId),'已恢复分割前的模型','reconstruction-restored',{taskId:task.id,fileId:id});
  return {fileId:id};
 });
}

// Local projects share the jobs map. Wait only for temporary reads/previews,
// never retry a write or release a slot before its worker and scratch files are gone.
const transientMasks=new WeakMap()
export async function reconstructionMask(service,actor,input,signal){
 const temporary=input.mode==='preview'||input.mode==='read'
 if(!temporary&&!['apply','train'].includes(input.mode))return executeMask(service,actor,input,signal)
 const jobs=service.imaging.reconstructionJobs??=new Map()
 let active=transientMasks.get(jobs)
 if(!active)transientMasks.set(jobs,active=new Map())
 const key=input.taskId
 if(active.has(key)){
  context(service,actor,input)
  const deadline=Date.now()+15000
  while(active.has(key)){
   const waiters=active.get(key)
   const remaining=deadline-Date.now()
   if(signal?.aborted)fail('已取消推理。',409)
   if(remaining<=0||waiters.size>=8)fail('有计算正在进行，请稍后再试。',429)
   await new Promise(resolve=>{
    const wake=()=>{
     clearTimeout(timer)
     signal?.removeEventListener('abort',wake)
     waiters.delete(wake)
     resolve()
    }
    const timer=setTimeout(wake,remaining)
    waiters.add(wake)
    signal?.addEventListener('abort',wake,{once:true})
   })
  }
 }
 if(signal?.aborted)fail('已取消推理。',409)
 if(service.imaging.closed)fail('影像读取服务正在重启，请重试。',503)
 // executeMask checks permissions, image identity and revision again after waiting.
 if(!temporary)return executeMask(service,actor,input,signal)
 const waiters=new Set()
 active.set(key,waiters)
 try{return await executeMask(service,actor,input,signal)}
 finally{
  active.delete(key)
  for(const wake of waiters)wake()
 }
}

async function executeMask(service,actor,input,signal){
 const {task,index,series,previous}=context(service,actor,input);
 const {imaging}=service;
 if(input.library&&input.mode==='compute-progress'){
  // A late poll can arrive after the model has already been committed.
  // Never attach a previous revision's poll to the next computation.
  if(input.revision!==(task.bench?.revision||0))return {completed:0}
  const active=[...(imaging.reconstructionJobs?.values()||[])].find(({job})=>
   job.taskId===task.id&&job.assetId===index.id&&job.seriesId===series.id)
  return {completed:active?.completed??0}
 }
 if(input.library&&input.mode==='fetch'&&previous){
  const r=previous.reconstruction,surface=storedFile(service,previous.fileId).bytes.toString('base64')
  if(!r.maskOnly)return {surface}
  return {surface,triangles:r.triangles,mask:r.mask,step:r.samplingStep,data:checkedBytes(join(taskDir(service,task.id),r.jobId,'mask.bin'),r.mask,series,r.samplingStep).toString('base64')}
 }
 if(input.library&&input.mode==='geometry')return surfaceOperation(service,actor,input,{task,index,series})
 if(input.library&&['undo','redo','style','delete'].includes(input.mode)){
  return service.transaction(()=>{
   const {task:t,previous:p}=context(service,actor,input)
   const b=checkpoint(t,['undo','redo'].includes(input.mode)?input.mode:undefined)
   if(input.mode==='style'||input.mode==='delete'){
    if(!p)fail('请选择工作对象。')
    const id=p.fileId
    if(input.mode==='style')b.styles[id]={...b.styles[id],...style(input.style)}
    else{
     b.masks=b.masks.filter(v=>v!==id)
     const ids=reconstructionModels(service.state,t).map(m=>m.fileId).filter(v=>v!==id)
     t.reconstructionModelId=ids[0]
     t.reconstructionModelIds=Object.fromEntries(ids.map(v=>[v,v]))
    }
   }
   return {revision:b.revision}
  })
 }
 const jobs=imaging.reconstructionJobs??=new Map();
 const catalog=input.library&&input.mode==='models'
 if(!catalog&&([...jobs.values()].some(e=>e.job.taskId===task.id)||jobs.size>=2))fail('有计算正在进行，请稍后再试。',429);
 if(input.library&&input.mode==='restore')fail('请使用撤销恢复蒙版。')
 if(input.library&&previous&&!previous.reconstruction?.maskOnly)fail('请选择工作蒙版。')
 if(input.mode==='restore')return restore(service,actor,input);
 const training=input.library&&input.mode==='train'
 if(!training&&!catalog&&!['read','preview','apply'].includes(input.mode))fail('无效的分割操作。')
 const operation=training?{tool:'train'}:catalog||input.mode==='read'?undefined:operationFor(input,series);
 const job={id:sha(randomUUID()),taskId:task.id,seriesId:series.id,assetId:index.id,status:'processing'};
 const parent=taskDir(service,task.id),destination=join(parent,job.id);
 mkdirSync(parent,{recursive:true,mode:0o700});
 const scratch=mkdtempSync(join(parent,'.mask-')),created=[];
 const source={sourceDirectory:join(imaging.orderDirectory(task.orderId),index.id),seriesId:series.id,sourceSeries:series.derived?series:undefined};
 const archived=[];
 try{
  const params={...source,operation};
  // Classifiers are per saved mask version. Never accept user paths or executable model data.
  const classifierPath=r=>join(parent,r.jobId,'classifier-v1.json')
  if(catalog){
   const modelIds=[]
   for(const id of task.bench?.masks||[]){
    const r=service.state.files?.find(f=>f.id===id)?.reconstruction
    if(r?.seriesId===series.id&&r.assetId===index.id&&r.maskOnly&&/^[a-f0-9]{64}$/.test(r.jobId)&&
      statSync(classifierPath(r),{throwIfNoEntry:false})?.isFile())modelIds.push(id)
   }
   return {modelIds,pretrained:[...segmentationModels(series),...organModels(series)].map(({value,label,target,resolutions})=>({value,label,target,resolutions}))}
  }
  if(training){
   if(!previous?.reconstruction?.maskOnly)fail('请选择用于训练的蒙版。')
   const {bytes,...base}=await baseMask(imaging,job,parent,scratch,source,previous,series)
   const classifier=await run(imaging,job,scratch,{...params,...base})
   context(service,actor,input)
   const path=join(scratch,'classifier.json')
   writeFileSync(path,JSON.stringify(classifier),{mode:0o600})
   renameSync(path,classifierPath(previous.reconstruction))
   return {fileId:previous.fileId,samples:classifier.samples}
  }
  if(operation?.modelId?.startsWith('total:')||operation?.modelId?.startsWith('fennec:')){
   const selected=organModels(series).find(m=>m.value===operation.modelId)
   if(!selected?.resolutions.includes(operation.resolution))fail('该序列或分辨率没有对应的器官模型，请刷新服务。')
   params.anatomy={task:selected.task,labels:selected.labels,fast:operation.resolution===3}
   operation.target=selected.target
   operation.modelLabel=selected.label
  }else if(operation?.modelId?.startsWith('onnx:')){
   const model=segmentationModels(series).find(m=>m.value===operation.modelId)
   const path=model?.files[operation.resolution]
   if(!path)fail('模型不可用，请刷新服务并选择可用模式。')
   params.onnx={path,offset:model.offset,scale:model.scale,channel:model.channel}
   operation.target=model.target
  }else if(operation?.modelId){
   const r=context(service,actor,{...input,fileId:operation.modelId}).previous?.reconstruction
   if(!r?.maskOnly||!/^[a-f0-9]{64}$/.test(r.jobId))fail('请选择已训练的模型。')
   try{params.classifier=JSON.parse(readFileSync(classifierPath(r),'utf8'))}
   catch{fail('模型不可用，请重新训练。')}
   if(params.classifier.sourceHash!==r.mask?.sha256)fail('训练数据已变化，请重新训练。')
   operation.trainingHash=params.classifier.sourceHash
  }
  const needsMask=operation?.sourceMask||['compute','fill','maskFilter',...maskEdits].includes(operation?.tool)
  if(input.library&&needsMask&&!previous?.reconstruction.maskOnly)fail('请选择有效的工作蒙版。')
  if(input.mode==='read'||needsMask){
   const {bytes,...base}=await baseMask(imaging,job,parent,scratch,source,previous,series);
   if(input.mode==='read'){
    context(service,actor,input);
    return {mask:base.baseMask,step:base.samplingStep,data:bytes.toString('base64')};
   }
   Object.assign(params,base);
   if(operation.tool==='maskBoolean'){
    const other=context(service,actor,{...input,fileId:operation.otherId}).previous
    if(!other?.reconstruction?.maskOnly)fail('请选取同一序列的另一个蒙版。')
    const second=await baseMask(imaging,job,parent,scratch,source,other,series)
    if(second.samplingStep!==base.samplingStep)fail('两个蒙版的采样步长不同，请选择相同网格的蒙版。')
    params.otherPath=second.basePath
    params.otherMask=second.baseMask
   }
  }
  let computed
  if(params.anatomy&&input.mode==='apply'){
   const cache=anatomyPreviews.get(imaging)
   const saved=cache?.get(input.previewId)
   if(!saved||saved.actorId!==actor.id||saved.taskId!==task.id)
    fail('器官分割预览已过期，请重新推理。',409)
   computed=saved.result
   writeFileSync(join(scratch,'mask.bin'),saved.bytes,{mode:0o600})
   writeFileSync(join(scratch,'surface.stl'),saved.surface,{mode:0o600})
  }else computed=await run(imaging,job,scratch,params,signal)
  const {upper,...result}=computed
  if(result.unchanged&&operation.tool==='maskFilter'){
   context(service,actor,input);
   if(input.mode==='preview')return {unchanged:true};
   fail('蒙版未发生变化，已保留当前模型。',409);
  }
  const maskPath=join(scratch,'mask.bin'),bytes=checkedBytes(maskPath,result.mask,series,result.samplingStep);
  const surface=readFileSync(join(scratch,'surface.stl'));
  const upperPath=join(scratch,'upper','mask.bin')
  if(upper)checkedBytes(upperPath,upper.mask,series,upper.samplingStep)
  const secondSurface=upper&&readFileSync(join(scratch,'upper','surface.stl'))
  const previewId=sha(JSON.stringify([task.id,index.id,series.id,actor.id,previous?.fileId,operation,result.mask.sha256,sha(surface),upper?.mask.sha256,secondSurface&&sha(secondSurface)]));
  if(input.mode==='preview'){
   context(service,actor,input);
   if(params.anatomy)rememberAnatomy(imaging,previewId,{actorId:actor.id,taskId:task.id,result,bytes,surface})
   return {surface:input.library?surface.toString('base64'):undefined,mask:result.mask,step:result.samplingStep,data:bytes.toString('base64'),previewId,triangles:result.triangles,
    seedIntensity:result.seedIntensity,upperVoxels:upper?.mask.voxels,
    algorithm:result.algorithm,device:result.device,samples:result.samples,iterations:result.iterations,added:result.added,removed:result.removed,slice:result.slice};
  }
  if(!(input.library&&operation.tool==='compute')&&previewId!==input.previewId)fail('分割结果与预览不一致，请重新预览。',409);
  if(params.anatomy)anatomyPreviews.get(imaging)?.delete(previewId)
  // Commit only after rechecking assignment, status, source and annotations.
  // Existing masks, surfaces, annotations and submitted artifacts stay intact.
  return service.transaction(()=>{
   const {task:current}=context(service,actor,input);
   const label=style(input.style).name||(series.derived?series.name+' · ':'')+(operation.modelLabel||labels[operation.tool]||'蒙版');
   const derive=operation.keepSource||(!operation.overwrite&&['isolate','split','maskBoolean'].includes(operation.tool))
   const reconstruction={...result,operation,previousFileId:previous?.fileId,jobId:job.id,objectName:label,assetId:index.id,seriesId:series.id,
    seriesName:series.name,...(series.derived?{derived:series.derived}:{}),frameOfReferenceId:series.frameOfReferenceId,sourceSpatialUnit:series.sourceSpatialUnit,
    attachmentScope:'series',sourceAttachments:sourceAttachments(index,series),generatedAt:new Date(service.now()).toISOString()};
   if(input.library){
    const prior=derive?undefined:previous?.reconstruction
    if(operation.tool==='maskBoolean')reconstruction.parentIds=[previous.fileId,operation.otherId]
    if(operation.sourceMask)reconstruction.parentIds=[previous.fileId]
    Object.assign(reconstruction,{creator:actor.name||actor.id},operation.tool==='compute'?
     {sourceMaskId:prior.maskId,sourceMaskVersion:prior.maskVersion,maskOnly:false}:
     {maskOnly:true,maskId:prior?.maskId||randomUUID(),maskVersion:(prior?.maskVersion||0)+1})
    if(!reconstruction.maskOnly)delete reconstruction.mask
   }
   const row=archiveGeneratedFile(service,actor,current,surface,label+'.stl',{reconstruction},created);
   verifyReconstructionSource(service,current,{row,bytes:surface});
   mkdirSync(destination,{mode:0o700});
   archived.push(destination);
   renameSync(maskPath,join(destination,'mask.bin'));
   if(input.library){
    const superseded=operation.tool==='compute'?reconstructionModels(service.state,current).filter(m=>m.reconstruction.sourceMaskId===reconstruction.sourceMaskId).map(m=>m.fileId):[]
    if(upper){
     const secondId=sha(randomUUID()),secondDir=join(parent,secondId)
     const secondName=style(input.secondStyle).name||label.slice(0,75)+' · 2'
     const info={...reconstruction,...upper,operation:{...operation,upper:true},jobId:secondId,maskId:randomUUID(),objectName:secondName}
     const other=archiveGeneratedFile(service,actor,current,secondSurface,secondName+'.stl',{reconstruction:info},created)
     verifyReconstructionSource(service,current,{row:other,bytes:secondSurface})
     mkdirSync(secondDir,{mode:0o700})
     archived.push(secondDir)
     renameSync(upperPath,join(secondDir,'mask.bin'))
     const b=checkpoint(current)
     register(current,other,{style:input.secondStyle},undefined,b)
     register(current,row,input,undefined,b)
     b.styles[previous.fileId]={...b.styles[previous.fileId],visible:false}
     return {fileId:row.id,secondId:other.id,revision:b.revision}
    }
    const registered=register(current,row,{...input,superseded},derive?undefined:previous)
    if(derive){
     const b=current.bench
     for(const id of reconstruction.parentIds||[previous.fileId])b.styles[id]={...b.styles[id],visible:false}
    }
    return registered
   }
   selectModel(service.state,current,row);
   service.event(actor,service.state.orders.find(o=>o.id===task.orderId),'分割蒙版已应用','reconstruction-generated',
    {taskId:task.id,fileId:row.id,fileHash:row.sha256,assetId:index.id,seriesId:series.id});
   return {fileId:row.id,mask:result.mask,triangles:result.triangles};
  });
 }catch(error){
  for(const dir of archived)rmSync(dir,{recursive:true,force:true});
  discardGeneratedFiles(service,created);
  throw error;
 }finally{
  jobs.delete(job.id);
  rmSync(scratch,{recursive:true,force:true});
 }
}

import {geometry} from './benchGeometry.mjs'
import {workingModel} from './reconstruction.mjs'

function snapshot(task){
 const b=task.bench
 return structuredClone({masks:b.masks,styles:b.styles,ids:task.reconstructionModelIds,current:task.reconstructionModelId})
}
function checkpoint(task,direction){
 const b=task.bench??={}
 b.styles??={};b.masks??=[];b.past??=[];b.future??=[]
 b.revision=(b.revision||0)+1
 const now=snapshot(task)
 if(direction){
  const redo=direction==='redo',target=(redo?b.future:b.past).pop()
  if(!target)fail('没有可恢复的记录。')
  ;(redo?b.past:b.future).push(now)
  Object.assign(b,{styles:target.styles,masks:target.masks})
  task.reconstructionModelIds=target.ids
  task.reconstructionModelId=target.current
 }else{
  b.past.push(now);if(b.past.length>30)b.past.shift()
  b.future=[]
 }
 return b
}
function style(data={}){
 const out={}
 if(typeof data.name==='string'&&data.name.trim())out.name=data.name.trim().slice(0,80)
 if(typeof data.color==='string'&&/^#[0-9a-f]{6}$/i.test(data.color))out.color=data.color
 if(typeof data.visible==='boolean')out.visible=data.visible
 if(Number.isFinite(data.opacity)&&data.opacity>=0&&data.opacity<=1)out.opacity=data.opacity
 return out
}
function register(task,row,input,previous,b=checkpoint(task)){
 const r=row.reconstruction,old=previous?.fileId
 if(r.maskOnly){
  b.masks=b.masks.filter(id=>id!==old)
  b.masks.unshift(row.id)
 }else{
  const ids=[task.reconstructionModelId,...Object.values(task.reconstructionModelIds||{})].filter(Boolean)
  task.reconstructionModelIds=Object.fromEntries([row.id,...ids].map(id=>[id,id]))
  task.reconstructionModelId=row.id
  if(!r.operation?.showOriginal)for(const id of r.parentIds||[])b.styles[id]={...b.styles[id],visible:false}
  if(old){
   b.styles[old]={...b.styles[old],visible:false}
   for(const id of input.superseded||[])if(ids.includes(id))b.styles[id]={...b.styles[id],visible:false}
  }
 }
 b.styles[row.id]={...(old?b.styles[old]:{}),visible:true,...style(input.style)}
 return {fileId:row.id,revision:b.revision}
}
async function surfaceOperation(service,actor,input,scopeData){
 const {task,series,index}=scopeData
 const {tool,axis=0,value=1,method,ids}=input,external=tool==='导入 STL'
 if(!Array.isArray(ids)||ids.length>12||(!external&&!ids.length)||!Number.isFinite(value)||Math.abs(value)>10000||![0,1,2].includes(axis))fail('模型或参数无效。')
 const models=reconstructionModels(service.state,task)
 const files=external?[{bytes:Buffer.from(String(input.data),'base64')}]:ids.map(id=>{
  const brushMask=tool==='编辑轮廓'&&input.brush===true&&task.bench?.masks?.includes(id)
  if(!brushMask&&!models.some(m=>m.fileId===id&&m.reconstruction.seriesId===series.id))fail('请选择同一序列内的有效模型。')
  const file=storedFile(service,id)
  if(brushMask&&(!file.row.reconstruction?.maskOnly||file.row.reconstruction.seriesId!==series.id))fail('请选择同一序列内的有效蒙版。')
  verifyReconstructionSource(service,task,file,index)
  return file
 })
 if(files.reduce((n,f)=>n+f.bytes.length,0)>20*1024*1024)fail('参与运算的数据超过 20 MB。')
 const operation={tool,axis,value,method:['add','subtract','intersect'].includes(method)?method:undefined}
 if(['移动','旋转'].includes(tool)&&input.vector!==undefined){
  if(!Array.isArray(input.vector)||input.vector.length!==3||input.vector.some(n=>!Number.isFinite(n)||Math.abs(n)>10000))fail('请检查三个轴的数值。')
  operation.vector=input.vector
 }
 if(tool==='光滑操作'&&input.factor!==undefined){
  if(!Number.isFinite(input.factor)||input.factor<=0||input.factor>1)fail('光滑系数应大于 0 且不超过 1。')
  operation.factor=input.factor
 }
 if(tool==='减面操作'&&input.tolerance!==undefined){
  if(!Number.isFinite(input.tolerance)||input.tolerance<=0||input.tolerance>10000)fail('请填写有效的减面公差。')
  operation.tolerance=input.tolerance
 }
 if(tool==='移动'&&input.unit==='pixel'){
  if(!operation.vector)fail('请填写像素位移。')
  operation.pixels=operation.vector
  operation.vector=series.affine.slice(0,3).map((row,i)=>row.slice(0,3).reduce((sum,n,j)=>sum+n*operation.pixels[j],0)*(i===2?1:-1))
 }
 if(tool==='重新缩放'&&input.factors!==undefined){
  if(!Array.isArray(input.factors)||input.factors.length!==3||input.factors.some(n=>!Number.isFinite(n)||n<=0||n>10000))fail('请检查三轴缩放倍率。')
  operation.factors=input.factors
 }
 if(tool==='包裹操作'&&input.wrap){
  const {detail,gap,protect}=input.wrap
  if(!Number.isFinite(detail)||detail<.01||detail>100||!Number.isFinite(gap)||gap<0||gap>100)fail('请检查最小细节和闭合距离。')
  operation.wrap={detail,gap,protect:protect===true,...(input.wrap.auto===true?{auto:true}:{})}
 }
 if(tool==='减面操作'&&input.edge){
  const {angle,passes}=input.edge
  if(!operation.tolerance||!Number.isFinite(angle)||angle<0||angle>180||!Number.isInteger(passes)||passes<1||passes>20)fail('请检查边缘角度和迭代次数。')
  operation.edge={angle,passes}
 }
 if(tool==='编辑轮廓'&&input.brush){
  if(ids.length!==1||typeof input.edited!=='string'||input.edited.length>21000000)fail('缺少有效的网格编辑数据。')
  operation.brush=true
 }
 if(input.showOriginal===true)operation.showOriginal=true
 if(tool==='3D 布尔操作'&&new Set(ids).size!==ids.length)fail('请选择不同的模型。')
 const {bytes,info,wrapDetail}=await geometry(files,operation,input.edited)
 if(wrapDetail!==undefined)operation.wrap.detail=wrapDetail
 if(input.preview)return {surface:bytes.toString('base64'),triangles:info.triangles,...(operation.wrap?{wrap:operation.wrap}:{})}
 const created=[]
 try{return service.transaction(()=>{
  const current=context(service,actor,input).task,base=files[0].row?.reconstruction
  const name=style(input.style).name||tool
  const reconstruction={...info,operation,method:tool,algorithm:'manifold-3d',objectName:name,external:external||files.some(f=>!!f.row?.reconstruction.external),
   parentIds:external?[]:ids,sourceHashes:files.map(f=>sha(f.bytes)),sourceMaskId:base?.maskOnly?base.maskId:base?.sourceMaskId,sourceMaskVersion:base?.maskOnly?base.maskVersion:base?.sourceMaskVersion,
   creator:actor.name||actor.id,assetId:index.id,seriesId:series.id,seriesName:series.name,frameOfReferenceId:series.frameOfReferenceId,
   sourceAttachments:sourceAttachments(index,series),attachmentScope:'series',units:'mm',coordinateSystem:'LPS',sourceShape:[series.x,series.y,series.z],
   affine:series.affine.map((row,i)=>row.map(n=>i<2?-n:n)),jobId:sha(randomUUID()),generatedAt:new Date(service.now()).toISOString()}
  const row=archiveGeneratedFile(service,actor,current,bytes,name+'.stl',{reconstruction},created)
  verifyReconstructionSource(service,current,{row,bytes},index)
  return register(current,row,input)
 })}catch(e){discardGeneratedFiles(service,created);throw e}
}
