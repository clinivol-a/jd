import{archiveGeneratedFile,storedFile,stlModel}from'./files.mjs';
import{formalArtifact,formalReference,assertReconstructionSnapshot,taskArtifact}from'./formalResults.mjs';
import{deliveryCandidate,deliveryWorldMesh,deliveryStl,deliveryCenter}from'../../src/cad/cadDelivery.mjs';
const fail=(message,status=422)=>{throw Object.assign(Error(message),{status})};
/** Runs inside taskCommand's existing transaction, including file and artifact linkage. */
export function prepareCadResult(service,actor,task,artifact,created){
 const p=artifact.cadProject,ids=artifact.objectIds;
 if(!p||p.schema!==1||p.taskId!==task.id||!Array.isArray(p.objects)||p.objects.length>150||!Array.isArray(p.features)||!Array.isArray(p.sketches)||JSON.stringify(p).length>20*1024*1024||new Set(p.objects.map(o=>o.id)).size!==p.objects.length)fail('CAD工程快照无效。');
 const upstream=service.state.tasks.find(t=>t.id===task.upstreamId&&t.orderId===task.orderId&&t.projectId===task.projectId),reference=formalArtifact(service.state,upstream);
 if(!reference||upstream.status!=='已完成'||reference.simulated||p.upstreamModelId!==reference.id||p.upstreamVersion!==reference.version)fail('CAD工程未关联当前订单的获批真实上游版本。',409);
 assertReconstructionSnapshot(reference);
 const source=storedFile(service,reference.fileId);if(source.row.sha256!==reference.fileHash)fail('上游模型文件校验失败。',409);
 if(!Array.isArray(ids)||!ids.length||ids.length>30||new Set(ids).size!==ids.length)fail('请至少选择一个有效设计实体。');
 const objects=ids.map(id=>p.objects.find(o=>o.id===id));if(objects.some(o=>!o||!deliveryCandidate(o)))fail('提交集合包含参考、辅助、无效或非封闭网格。');
 const origin=deliveryCenter(stlModel(source.bytes)),meshes=objects.map(o=>deliveryWorldMesh(o,origin)),rows=objects.map((o,i)=>{
  const file=archiveGeneratedFile(service,actor,task,Buffer.from(deliveryStl([meshes[i]])),o.name+'.stl',{cadObjectId:o.id},created);
  return {objectId:o.id,name:o.name,fileId:file.id,fileHash:file.sha256,size:file.size,triangles:meshes[i].indices.length/3,transform:{position:o.position,rotation:o.rotation||[0,0,0],scale:o.scale||[1,1,1]}};
 });
 const combined=archiveGeneratedFile(service,actor,task,Buffer.from(deliveryStl(meshes)),'CAD提交成果.stl',{cadCombined:true},created);
 return {uploaded:storedFile(service,combined.id),cad:{schema:1,project:structuredClone(p),objects:rows,submittedIds:[...ids],reference:formalReference(reference),origin,units:'mm',coordinateSystem:'LPS'}};
}
export function cadObjectModel(service,artifact,objectId){
 const c=artifact.cad;if(!c)return null;
 if(objectId==='jaw'){const file=storedFile(service,c.reference.fileId);if(file.row.sha256!==c.reference.fileHash)fail('参考模型校验失败。',409);return {model:stlModel(file.bytes),fileHash:file.row.sha256}}
 const delivered=c.objects.find(o=>o.objectId===objectId);if(delivered){const file=storedFile(service,delivered.fileId);if(file.row.sha256!==delivered.fileHash||file.row.taskId!==artifact.taskId)fail('对象文件关联校验失败。',409);return{model:stlModel(file.bytes),fileHash:file.row.sha256}}
 const object=c.project.objects.find(o=>o.id===objectId&&o.mesh&&!o.mesh.line);if(!object)fail('当前审核版本未包含此模型对象。',422);
 return{model:stlModel(Buffer.from(deliveryStl([deliveryWorldMesh(object,c.origin)]))),fileHash:artifact.fileHash};
}
export function cadPreview(service,artifact,canReadUpstream){
 if(!artifact.cad)return undefined;const c=artifact.cad,source=storedFile(service,c.reference.fileId);
 if(source.row.sha256!==c.reference.fileHash)fail('审核快照参考文件校验失败。',409);
 for(const row of c.objects){const f=storedFile(service,row.fileId);if(f.row.sha256!==row.fileHash||f.row.taskId!==artifact.taskId)fail('正式对象清单校验失败。',409)}
 const task=service.state.tasks.find(t=>t.id===artifact.taskId);
 const upstream=service.state.tasks.find(t=>t.id===task?.upstreamId&&t.orderId===task.orderId&&t.projectId===task.projectId);
 const a=upstream&&taskArtifact(service.state,upstream,c.reference);
 if(!a?.locked||a.reviewStatus!=='审核通过'||a.fileId!==c.reference.fileId||a.fileHash!==c.reference.fileHash||source.row.taskId!==upstream.id||source.row.orderId!==upstream.orderId)fail('上游正式成果版本校验失败。',409);
 assertReconstructionSnapshot(a);
 // Resolve the exact frozen upstream version for display only. Do not copy
 // its annotations into the CAD project, CAD delivery, or FEA input.
 const reference=structuredClone(canReadUpstream?.(c.reference)
  ? {...c.reference,name:a.name,locked:a.locked,reviewStatus:a.reviewStatus,models:a.models,reconstruction:a.reconstruction,annotations:a.annotations}
  : c.reference);
 return{...structuredClone(c),reference,referenceModel:stlModel(source.bytes),version:artifact.version,reviewStatus:artifact.reviewStatus,locked:!!artifact.locked};
}
