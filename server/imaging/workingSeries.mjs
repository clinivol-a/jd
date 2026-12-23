import {createHash} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {atomicJson,json,fail} from './storage.mjs'

// The acquisition manifest is immutable. A working series belongs to a single
// reconstruction workspace, even when an exported copy shares its source data.
function catalog(directory,taskId){
  return join(directory,'imaging','reconstruction',createHash('sha256').update(taskId).digest('hex'),'series.json')
}

export function writeSeries(directory,taskId,assetId,series){
  const path=catalog(directory,taskId)
  mkdirSync(dirname(path),{recursive:true,mode:0o700})
  atomicJson(path,{assetId,series})
}

// A ZIP may contain several series. Match the approved IDs first, then verify
// their acquisition links. Never filter by ZIP alone or mutate the order index.
function selectedIndex(service,index){
  const selection=service.state.orders.find(o=>o.id===index?.orderId)?.imagingSelection
  if(!selection)return index // Historical orders keep their original manifest.
  const ids=new Set(selection.seriesIds)
  const series=index.series?.filter(s=>!s.derived&&ids.has(s.id))||[]
  if(selection.orderId!==index.orderId||selection.assetId!==index.id||index.status!=='completed'||
    !ids.size||ids.size!==series.length||series.some(s=>{
      const links=selection.series?.find(row=>row.id===s.id)?.attachmentIds
      return !s.usable||!links?.length||links.length!==s.attachmentIds?.length||
        s.attachmentIds.some(id=>!links.includes(id)||!index.attachments.some(a=>a.id===id))
    }))fail('组长确认的影像序列与订单资料不一致，请联系组长核对。',409)
  return {...index,series,defaultSeriesId:ids.has(index.defaultSeriesId)?index.defaultSeriesId:series[0].id,
    studies:new Set(series.map(s=>s.studyId)).size,instanceCount:series.reduce((sum,s)=>sum+(s.instanceCount??s.z),0)}
}

export function workingIndex(service,task,index){
  if(!task||task.stage!==0||!index)return index
  index=selectedIndex(service,index)
  if(!service.directory||!index.id||index.status!=='completed')return index
  const path=catalog(service.directory,task.id)
  if(!existsSync(path))return index
  const stored=json(path)
  if(stored.assetId!==index.id)return index
  if(!Array.isArray(stored.series)||stored.series.some(s=>!/^IS-[a-f0-9]{32}$/.test(s.id)||s.file!==s.id+'.f32'||!s.derived))
    fail('派生影像记录不完整，请检查工程资源。',409)
  // Derivations are appended in creation order, including nested derivations.
  const series=index.series.filter(s=>!s.derived)
  const allowed=new Set(series.map(s=>s.id))
  for(const s of stored.series)if(allowed.has(s.derived.sourceId)){
    series.push(s)
    allowed.add(s.id)
  }
  return {...index,series}
}

// Call only after the normal order permissions have been checked. The doctor
// may browse only derived series that were part of a submitted reconstruction.
export function visibleIndex(service,actor,taskId,index){
  if(actor.role==='designer'){
    const task=service.state.tasks.find(t=>t.id===taskId&&t.orderId===index.orderId&&t.stage===0&&t.assignee===actor.id)
    if(!task)return selectedIndex(service,index)
    const work=workingIndex(service,task,index)
    // A designer reopening a historical workspace should not unexpectedly
    // generate a different series merely because the browser lost its state.
    const prior=service.state.files?.find(f=>f.id===task.reconstructionModelId&&f.taskId===taskId&&f.ownerId===actor.id)?.reconstruction
    return prior?.assetId===work.id&&work.series?.some(s=>s.id===prior?.seriesId&&s.usable)
      ?{...work,defaultSeriesId:prior.seriesId}:work
  }
  if(!taskId)return index
  const task=service.state.tasks.find(t=>t.id===taskId&&t.orderId===index.orderId&&t.stage===0)
  if(!task)return index
  if(actor.role!=='doctor')return index
  const allowed=new Set()
  for(const a of service.state.artifacts||[]){
    if(a.taskId!==taskId||a.orderId!==task.orderId)continue
    for(const m of [a,...(a.models||[])])if(m.reconstruction?.assetId===index.id)allowed.add(m.reconstruction.seriesId)
  }
  const work=workingIndex(service,task,index)
  return {...work,series:work.series.filter(s=>!s.derived||allowed.has(s.id))}
}
