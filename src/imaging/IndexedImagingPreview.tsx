import {useEffect,useRef,useState} from 'react';
import {Alert,Button,Dialog,Select,Slider} from 'tdesign-react';
import {unifiedRequest} from '../business/unifiedClient';
import type {ImagingIndex} from './model';
import './imaging.css';
export function IndexedImagingPreview({orderId,fileId,onClose}:{orderId:string;fileId:string;onClose:()=>void}){
 const [data,setData]=useState<ImagingIndex|null>(null),[seriesId,setSeriesId]=useState(''),[slice,setSlice]=useState(0),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{let active=true;void unifiedRequest<ImagingIndex>('imaging?orderId='+encodeURIComponent(orderId)).then(index=>{if(active){setData(index);const chosen=index.series.find(s=>s.attachmentIds.includes(fileId)&&s.usable)||index.series.find(s=>s.attachmentIds.includes(fileId));setSeriesId(chosen?.id||'');setSlice(chosen?Math.floor(chosen.z/2):0);}}).catch(e=>{if(active){setError(e.message);setLoading(false);}});return()=>{active=false};},[orderId,fileId,revision]);
 const options=data?.series.filter(s=>s.attachmentIds.includes(fileId))||[],series=options.find(s=>s.id===seriesId);
 useEffect(()=>{
  if(!series||!data){if(data){setLoading(false);setError(data.error||data.stage||'暂无可预览的影像序列。');}return;}
  const abort=new AbortController();let active=true;setLoading(true);setError('');
  void fetch('/api/admin/business/imaging-plane?'+new URLSearchParams({orderId,assetId:data.id,seriesId:series.id,axis:'0',index:String(slice)}),{credentials:'same-origin',signal:abort.signal}).then(async response=>{if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'影像加载失败。');}const buffer=await response.arrayBuffer();if(buffer.byteLength!==series.x*series.y*4)throw Error('影像数据不完整。');if(!active)return;const values=new Float32Array(buffer),pixels=new Uint8ClampedArray(series.x*series.y*4);for(let i=0;i<values.length;i++){const gray=Math.max(0,Math.min(255,Math.round((values[i]-series.windowCenter+series.windowWidth/2)/Math.max(1,series.windowWidth)*255))),v=series.invert?255-gray:gray;pixels.set([v,v,v,255],i*4);}const target=canvas.current;if(target){target.width=series.x;target.height=series.y;target.getContext('2d')?.putImageData(new ImageData(pixels,series.x,series.y),0,0);}setLoading(false);}).catch(e=>{if(active){setError(e.message);setLoading(false);}});
  return()=>{active=false;abort.abort();};
 },[orderId,data?.id,series?.id,slice,revision]);
 return <Dialog visible className="imaging-preview-dialog" header="医学影像只读预览" footer={false} width={800} onClose={onClose} destroyOnClose><div className="imaging-preview-content">
  {options.length>1&&<Select aria-label="预览影像序列" value={seriesId} options={options.map(s=>({label:s.name,value:s.id}))} onChange={v=>{setSeriesId(String(v));setSlice(0)}}/>}
  {error?<div className="imaging-preview-error"><Alert theme="warning" message={error}/><Button variant="text" onClick={()=>setRevision(v=>v+1)}>重新加载</Button></div>:<div className="imaging-preview-stage"><canvas ref={canvas} aria-label="实际源影像预览" style={{visibility:!series||loading?'hidden':'visible'}}/>{loading&&<p role="status">正在加载影像…</p>}</div>}
  {series&&!error&&<><div className="imaging-preview-meta"><p>{series.format} · {series.x} × {series.y} × {series.z}</p><span>第 {slice+1} / {series.z} 层</span></div>{series.z>1&&<Slider aria-label="预览层切" min={0} max={series.z-1} value={slice} onChange={v=>setSlice(Number(v))}/>}</>}
 </div></Dialog>;
}
