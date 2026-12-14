import{useMemo,useRef,useState}from'react';import ResultSubmissionDialog from '../business/ResultSubmissionDialog';
import type{CadProject}from'./cadProject';import{deliveryCheck,deliveryKinds}from'./cadDelivery.mjs';import{unifiedRequest}from'../business/unifiedClient';
export type CadDelivery={id:string;version:string;reviewStatus:string;locked:boolean;objects:{objectId:string;name:string;fileId?:string;fileHash?:string}[]};
export default function CadSubmissionDialog({project,version,onClose,onSubmitted,onInspect}:{project:CadProject;version?:number;onClose:()=>void;onSubmitted:(delivery:CadDelivery)=>void;onInspect?:(id:string)=>void}){
 const items=useMemo(()=>project.objects.filter(o=>deliveryKinds.has(o.kind)).map(o=>({...o,check:deliveryCheck(o)})),[project]),candidates=items.filter(o=>o.check.eligible),[selected,setSelected]=useState(()=>candidates.map(o=>o.id)),[busy,setBusy]=useState(false),[error,setError]=useState(''),flight=useRef(false);
 const request=useRef<{key:string;body:unknown}>();
 const submit=async()=>{if(flight.current||!selected.length)return;flight.current=true;setBusy(true);setError('');const key=selected.join(',');if(request.current?.key!==key)request.current={key,body:{id:project.taskId,version,artifact:{id:crypto.randomUUID(),version:'server',cadProject:project,objectIds:selected}}};
  try{const result=await unifiedRequest<{resultId:string;resultVersion:string;cadDelivery?:CadDelivery}>('cad-submit',request.current.body);onSubmitted(result.cadDelivery||{id:result.resultId,version:result.resultVersion,reviewStatus:'待审核',locked:false,objects:candidates.filter(o=>selected.includes(o.id)).map(o=>({objectId:o.id,name:o.name}))})}catch(e){setError((e as Error).message);flight.current=false;setBusy(false)}
 };
 return <ResultSubmissionDialog items={items.map(o=>({id:o.id,name:o.name,reason:o.check.reason}))} selected={selected} onSelection={ids=>{setSelected(ids);setError('')}} busy={busy} error={error} onInspect={onInspect} onConfirm={()=>void submit()} onClose={onClose}/>;
}
