import {workingIndex} from '../imaging/workingSeries.mjs'
import {statSync} from 'node:fs';
import {join} from 'node:path';
import {assertTaskDesignAccess} from './designAccess.mjs';
import {storedFile,stlModel,publicFile,archiveGeneratedFile} from './files.mjs';
import {taskExecutionReady} from './orderAssignment.mjs';
import {normalizeAnnotations} from './reconstructionAnnotations.mjs';

const fail=(message,status=409)=>{throw Object.assign(Error(message),{status})};
const busy=(service,task)=>[...service.imaging?.reconstructionJobs?.values()||[]].some(e=>e.job.taskId===task.id);

// Called inside the explicit start transaction, before task status changes.
export function assertReconstructionInput(service,actor,task){
 if(task.stage!==0||task.assignee!==actor.id)fail('无此重建任务权限。',403);
 const order=service.state.orders.find(o=>o.id===task.orderId);
 if(!order)fail('当前任务没有关联订单。');
 // Standalone and historical projects may have no registered acquisition.
 if(!order.imagingSelection&&(!service.imaging||!task.imagingAssetId&&!order.imagingAssetId))return;
 if(!service.imaging)fail('影像服务尚未配置。',503);
 const index=workingIndex(service,task,service.imaging.view(order.id));
 const originals=index.series?.filter(s=>!s.derived&&s.usable)||[];
 if(!index.usable||index.status!=='completed'||!originals.length||
   [task.imagingAssetId,order.imagingAssetId].some(id=>id&&id!==index.id))
   fail('任务源影像尚未就绪或已更新，请核对后重试。');
 const directory=join(service.imaging.orderDirectory(order.id),index.id);
 for(const s of originals){
  if(s.file!==s.id+'.f32'||statSync(join(directory,s.file),{throwIfNoEntry:false})?.size!==4*s.x*s.y*s.z)
   fail('重建所需的源影像数据不完整，请检查资源后重试。');
 }
}

// A new surface records only its own acquisition files. The asset ID still
// pins the complete acquisition version, including unrelated files in it.
export function sourceAttachments(index,series){
 return index.attachments.filter(f=>!series.attachmentIds||series.attachmentIds.includes(f.id)).map(({id,sha256})=>({id,sha256}));
}

export function workingModel(state,file){
 const saved=state.reconstructionAnnotations?.[file.id];
 const style=state.tasks.find(t=>t.id===file.taskId)?.bench?.styles?.[file.id]
 return {fileId:file.id,name:file.name,key:file.sha256,style:structuredClone(style),objectName:style?.name||file.reconstruction?.objectName||file.name.replace(/\.stl$/i,''),
  reconstruction:structuredClone(file.reconstruction),annotationRevision:saved?.revision||0,annotations:structuredClone(saved?.items||[])};
}

// Current working set, including multiple independently derived parts per series.
// Archived sources remain addressable by immutable snapshots.
export function reconstructionModels(state,task){
 if(task.stage!==0)return [];
 const files=(state.files||[]).filter(f=>f.taskId===task.id&&f.orderId===task.orderId&&f.ownerId===task.assignee&&f.purpose==='result'&&!f.reconstructionCombined);
 const ids=new Set([task.reconstructionModelId,...Object.values(task.reconstructionModelIds||{})].filter(Boolean));
 if(ids.size)return [...ids].flatMap(id=>{
  const f=files.find(row=>row.id===id);
  return f?.type==='model/stl'&&f.reconstruction?.jobId&&(!task.imagingAssetId||f.reconstruction.assetId===task.imagingAssetId)?[workingModel(state,f)]:[];
 });
 // Compatibility with existing standalone, pre-imaging projects.
 const file=files.at(-1);
 if(task.imagingAssetId||state.orders.find(o=>o.id===task.orderId)?.imagingAssetId||file?.type!=='model/stl'||file.reconstruction||file.simulated)return [];
 return [workingModel(state,file)];
}

export function currentReconstructionModel(state,task){return reconstructionModels(state,task)[0]}

function ownedTask(service,actor,taskId){
 service.actor(actor,'designer','projects:own');
 const task=service.state.tasks.find(t=>t.id===taskId&&t.assignee===actor.id&&t.stage===0);
 if(!task)fail('无此重建工程访问权限。',403);
 if(task.status!=='已完成')assertTaskDesignAccess(service,actor,task);
 return task;
}

