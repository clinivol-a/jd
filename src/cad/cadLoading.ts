import type {PreviewModel} from '../sales/business/ReadOnlyModel'
import {cadLoadIssue} from './medicalContext'
import type {CadSourceRef,CadLoadIssue} from './medicalContext'
import type{CadProject}from'./cadProject';
import type {EngineeringAnnotation, ReconstructionSource} from '../reconstruction/engineeringAnnotations'

type ReconstructionResult = CadSourceRef & {
  locked?: boolean
  reviewStatus?: string
  name?: string
  reconstruction?: ReconstructionSource
  models?: {fileId:string; fileHash:string; name:string; reconstruction:ReconstructionSource}[]
  annotations?: (EngineeringAnnotation & {sourceFileHash?:string})[]
}
export type CadAnnotation = EngineeringAnnotation & {sourceName?: string}
type CadReference = {model:PreviewModel; annotations:CadAnnotation[]; name?:string}
export type CadReviewData={project:CadProject;reference:ReconstructionResult;referenceModel:PreviewModel;submittedIds:string[];objects:{objectId:string;name:string;fileId:string;fileHash:string}[];version:string;reviewStatus:string;locked:boolean};
export async function readCadReview(reference:{id:string;version:string},signal:AbortSignal,expected?:CadSourceRef):Promise<{model:PreviewModel;cad?:CadReviewData;annotations:CadAnnotation[]}>{
 const response=await fetch('/api/admin/business/result-preview?'+new URLSearchParams({resultId:reference.id,version:reference.version}),{credentials:'same-origin',signal}),data=await response.json();
 if(!response.ok)throw Error(data.error||'审核模型读取失败。');if(data.artifact?.id!==reference.id||data.artifact?.version!==reference.version||!data.model)throw Error('审核成果版本或模型数据不匹配。');
 const cad:CadReviewData|undefined=data.cad
 if(cad && expected && (!matchesSource(cad.reference,expected) || cad.project.upstreamModelId!==expected.id ||
    cad.project.upstreamVersion!==expected.version || expected.fileHash && cad.referenceModel.resultKey!==expected.fileHash))
   throw new CadModelFailure(cadLoadIssue('source-mismatch','CAD 工程关联的参考模型与本次上游正式成果不一致。'))
 return {model:cad?.referenceModel||data.model,cad,annotations:cad && expected ? deliveredAnnotations(cad.reference,cad.referenceModel) : []};
}
export class CadModelFailure extends Error{
 constructor(public issue:CadLoadIssue){super(issue.detail)}
}
type ExpectedSource = Pick<CadSourceRef,'id'|'version'> & Partial<CadSourceRef>
function matchesSource(actual:CadSourceRef,expected:ExpectedSource) {
 return (['id','version','taskId','projectId','orderId','fileId','fileHash'] as const)
   .every(key => !expected[key] || actual[key] === expected[key])
}

// Never borrow marks from a live workspace, an earlier submission or a different
// source mesh. A combined STL keeps each mark's original object and series.
function deliveredAnnotations(source:ReconstructionResult, model:PreviewModel):CadAnnotation[] {
 if (!source.locked || source.reviewStatus !== '审核通过' || !source.fileId || !source.fileHash ||
     model.resultKey !== source.fileHash || !Array.isArray(source.annotations)) return []
 const seen = new Set<string>()
 return source.annotations.flatMap(item => {
   if (item?.deliver !== true || !item.id || seen.has(item.id) || typeof item.name !== 'string' || !item.name.trim() ||
       item.resultId !== source.id || item.resultVersion !== source.version || item.taskId !== source.taskId ||
       item.fileId !== source.fileId || item.fileHash !== source.fileHash ||
       item.coordinateSystem !== 'LPS' || item.units !== 'mm') return []
   const origin = source.models?.find(m => m.fileId === item.sourceFileId && m.fileHash === item.sourceFileHash)
   if (source.models?.length && !origin) return []
   const imaging = origin?.reconstruction || source.reconstruction
   if (!imaging || imaging.coordinateSystem !== 'LPS' || imaging.units !== 'mm' ||
       item.assetId !== imaging.assetId || item.seriesId !== imaging.seriesId) return []
   const {type,points,unit,value} = item
   if (!Array.isArray(points) || !points.every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) ||
       (type === 'boundary' ? points.length < 3 : points.length !== ({point:1,line:2,distance:2,angle:3})[type]) ||
       (type === 'distance' || type === 'angle') && (!Number.isFinite(value) || unit !== (type === 'angle' ? '°' : 'mm'))) return []
   seen.add(item.id)
   return [{...item, sourceName:origin?.name || source.name}]
 })
}

