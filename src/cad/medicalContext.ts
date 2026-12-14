export type CadSourceRef={id:string;version:string;taskId:string;projectId:string;orderId:string;simulated?:boolean;fileId?:string;fileHash?:string}
export type CadTaskContext={id:string;orderId?:string;projectId?:string;businessNo?:string;projectNameId?:string;projectNameSnapshot?:string;upstreamTaskId?:string;upstreamApproved?:boolean;inputArtifact?:CadSourceRef;upstreamArtifact?:CadSourceRef;sharedBusiness?:boolean;approvedModel?:{id:string;version:string;name:string}}
export type CadLoadIssue={code:'waiting-upstream'|'missing-source'|'no-geometry'|'source-mismatch'|'model-read'|'network'|'webgl';title:string;detail:string;retryable:boolean}
export const cadLoadIssue=(code:CadLoadIssue['code'],detail:string):CadLoadIssue=>({code,detail,title:{'waiting-upstream':'等待上游审核','missing-source':'缺少上游成果','no-geometry':'上游成果不含可用三维模型','source-mismatch':'成果关联或版本不匹配','model-read':'模型读取失败',network:'网络或接口异常',webgl:'三维视图初始化失败'}[code],retryable:code==='network'||code==='model-read'})
export function medicalSource(task:CadTaskContext):{reference?:CadSourceRef;issue?:CadLoadIssue;error?:string}{
 const reference=task.inputArtifact||task.upstreamArtifact
 const fail=(code:CadLoadIssue['code'],detail:string)=>({reference,issue:cadLoadIssue(code,detail),error:detail})
 if(!task.sharedBusiness)return fail('missing-source','历史任务未提供可核验的上游成果关联，原工程保持不变。可从模型树载入STL。')
 if(!task.upstreamApproved)return fail('waiting-upstream','上游三维重建成果尚未审核通过，审核通过后将自动读取正式成果。')
 if(!reference)return fail('missing-source','尚未关联已审核的上游成果，请联系负责组长。可从模型树载入STL。')
 if(!reference.id||!reference.version||!task.orderId||!task.projectId||!task.upstreamTaskId||reference.orderId!==task.orderId||reference.projectId!==task.projectId||reference.taskId!==task.upstreamTaskId)return fail('source-mismatch','上游成果与当前订单、项目或来源任务不一致，请联系负责组长核对。')
 const formal=task.upstreamArtifact
 if(formal&&(reference.id!==formal.id||reference.version!==formal.version))return fail('source-mismatch','任务输入成果与当前上游正式成果版本不一致，已停止加载并保留原工程。')
 if(reference.simulated)return fail('no-geometry','上游成果不含可用于建模的真实几何。请提交有效STL并审核通过，或从模型树载入STL。')
 return {reference}
}
