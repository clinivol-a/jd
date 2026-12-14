import type {AnnotationView, ReconstructionObject} from '../reconstruction/engineeringAnnotations';
import {useEffect,useRef,useState} from 'react';
import {Alert,Button,Dialog} from 'tdesign-react';
import {ReadOnlyModel,type PreviewModel} from '../sales/business/ReadOnlyModel';
import type {SpatialReview} from '../review/types';
import {unifiedRequest} from './unifiedClient';
export type ResultRef={id:string;version:string;name?:string;reviewStatus?:string;locked?:boolean};
export type ResultMetadata=ReconstructionObject & {id:string;version:string;name:string;fileId:string;fileHash:string;reviewStatus:string;locked:boolean};
export function SharedResultContent({result,assistanceId,pageScrollWheel=false,zoom=1,review,engineering,navigation=false,onMetadata}:{result:ResultRef;engineering?:AnnotationView;onMetadata?:(metadata:ResultMetadata)=>void;assistanceId?:string;pageScrollWheel?:boolean;zoom?:number;review?:SpatialReview;navigation?:boolean}){
 const metadataCallback=useRef(onMetadata);metadataCallback.current=onMetadata;
 const [model,setModel]=useState<PreviewModel|null>(null),[url,setUrl]=useState(''),[type,setType]=useState(''),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let active=true,objectUrl='';const controller=new AbortController();setModel(null);setUrl('');setError('');
  void (async()=>{const query=new URLSearchParams({resultId:result.id,version:result.version,...(assistanceId?{assistanceId}:{})}),data=await unifiedRequest<{model?:PreviewModel;artifact?:ResultMetadata;file:{id:string;name:string;type:string;sha256:string}}>((assistanceId?'review-assistance-preview?':'result-preview?')+query);if(!active)return;if(data.artifact?.id===result.id&&data.artifact.version===result.version)metadataCallback.current?.({
    annotations:data.artifact.annotations?.filter(a=>a.resultId===result.id&&a.resultVersion===result.version&&a.fileHash===data.file.sha256&&a.fileId===data.file.id&&a.deliver),
    objectName:data.artifact.objectName,reconstruction:data.artifact.reconstruction,models:data.artifact.models,id:result.id,version:result.version,name:data.file.name,fileId:data.file.id,fileHash:data.file.sha256,reviewStatus:data.artifact.reviewStatus,locked:!!data.artifact.locked});if(data.model){setModel(data.model);return;}setType(data.file.type);const response=await fetch('/api/admin/business/'+(assistanceId?'review-assistance-file?':'result-file?')+query,{signal:controller.signal,credentials:'same-origin'});if(!response.ok)throw Error('成果文件读取失败，请重试。');const blob=await response.blob();if(active){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);}})().catch(e=>{if(active)setError(e.message)});
  return()=>{active=false;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[result.id,result.version,assistanceId,attempt]);
 if(error)return <div><Alert theme="warning" message={error}/><Button variant="text" onClick={()=>setAttempt(v=>v+1)}>重新加载</Button></div>;
 if(model)return <ReadOnlyModel model={model} pageScrollWheel={pageScrollWheel} zoom={zoom} review={review} engineering={engineering} navigation={navigation}/>;
 if(!url)return <p role="status">正在读取成果…</p>;
 return type.startsWith('image/')?<img className="admin-order-image-preview" src={url} alt={result.name||'成果预览'}/>:['application/pdf','text/plain'].includes(type)?<iframe className="admin-order-file-preview" src={url+'#toolbar=0'} title={result.name||'成果预览'} sandbox=""/>:<Alert theme="info" message="本次提交文件已归档，此格式暂不支持在线预览。"/>;
}
export function SharedResultPreview({result,onClose}:{result:ResultRef;onClose:()=>void}){return <Dialog visible header={result.name||'成果预览'} width="80%" footer={false} onClose={onClose} destroyOnClose><SharedResultContent result={result}/></Dialog>;}