export async function readCadPreview(reference:ExpectedSource,signal:AbortSignal,formal=true):Promise<PreviewModel>{
 return (await readCadReference(reference,signal,formal)).model
}
/** Read only: the server retains authorization, file hashes and exact result/version checks. */
export async function readCadReference(reference:ExpectedSource,signal:AbortSignal,formal=true):Promise<CadReference>{
 let response:Response
 try{response=await fetch('/api/admin/business/result-preview?'+new URLSearchParams({resultId:reference.id,version:reference.version}),{credentials:'same-origin',signal})}
 catch(error){if(signal.aborted)throw error;throw new CadModelFailure(cadLoadIssue('network','无法连接成果预览服务，请检查连接后重试。'))}
 let data:{artifact?:ReconstructionResult;model?:PreviewModel;file?:{id:string;sha256:string;name?:string};error?:string}
 try{data=await response.json()}catch{throw new CadModelFailure(cadLoadIssue('network','成果预览接口未返回有效数据，请重试或联系技术人员。'))}
 if(!response.ok){const code=response.status===409?'source-mismatch':response.status===404?'missing-source':[413,422].includes(response.status)?'no-geometry':response.status===401||response.status===403?'source-mismatch':'network';throw new CadModelFailure(cadLoadIssue(code,data.error||'成果预览接口异常，请重试。'))}
 const a=data.artifact
 if(reference.fileId&&(a?.fileId!==reference.fileId||a?.fileHash!==reference.fileHash||data.file?.id!==reference.fileId||data.file?.sha256!==reference.fileHash))throw new CadModelFailure(cadLoadIssue('source-mismatch','正式模型文件或校验值与任务输入不一致。'))
 if(!a||!matchesSource(a,reference)||formal&&(!a.locked||a.reviewStatus!=='审核通过'))throw new CadModelFailure(cadLoadIssue('source-mismatch','预览返回的成果身份、版本或审核状态与任务输入不一致，已停止加载。'))
 if(a.simulated||!data.model)throw new CadModelFailure(cadLoadIssue('no-geometry','当前成果未包含可用于CAD的真实三维网格，请核对上游成果文件。'))
 const m=data.model
 if(a.fileHash && m.resultKey!==a.fileHash)throw new CadModelFailure(cadLoadIssue('source-mismatch','成果网格与正式文件校验值不一致。'))
 if(!Array.isArray(m.positions)||m.positions.length<9||m.positions.length%3||!m.positions.every(Number.isFinite)||!Array.isArray(m.indices)||!m.indices.length||m.indices.length%3||!m.indices.every(n=>Number.isInteger(n)&&n>=0&&n<m.positions.length/3))throw new CadModelFailure(cadLoadIssue('model-read','成果网格数据无法读取，请重试；若持续出现，请检查原始STL文件。'))
 return {model:m,annotations:deliveredAnnotations(a,m),name:data.file?.name||a.name}
}
export function cadSceneIssue(error:unknown):CadLoadIssue{
 if(error instanceof CadModelFailure)return error.issue
 const detail=error instanceof Error?error.message:String(error)
 return cadLoadIssue(/webgl|context|gpu/i.test(detail)?'webgl':'model-read',detail||'模型读取失败，请重试。')
}
