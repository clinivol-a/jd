import {useEffect, useState} from 'react'
import type {SourceVolume} from './sourceImaging.mjs'

export function usePlane(volume:SourceVolume,index:number){
 const [state,setState]=useState<{key:string;values?:Float32Array;error?:string}>({key:''})
 const [retry,setRetry]=useState(0)
 const key=JSON.stringify({...volume.remote,axis:0,index})
 useEffect(()=>{
  const abort=new AbortController()
  const timer=setTimeout(async()=>{
   try{
    const url=new URLSearchParams(JSON.parse(key))
    const response=await fetch('/api/admin/business/imaging-plane?'+url,{credentials:'same-origin',signal:abort.signal})
    if(!response.ok)throw Error((await response.json()).error||'无法加载当前切片，请重试。')
    const values=new Float32Array(await response.arrayBuffer())
    if(values.length!==volume.x*volume.y)throw Error('当前切片不完整，请重新读取。')
    if(!abort.signal.aborted)setState({key,values})
   }catch(e){if(!abort.signal.aborted)setState({key,error:(e as Error).message})}
  },50)
  return ()=>{clearTimeout(timer);abort.abort()}
 },[key,retry,volume.x,volume.y])
 return {...(key===state.key?state:{}),retry:()=>{setState({key:''});setRetry(n=>n+1)}}
}
