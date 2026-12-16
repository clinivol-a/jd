import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Alert,Button,InputNumber,Radio,Select,Slider} from 'tdesign-react';
import {unifiedRequest} from '../business/unifiedClient';
import type {ImagingIndex,ImagingSeriesIndex} from '../imaging/model';
import {SliceCanvas} from '../reconstruction/SourceImagingViews';
import type {SliceState as SourceViewState} from '../reconstruction/sourceView';
import type {CSSProperties,ReactNode} from 'react';
import type {SourceVolume} from '../reconstruction/sourceImaging.mjs';

const clamp=(n:number,max:number)=>Math.max(0,Math.min(max,n));
const initial=(s:ImagingSeriesIndex):SourceViewState=>({slices:[Math.floor(s.z/2),Math.floor(s.y/2),Math.floor(s.x/2)],center:s.windowCenter,width:s.windowWidth,zoom:1,pan:[0,0],rotation:0});
export function DoctorMpr({orderId,caseLayout=false}:{orderId:string;caseLayout?:boolean}){
 const [data,setData]=useState<ImagingIndex|null>(null),[selected,setSelected]=useState(''),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;setData(null);setError('');const load=()=>void unifiedRequest<ImagingIndex>('imaging?orderId='+encodeURIComponent(orderId)).then(v=>{if(active){setData(v);setError('');setSelected(previous=>v.series.some(s=>s.id===previous)?previous:v.defaultSeriesId||v.series[0]?.id||'');}}).catch(e=>{if(active)setError(e.message)});load();const timer=setInterval(load,5000);return()=>{active=false;clearInterval(timer)}},[orderId,revision]);
 const series=data?.series.find(s=>s.id===selected);
 const seriesSelect=data?.series.length?caseLayout&&data.series.length===1?<span className="doctor-material-value" title={series?.name}>{series?.name}</span>:<Select aria-label="医学影像序列" value={selected} options={data.series.map(s=>({value:s.id,label:s.name}))} onChange={v=>setSelected(String(v))}/>:null;
 const selector=<>{seriesSelect&&(caseLayout?<div className="doctor-material-selection"><span>序列</span>{seriesSelect}</div>:seriesSelect)}<Button variant="outline" onClick={()=>setRevision(v=>v+1)}>重新读取</Button></>;
 const ready=data&&!error&&!['queued','processing','failed'].includes(data.status)&&series?.usable&&series.z>=2;
 return <section aria-label="MPR 医学影像" className={caseLayout?'doctor-case-mpr':undefined}>{!caseLayout||!ready?<div className={'doctor-view-toolbar'+(caseLayout?' doctor-material-toolbar':'')}>{selector}</div>:null}{error?<Alert theme="error" message={error}/>:!data?<p role="status">正在读取影像资料…</p>:['queued','processing'].includes(data.status)?<p role="status">{data.stage||'医学影像正在解析…'}</p>:!ready?<Alert theme="warning" message={data.error||(series&&series.z<2?'仅有单层源影像，请补齐完整序列后查看 MPR。':data.stage)||'该病例尚无可读取的 CT/MR 体数据。'}/>:<MprViews key={data.id+series.id} orderId={orderId} assetId={data.id} series={series} selection={caseLayout?selector:undefined} caseLayout={caseLayout}/>}</section>;
}

