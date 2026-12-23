import {useEffect,useState} from 'react'
import {unifiedRequest} from '../business/unifiedClient'
import {nameOf,type Bench} from './useBench'

type Model={value:string;label:string;target?:string;resolutions:number[]}
type Catalog={modelIds:string[];pretrained:Model[]}
type Snapshot=Catalog & {key:string;error?:string}

export const isAnatomyModel=(model?:Model)=>!!model && (model.value.startsWith('total:')||model.value.startsWith('fennec:'))
export const inferenceGrid=(model?:Model,preferred=3)=>
 model?.resolutions.includes(preferred)?preferred:model?.resolutions[0]??3
export const inferenceModes=(model?:Model)=>{
 if(model?.value.startsWith('fennec:'))return [{value:1.5,label:'FennecSeg · 1.5 mm'}]
 const dedicated=model?.value.startsWith('total:airways')||model?.value.startsWith('total:pulmonary')
 return [{value:3,label:'快速 3 mm'},{value:1.5,label:dedicated?'精细（专用模型）':'精细 1.5 mm'}]
  .filter(o=>model?.resolutions.includes(o.value))
}
export const inferenceMessage=(message:string,model?:Model)=>{
 if(isAnatomyModel(model)&&/未检出|未检测到|无有效体素|空蒙版|没有得到可用的分割结果/.test(message)){
  return '当前序列未检出「'+model!.label+'」。请核对影像范围和分割目标，或改用其他分割方式。'
 }
 return message
}

export function useLocalClassifiers(bench:Bench|null,enabled:boolean) {
 const [snapshot,setSnapshot]=useState<Snapshot>()
 const [refresh,update]=useState(0)
 const remote=bench?.volume?.remote
 const scope=JSON.stringify({library:true,...remote,taskId:bench?.taskId,revision:bench?.g.revision})
 const key=enabled&&remote?JSON.stringify([scope,refresh]):''
 // An old sequence, unavailable service or refresh must never expose stale model IDs.
 const current=key&&snapshot?.key===key?snapshot:undefined
 const state=!key?'unavailable':!current?'loading':current.error?'offline':'online'
 useEffect(()=>{
  if(!key)return
  const controller=new AbortController()
  const timer=setTimeout(()=>{
   void unifiedRequest<Catalog>('reconstruction-mask',{...JSON.parse(scope),mode:'models'},{signal:controller.signal})
    .then(data=>{
     if(controller.signal.aborted)return
     const pretrained=(data.pretrained||[]).map(model=>({...model,
      resolutions:[3,1.5].filter(mm=>model.resolutions.includes(mm))})).filter(m=>m.resolutions.length)
     setSnapshot({key,modelIds:data.modelIds||[],pretrained})
    })
    .catch(e=>{if(!controller.signal.aborted)setSnapshot({key,modelIds:[],pretrained:[],error:(e as Error).message})})
  },0)
  return ()=>{controller.abort();clearTimeout(timer)}
 },[key,scope])
 const models:Model[]=[...(current?.pretrained||[]),...(bench?.masks||[]).filter(row=>current?.modelIds.includes(row.fileId))
  .map(row=>({value:row.fileId,label:nameOf(row),resolutions:[3,1.5]}))]
 const train=async(fileId:string,signal:AbortSignal)=>{
  const data=await unifiedRequest<{fileId:string;samples:number}>('reconstruction-mask',{...JSON.parse(scope),mode:'train',fileId},{signal})
  if(!signal.aborted)setSnapshot(previous=>previous?.key===key?
   {...previous,modelIds:[...new Set([...previous.modelIds,data.fileId])]}:previous)
  return data
 }
 return {models,state,error:current?.error||'',train,refresh:()=>update(n=>n+1)}
}
