import {DialogHint} from './DialogHint'
import {useCallback, useEffect, useRef, useState} from 'react'
import {Alert, Button, Dialog, InputNumber, Select} from 'tdesign-react'
import {unifiedRequest} from '../business/unifiedClient'
import {SavedReconstructionModel} from './SavedReconstructionModel'
import {objectLabel, type AnnotationView, type ReconstructionObject} from './engineeringAnnotations'
import type {SourceVolume} from './sourceImaging.mjs'

export type ReconstructionStatus = {
  masks?:ReconstructionObject[];revision?:number;canUndo?:boolean;canRedo?:boolean
  waitingForSeries?:boolean
  model?: ReconstructionObject
  models?: ReconstructionObject[]
  job?: {id:string; seriesId?:string; status:string; error?:string}
}
type Parameters = {method:string; threshold?:number}

// The tree, viewport and properties all consume this same task/asset/series state.
export function useAutomaticReconstruction(taskId:string, volume?:SourceVolume) {
  const assetId=volume?.remote?.assetId, seriesId=volume?.remote?.seriesId
  const key=JSON.stringify([taskId,assetId,seriesId])
  const [state,setState]=useState<ReconstructionStatus & {key:string; loading?:boolean; error?:string}>({key:''})
  const [retry,setRetry]=useState(0)
  const request=useRef(0)
  const generate=useCallback(async (parameters?:Parameters) => {
    if(!assetId || !seriesId) return
    const revision=++request.current
    const current=()=>revision===request.current
    const query=new URLSearchParams({taskId,seriesId})
    setState(prev=>({...(prev.key===key?prev:{key}),loading:true,error:''}))
    try {
      let next=parameters ? undefined : await unifiedRequest<ReconstructionStatus>('reconstruction-status?'+query)
      if(!current()) return
      while(next?.waitingForSeries) {
        setState({key,...next,loading:true})
        await new Promise(resolve=>setTimeout(resolve,1250))
        if(!current()) return
        next=await unifiedRequest<ReconstructionStatus>('reconstruction-status?'+query)
        if(!current()) return
      }
      if(parameters) {
        next=await unifiedRequest<ReconstructionStatus>('reconstruction-generate',{taskId,assetId,seriesId,...(parameters??{method:'auto'})})
      }
      if(!current()||!next) return
      while(next.job?.status==='processing') {
        const processing=next
        setState(prev=>({...prev,...processing,key,loading:false}))
        await new Promise(resolve=>setTimeout(resolve,1250))
        if(!current()) return
        next=await unifiedRequest<ReconstructionStatus>('reconstruction-status?'+query)
        if(!current()) return
      }
      if(next.model?.reconstruction && (next.model.reconstruction.assetId!==assetId || next.model.reconstruction.seriesId!==seriesId))
        throw Error('重建模型与当前影像不匹配，请重新读取。')
      setState({key,...next})
    } catch(e) {
      if(current()) setState(prev=>({...prev,key,loading:false,job:undefined,error:(e as Error).message}))
    }
  },[key,assetId,seriesId,taskId])
  useEffect(()=>{
    void generate()
    return ()=>{request.current++}
  },[generate,retry])
  const current=state.key===key && assetId ? state : undefined
  const [picked,pick]=useState<Record<string,string>>({})
  const model=current?.models?.find(m=>m.fileId===picked[key]&&m.reconstruction?.seriesId===seriesId)??current?.model
  const update=(saved:ReconstructionObject)=>setState(prev=>prev.key===key
    ? {...prev,model:saved,models:prev.models?.map(m=>m.fileId===saved.fileId?saved:m)} : prev)
  const updateStyle=(fileId:string,style:NonNullable<ReconstructionObject['style']>,revision:number)=>{
    const merge=(row:ReconstructionObject)=>row.fileId===fileId?{...row,style:{...row.style,...style}}:row
    setState(prev=>prev.key!==key||(prev.revision??0)>revision?prev:{
      ...prev,revision,canUndo:true,canRedo:false,
      model:prev.model&&merge(prev.model),masks:prev.masks?.map(merge),models:prev.models?.map(merge),
    })
  }
  return {model,updateStyle,pick:(id:string)=>pick(prev=>({...prev,[key]:id})),masks:current?.masks||[],revision:current?.revision??0,canUndo:current?.canUndo,canRedo:current?.canRedo,models:current?.models || (model?[model]:[]),update,generate,
    retry:()=>setRetry(n=>n+1),busy:!!assetId&&(!current||!!current.loading||current.job?.status==='processing'),
    error:current?.error||current?.job?.error,failed:current?.job?.status==='failed',job:current?.job}
}
export type Generation=ReturnType<typeof useAutomaticReconstruction>

