import {useCallback,useEffect,useRef,useState} from 'react';
import {Alert,Button,Dialog,Loading} from 'tdesign-react';
import type {Task} from '../App';
import {unifiedRequest} from './unifiedClient';

export type SavedSubmissionOperation={request:{id:string;action:string;version?:number;artifact:{id:string;version:string;fileId:string}};attempt:Promise<unknown>;applied?:boolean};
// Called only by an explicit submit click. Rendering or remounting a dialog never starts a submission.
export function submitSavedResult(task:Task,fileId:string):SavedSubmissionOperation{
 const request={id:task.id,action:'submit',version:task.version,artifact:{id:crypto.randomUUID(),version:'server',fileId}};
 const attempt=unifiedRequest('task',request);void attempt.catch(()=>{});
 return {request,attempt};
}
export function SavedResultSubmission({operation,onClose,onSaved}:{operation:SavedSubmissionOperation;onClose:()=>void;onSaved:()=>Promise<unknown>}){
 const callbacks=useRef({onSaved});callbacks.current={onSaved};
 const flight=useRef(false),committed=useRef(false),mounted=useRef(false);
 const [phase,setPhase]=useState<'submitting'|'success'|'error'>('submitting'),[error,setError]=useState(''),[syncError,setSyncError]=useState(false);
 const refresh=useCallback(async()=>{
  try{await callbacks.current.onSaved();if(mounted.current)setSyncError(false)}catch{if(mounted.current)setSyncError(true)}
 },[]);
 const observe=useCallback(async(attempt:Promise<unknown>)=>{
  if(flight.current)return;
  flight.current=true;setPhase('submitting');setError('');
  try{
   await attempt;committed.current=true;
   await refresh();if(mounted.current)setPhase('success');
  }catch(e){if(mounted.current){setError((e as Error).message);setPhase('error')}}finally{flight.current=false}
 },[refresh]);
 const retry=()=>{if(!flight.current&&!committed.current)void observe(unifiedRequest('task',operation.request))};
 useEffect(()=>{mounted.current=true;void observe(operation.attempt);return()=>{mounted.current=false}},[operation,observe]);
 if(phase==='submitting')return <Loading fullscreen text="正在提交审核…"/>;
 if(phase==='error')return <Dialog visible header="提交失败" width={480} confirmBtn="重试" cancelBtn="关闭" onConfirm={retry} onClose={onClose}><Alert theme="error" message={error}/></Dialog>;
 return <Dialog visible header="已提交审核" width={480} confirmBtn="确定" cancelBtn={null} onConfirm={onClose} onClose={onClose}>
  <p style={{margin:0}}>成果已进入审核阶段，审核期间暂不可修改。</p>
  {syncError&&<Alert theme="warning" message="审核已提交，页面状态同步失败。" operation={<Button variant="text" onClick={()=>void refresh()}>重新加载</Button>}/>}
 </Dialog>;
}
