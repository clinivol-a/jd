import {useEffect,useState} from 'react';
import {Alert,Button} from 'tdesign-react';
import {ReadOnlyModel,type PreviewModel} from '../sales/business/ReadOnlyModel';
import {unifiedRequest} from '../business/unifiedClient';
import type {AnnotationView, ReconstructionObject} from './engineeringAnnotations';
export function SavedReconstructionModel({taskId,file,engineering}:{taskId:string;file:ReconstructionObject;engineering?:AnnotationView}){
 const [model,setModel]=useState<PreviewModel|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;setModel(null);setError('');void unifiedRequest<{model:PreviewModel}>('reconstruction-model?'+new URLSearchParams({taskId,fileId:file.fileId})).then(data=>{if(file.key && data.model.resultKey!==file.key)throw Error('工作模型版本已变更，请重新读取。');if(active)setModel(data.model)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[taskId,file.fileId,file.key,attempt]);
 return <div className="professional-result-view" data-working-model={file.fileId}>{error?<><Alert theme="error" message={error}/><Button variant="text" onClick={()=>setAttempt(n=>n+1)}>重新加载</Button></>:model?<ReadOnlyModel model={model} engineering={engineering} navigation/>:<p role="status">正在读取重建成果…</p>}</div>;
}
