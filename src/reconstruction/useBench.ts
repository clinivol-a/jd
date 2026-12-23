import type {MaskDrawing} from './MaskDrawing'
import {layerColor} from './layerColor'
import {createContext,useEffect,useMemo,useRef,useState} from 'react'
import {MessagePlugin} from 'tdesign-react'
import {useWorkspaceStorage} from '../auth/AuthContext'
import {unifiedRequest} from '../business/unifiedClient'
import type {Generation} from './AutomaticReconstruction'
import type {ReconstructionObject as Row} from './engineeringAnnotations'
import type {EngineeringControls} from './useEngineeringAnnotations'
import type {SourceVolume} from './sourceImaging.mjs'
export type Style=NonNullable<Row['style']>
export type Asset={surface:string;data?:string;step?:number;mask?:{shape:number[]};previewId?:string;triangles:number;revision:number;fileId:string}
export type Tab='蒙版'|'对象'|'测量'
export const selectionForSubmit=new Map<string,string[]>()
export const nameOf=(row:Row)=>row.style?.name||row.objectName||row.name
export const bytes=(data:string)=>{
 const value=atob(data),array=new Uint8Array(value.length)
 for(let i=0;i<array.length;i++)array[i]=value.charCodeAt(i)
 return array
}
export function download(data:BlobPart,name:string){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
export const stale=(row:Row,masks:Row[])=>{
 const r=row.reconstruction
 return !!r?.sourceMaskId&&!masks.some(m=>m.reconstruction?.maskId===r.sourceMaskId&&m.reconstruction?.maskVersion===r.sourceMaskVersion)
}
type Args={taskId:string;demo?:boolean;volume?:SourceVolume;generation:Generation;controls:EngineeringControls;formal:boolean;result?:Row;inspect:()=>void;dirty:()=>void}
type Selection={tab:Tab;ids:string[];expanded?:string}
export function useBench({taskId,demo,volume,generation:g,controls,formal,result,inspect,dirty}:Args){
 const importInput=useRef<HTMLInputElement>(null)
 const remote=volume?.remote,key=taskId+':'+remote?.seriesId+':'+(formal?result?.fileId:'work')
 const storage=useWorkspaceStorage()
 const storageKey='clinivol-reconstruction-selection:'+key
 const [drawing,setDrawing]=useState<MaskDrawing>()
 const [maskPick,setMaskPick]=useState<{id?:string;paused:boolean}>()
 const [seed,setSeed]=useState<number[]>()
 const [states,setStates]=useState<Record<string,Selection>>({})
 const saved=():Selection=>{
  if(!formal)try{
   const v=JSON.parse(storage.getItem(storageKey)||'null')
   if(v&&['蒙版','对象','测量'].includes(v.tab)&&Array.isArray(v.ids))return v
  }catch{/* Missing or incompatible selection has no effect on engineering data. */}
  const initial=demo&&remote&&g.masks.find(row=>row.reconstruction?.seriesId===remote.seriesId)
  return {tab:formal?'对象':'蒙版',ids:initial?[initial.fileId]:[]}
 }
 const selection=states[key]??saved()
 useEffect(()=>{
  if(formal||!remote)return
  const id=storage.getItem(storageKey+'-model')
  if(id)g.pick(id)
 },[key])
 const [quickStage,setQuickStage]=useState('')
 const [progress,setProgress]=useState<{done:number;total:number;stage:string}>()
 const [dialog,open]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('')
 const [preview,setPreview]=useState<{asset:Asset;color:string;replace?:string;replaceOthers?:string[]}>()
 const [assets,setAssets]=useState<Record<string,Asset>>({})
 const [local,patch]=useState<Record<string,Style>>({})
 const [volumeOn,toggleVolume]=useState(false),[dark,toggleDark]=useState(false)
 const [hidden,hide]=useState<string[]>([])
 const current=useRef(key);current.current=key
 const input={library:true,taskId,assetId:remote?.assetId,seriesId:remote?.seriesId,revision:g.revision}
 // A style write changes the server revision, but never changes geometry.
 // Serialize rapid clicks and let the next operation use the acknowledged revision.
 const writes=useMemo(()=>({tail:Promise.resolve(),revision:0,latest:new Map<string,object>()}),[key])
 const [styleSaving,setStyleSaving]=useState(false)
 const api=async(args:object & {revision?:number;[key:string]:unknown},signal?:AbortSignal)=>{
  await writes.tail
  const revision=Math.max(input.revision,writes.revision,args.revision??0)
  return unifiedRequest<Asset>('reconstruction-mask',{...input,...args,revision},{signal})
 }
 const scoped=(rows:Row[])=>rows.filter(row=>row.reconstruction?.seriesId===remote?.seriesId)
 const styled=(r:Row)=>{
  const style={...r.style,...(formal?{visible:true,opacity:1}:{}),...local[(formal?key:'')+r.fileId]}
  // Existing local projects retain their original file IDs and saved metadata.
  if(demo && style.name==='演示蒙版')style.name='蒙版 1'
  if(demo && style.name==='演示模型')style.name='模型 1'
  return {...r,style}
 }
 const masks=formal?[]:scoped(g.masks).map(styled)
 const models=(formal?result?.models??(result?[result]:[]):scoped(g.models)).map(styled)
 const {tab,ids,expanded}=selection
 const rows=tab==='蒙版'?masks:models
 const selected=tab==='测量'?undefined:rows.find(m=>ids.includes(m.fileId))
 function select(tab:Tab,ids:string[]=[],expanded=ids.length===1?ids[0]:undefined){
  // Leaving the measurement tab must also release the 3D surface picker.
  if(tab!=='测量'&&controls.draft)controls.cancel()
  inspect()
  setStates(s=>({...s,[key]:{tab,ids,expanded}}))
  if(!formal){
   if(tab==='对象'&&ids.length===1)g.pick(ids[0])
   try{
    storage.setItem(storageKey,JSON.stringify({tab,ids,expanded}))
    if(tab==='对象'&&ids.length===1)storage.setItem(storageKey+'-model',ids[0])
   }catch{setError('当前选择无法保存到本机。')}
  }
 }
 useEffect(()=>{if(!formal)selectionForSubmit.set(taskId,tab==='对象'&&ids.length>1?ids:[])},[taskId,key,states,formal])
 useEffect(()=>{setStyleSaving(false);open('');setSeed(undefined);setPreview(undefined);setError('');patch({});toggleVolume(false)},[key])
 useEffect(()=>{if(controls.selected)select('测量',[controls.selected.id])},[controls.selected?.id,controls.overlay.focusRequest])
 // Keep hidden members resident too. Showing one after reload must not refit the camera.
 const need=formal?'':[...models,...masks].map(r=>r.fileId).join(',')
 useEffect(()=>{
  if(!need){setAssets({});return}
  let stopped=false
  const ids=need.split(',')
  const missing=ids.filter(id=>!assets[id])
  const retained=Object.fromEntries(ids.filter(id=>assets[id]).map(id=>[id,assets[id]]))
  void (async()=>{
   if(!missing.length&&ids.length===Object.keys(assets).length)return
   const loaded:Record<string,Asset>=retained
   for(const fileId of missing){
    if(stopped)return
    try{loaded[fileId]=await api({mode:'fetch',fileId})}
    catch(e){if(!stopped)setError((e as Error).message)}
   }
   if(!stopped)setAssets(loaded)
  })()
  return ()=>{stopped=true}
 },[need,key])
 const run=async(label:string,fn:()=>Promise<void>)=>{
  if(busy)return
  setError('');setBusy(label)
  try{await fn()}catch(e){if(key===current.current){setError((e as Error).message);g.retry()}}
  finally{setBusy('');setQuickStage('');setProgress(undefined)}
 }
 const close=()=>{setSeed(undefined);open('');setPreview(undefined);setError('')}
 const refresh=(tab:Tab,ids:string[])=>{
  dirty();if(current.current!==key)return
  close();g.retry();select(tab,ids)
 }
 const persistStyle=async(fileId:string,style:Style)=>{
  const revision=Math.max(input.revision,writes.revision)
  const result=await unifiedRequest<Asset>('reconstruction-mask',{...input,mode:'style',revision,fileId,style})
  writes.revision=result.revision
  if(current.current===key){
   g.updateStyle(fileId,style,result.revision)
   dirty()
  }
 }
 const saveStyle=async(fileId:string,style:Style)=>{
  await writes.tail
  await persistStyle(fileId,style)
 }
 const adjust=(row:Row,style:Style,commit=true)=>{
  if(!formal&&busy)return
  const id=(formal?key:'')+row.fileId
  patch(s=>({...s,[id]:{...s[id],...style}}))
  if(formal)return
  const fields=Object.keys(style) as (keyof Style)[]
  for(const field of fields)writes.latest.set(id+':'+field,style)
  if(!commit)return
  setError('');setStyleSaving(true)
  const write=writes.tail.then(async()=>{
   try{
    await persistStyle(id,style)
   }catch(e){
    if(current.current===key){setError((e as Error).message);g.retry()}
   }finally{
    if(current.current===key){
     const completed=fields.filter(field=>writes.latest.get(id+':'+field)===style)
     for(const field of completed)writes.latest.delete(id+':'+field)
     if(completed.length)patch(prev=>{
      const next={...prev,[id]:{...prev[id]}}
      for(const field of completed)delete next[id][field]
      if(!Object.keys(next[id]).length)delete next[id]
      return next
     })
     if(writes.tail===write)setStyleSaving(false)
    }
   }
  })
  writes.tail=write
 }
 async function compute(items:{fileId:string;name:string}[],quality:string,revision=g.revision){
  const done:string[]=[]
  for(const [i,m] of items.entries()){
   const stages=['读取蒙版','提取表面','清理网格','写入 STL','保存模型']
   const report=(part:number)=>setProgress({done:i*stages.length+part,total:items.length*stages.length,stage:stages[part]})
   report(0)
   setBusy('计算零件 '+(i+1)+' / '+items.length+' · '+m.name)
   let active=true,timer:number
   const poll=async()=>{
    try{
     const {completed}=await unifiedRequest<{completed:number}>('reconstruction-mask',{...input,revision,mode:'compute-progress'})
     if(active&&completed>0&&completed<stages.length)report(completed)
    }catch{/* Progress is optional. The main request reports completion and errors. */}
    if(active)timer=window.setTimeout(poll,350)
   }
   timer=window.setTimeout(poll,350)
   const result=await api({mode:'apply',tool:'compute',quality,fileId:m.fileId,revision,
    style:{name:unique(m.name+' · 零件',models),opacity:1,color:'#dccbab'}}).finally(()=>{active=false;clearTimeout(timer)}).catch(e=>{throw Error(m.name+' 计算失败，已完成 '+i+' 项。请重新勾选失败项后重试。'+e.message)})
   revision=result.revision;done.push(result.fileId)
  }
  refresh('对象',done)
 }
 const quick=()=>run('正在快速重建',async()=>{
  setQuickStage('提取蒙版')
  const name=unique('快速蒙版',masks)
  const ct=volume?.modality==='CT'
  const args={tool:'range',low:ct&&limits[1]>=300?300:limits[0]+.2*(limits[1]-limits[0]),high:limits[1],
   excludeSlab:ct,filter:ct?'all':'largest',minVoxels:4,style:{name,color:layerColor('蒙版'),opacity:.5}}
  const p=await api({...args,mode:'preview'})
  setQuickStage('保存蒙版')
  const row=await api({...args,mode:'apply',previewId:p.previewId})
  await compute([{fileId:row.fileId,name}],'medium',row.revision)
 })
 const history=(mode:string)=>run('正在恢复',async()=>{await api({mode});refresh(tab,[])})
 const [histogram,setHistogram]=useState<number[]>([]),[limits,setLimits]=useState([-1024,3071])
 useEffect(()=>{
  setHistogram([]);setLimits([-1024,3071])
  if(!remote||formal)return
  const ac=new AbortController()
  void fetch('/api/admin/business/imaging-volume-preview?'+new URLSearchParams(remote),{signal:ac.signal}).then(async res=>{
   if(!res.ok)throw Error('读取直方图失败')
   const data=new Float32Array(await res.arrayBuffer())
   let min=Infinity,max=-Infinity
   for(const v of data)if(Number.isFinite(v)){min=Math.min(v,min);max=Math.max(max,v)}
   if(!Number.isFinite(min))throw Error('没有可用的灰度数据')
   const steps=min===max?1:data.every(v=>v===min||v===max)?2:80
   const bins=Array<number>(steps).fill(0)
   for(const v of data)if(Number.isFinite(v))bins[steps===1?0:Math.floor((v-min)/(max-min)*(steps-1))]++
   setLimits([min,max]);setHistogram(bins)
  }).catch(e=>{if(!ac.signal.aborted)void MessagePlugin.warning(e.message)})
  return ()=>ac.abort()
 },[key])
 return {maskPick,setMaskPick,drawing,setDrawing,styleSaving,quickStage:quickStage&&(progress?.stage??quickStage),progress,seed,setSeed,importInput,taskId,key,volume,formal,controls,g,tab,ids,expanded,models,masks,selected,select,dialog,open,close,busy,error,setError,
  preview,setPreview,assets,api,adjust,saveStyle,run,refresh,compute,quick,history,volumeOn,toggleVolume,dark,toggleDark,hidden,hide,histogram,limits}
}
export function unique(base:string,items:Row[]){
 let name=base,n=1
 while(items.some(r=>nameOf(r)===name))name=base+' '+(++n)
 return name
}
export type Bench=ReturnType<typeof useBench>
export const BenchContext=createContext<Bench|null>(null)
