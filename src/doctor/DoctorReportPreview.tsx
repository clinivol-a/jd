import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {Alert,Button,Dialog,Loading} from 'tdesign-react';
import type {Attachment} from '../sales/model';

/** Reuses the existing authenticated PDF/image raster renderer, avoiding sandboxed PDF plugins. */
export function DoctorReportPreview({orderId,file,onClose,inline=false,selection}:{orderId:string;file:Attachment;onClose:()=>void;inline?:boolean;selection?:ReactNode}){
 const [page,setPage]=useState(1),[pages,setPages]=useState(1),[url,setUrl]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{setPage(1)},[orderId,file.id]);
 useEffect(()=>{const abort=new AbortController();let objectUrl='';setBusy(true);setError('');setUrl('');
  void (async()=>{try{const response=await fetch('/api/admin/business/doctor-report-preview?'+new URLSearchParams({orderId,fileId:file.id,page:String(page)}),{credentials:'same-origin',signal:abort.signal});if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.error||'报告读取失败。');}const blob=await response.blob();if(abort.signal.aborted)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);setPages(Math.max(1,Number(response.headers.get('X-Preview-Pages'))||1));}catch(e){if(!abort.signal.aborted)setError((e as Error).message)}finally{if(!abort.signal.aborted)setBusy(false)}})();
  return()=>{abort.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[orderId,file.id,page,revision]);
 const pageControls=pages>1?<><Button variant="outline" disabled={busy||page<=1} onClick={()=>setPage(v=>v-1)}>上一页</Button><span>{page} / {pages}</span><Button variant="outline" disabled={busy||page>=pages} onClick={()=>setPage(v=>v+1)}>下一页</Button></>:null;
 const content=<Loading loading={busy}><div className="doctor-report-body">{error?<><Alert theme="error" message={error}/><Button variant="outline" onClick={()=>setRevision(v=>v+1)}>重试</Button></>:url?<img src={url} alt={file.name+' 第 '+page+' 页'}/>:<p role="status">正在读取报告…</p>}</div></Loading>;
 if(inline)return <section className="doctor-report-inline" aria-label={file.name}><div className="doctor-view-toolbar doctor-material-toolbar">{selection}<div className="doctor-material-tools">{pageControls}</div></div>{content}</section>;
 return <Dialog visible placement="center" {...{role:'dialog','aria-modal':true,'aria-label':file.name}} header={file.name} className="doctor-report-dialog" width="min(900px,90vw)" onClose={onClose} footer={<div className="doctor-report-footer"><div>{pageControls}</div><Button variant="outline" onClick={onClose}>关闭</Button></div>} destroyOnClose>{content}</Dialog>;
}