export function verifyReconstructionSource(service,task,saved,index=service.imaging?.view(task.orderId,{schedule:false})){
 const {row,bytes}=saved,r=row.reconstruction;
 const order=service.state.orders.find(o=>o.id===task.orderId);
 if(row.orderId!==task.orderId||row.taskId!==task.id||row.ownerId!==task.assignee||row.purpose!=='result'||row.type!=='model/stl')fail('成果文件不属于当前任务。',403);
 if(!r){
  if(task.imagingAssetId||order?.imagingAssetId||index?.attachments?.length)fail('无法核验重建模型的影像来源，请重新生成。');
  return;
 }
 const series=workingIndex(service,task,index)?.series?.find(s=>s.id===r.seriesId);
 // Older surfaces stored a digest list for the entire acquisition.
 const attachments=r.attachmentScope==='series'&&series?sourceAttachments(index,series):index?.attachments;
 if(!r.jobId||!series?.usable||!index.usable||index.status!=='completed'||index.orderId!==task.orderId||index.id!==r.assetId||
    [task.imagingAssetId,order?.imagingAssetId].some(id=>id&&id!==r.assetId)||
    !r.sourceAttachments?.length||r.sourceAttachments.length!==attachments?.length||
    attachments.some(a=>!r.sourceAttachments.some(b=>b.id===a.id&&b.sha256===a.sha256)))fail('源影像或序列无法核验，请重新读取。');
 const volume=join(service.imaging.orderDirectory(task.orderId),index.id,series.id+'.f32');
 if(series.file!==series.id+'.f32'||statSync(volume,{throwIfNoEntry:false})?.size!==4*series.x*series.y*series.z)fail('源影像体数据不完整，请重新解析。');
 const lps=series.affine?.map((values,i)=>values.map(v=>i<2?-v:v));
 if(!lps||series.affineCoordinateSystem&&series.affineCoordinateSystem!=='RAS'||r.coordinateSystem!=='LPS'||r.units!=='mm'||JSON.stringify(lps)!==JSON.stringify(r.affine)||
    r.frameOfReferenceId!==series.frameOfReferenceId||JSON.stringify(r.sourceShape)!==JSON.stringify([series.x,series.y,series.z])||
    !r.triangles||bytes.length!==84+50*r.triangles||bytes.readUInt32LE(80)!==r.triangles)fail('重建模型的空间信息或几何资源校验失败。');
}

function workspaceFile(service,task,fileId){
 if(service.state.files?.some(f=>f.id===fileId&&f.taskId===task.id&&f.simulated))fail('模拟成果不能作为重建对象提交。',403);
 const models=reconstructionModels(service.state,task);
 if(!models.length)fail('当前工程尚未生成可提交的重建成果。',422);
 if(!models.some(m=>m.fileId===fileId))fail('重建成果已有更新，请刷新工作区后重新提交。');
 const saved=storedFile(service,fileId);
 verifyReconstructionSource(service,task,saved);
 return saved;
}

export function reconstructionModel(service,actor,taskId,fileId){
 service.reload();
 const saved=workspaceFile(service,ownedTask(service,actor,taskId),fileId);
 return {file:publicFile(saved.row),model:stlModel(saved.bytes)};
}

export function saveReconstructionAnnotations(service,actor,{taskId,fileId,annotationRevision,annotations}){
 return service.transaction(()=>{
  const task=ownedTask(service,actor,taskId);
  if(!taskExecutionReady(service.state,task)||busy(service,task))fail('当前任务不能修改工程标注。');
  const saved=workspaceFile(service,task,fileId);
  if(!saved.row.reconstruction)fail('标注需要具备原始影像空间信息的重建对象。',422);
  const drafts=service.state.reconstructionAnnotations??={};
  if((drafts[fileId]?.revision||0)!==annotationRevision)fail('工程标注已有更新，请刷新工作区后重试。');
  const items=normalizeAnnotations(service,actor,saved,annotations);
  drafts[fileId]={revision:annotationRevision+1,items};
  return {model:workingModel(service.state,saved.row)};
 });
}

