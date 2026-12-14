import{useEffect,useRef,useState}from'react';
import{Alert,Button,Dialog,InputNumber,Select}from'tdesign-react';
import{unifiedRequest}from'../business/unifiedClient';
import{SavedReconstructionModel,type WorkingReconstructionModel}from'./SavedReconstructionModel';
import type{SourceVolume}from'./sourceImaging.mjs';
type Status={model?:WorkingReconstructionModel;job?:{id:string;status:string;error?:string;reconstruction?:{method:string;threshold:number}}};
export default function AutomaticReconstruction({taskId,volume,initial}:{taskId:string;volume:SourceVolume;initial?:WorkingReconstructionModel}){
 const[status,setStatus]=useState<Status>({model:initial}),[error,setError]=useState(''),[parameters,setParameters]=useState(false),[method,setMethod]=useState('auto'),[threshold,setThreshold]=useState<number|undefined>(),[starting,setStarting]=useState(false);
 const mounted=useRef(false),flight=useRef(false),key=JSON.stringify(volume.remote);
 const generate=async(values:{method:string;threshold?:number},explicit=false)=>{
  if(flight.current)return;flight.current=true;setStarting(true);setError('');
  try{const result=await unifiedRequest<Status>('reconstruction-generate',{taskId,assetId:volume.remote!.assetId,seriesId:volume.remote!.seriesId,...values});if(mounted.current){setStatus(s=>({...s,...result}));if(explicit)setParameters(false)}}catch(e){if(mounted.current)setError((e as Error).message)}finally{flight.current=false;if(mounted.current)setStarting(false)}
 };
 useEffect(()=>{mounted.current=true;let active=true,loading=false;
  const refresh=async()=>{if(loading)return;loading=true;try{const result=await unifiedRequest<Status>('reconstruction-status?'+new URLSearchParams({taskId}));if(!active)return;setStatus(result);setError('');if(!result.model&&!result.job)void generate({method:'auto'})}catch(e){if(active)setError((e as Error).message)}finally{loading=false}};
  void refresh();const timer=setInterval(()=>void refresh(),1500);return()=>{active=false;mounted.current=false;clearInterval(timer)};
 },[taskId,key]);
 const busy=starting||status.job?.status==='processing',file=status.model||initial,modelType=status.job?.reconstruction?.method;
 return <><div className="reconstruction-model-container" data-auto-reconstruction={status.job?.status||'initial'}>{file?<SavedReconstructionModel taskId={taskId} file={file}/>:<div className="source-view-empty" role="status"><p>{busy?'正在生成三维模型…':status.job?.error||error||'正在读取重建任务…'}</p>{!busy&&(error||status.job?.error)&&<Button variant="outline" onClick={()=>void generate({method})}>重新生成</Button>}</div>}</div>
  <div className="reconstruction-generation-status"><span role="status">{busy?'正在生成…':modelType==='bone'?'骨组织基础模型':file?'三维重建模型':''}</span><Button tag="button" size="small" variant="text" disabled={busy} onClick={()=>setParameters(true)}>重建参数</Button></div>
  {file&&(error||status.job?.error)&&<div className="reconstruction-generation-error"><Alert theme="error" message={error||status.job?.error}/></div>}
  <Dialog visible={parameters} header="基础重建参数" width={480} confirmBtn={{content:'重新生成',loading:busy,disabled:busy}} cancelBtn={{content:'取消',disabled:busy}} onClose={()=>{if(!busy)setParameters(false)}} onConfirm={()=>void generate({method,...(threshold===undefined?{}:{threshold})},true)}><div className="reconstruction-generation-fields"><label><span>模型类型</span><Select value={method} options={[{value:'auto',label:'自动选择'},{value:'bone',label:'骨组织'},{value:'outer',label:'组织外形'}]} onChange={v=>setMethod(String(v))}/></label><label><span>分割阈值 / {volume.modality==='CT'?'HU':'灰度'}</span><InputNumber aria-label="重建阈值" value={threshold??''} placeholder="自动" min={-10000} max={10000} onChange={v=>setThreshold(typeof v==='number'?v:undefined)}/></label>{error&&<Alert theme="error" message={error}/>}</div></Dialog>
 </>;
}
