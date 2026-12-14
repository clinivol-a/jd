import{cadObjectModel}from'./cadResults.mjs';
import{formalArtifact}from'./formalResults.mjs';import{resultPreview}from'./professionalReview.mjs';import{assertTaskDesignAccess}from'./designAccess.mjs';import{orderAssignmentReady}from'./orderAssignment.mjs';
const fail=(message,status)=>{throw Object.assign(Error(message),{status})};
export function taskInputPreview(service,actor,taskId){
 service.reload();service.actor(actor,'designer','projects:own');const t=service.state.tasks.find(t=>t.id===taskId&&t.assignee===actor.id);
 if(!t||t.stage!==2)fail('无此有限元任务权限。',403);assertTaskDesignAccess(service,actor,t);
 if(!orderAssignmentReady(service.state,t.orderId)||!['进行中','审核退回','待审核','已完成'].includes(t.status))fail('任务尚未具备执行条件。',409);
 const upstream=service.state.tasks.find(u=>u.id===t.upstreamId&&u.orderId===t.orderId&&u.projectId===t.projectId),a=formalArtifact(service.state,upstream);
 if(!a||a.stage!==1||a.simulated||upstream.status!=='已完成'||t.inputArtifact?.id!==a.id||t.inputArtifact?.version!==a.version)fail('等待当前订单CAD正式成果审核通过并关联。',409);
 const preview=resultPreview(service,actor,a.id,a.version),{cad:engineeringSnapshot,...artifact}=preview.artifact;
 const objects=a.cad?.objects,models=objects?.map(o=>({...o,model:cadObjectModel(service,a,o.objectId).model}))||[{objectId:a.id,name:a.name,fileId:a.fileId,fileHash:a.fileHash,model:preview.model}];
 return{artifact,file:preview.file,model:preview.model,models,...(objects?{cad:{objects,submittedIds:a.cad.submittedIds,units:a.cad.units,coordinateSystem:a.cad.coordinateSystem}}:{}),source:{orderId:t.orderId,taskId:t.id,upstreamTaskId:upstream.id,resultId:a.id,version:a.version,fileId:a.fileId,fileHash:a.fileHash,units:a.cad?.units||'mm',coordinateSystem:a.cad?.coordinateSystem||'LPS'}};
}
