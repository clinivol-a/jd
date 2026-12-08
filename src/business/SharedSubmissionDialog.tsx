import {useRef,useState} from 'react';
import {Alert,Dialog,MessagePlugin} from 'tdesign-react';
import type {Task} from '../App';
import {unifiedRequest} from './unifiedClient';
import {fileContent} from './orderFiles';
import {SavedResultSubmission,type SavedSubmissionOperation} from './SavedResultSubmission';
type SubmissionProps={task:Task;onClose:()=>void;onSaved:(submitted?:{id:string;version?:number})=>Promise<unknown>;beforeSubmit?:()=>void;operation?:SavedSubmissionOperation};
export function SharedSubmissionDialog(props:SubmissionProps){
 if(props.task.simulationSubmission||props.task.taskType==='三维重建')return <ReconstructionSubmissionDialog {...props}/>;
 return props.operation?<SavedResultSubmission operation={props.operation} onClose={props.onClose} onSaved={props.onSaved}/>:<FileSubmissionDialog {...props}/>;
}
function ReconstructionSubmissionDialog({task,onClose,onSaved}:SubmissionProps){
 const flight=useRef(false),request=useRef<{id:string;version?:number;artifact:{id:string;version:string;fileId?:string;simulate?:boolean}}>();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const submit=async()=>{
  if(flight.current)return;
  if(!task.simulationSubmission&&!task.workspaceModel){setError('当前工程尚未生成可提交的重建成果。');return;}
  request.current??={id:task.id,version:task.version,artifact:{id:crypto.randomUUID(),version:'server',...(task.simulationSubmission?{simulate:true}:{fileId:task.workspaceModel!.fileId})}};
  flight.current=true;setBusy(true);setError('');
  try{await unifiedRequest(task.taskType==='三维重建'?'reconstruction-submit':'task',task.taskType==='三维重建'?request.current:{...request.current,action:'submit'})}catch(e){setError((e as Error).message);flight.current=false;setBusy(false);return;}
  try{await onSaved({id:task.id,version:request.current.version});void MessagePlugin.success('已提交审核')}catch{void MessagePlugin.warning('审核已提交，页面状态同步失败，请刷新查看。')}
  onClose();
 };
 return <Dialog visible header="提交审核" width={480} confirmBtn={{content:'确认提交',loading:busy,disabled:busy}} cancelBtn={{content:'取消',disabled:busy}} onConfirm={()=>void submit()} onClose={()=>{if(!busy)onClose()}} destroyOnClose><p style={{margin:0}}>是否提交审核？</p>{error&&<Alert theme="error" message={error}/>}</Dialog>;
}
function FileSubmissionDialog({task,onClose,onSaved,beforeSubmit}:SubmissionProps){
 const lock=useRef(false);
 const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const submit=async()=>{if(lock.current)return;if(!file){setError('请选择本次提交的成果文件。');return;}lock.current=true;setBusy(true);setError('');try{beforeSubmit?.();const saved=await unifiedRequest<{id:string}>('result-upload',{taskId:task.id,file:{name:file.name,content:await fileContent(file)}});await unifiedRequest('task',{id:task.id,action:'submit',version:task.version,artifact:{id:crypto.randomUUID(),version:'server',fileId:saved.id}});await onSaved();onClose();}catch(e){setError((e as Error).message)}finally{lock.current=false;setBusy(false)}};
 return <Dialog visible header="提交成果审核" width={560} confirmBtn={{content:'确认提交审核',loading:busy,disabled:busy||!file}} cancelBtn={{content:'取消',disabled:busy}} onConfirm={()=>void submit()} onClose={()=>{if(!busy)onClose()}} destroyOnClose><div className="shared-submission-form"><p>提交后将保存本次成果快照，等待指定的专业审核人审核。审核退回后可修改并提交新版本。</p><label><span>成果文件 <em>*</em></span><input aria-label="成果文件" type="file" accept=".stl,.pdf,.png,.jpg,.jpeg,.txt,.zip" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setError('')}}/></label><p className="admin-muted">支持 STL、PDF、图片、TXT 或 ZIP，单个文件不超过 20MB。</p>{error&&<Alert theme="error" message={error}/>}</div></Dialog>;
}