function MprViews({orderId,assetId,series:s,selection,caseLayout=false}:{orderId:string;assetId:string;series:ImagingSeriesIndex;selection?:ReactNode;caseLayout?:boolean}){
 const [state,setState]=useState(()=>initial(s)),[tool,setTool]=useState('定位');const latest=useRef(state);latest.current=state;
 const grid=useRef<HTMLDivElement>(null);
 const drag=useRef<{x:number;y:number;state:SourceViewState}|null>(null);
 useEffect(()=>{const el=grid.current;if(!el)return;const wheel=(event:WheelEvent)=>{if(!event.shiftKey)return;const plane=(event.target as Element).closest<HTMLElement>('[data-plane-axis]');if(!plane)return;event.preventDefault();const axis=Number(plane.dataset.planeAxis);setState(v=>({...v,slices:v.slices.map((n,i)=>i===axis?clamp(n+Math.sign(event.deltaY||event.deltaX),[s.z,s.y,s.x][axis]-1):n)}));};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)},[s.z,s.y,s.x]);
 const volume:SourceVolume=useMemo(()=>({x:s.x,y:s.y,z:s.z,values:new Float32Array(0),spacing:s.spacing,invert:s.invert||false,format:s.format,modality:s.modality,orientation:[1,0,0,0,1,0],position:[],studyId:s.studyId,seriesId:s.seriesUid,studyDate:s.studyDate,thickness:s.spacing[2],windowCenter:s.windowCenter,windowWidth:s.windowWidth,remote:{orderId,assetId,seriesId:s.id}}),[s,orderId,assetId]);
 const change=(axis:number,value:number)=>setState(v=>({...v,slices:v.slices.map((n,i)=>i===axis?clamp(value,[s.z,s.y,s.x][axis]-1):n)}));
 const tools=<><Radio.Group variant="default-filled" value={tool} onChange={v=>setTool(String(v))} options={['定位','平移','缩放'].map(value=>({value,label:value}))}/><label>窗位<NumericViewControl label="窗位" value={state.center} onChange={v=>setState(old=>({...old,center:v}))}/></label><label>窗宽<NumericViewControl label="窗宽" min={1} value={state.width} onChange={v=>setState(old=>({...old,width:Math.max(1,v)}))}/></label><Button variant="outline" onClick={()=>setState(initial(s))}>复位视图</Button></>;
 return <>{caseLayout?<div className="doctor-view-toolbar doctor-material-toolbar">{selection}<div className="doctor-material-tools doctor-mpr-tools">{tools}</div></div>:<div className="doctor-mpr-tools">{tools}</div>}<div className="doctor-mpr-grid" ref={grid}>{['轴状位','冠状位','矢状位'].map((title,axis)=>{
 const max=[s.z,s.y,s.x][axis]-1,cross:[number,number]=axis===0?[state.slices[2]/Math.max(1,s.x-1),state.slices[1]/Math.max(1,s.y-1)]:axis===1?[state.slices[2]/Math.max(1,s.x-1),1-state.slices[0]/Math.max(1,s.z-1)]:[state.slices[1]/Math.max(1,s.y-1),1-state.slices[0]/Math.max(1,s.z-1)];
 return <section className="doctor-mpr-view" key={title} aria-label={title}><header><strong>{title}</strong><span>{state.slices[axis]+1} / {max+1}</span></header><div className="doctor-mpr-canvas" data-plane-axis={axis} data-tool={tool} style={{'--doctor-slice-aspect':axis===0?s.x*s.spacing[0]/(s.y*s.spacing[1]):axis===1?s.x*s.spacing[0]/(s.z*s.spacing[2]):s.y*s.spacing[1]/(s.z*s.spacing[2])} as CSSProperties} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);if(tool==='定位'){const canvas=e.currentTarget.querySelector('canvas');if(!canvas)return;const r=canvas.getBoundingClientRect(),x=clamp((e.clientX-r.left)/r.width,1),y=clamp((e.clientY-r.top)/r.height,1);setState(v=>{const n=[...v.slices];if(axis===0){n[2]=Math.round(x*(s.x-1));n[1]=Math.round(y*(s.y-1));}else {n[0]=Math.round((1-y)*(s.z-1));n[axis===1?2:1]=Math.round(x*((axis===1?s.x:s.y)-1));}return {...v,slices:n}});}else drag.current={x:e.clientX,y:e.clientY,state:latest.current};}} onPointerMove={e=>{const d=drag.current;if(d)setState({...d.state,...(tool==='平移'?{pan:[d.state.pan[0]+e.clientX-d.x,d.state.pan[1]+e.clientY-d.y]}:{zoom:Math.max(.25,Math.min(8,d.state.zoom*Math.exp((d.y-e.clientY)/160)))})});}} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}}><SliceCanvas volume={volume} axis={axis} state={state} crosshair={cross}/></div><div className="doctor-mpr-slider"><Slider aria-label={title+'切片'} min={0} max={Math.max(1,max)} disabled={max===0} value={state.slices[axis]} onChange={v=>change(axis,Number(v))}/></div></section>;
 })}</div><p className="doctor-view-caption">{s.format} · {s.x} × {s.y} × {s.z} · Shift + 滚轮或下方滑杆切片，点击定位联动三切面。</p></>;
}

// TDesign 1.18.4 does not forward native input ARIA attributes through InputNumber.
function NumericViewControl({label,value,min,onChange}:{label:string;value:number;min?:number;onChange:(v:number)=>void}){
 const ref=useRef<HTMLSpanElement>(null);useLayoutEffect(()=>{const input=ref.current?.querySelector('input');if(input){input.setAttribute('aria-label',label);input.setAttribute('role','spinbutton');input.setAttribute('aria-valuenow',String(value));if(min!==undefined)input.setAttribute('aria-valuemin',String(min));}},[label,value,min]);
 return <span className="doctor-number-control" ref={ref}><InputNumber value={value} min={min} onChange={v=>{if(typeof v==='number')onChange(v)}}/></span>;
}
