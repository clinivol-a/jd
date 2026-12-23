const validTime=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const same=(a,b)=>a.id===b.id&&a.version===b.version;
export function taskArtifact(state,task,ref){
 return ref&&state.artifacts.find(a=>same(a,ref)&&a.taskId===task.id&&a.projectId===task.projectId&&a.orderId===task.orderId&&(a.stage===undefined||a.stage===task.stage));
}
function approvalEvidence(state,task,a){
 const review=state.events.find(e=>e.type==='review-pass'&&e.taskId===task.id&&e.orderId===a.orderId&&e.resultId===a.id&&e.resultVersion===a.version&&validTime(e.at));
 const at=a.reviewedAt||review?.at||task.approvedModel?.approvedAt;
 return validTime(at)&&a.reviewStatus==='审核通过'?{at,by:a.reviewerId||review?.actorId||null}:null;
}
/** Freeze only an existing, exactly related official selection with approval evidence.
 * This compatibility step does not create or rewrite any review/lock audit event. */
export function restoreFormalLocks(state){
 let changed=false;
 for(const task of state.tasks){const a=taskArtifact(state,task,task.approvedModel),e=a&&approvalEvidence(state,task,a);if(!a||!e||a.locked===true)continue;
  if(a.locked===false||a.lockedAt)continue;
  a.locked=true;a.lockedAt=e.at;a.lockedBy=e.by;a.lockOrigin='existing-approved-selection';changed=true;
 }return changed;
}
export function formalArtifact(state,task){
 const a=task&&taskArtifact(state,task,task.approvedModel);
 return a?.locked===true&&a.reviewStatus==='审核通过'&&validTime(a.lockedAt)?a:null;
}
// Approval metadata may change, but the reviewed model and all of its
// delivered annotations are fixed at submission, including returned versions.
function submittedContent(a){
 return JSON.stringify([a.taskId,a.projectId,a.orderId,a.stage,a.fileId,a.fileHash,a.name,a.objectName,a.reconstruction,a.models,a.annotationRevision,a.annotations,a.isFea,a.fea,a.isPrint,a.print]);
}
export function assertReconstructionSnapshot(a){
 if(!a.reconstruction)return;
 const matches=a.models?.length&&Array.isArray(a.annotations)&&a.annotations.every(mark=>
  mark.deliver&&mark.resultId===a.id&&mark.resultVersion===a.version&&mark.taskId===a.taskId&&mark.fileId===a.fileId&&mark.fileHash===a.fileHash&&
  mark.units==='mm'&&mark.coordinateSystem==='LPS'&&a.models.some(m=>m.fileId===mark.sourceFileId&&m.fileHash===mark.sourceFileHash&&
   m.reconstruction.assetId===mark.assetId&&m.reconstruction.seriesId===mark.seriesId));
 if(!matches)throw Object.assign(Error('重建成果与版本标注清单不匹配。'),{status:409});
}
export function guardFormalVersions(before,after){
 for(const a of before.artifacts.filter(a=>(a.reconstruction||a.fea||a.print)&&!a.locked)){
  const next=after.artifacts.find(r=>same(r,a));
  if(!next||submittedContent(a)!==submittedContent(next))throw Object.assign(Error(a.print?'已提交的打印方案、切片和报告不可覆盖或删除。':a.fea?'已提交的分析条件、结果和报告不可覆盖或删除。':'已提交的模型和标注不可覆盖或删除，请提交新版本。'),{status:409});
 }
 for(const a of before.artifacts.filter(a=>a.locked===true)){
  const next=after.artifacts.find(r=>same(r,a));
  if(!next||JSON.stringify(next)!==JSON.stringify(a))throw Object.assign(Error('正式锁定成果不可覆盖或删除，请提交新版本。'),{status:409});
 }
}
export const formalReference=a=>({id:a.id,version:a.version,taskId:a.taskId,projectId:a.projectId,orderId:a.orderId,...(a.fileId?{fileId:a.fileId,fileHash:a.fileHash}:{}),...(a.print?{isPrint:true}:{}),...(a.fea?{isFea:true,cadSource:structuredClone(a.fea.source),data:structuredClone(a.fea.data)}:{}),...(a.simulated?{simulated:true,submissionKind:'simulation'}:{})});
