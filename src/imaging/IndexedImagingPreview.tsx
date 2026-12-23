import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Dialog, InputNumber, Select, Slider, Tooltip } from 'tdesign-react';
import { unifiedRequest } from '../business/unifiedClient';
import type { ImagingIndex, ImagingSeriesIndex } from './model';
import './imaging.css';

export function IndexedImagingPreview({orderId,fileId,onClose}:{orderId:string;fileId:string;onClose:()=>void}) {
  const [index,setIndex]=useState<ImagingIndex>(),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    setError('');
    void unifiedRequest<ImagingIndex>('imaging?orderId='+encodeURIComponent(orderId))
      .then(data=>{
        if(!active)return;
        const series=data.series.filter(s=>s.attachmentIds.includes(fileId));
        if(!series.length)setError(data.issues?.find(i=>i.attachmentIds.includes(fileId))?.message||data.error||
          (['queued','processing'].includes(data.status)?data.stage:'')||'暂无可预览的影像序列。');
        else setIndex({...data,series});
      }).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[orderId,fileId,attempt]);
  if(index)return <SeriesPreview index={index} initial={index.series[0].id} onClose={onClose}/>;
  return <Dialog visible header="医学影像预览" footer={false} width={800} onClose={onClose} destroyOnClose>
    {error?<div className="imaging-preview-error"><Alert theme="warning" message={error}/><Button variant="text" onClick={()=>setAttempt(v=>v+1)}>重新加载</Button></div>:<p role="status">正在加载影像…</p>}
  </Dialog>;
}

type Choice={ ids:string[]; disabled:boolean; change:(id:string,value:boolean)=>void };
export function SeriesPreview({index,initial,onClose,choice}:{index:ImagingIndex;initial:string;onClose:()=>void;choice?:Choice}){
  const [id,setId]=useState(initial);
  const pos=index.series.findIndex(s=>s.id===id), series=index.series[pos];
  if(!series)return null;
  return <Dialog visible placement="center" className="imaging-preview-dialog" header="医学影像预览" footer={false} width={840} onClose={onClose} destroyOnClose>
    <div className="imaging-preview-content">
      <div className="imaging-preview-row">
        {index.series.length>1?<><Button variant="outline" disabled={!pos} onClick={()=>setId(index.series[pos-1].id)}>上一组</Button>
          <Select aria-label="预览影像序列" value={id} options={index.series.map(s=>({label:s.name,value:s.id}))} onChange={v=>setId(String(v))}/>
          <Button variant="outline" disabled={pos===index.series.length-1} onClick={()=>setId(index.series[pos+1].id)}>下一组</Button></>:<span>{series.name}</span>}
        {choice&&<Checkbox checked={choice.ids.includes(id)} disabled={choice.disabled||!series.usable} onChange={checked=>choice.change(id,checked)}>用于三维重建</Checkbox>}
      </div>
      <Plane key={id} series={series} orderId={index.orderId} assetId={index.id}/>
    </div>
  </Dialog>;
}

function windowGray(value:number,width:number,center:number){
  return Math.max(0,Math.min(255,Math.round((value-center+width/2)/width*255)));
}

