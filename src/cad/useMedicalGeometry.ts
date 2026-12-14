import {useEffect,useRef} from 'react'
import type {GeometryRequest,GeometryResult} from './medicalGeometry'
/** One lazily created task worker. Cancelling terminates computation, never commits. */
export function useMedicalGeometry(){
 const worker=useRef<Worker|null>(null),serial=useRef(0),pending=useRef<{reject:(e:Error)=>void;timer:number}|null>(null)
 const cancel=()=>{if(pending.current){worker.current?.terminate();worker.current=null;}if(pending.current){clearTimeout(pending.current.timer);pending.current.reject(new Error('计算已取消。'));pending.current=null}}
 useEffect(()=>()=>{cancel();worker.current?.terminate();worker.current=null},[])
 const run=(request:GeometryRequest)=>new Promise<GeometryResult>((resolve,reject)=>{
  cancel();const w=worker.current||new Worker(new URL('./medicalGeometry.worker.ts',import.meta.url),{type:'module'});worker.current=w;const id=++serial.current
  const finish=()=>{if(pending.current)clearTimeout(pending.current.timer);pending.current=null}
  pending.current={reject,timer:window.setTimeout(()=>{finish();w.terminate();worker.current=null;reject(new Error(request.hollowBatch?'镂空计算超时，请减少启用的图案或简化轮廓后重试。':'计算时间过长，请缩小选区或减少控制点后重试。'))},60000)}
  w.onmessage=e=>{if(e.data.id!==id)return;finish();if(e.data.error)reject(new Error(e.data.error));else resolve(e.data.result)}
  w.onerror=()=>{finish();w.terminate();worker.current=null;reject(new Error('几何内核加载失败，请刷新后重试。'))};w.postMessage({id,request})
 })
 return {run,cancel}
}
