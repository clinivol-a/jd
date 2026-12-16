import{useEffect,useMemo,useState}from'react';import{Alert,Button,Card,Checkbox,Empty}from'tdesign-react';
import type{Task}from'../App';import{ReadOnlyModel,type PreviewModel}from'../sales/business/ReadOnlyModel';import{unifiedRequest}from'./unifiedClient';
import {fileUrl} from '../fea/useFeaProject';
import {SharedResultPreview} from './SharedResultPreview';
type AnalysisRef={taskId:string;id:string;version:string;name:string;notes?:string};
type Input={fea?:AnalysisRef;models?:{objectId:string;fileId:string;fileHash:string;model:PreviewModel}[];model:PreviewModel;artifact:{id:string;version:string;name:string;fileHash:string};cad?:{objects:{objectId:string;name:string;fileHash:string}[]};source:{orderId:string;upstreamTaskId:string;fileId:string;units:string;coordinateSystem:string}};
function AnalysisFiles({result}:{result:AnalysisRef}){
 const [show,setShow]=useState(false)
 function download(kind:'data'|'report'){
   const link=document.createElement('a')
   link.href=fileUrl(result.taskId,kind,result)
   link.download=kind==='report'?result.name:'静力分析结果.json'
   link.click()
 }
 return <>
  <div className="project-info-wide">
   <dt>有限元成果</dt>
   <dd className="admin-actions">
    <span>已通过</span>
    <Button variant="text" theme="primary" onClick={()=>setShow(true)}>预览报告</Button>
    <Button variant="text" theme="primary" onClick={()=>download('report')}>下载报告</Button>
    <Button variant="text" theme="primary" onClick={()=>download('data')}>下载结果数据</Button>
   </dd>
  </div>
  {result.notes&&<div className="project-info-wide"><dt>分析说明</dt><dd>{result.notes}</dd></div>}
  {show&&<SharedResultPreview result={{...result,isFea:true}} onClose={()=>setShow(false)}/>}
 </>
}
export default function FiniteElementInput({task}:{task:Task}){
 const[data,setData]=useState<Input|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[fitRequest,setFitRequest]=useState(0),[hiddenObjects,setHiddenObjects]=useState<string[]>([]);
 useEffect(()=>{let active=true;setData(null);setError('');void unifiedRequest<Input>('task-input-preview?'+new URLSearchParams({taskId:task.id})).then(v=>{if(active)setData(v)}).catch(e=>{if(active)setError((e as Error).message)});return()=>{active=false}},[task.id,task.inputArtifact?.id,task.inputArtifact?.version,attempt]);
 useEffect(()=>setHiddenObjects([]),[data?.artifact.id]);
 const model=useMemo(()=>{if(!data?.models?.length)return data?.model;const positions:number[]=[],indices:number[]=[];for(const object of data.models.filter(o=>!hiddenObjects.includes(o.objectId))){const offset=positions.length/3;for(const n of object.model.positions)positions.push(n);for(const i of object.model.indices)indices.push(i+offset)}if(!indices.length)return null;return{positions,indices,kind:'stl',variant:0,resultKey:data.artifact.fileHash}},[data,hiddenObjects]);
 return <Card bordered={false} className="project-stages-card finite-element-input"><div className="section-heading"><h2>CAD 正式成果</h2><div className="admin-actions"><span>{data?'已通过':''}</span><Button tag="button" size="small" variant="outline" disabled={!data} onClick={()=>setFitRequest(n=>n+1)}>适配视图</Button></div></div>{error?<Alert theme="error" message={error} operation={<Button variant="text" onClick={()=>setAttempt(n=>n+1)}>重新加载</Button>}/>:data?<><dl className="project-info-grid"><div><dt>成果名称</dt><dd>{data.artifact.name}</dd></div><div><dt>来源订单</dt><dd>{task.businessNo}</dd></div><div><dt>模型单位</dt><dd>{data.source.coordinateSystem} · {data.source.units}</dd></div><div className="project-info-wide"><dt>交付对象</dt><dd>{data.cad?.objects?<div className="finite-element-objects">{data.cad.objects.map(o=><Checkbox key={o.objectId} checked={!hiddenObjects.includes(o.objectId)} onChange={checked=>setHiddenObjects(ids=>checked?ids.filter(id=>id!==o.objectId):[...ids,o.objectId])}>{o.name}</Checkbox>)}</div>:data.artifact.name}</dd></div>{data.fea&&<AnalysisFiles result={data.fea}/>}</dl><div className="finite-element-model" data-source-result={data.artifact.id} data-source-version={data.artifact.version} data-file-hash={data.artifact.fileHash} data-object-files={data.models?.map(o=>o.fileId).join(",")}><>{model?<ReadOnlyModel model={model} navigation fitRequest={fitRequest}/>:<Empty title="请选择要查看的成果对象" description={null}/>}</></div></>:<p role="status">正在加载上游 CAD 正式成果…</p>}</Card>;
}
