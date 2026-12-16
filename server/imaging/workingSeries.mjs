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

export function workingIndex(service,task,index){
  if(!service.directory||!task||task.stage!==0||!index?.id||index.status!=='completed')return index
  const path=catalog(service.directory,task.id)
  if(!existsSync(path))return index
  const stored=json(path)
  if(stored.assetId!==index.id)return index
  if(!Array.isArray(stored.series)||stored.series.some(s=>!/^IS-[a-f0-9]{32}$/.test(s.id)||s.file!==s.id+'.f32'||!s.derived))
    fail('派生影像记录不完整，请检查工程资源。',409)
  return {...index,series:[...index.series,...stored.series]}
}

// Call only after the normal order permissions have been checked. The doctor
// may browse only derived series that were part of a submitted reconstruction.
export function visibleIndex(service,actor,taskId,index){
  if(!taskId)return index
  const task=service.state.tasks.find(t=>t.id===taskId&&t.orderId===index.orderId&&t.stage===0)
  if(!task)return index
  if(actor.role==='designer'&&task.assignee===actor.id)return workingIndex(service,task,index)
  if(actor.role!=='doctor')return index
  const allowed=new Set()
  for(const a of service.state.artifacts||[]){
    if(a.taskId!==taskId||a.orderId!==task.orderId)continue
    for(const m of [a,...(a.models||[])])if(m.reconstruction?.assetId===index.id)allowed.add(m.reconstruction.seriesId)
  }
  const work=workingIndex(service,task,index)
  return {...work,series:work.series.filter(s=>!s.derived||allowed.has(s.id))}
}