function combineModels(service,actor,task,files,created){
 const first=files[0].row.reconstruction;
 if(!first?.frameOfReferenceId||files.some(f=>f.row.reconstruction?.frameOfReferenceId!==first.frameOfReferenceId||f.row.reconstruction.assetId!==first.assetId))fail('请选择同一空间参考系下的重建对象，或分开提交。',422);
 const count=files.reduce((n,f)=>n+f.row.reconstruction.triangles,0);
 if(count>400000)fail('组合模型面数超过预览上限，请减少所选模型。',413);
 // Identical LPS-mm frame: preserve every triangle's float32 bytes unchanged.
 const header=Buffer.from(files[0].bytes.subarray(0,84));
 header.writeUInt32LE(count,80);
 const bytes=Buffer.concat([header,...files.map(f=>f.bytes.subarray(84))]);
 const row=archiveGeneratedFile(service,actor,task,bytes,'组合重建.stl',{reconstructionCombined:true},created);
 return storedFile(service,row.id);
}

const selection=artifact=>artifact.models??[{fileId:artifact.fileId,annotationRevision:artifact.annotationRevision}];
export function sameReconstructionSelection(a,artifact){
 const selected=selection(artifact);
 return Array.isArray(selected)&&selected.length===a.models.length&&a.models.every((m,i)=>
  m.fileId===selected[i]?.fileId&&m.annotationRevision===(selected[i]?.annotationRevision??0));
}

// Called inside the same database transaction as task submission, including
// generic task commands. No caller-supplied geometry or annotations are trusted.
export function prepareReconstructionResult(service,actor,task,artifact,version,created){
 if(busy(service,task))fail('重建模型正在生成，请等待完成后提交。');
 if(!taskExecutionReady(service.state,task))fail('请先开始当前重建任务再提交。');
 const selected=selection(artifact);
 if(!Array.isArray(selected)||!selected.length||selected.length>30||new Set(selected.map(s=>s?.fileId)).size!==selected.length||
    artifact.fileId&&artifact.fileId!==selected[0]?.fileId)fail('请选择有效的重建对象。',422);
 const files=selected.map(s=>workspaceFile(service,task,s?.fileId));
 if(files.some(f=>f.row.reconstruction?.external||f.row.reconstruction?.maskOnly))fail('外部模型未核验空间配准，蒙版预览也不能提交。',422);
 const models=files.map(({row},i)=>{
  const {key,annotations,...model}=workingModel(service.state,row);
  if(model.annotationRevision!==(selected[i].annotationRevision??0))fail('关联标注已有更新，请重新确认提交成果。');
  if(model.reconstruction?.sourceMaskId){
   const r=model.reconstruction
   const source=service.state.files.find(f=>f.taskId===task.id&&f.reconstruction?.maskId===r.sourceMaskId&&f.reconstruction.maskVersion===r.sourceMaskVersion)
   if(source)r.sourceMaskName=task.bench?.styles?.[source.id]?.name||source.reconstruction.objectName
  }
  return {...model,fileHash:key};
 });
 const uploaded=files.length===1?files[0]:combineModels(service,actor,task,files,created);
 if(!models[0].reconstruction)return {uploaded};
 const annotations=models.flatMap(m=>(service.state.reconstructionAnnotations?.[m.fileId]?.items||[]).filter(a=>a.deliver).map(a=>{
  if(a.taskId!==task.id||a.fileId!==m.fileId||a.fileHash!==m.fileHash||a.assetId!==m.reconstruction.assetId||a.seriesId!==m.reconstruction.seriesId)fail('关联标注与当前模型不匹配。');
  return {...structuredClone(a),sourceFileId:a.fileId,sourceFileHash:a.fileHash,fileId:uploaded.row.id,fileHash:uploaded.row.sha256,resultId:artifact.id,resultVersion:version};
 }));
 if(new Set(annotations.map(a=>a.id)).size!==annotations.length)fail('所选模型存在重复标注标识。',422);
 const {objectName,reconstruction,annotationRevision}=models[0];
 return {uploaded,snapshot:{objectName:models.length===1?objectName:'组合重建',reconstruction,annotationRevision,models,annotations}};
}

export function submitReconstruction(service,actor,input){
 service.reload();
 ownedTask(service,actor,input.id);
 return service.taskCommand(actor,{...input,action:'submit'},{requireFile:true});
}