function Plane({series,orderId,assetId}:{series:ImagingSeriesIndex;orderId:string;assetId:string}){
  const [slice,setSlice]=useState(Math.floor(series.z/2)),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  const [plane,setPlane]=useState<{slice:number;values:Float32Array}>();
  const [width,setWidth]=useState(series.windowWidth),[center,setCenter]=useState(series.windowCenter);
  const [sameAsDefault,setSameAsDefault]=useState(false);
  const [zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0});
  const stage=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),drag=useRef<{x:number;y:number}|null>(null);
  const loaded=plane?.slice===slice;
  const reset=()=>{setWidth(series.windowWidth);setCenter(series.windowCenter);setPan({x:0,y:0});setZoom(1)};
  useEffect(()=>{
    const element=stage.current!;
    const scroll=(event:WheelEvent)=>{
      event.preventDefault();
      setSlice(v=>Math.max(0,Math.min(series.z-1,v+Math.sign(event.deltaY))));
    };
    element.addEventListener('wheel',scroll,{passive:false});
    return ()=>element.removeEventListener('wheel',scroll);
  },[series.z]);
  useEffect(()=>{
    const abort=new AbortController();
    setError('');
    const query=new URLSearchParams({orderId,assetId,seriesId:series.id,axis:'0',index:String(slice)});
    void fetch('/api/admin/business/imaging-plane?'+query,{credentials:'same-origin',signal:abort.signal}).then(async response=>{
      if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'影像加载失败。')}
      const buffer=await response.arrayBuffer();
      if(buffer.byteLength!==series.x*series.y*4)throw Error('影像数据不完整。');
      if(!abort.signal.aborted)setPlane({slice,values:new Float32Array(buffer)});
    }).catch(e=>{if(!abort.signal.aborted)setError(e.message||'影像加载失败。')});
    return ()=>abort.abort();
  },[orderId,assetId,series,slice,attempt]);
  useEffect(()=>{
    if(!plane||!canvas.current)return;
    const image=new ImageData(series.x,series.y), pixels=image.data;
    let unchanged=width!==series.windowWidth||center!==series.windowCenter;
    for(let i=0;i<plane.values.length;i++){
      const gray=windowGray(plane.values[i],width,center);
      if(unchanged&&gray!==windowGray(plane.values[i],series.windowWidth,series.windowCenter))unchanged=false;
      pixels[i*4]=pixels[i*4+1]=pixels[i*4+2]=series.invert?255-gray:gray;
      pixels[i*4+3]=255;
    }
    canvas.current.getContext('2d')?.putImageData(image,0,0);
    setSameAsDefault(unchanged);
  },[plane,series,width,center]);
  const windowTip=(text:string)=><>{text}{loaded&&!error&&sameAsDefault&&<div>已应用，当前切片与默认显示相同。</div>}</>;
  return <>
    <div className="imaging-preview-stage" ref={stage} aria-busy={!loaded&&!error}
      onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX-pan.x,y:e.clientY-pan.y}}}
      onPointerMove={e=>{if(drag.current)setPan({x:e.clientX-drag.current.x,y:e.clientY-drag.current.y})}}
      onLostPointerCapture={()=>{drag.current=null}}>
      <canvas ref={canvas} aria-label="实际源影像预览" width={series.x} height={series.y} style={{
        visibility:loaded&&!error?'visible':'hidden', transform:'translate('+pan.x+'px,'+pan.y+'px) scale('+zoom+')',
        aspectRatio:String(series.x*series.spacing[0]/(series.y*series.spacing[1])),
      }}/>
      {error?<div className="imaging-preview-error"><Alert theme="warning" message={error}/><Button onClick={()=>setAttempt(v=>v+1)}>重新加载</Button></div>:!loaded&&<p role="status">正在加载影像…</p>}
    </div>
    <div className="imaging-preview-meta"><p>{series.modality||series.format} · {series.x} × {series.y} × {series.z} · 层间距 {Number(series.spacing[2].toFixed(3))} mm</p>
      <span>{series.z>1?'滚轮浏览切片 · ':''}拖动平移</span>
      <span>第 {slice+1} / {series.z} 层</span>
    </div>
    {series.z>1&&<Slider aria-label="预览层切" min={0} max={series.z-1} value={slice} onChange={v=>setSlice(Number(v))}/>}
    <div className="imaging-preview-tools">
      <div className="imaging-preview-zoom" role="group" aria-label="影像缩放">
        <Button variant="outline" disabled={zoom<=.25} onClick={()=>setZoom(v=>v-.25)}>缩小</Button>
        <span>{Math.round(zoom*100)}%</span>
        <Button variant="outline" disabled={zoom>=8} onClick={()=>setZoom(v=>v+.25)}>放大</Button>
      </div>
      <div className="imaging-preview-window" role="group" aria-label="窗宽窗位">
        <Tooltip trigger="focus" placement="bottom" content={windowTip('窗宽控制对比度。数值越大，对比度越低。')}>
          <label>窗宽<InputNumber aria-label="窗宽" theme="normal" value={width} min={1} onChange={n=>{if(typeof n==='number'&&Number.isFinite(n)&&n>=1)setWidth(n)}}/></label>
        </Tooltip>
        <Tooltip trigger="focus" placement="bottom" content={windowTip(series.invert?'窗位控制亮度。当前为反色显示，数值越大越亮。':'窗位控制亮度。数值越大，画面越暗。')}>
          <label>窗位<InputNumber aria-label="窗位" theme="normal" value={center} onChange={n=>{if(typeof n==='number'&&Number.isFinite(n))setCenter(n)}}/></label>
        </Tooltip>
      </div>
      <Button variant="text" theme="primary" onClick={reset}>复位</Button>
    </div>
    {!!series.warnings?.length&&<Alert theme="warning" message={series.warnings.join(' ')}/>}
  </>;
}
