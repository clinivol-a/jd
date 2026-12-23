import {createContext,useContext,useEffect,useState} from 'react'
import type {Task} from '../App'
import type {ImagingIndex} from '../imaging/model'
import type {Project as FeaProject} from '../fea/types'
import type {Project as PrintProject} from '../print/types'
import type {readCadReference,readCadReview} from '../cad/cadLoading'
import {unifiedRequest} from './unifiedClient'

type DesignInputs={
  imaging?:ImagingIndex
  cadReference?:Awaited<ReturnType<typeof readCadReference>>
  cadDelivery?:Awaited<ReturnType<typeof readCadReview>>
  fea?:FeaProject
  print?:PrintProject
}
type PreparedDesign={taskId:string; version?:number; key:string; inputs:DesignInputs}
type Handoff=PreparedDesign & {release:()=>void}
export const PreparedDesignContext=createContext<Handoff|null>(null)

function sourceKey(task:Task) {
  const source=task.inputArtifact||task.upstreamArtifact
  return JSON.stringify([task.id,task.assigneeId,task.orderId,task.projectId,task.taskType,
    task.imaging?.assetId,source?.id,source?.version,task.cadDelivery?.id,task.cadDelivery?.version])
}

// Scoped to this App instance and the single transition acknowledged by the server.
// Aborted starts, account changes, retries and later tab visits never use a previous payload.
export function useDesignHandoff(current:Task|undefined,userId:string) {
  const [pending,setPending]=useState<Handoff|null>(null)
  const active=pending && current?.status==='进行中' && current.accessible && current.assigneeId===userId &&
    current.version===pending.version && sourceKey(current)===pending.key ? pending : null
  useEffect(()=>{
    if(!pending)return
    if(!active){pending.release();return}
    const timeout=window.setTimeout(pending.release,15_000)
    return ()=>window.clearTimeout(timeout)
  },[active,pending])
  const handoff=(started:Task,prepared:PreparedDesign|undefined)=>{
    if(!prepared||prepared.version===undefined||started.version!==prepared.version+1||
       sourceKey(started)!==prepared.key||started.assigneeId!==userId){setPending(null);return}
    const value:Handoff={...prepared,version:started.version,release:()=>setPending(p=>p===value?null:p)}
    setPending(value)
  }
  return [active,handoff] as const
}

export function usePreparedInputs(taskId:string|undefined) {
  const value=useContext(PreparedDesignContext)
  const initial=value?.taskId===taskId?value:null
  // Both StrictMode effect setups receive the same render snapshot. Release only after commit.
  useEffect(()=>{initial?.release()},[initial])
  return initial?.inputs
}

// Resolve the real editor bundle and its read-only inputs before committing a start.
export async function prepareDesign(task:Task,storage:Storage):Promise<PreparedDesign|undefined> {
  const query=new URLSearchParams({taskId:task.id})
  const signal=AbortSignal.timeout(60_000)
  const ready=(inputs:DesignInputs)=>({taskId:task.id,key:sourceKey(task),version:task.version,inputs})
  if(task.taskType==='三维重建'){
    if(!task.catalogDemo&&task.orderId&&task.imaging?.assetId){
      query.set('orderId',task.orderId)
      const index=await unifiedRequest<ImagingIndex>('imaging?'+query,undefined,{signal})
      if(index.id!==task.imaging.assetId||index.status!=='completed'||!index.series.some(s=>s.usable&&!s.derived))
        throw Error('已确认的影像尚不可用，请刷新后重试。')
      return ready({imaging:index})
    }
    return
  }
  if(task.taskType==='CAD 设计'){
    const [{readCadReference,readCadReview}]=await Promise.all([import('../cad/cadLoading'),import('../review/SharedCadWorkspace'),import('../cad/CadWorkspace')])
    const source=task.inputArtifact||task.upstreamArtifact
    if(task.upstreamTaskId&&!source)throw Error('缺少已锁定的上游成果，请刷新后重试。')
    if(task.cadDelivery&&!storage.getItem('clinivol-cad-project-'+task.id))
      return ready({cadDelivery:await readCadReview(task.cadDelivery,signal,source)})
    if(source)return ready({cadReference:await readCadReference(source,signal)})
    return
  }
  if(task.taskType==='3D 打印'){
    const [,print]=await Promise.all([
      import('../print/SharedPrintWorkspace'),
      unifiedRequest<PrintProject>('print-project?'+query,undefined,{signal}),
    ])
    return ready({print})
  }
  const [,fea]=await Promise.all([
    import('../fea/SharedFeaWorkspace'),
    unifiedRequest<FeaProject>('fea-project?'+query,undefined,{signal}),
  ])
  return ready({fea})
}
