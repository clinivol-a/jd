import {assertTaskDesignAccess} from './designAccess.mjs';
import {storedFile,stlModel,publicFile} from './files.mjs';
const fail=(message,status)=>{throw Object.assign(Error(message),{status})};
export function currentReconstructionModel(state,task){
 if(task.stage!==0)return undefined;
 const files=(state.files||[]).filter(f=>f.taskId===task.id&&f.orderId===task.orderId&&f.ownerId===task.assignee&&f.purpose==='result'),file=files.find(f=>f.id===task.reconstructionModelId)||files.at(-1);
 return file?.type==='model/stl'?{fileId:file.id,name:file.name,key:file.sha256,reconstruction:file.reconstruction}:undefined;
}
function workspaceFile(service,actor,taskId,fileId){
 service.reload();service.actor(actor,'designer','projects:own');
 const task=service.state.tasks.find(t=>t.id===taskId&&t.assignee===actor.id&&t.stage===0);
 if(!task)fail('无此重建工程访问权限。',403);
 if(task.status!=='已完成')assertTaskDesignAccess(service,actor,task);
 if([...service.imaging?.reconstructionJobs?.values()||[]].some(e=>e.job.taskId===taskId))fail('重建模型正在生成，请等待完成后提交。',409);
 const current=currentReconstructionModel(service.state,task);
 if(!current)fail('当前工程尚未生成可提交的重建成果。',422);
 if(current.fileId!==fileId)fail('重建成果已有更新，请刷新工作区后重新提交。',409);
 return storedFile(service,fileId);
}
export function reconstructionModel(service,actor,taskId,fileId){const saved=workspaceFile(service,actor,taskId,fileId);return {file:publicFile(saved.row),model:stlModel(saved.bytes)};}
export function submitReconstruction(service,actor,input){
 if(input.artifact?.simulate!==true)workspaceFile(service,actor,input.id,input.artifact?.fileId);
 return service.taskCommand(actor,{...input,action:'submit'},{requireFile:true});
}
