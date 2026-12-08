import {useCallback,useEffect,useState} from 'react';
import {Alert,Dialog} from 'tdesign-react';
import type {Attachment} from '../sales/model';
import {ImagingPreview} from '../sales/business/ImagingPreview';
export function SharedAttachmentPreview({orderId,file,onClose}:{orderId:string;file:Attachment;onClose:()=>void}){
 const [url,setUrl]=useState(''),[error,setError]=useState('');
 const imaging=/\.(dcm|dicom|nii)$/i.test(file.name),path='/api/admin/business/task-file?'+new URLSearchParams({orderId,fileId:file.id});
 const load=useCallback(async()=>{const r=await fetch(path,{credentials:'same-origin'});if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(data.error||'资料读取失败。')}return r.blob();},[path]);
 useEffect(()=>{if(imaging)return;let active=true,objectUrl='';void load().then(blob=>{if(active){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};},[load,imaging]);
 if(imaging)return <ImagingPreview owner="" file={file} load={load} onClose={onClose}/>;
 return <Dialog visible header={file.name} footer={false} width="70%" onClose={onClose} destroyOnClose>{error?<Alert theme="error" message={error}/>:!url?<p role="status">正在读取资料…</p>:file.type.startsWith('image/')?<img className="admin-order-image-preview" src={url} alt={file.name}/>:['application/pdf','text/plain'].includes(file.type)?<iframe title={file.name} src={url+'#toolbar=0'} sandbox="" className="admin-order-file-preview"/>:<Alert theme="info" message="此格式暂不支持在线预览。"/>}</Dialog>;
}
