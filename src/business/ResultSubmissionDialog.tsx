import {measurement,type EngineeringAnnotation} from '../reconstruction/engineeringAnnotations'
import {Alert,Button,Checkbox,Dialog,Empty,Loading} from 'tdesign-react'
import './resultSubmission.css'
export type SubmissionItem={id:string;name:string;reason?:string;detail?:string}
/** One confirmation pattern for confirmed engineering models from either discipline. */
export default function ResultSubmissionDialog({items,annotations,selected,onSelection,busy=false,loading=false,error='',onRetry,onInspect,onConfirm,onClose}:{items:SubmissionItem[];annotations?:EngineeringAnnotation[];selected:string[];onSelection:(ids:string[])=>void;busy?:boolean;loading?:boolean;error?:string;onRetry?:()=>void;onInspect?:(id:string)=>void;onConfirm:()=>void;onClose:()=>void}){
 return <Dialog visible header="确认提交成果" width={480} placement="center" confirmBtn={{tag:'button',content:annotations?'确认提交':'确认提交审核',theme:'primary',loading:busy,disabled:busy||loading||!selected.length}} cancelBtn={{tag:'button',content:'取消',disabled:busy}} onConfirm={onConfirm} onClose={()=>{if(!busy)onClose()}} closeOnEscKeydown={!busy} closeOnOverlayClick={false}>
  <div className="result-submission-content">
   {error&&<Alert theme="error" message={error} operation={onRetry?<Button variant="text" onClick={onRetry}>重新读取</Button>:undefined}/>}
   <p>{annotations?'请选择本次需要提交医生审核的三维模型。审核通过后，所选模型将作为后续设计阶段的依据。':'所选模型将生成正式审核版本并提交医生审核。'}</p>
   {loading?<Loading loading size="small" text="正在读取成果…"/>:items.length?<div className="result-submission-objects" role="group" aria-label="提交模型">{items.map(item=><div key={item.id} className="result-submission-item"><Checkbox checked={!item.reason&&selected.includes(item.id)} disabled={busy||!!item.reason} onChange={checked=>onSelection(checked?[...selected,item.id]:selected.filter(id=>id!==item.id))}>{item.name}</Checkbox>{item.detail&&<small className="submission-source">{item.detail}</small>}{item.reason&&<div className="result-submission-reason"><span>{item.reason}</span>{onInspect&&<Button tag="button" variant="text" theme="primary" disabled={busy} onClick={()=>onInspect(item.id)}>检查网格</Button>}</div>}</div>)}</div>:<Empty title="暂无可提交模型" description="请先生成并确认有效模型。"/>}
   {!!annotations?.length&&<details className="submission-annotations">
     <summary>关联标注：{annotations.length} 项</summary>
     {annotations.map(a=><div key={a.id}><span>{a.name}</span><span>{measurement(a)}</span></div>)}
   </details>}
  </div>
 </Dialog>
}
