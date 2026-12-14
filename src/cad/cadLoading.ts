import type {PreviewModel} from '../sales/business/ReadOnlyModel'
import {cadLoadIssue} from './medicalContext'
import type {CadSourceRef,CadLoadIssue} from './medicalContext'
import type{CadProject}from'./cadProject';
export type CadReviewData={project:CadProject;reference:CadSourceRef;referenceModel:PreviewModel;submittedIds:string[];objects:{objectId:string;name:string;fileId:string;fileHash:string}[];version:string;reviewStatus:string;locked:boolean};
export async function readCadReview(reference:{id:string;version:string},signal:AbortSignal):Promise<{model:PreviewModel;cad?:CadReviewData}>{
 const response=await fetch('/api/admin/business/result-preview?'+new URLSearchParams({resultId:reference.id,version:reference.version}),{credentials:'same-origin',signal}),data=await response.json();
 if(!response.ok)throw Error(data.error||'审核模型读取失败。');if(data.artifact?.id!==reference.id||data.artifact?.version!==reference.version||!data.model)throw Error('审核成果版本或模型数据不匹配。');
 return {model:data.cad?.referenceModel||data.model,cad:data.cad};
}
export class CadModelFailure extends Error{
 constructor(public issue:CadLoadIssue){super(issue.detail)}
}
/** Read only: the server retains authorization, file hashes and exact result/version checks. */
export async function readCadPreview(reference:Pick<CadSourceRef,'id'|'version'> & Partial<CadSourceRef>,signal:AbortSignal,formal=true):Promise<PreviewModel>{
 let response:Response
 try{response=await fetch('/api/admin/business/result-preview?'+new URLSearchParams({resultId:reference.id,version:reference.version}),{credentials:'same-origin',signal})}
 catch(error){if(signal.aborted)throw error;throw new CadModelFailure(cadLoadIssue('network','无法连接成果预览服务，请检查连接后重试。'))}
 let data:{artifact?:CadSourceRef & {locked?:boolean;reviewStatus?:string};model?:PreviewModel;file?:{id:string;sha256:string};error?:string}
 try{data=await response.json()}catch{throw new CadModelFailure(cadLoadIssue('network','成果预览接口未返回有效数据，请重试或联系技术人员。'))}
 if(!response.ok){const code=response.status===409?'source-mismatch':response.status===404?'missing-source':[413,422].includes(response.status)?'no-geometry':response.status===401||response.status===403?'source-mismatch':'network';throw new CadModelFailure(cadLoadIssue(code,data.error||'成果预览接口异常，请重试。'))}
 const a=data.artifact
 if(reference.fileId&&(a?.fileId!==reference.fileId||a?.fileHash!==reference.fileHash||data.file?.id!==reference.fileId||data.file?.sha256!==reference.fileHash))throw new CadModelFailure(cadLoadIssue('source-mismatch','正式模型文件或校验值与任务输入不一致。'))
 if(!a||a.id!==reference.id||a.version!==reference.version||['taskId','projectId','orderId'].some(k=>reference[k as keyof CadSourceRef]&&a[k as keyof CadSourceRef]!==reference[k as keyof CadSourceRef])||formal&&(!a.locked||a.reviewStatus!=='审核通过'))throw new CadModelFailure(cadLoadIssue('source-mismatch','预览返回的成果身份、版本或审核状态与任务输入不一致，已停止加载。'))
 if(a.simulated||!data.model)throw new CadModelFailure(cadLoadIssue('no-geometry','当前成果未包含可用于CAD的真实三维网格，请核对上游成果文件。'))
 const m=data.model
 if(!Array.isArray(m.positions)||m.positions.length<9||m.positions.length%3||!m.positions.every(Number.isFinite)||!Array.isArray(m.indices)||!m.indices.length||m.indices.length%3||!m.indices.every(n=>Number.isInteger(n)&&n>=0&&n<m.positions.length/3))throw new CadModelFailure(cadLoadIssue('model-read','成果网格数据无法读取，请重试；若持续出现，请检查原始STL文件。'))
 return m
}
export function cadSceneIssue(error:unknown):CadLoadIssue{
 if(error instanceof CadModelFailure)return error.issue
 const detail=error instanceof Error?error.message:String(error)
 return cadLoadIssue(/webgl|context|gpu/i.test(detail)?'webgl':'model-read',detail||'模型读取失败，请重试。')
}
