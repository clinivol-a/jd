import {useEffect, useRef, useState} from 'react'
import {Button, Input, Loading, Select} from 'tdesign-react'
import {unifiedRequest} from '../business/unifiedClient'
import {formatDateTime} from '../dateTime'
import {FolderIcon, SearchIcon} from '../design-system/tdesign'
import type {ImagingIndex, ImagingSeriesIndex} from '../imaging/model'
import {displayWindow, slicePixels, type SourceVolume} from './sourceImaging.mjs'
import {usePlane} from './usePlane'

export type RecentProject={id:string;name:string;activeSeries?:string;search?:string;openedAt?:string}

function Thumbnail({id,index,series}:{id:string;index:ImagingIndex;series:ImagingSeriesIndex}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const volume:SourceVolume={
    ...series,invert:!!series.invert,orientation:[],position:[],values:new Float32Array(0),
    remote:{orderId:id,taskId:id,assetId:index.id,seriesId:series.id},
  }
  const {values,error}=usePlane(volume,Math.floor(series.z/2))
  const {x,y,spacing}=series
  useEffect(()=>{
    if(!values||!canvas.current)return
    const single={...volume,z:1,values}
    const [center,width]=displayWindow(single)
    const {pixels}=slicePixels(single,0,0,center,width)
    canvas.current.getContext('2d')?.putImageData(new ImageData(pixels,x,y),0,0)
  },[values,series])
  const ratio=x*spacing[0]/(y*spacing[1])
  return <div className="recent-project-thumbnail">
    {error?<span>预览不可用</span>:!values?<Loading/>:
      <canvas ref={canvas} aria-label="序列中层预览" width={x} height={y}
        style={{width:'min(100%, '+ratio*100+'cqh)',aspectRatio:String(ratio)}}/>}
  </div>
}

function ProjectPreview({id,initial,disabled,onPreview}:{id:string;initial?:string;disabled:boolean;onPreview:(id:string)=>void}) {
  const [index,setIndex]=useState<ImagingIndex>()
  const [selection,select]=useState('')
  const [error,setError]=useState('')
  useEffect(()=>{
    const abort=new AbortController()
    void unifiedRequest<ImagingIndex>('imaging?'+new URLSearchParams({orderId:id,taskId:id}),undefined,{signal:abort.signal})
      .then(data=>{if(!abort.signal.aborted)setIndex(data)})
      .catch(e=>{if(!abort.signal.aborted)setError(e.message)})
    return ()=>abort.abort()
  },[id])
  const series=index?.series.find(s=>s.id===(selection||initial?.split(':').at(-1)||index.defaultSeriesId))||index?.series[0]
  useEffect(()=>{if(index&&series)onPreview(index.id+':'+series.id)},[index,series,onPreview])
  if(!index&&!error)return <Loading text="正在读取序列"/>
  if(!index||!series)return <span>{error||index?.error||'暂无可预览的序列'}</span>
  return <>
    <Select value={series.id} aria-label="预览序列" disabled={disabled} filterable
      options={index.series.map(s=>({value:s.id,label:[s.studyDate,s.name].filter(Boolean).join(' · ')}))} onChange={v=>select(String(v))}/>
    <Thumbnail key={series.id} id={id} index={index} series={series}/>
    <span>{series.modality||series.format} · {series.x} × {series.y} × {series.z}</span>
  </>
}

type Props={
  onRemove:()=>void
  onPreview:(id:string)=>void
  rows:RecentProject[]
  currentId:string
  selected:string
  onSelect:(id:string)=>void
  disabled:boolean
}
export default function RecentProjects({rows,currentId,selected,onSelect,onRemove,onPreview,disabled}:Props) {
  const [query,setQuery]=useState('')
  const matching=(term:string)=>rows.filter(row=>(row.name+' '+(row.search||'')).toLowerCase().includes(term.trim().toLowerCase()))
  const filtered=matching(query)
  return <section className="engineering-recent" aria-label="最近工程">
    <div className="engineering-recent-head">
      <strong>最近打开</strong>
      <Button disabled={disabled||!selected} variant="outline" theme="default" onClick={onRemove}>移除记录</Button>
      <Input placeholder="搜索工程名称、患者、检查或序列" prefixIcon={<SearchIcon size={16}/>} value={query} clearable disabled={disabled}
        onChange={value=>{
          setQuery(value)
          if(selected&&!matching(value).some(row=>row.id===selected))onSelect('')
        }}/>
    </div>
    <div className="engineering-recent-body">
      <div className="reconstruction-recent">
        {!filtered.length&&<span className="engineering-empty">没有匹配的工程</span>}
        {filtered.map(row=><Button key={row.id} block variant="text" title={row.name} disabled={disabled||row.id===currentId}
          aria-pressed={selected===row.id} onClick={()=>onSelect(row.id)} icon={<FolderIcon size={16}/>}>
          <span>{row.name}</span>
          {row.id===currentId?<span>当前工程</span>:row.openedAt&&<time dateTime={row.openedAt}>{formatDateTime(row.openedAt)}</time>}
        </Button>)}
      </div>
      <div className="engineering-recent-preview" aria-label="序列预览">
        {selected?<ProjectPreview initial={rows.find(r=>r.id===selected)?.activeSeries} onPreview={onPreview} key={selected} id={selected} disabled={disabled}/>:<span>选择工程预览影像</span>}
      </div>
    </div>
  </section>
}
