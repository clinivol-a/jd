import {cadObjectModel} from './cadResults.mjs'
import {formalArtifact} from './formalResults.mjs'
import {resultPreview} from './professionalReview.mjs'
import {assertTaskDesignAccess} from './designAccess.mjs'
import {taskAvailable} from './orderAssignment.mjs'
import {printSource} from './printArchive.mjs'
import {fail} from './feaArchive.mjs'
import {stlModel} from './files.mjs'

export function taskInputPreview(service,actor,taskId){
  service.reload()
  service.actor(actor,'designer','projects:own')
  const t=service.state.tasks.find(t=>t.id===taskId&&t.assignee===actor.id)
  if(!t||![2,3].includes(t.stage))fail('无此专业任务权限。',403)
  assertTaskDesignAccess(service,actor,t)
  if(!['进行中','审核退回','待审核','已完成'].includes(t.status)&&!(t.status==='未开始'&&taskAvailable(service.state,t)))fail('任务尚未具备执行条件。')
  const upstream=service.state.tasks.find(u=>u.id===t.upstreamId&&u.orderId===t.orderId&&u.projectId===t.projectId)
  const official=formalArtifact(service.state,upstream),ref=t.inputArtifact
  if(!official||official.simulated||upstream.status!=='已完成'||ref?.id!==official.id||ref.version!==official.version)
    fail('等待当前订单上游正式成果审核通过并关联。')
  if(t.stage===2){
    if(official.stage!==1)fail('等待当前订单CAD正式成果审核通过并关联。')
    const preview=resultPreview(service,actor,official.id,official.version)
    return cadInput(service,t,official,preview.file,preview.model)
  }
  const {cad,file,fea}=printSource(service,t)
  return {...cadInput(service,t,cad,{...file.file,sha256:file.row.sha256},stlModel(file.bytes)),...(fea?{fea}:{})}
}

function cadInput(service,t,a,file,model){
  const {cad,...artifact}=a
  const objects=cad?.objects
  const models=objects?.map(o=>({...o,model:cadObjectModel(service,a,o.objectId).model}))||
    [{objectId:a.id,name:a.name,fileId:a.fileId,fileHash:a.fileHash,model}]
  return {artifact,file,model,models,...(objects?{cad:{objects,submittedIds:cad.submittedIds,units:cad.units,coordinateSystem:cad.coordinateSystem}}:{}),
    source:{orderId:t.orderId,taskId:t.id,upstreamTaskId:a.taskId,resultId:a.id,version:a.version,
      fileId:a.fileId,fileHash:a.fileHash,units:cad?.units||'mm',coordinateSystem:cad?.coordinateSystem||'LPS'}}
}