export default function AutomaticReconstruction({taskId,volume,generation,engineering,blocked,onParameterDraft}:{
  taskId:string; volume:SourceVolume; generation:Generation; engineering?:AnnotationView; blocked?:boolean; onParameterDraft?:(open:boolean)=>void
}){
  const {model,busy,job,error,failed,generate,retry}=generation
  const [parameters,setParameters]=useState(false),[method,setMethod]=useState('auto'),[threshold,setThreshold]=useState<number>()
  useEffect(()=>{
    if(!parameters)return
    onParameterDraft?.(true)
    return ()=>onParameterDraft?.(false)
  },[parameters,onParameterDraft])
  const open=()=>{
    const method=model?.reconstruction?.method,threshold=model?.reconstruction?.threshold
    setMethod(method&&['auto','bone','outer'].includes(method)?method:'auto')
    setThreshold(typeof threshold==='number'&&Number.isFinite(threshold)?threshold:undefined)
    setParameters(true)
  }
  return <>
    <div className="reconstruction-model-container" data-auto-reconstruction={job?.status||'initial'}>
      {model?<SavedReconstructionModel key={model.fileId} taskId={taskId} file={model} engineering={engineering}/>
        :<div className="source-view-empty" role="status"><p>{busy?'正在生成基础模型…':'尚无分割结果'}</p></div>}
    </div>
    {error&&<div className="reconstruction-generation-error"><Alert theme="error" message={error} operation={<Button variant="text" onClick={()=>failed?void generate({method:'auto'}):retry()}>重试</Button>}/></div>}
    <div className="reconstruction-generation-status">
      <span role="status">{busy?'正在生成…':model?objectLabel(model):''}</span>
      <Button tag="button" size="small" variant="text" disabled={busy||blocked} onClick={open}>重建参数</Button>
    </div>
    <Dialog visible={parameters} header="基础重建参数" width={480}
      confirmBtn={{content:'重新生成',loading:busy,disabled:busy||blocked}} cancelBtn={{content:'取消',disabled:busy}}
      onClose={()=>{if(!busy)setParameters(false)}} onConfirm={()=>{setParameters(false);void generate({method,threshold})}}>
      <DialogHint>选择模型类型和分割阈值，重新生成基础模型。</DialogHint>
      <div className="reconstruction-generation-fields">
        {!!model?.annotations?.length&&<Alert theme="info" message="新模型不会沿用旧模型的标注。已提交的版本不受影响。"/>}
        <label><span>模型类型</span><Select value={method} options={[{value:'auto',label:'自动选择'},{value:'bone',label:'骨组织'},{value:'outer',label:'组织外形'}]} onChange={v=>{setMethod(String(v));setThreshold(undefined)}}/></label>
        <label><span>分割阈值 / {volume.modality==='CT'?'HU':'灰度'}</span><InputNumber aria-label="重建阈值" value={threshold??''} placeholder="自动" min={-10000} max={10000} onChange={v=>setThreshold(typeof v==='number'?v:undefined)}/></label>
      </div>
    </Dialog>
  </>
}
