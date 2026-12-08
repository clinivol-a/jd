// Each opinion is released by its exact-version return; published opinions survive resubmission.
export function resultFeedbackReturned(state,taskId,resultId,resultVersion){
 return state.events.some(e=>e.type==='review-return'&&e.taskId===taskId&&e.resultId===resultId&&e.resultVersion===resultVersion);
}
export function taskFeedbackAvailable(state,task){
 if(!task)return false;
 return state.artifacts.some(a=>a.taskId===task.id&&a.orderId===task.orderId&&a.projectId===task.projectId&&resultFeedbackReturned(state,task.id,a.id,a.version));
}
export function taskTextReviews(state,task){
 return state.events.filter(e=>e.type==='review-return'&&e.taskId===task.id&&e.orderId===task.orderId&&typeof e.reason==='string'&&e.reason.trim()&&state.artifacts.some(a=>a.id===e.resultId&&a.version===e.resultVersion&&a.taskId===task.id&&a.orderId===task.orderId&&a.projectId===task.projectId)).map(e=>({reviewId:e.id,orderId:e.orderId,taskId:e.taskId,submissionId:e.resultId,version:e.resultVersion,time:e.at,actor:e.actor,status:'审核退回',note:e.reason,reviewerIdentity:{id:e.actorId,name:e.actor,role:e.role==='doctor'?'医生':'专业审核人'}}));
}
export function designerFeedbackEventVisible(state,event){
 if(!event.type?.startsWith('review-comment-'))return true;
 const task=state.tasks.find(t=>t.id===event.taskId);
 return taskFeedbackAvailable(state,task)&&resultFeedbackReturned(state,event.taskId,event.resultId,event.resultVersion);
}
