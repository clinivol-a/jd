import {useEffect, useRef, useState} from 'react'
import {clientId} from '../utils/clientId.mjs'
import {unifiedRequest} from '../business/unifiedClient'
import type {Vec3} from '../review/types'
import {annotationLabels, type AnnotationKind, type AnnotationView, type EngineeringAnnotation, type ReconstructionObject} from './engineeringAnnotations'

export const annotationPointCounts={point:1,line:2,distance:2,angle:3,boundary:3}
type Draft={type:AnnotationKind;points:Vec3[]}
type Failure={message:string;attempt:EngineeringAnnotation[]}
export function useEngineeringAnnotations(taskId:string, model:ReconstructionObject|undefined, writable:boolean,
  onSaved:(model:ReconstructionObject)=>void, versionKey:string, onLocate:()=>void) {
  const scope=JSON.stringify([taskId,model?.fileId,versionKey])
  const active=useRef(scope),flight=useRef(false)
  const [selection,setSelection]=useState<{id?:string;request:number}>({request:0})
  const [draft,setDraft]=useState<Draft>()
  const [saving,setSaving]=useState(false), [failure,setFailure]=useState<Failure>()
  const annotations=model?.annotations||[]
  const canEdit=!!model?.reconstruction&&writable&&!saving&&!failure
  useEffect(()=>{
    active.current=scope
    flight.current=false
    setDraft(undefined);setSaving(false);setFailure(undefined);setSelection({request:0})
    return ()=>{active.current=''}
  },[scope])
  const cancel=()=>setDraft(undefined)
  useEffect(()=>{
    if(!draft)return
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setDraft(undefined)}
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[draft])
  const select=(id?:string)=>{
    cancel()
    setSelection(previous=>({id,request:id?previous.request+1:0}))
    if(id)onLocate()
  }
  const persist=async (rows:EngineeringAnnotation[],id?:string)=>{
    if(!writable||!model||flight.current||active.current!==scope)return
    flight.current=true
    setSaving(true);setFailure(undefined);cancel()
    try {
      const saved=await unifiedRequest<{model:ReconstructionObject}>('reconstruction-annotations',{
        taskId,fileId:model.fileId,annotationRevision:model.annotationRevision??0,
        annotations:rows.map(({id,type,name,points,deliver,color,note})=>({id,type,name,points,deliver,color,note})),
      })
      if(active.current!==scope)return
      onSaved(saved.model)
      setSelection(prev=>({...prev,id}))
    } catch(error) {
      if(active.current===scope)setFailure({message:(error as Error).message,attempt:rows})
    } finally {
      if(active.current===scope){flight.current=false;setSaving(false)}
    }
  }
  const start=(type:AnnotationKind)=>{
    if(!canEdit)return
    setSelection(prev=>({request:prev.request}))
    setDraft({type,points:[]})
  }
  const finish=({type,points}:Draft)=>{
    if(points.length<annotationPointCounts[type])return
    const id=clientId()
    let name=annotationLabels[type],n=1
    while(annotations.some(a=>a.name===name))name=annotationLabels[type]+' '+(++n)
    void persist([...annotations,{id,type,points,name,deliver:true}],id)
  }
  const pick=(point:Vec3)=>{
    if(!draft||!canEdit)return
    const next={...draft,points:[...draft.points,point]}
    if(next.type!=='boundary'&&next.points.length===annotationPointCounts[next.type])finish(next)
    else setDraft(next)
  }
  const selectedId=selection.id
  const overlay:AnnotationView={
    annotations:draft?.points.length?[...annotations,{...draft,id:'draft',name:'',deliver:false}]:annotations,
    selectedId:draft?'draft':selectedId,focusRequest:selection.request,onSelect:select,
    onPick:draft&&canEdit?pick:undefined,
  }
  return {annotations,selected:annotations.find(row=>row.id===selectedId),overlay,canEdit,writable,saving,draft,start,select,cancel,
    finish:()=>draft&&finish(draft),error:failure?.message,retry:()=>failure&&persist(failure.attempt,selectedId),
    discard:()=>setFailure(undefined),
    remove:(id:string)=>persist(annotations.filter(item=>item.id!==id)),
    change:(id:string,patch:Partial<Pick<EngineeringAnnotation,'name'|'deliver'|'color'|'note'>>)=>
      persist(annotations.map(row=>row.id===id?{...row,...patch}:row),id)}
}
export type EngineeringControls=ReturnType<typeof useEngineeringAnnotations>
