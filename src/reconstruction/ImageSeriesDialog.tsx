import {useEffect, useRef, useState, type PointerEvent} from 'react'
import {Alert, Button, Checkbox, Dialog, InputNumber, Slider} from 'tdesign-react'
import {unifiedRequest} from '../business/unifiedClient'
import type {ImagingSeriesIndex} from '../imaging/model'
import {additions} from './ReconstructionTools'
import {displayWindow, type SourceVolume} from './sourceImaging.mjs'
import {clamp, type SourceViewState} from './sourceView'
import {usePlane} from './usePlane'
import {DialogHint} from './DialogHint'
import './imageSeriesDialog.css'

export type ImageSeriesTool='orient'|'organize'|'crop'
type Props={
  tool:ImageSeriesTool
  volume:SourceVolume
  viewport?:SourceViewState
  onApply:(entry:ImagingSeriesIndex)=>void
  onClose:()=>void
  onBusy:(value:boolean)=>void
}
type Pixel=[number,number]
const axes=['X','Y','Z']

export default function ImageSeriesDialog({tool,volume,viewport,onApply,onClose,onBusy}:Props){
  const size=[volume.x,volume.y,volume.z]
  const [low,setLow]=useState([1,1,1])
  const [high,setHigh]=useState(size)
  const [flip,setFlip]=useState([false,false,false])
  const [stride,setStride]=useState(1)
  const [offset,setOffset]=useState(viewport?.slices[0]??Math.floor(volume.z/2))
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  const canvas=useRef<HTMLCanvasElement>(null)
  const drag=useRef<Pixel>()
  const crop=tool==='crop',organize=tool==='organize'
  const count=Math.floor((high[2]-low[2])/stride)+1
  const selected=clamp(offset,0,count-1)
  const slice=low[2]-1+(flip[2]?count-1-selected:selected)*stride
  const plane=usePlane(volume,slice)
  const ratio=volume.x*volume.spacing[0]/(volume.y*volume.spacing[1])
  const output=[high[0]-low[0]+1,high[1]-low[1]+1,count]
  const changed=flip.some(Boolean)||output.some((n,i)=>n!==size[i])
  const ready=changed&&Math.min(...output)>=2&&!!plane.values&&!pending
  const [center,width]=viewport?[viewport.center,viewport.width]:displayWindow(volume)

  useEffect(()=>{
    const ctx=canvas.current?.getContext('2d')
    if(!ctx||!plane.values)return
    const pixels=ctx.createImageData(volume.x,volume.y)
    for(let i=0;i<plane.values.length;i++){
      const gray=clamp(Math.round(((plane.values[i]-center)/Math.max(1,width)+.5)*255),0,255)
      const value=volume.invert?255-gray:gray
      const j=i*4
      pixels.data[j]=pixels.data[j+1]=pixels.data[j+2]=value
      pixels.data[j+3]=255
    }
    ctx.putImageData(pixels,0,0)
  },[plane.values,volume,center,width])

  const pixel=(event:PointerEvent<HTMLCanvasElement>):Pixel=>{
    const rect=event.currentTarget.getBoundingClientRect()
    return [clamp(Math.floor((event.clientX-rect.left)*volume.x/rect.width)+1,1,volume.x),
            clamp(Math.floor((event.clientY-rect.top)*volume.y/rect.height)+1,1,volume.y)]
  }
  const draw=(event:PointerEvent<HTMLCanvasElement>)=>{
    if(!drag.current||pending||!event.currentTarget.hasPointerCapture(event.pointerId))return
    const [a,b]=drag.current,[x,y]=pixel(event)
    if(x===a||y===b)return
    setLow([Math.min(x,a),Math.min(y,b),low[2]])
    setHigh([Math.max(x,a),Math.max(y,b),high[2]])
    setError('')
  }
  const submit=async()=>{
    if(!ready)return
    setError('');setPending(true);onBusy(true)
    const operation=crop?{tool,min:low.map(n=>n-1),max:high.map(n=>n-1)}
      :organize?{tool,start:low[2]-1,end:high[2]-1,stride,reverse:flip[2]}:{tool,flip}
    try{
      const result=await unifiedRequest<{series:ImagingSeriesIndex}>('reconstruction-derive',{...volume.remote,operation})
      onApply(result.series)
    }catch(e){setError(e instanceof Error?e.message:'无法生成新序列，请重试。')}
    finally{setPending(false);onBusy(false)}
  }
  const range=(axis:number)=>{
    const label=organize?'层号':axes[axis]+' 轴'
    const input=(start:boolean)=>{
      const min=start?1:low[axis]+1,max=start?high[axis]-1:size[axis]
      return <InputNumber aria-label={label+(start?'起点':'终点')} theme="normal" min={min} max={max}
        decimalPlaces={0} value={(start?low:high)[axis]} disabled={pending}
        onChange={n=>{
          if(typeof n!=='number'||!Number.isInteger(n))return
          const update=start?setLow:setHigh
          update(current=>current.map((v,i)=>i===axis?clamp(n,min,max):v))
          if(axis===2)setOffset(0)
          setError('')
        }}/>
    }
    return <div className="cv-image-range" key={'range-'+axis}><span>{label}</span>{input(true)}<span>至</span>{input(false)}</div>
  }
  const toggle=(i:number,caption:string)=><Checkbox key={'flip-'+i} checked={flip[i]} disabled={pending}
    onChange={v=>{setFlip(old=>old.map((n,j)=>j===i?Boolean(v):n));if(i===2)setOffset(0);setError('')}}>{caption}</Checkbox>
  const reset=()=>{
    setLow([1,1,1]);setHigh(size);setFlip([false,false,false]);setStride(1);setOffset(Math.floor(volume.z/2));setError('')
  }
  return <Dialog visible header={additions[tool].label} className="reconstruction-preview-dialog" width="min(880px, 95vw)" placement="center" closeOnOverlayClick={false}
    onClose={()=>{if(!pending)onClose()}} cancelBtn={{content:'取消',disabled:pending}}
    confirmBtn={{content:'生成新序列',loading:pending,disabled:!ready}} onConfirm={()=>void submit()}>
    {organize&&<DialogHint>设置切片范围、取层步长和顺序，预览后生成新序列。</DialogHint>}
    {crop&&<DialogHint>在预览图上拖出裁剪框，或输入各轴的起止位置。Z 轴对应层号。</DialogHint>}
    {!crop&&!organize&&<DialogHint>翻转图像时，模型在患者坐标系中的位置保持不变。</DialogHint>}
    {(plane.error||error)&&<Alert theme="error" message={plane.error||error}
      operation={plane.error?<Button variant="text" onClick={plane.retry}>重试</Button>:undefined}/>}
    <div className="mask-workbench cv-series-editor" data-series-tool={tool}>
      <div>
        <div className="mask-workbench-plane">
          {!plane.values&&!plane.error&&<span role="status">正在加载切片…</span>}
          <div className="mask-workbench-frame" style={{aspectRatio:ratio,width:'min(100%, calc(min(45vh, 400px) * '+ratio+'))',visibility:plane.values?'visible':'hidden'}}>
            <canvas ref={canvas} width={volume.x} height={volume.y} aria-label="轴状面预览"
              style={{transform:'scale('+(flip[0]?-1:1)+','+(flip[1]?-1:1)+')'}}
              onPointerDown={e=>{
                if(!crop||pending||e.button!==0||!e.isPrimary)return
                e.currentTarget.setPointerCapture(e.pointerId);drag.current=pixel(e)
              }} onPointerMove={draw} onPointerUp={e=>{draw(e);drag.current=undefined}}
              onLostPointerCapture={()=>{drag.current=undefined}}/>
            {crop&&<div className="cv-image-crop" style={{left:(low[0]-1)/volume.x*100+'%',top:(low[1]-1)/volume.y*100+'%',
              width:output[0]/volume.x*100+'%',height:output[1]/volume.y*100+'%'}}/>}
          </div>
        </div>
        <div className="mask-workbench-slices">
          <span>第 {selected+1} / {count} 层</span>
          <Slider aria-label="预览层号" min={0} max={Math.max(1,count-1)} disabled={pending||count<2} value={selected}
            onChange={n=>setOffset(Number(n))}/>
          <span>原第 {slice+1} 层</span>
        </div>
      </div>
      <div className="mask-workbench-fields">
        <div className="cv-image-heading">
          <strong>{crop?'裁剪范围':organize?'切片范围与顺序':'翻转方向'}</strong>
          <Button size="small" variant="text" theme="primary" disabled={!changed||pending} onClick={reset}>重置</Button>
        </div>
        {crop?axes.map((_,i)=>range(i))
          :organize?<>{range(2)}
            <label className="cv-image-stride">取层步长
              <InputNumber aria-label="取层步长" min={1} max={volume.z-1} value={stride} decimalPlaces={0} disabled={pending}
                onChange={n=>{if(typeof n==='number'){setStride(clamp(Math.round(n),1,volume.z-1));setOffset(0);setError('')}}}/>
            </label>
            {toggle(2,'反转切片顺序')}
            <p>{count<2?'至少需要保留两层，请减小步长。':'新层间距　'+Number((volume.spacing[2]*stride).toFixed(4))+' mm'}</p>
          </>:<>
            {toggle(0,'左右翻转（X 轴）')}{toggle(1,'前后翻转（Y 轴）')}{toggle(2,'上下翻转（Z 轴）')}
          </>}
        <div className="cv-image-output" role="status">
          <span>新序列尺寸</span><strong>{output.join(' × ')}</strong>
        </div>
      </div>
    </div>
  </Dialog>
}
