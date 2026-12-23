import {useEffect,useMemo,useState} from 'react';
import type {Task,ImagingSeries} from '../App';
import type {SourceVolume} from './sourceImaging.mjs';
import type {Attachment} from '../sales/model';
import {unifiedRequest} from '../business/unifiedClient';
import {usePreparedInputs} from '../business/prepareDesign';
import type {ImagingIndex,ImagingSeriesIndex} from '../imaging/model';
export type SourceItem={id:string;name:string;files:Attachment[];volume?:SourceVolume;usable?:boolean;derived?:boolean;error?:string;legacyKey?:string};
export function useSourceImaging(task:Task,forReview=false){
 const enabled=Boolean(task.sharedBusiness&&!task.catalogDemo&&(forReview||task.taskType==='三维重建'));
 const prepared=usePreparedInputs(enabled&&!forReview?task.id:undefined)?.imaging;
 const [data,setData]=useState<{taskId:string;index?:ImagingIndex;error?:string}>({taskId:''}),[revision,retry]=useState(0);
 useEffect(()=>{
  if(!enabled||!task.orderId)return;
  if(prepared&&revision===0){setData({taskId:task.id,index:prepared});return}
  let active=true;let timer:ReturnType<typeof setTimeout>;setData(old=>old.taskId===task.id&&old.index?.status==='completed'?old:{taskId:task.id});
  const load=async()=>{try{const index=await unifiedRequest<ImagingIndex>('imaging?'+new URLSearchParams({orderId:task.orderId!,taskId:task.id}));if(active){
    setData({taskId:task.id,index})
    if(index.status==='queued'||index.status==='processing')timer=setTimeout(load,2000)
  }}catch(e){if(active)setData(old=>({...old,taskId:task.id,error:(e as Error).message}));}};
  void load();return()=>{active=false;clearTimeout(timer)};
 },[enabled,task.id,task.orderId,task.imaging?.assetId,revision]);
 const current=data.taskId===task.id?data:undefined,index=current?.index;
 const items=useMemo<SourceItem[]>(()=>{
 const indexed=index?.series||[],rows:SourceItem[]=indexed.map(s=>({id:index!.id+':'+s.id,name:s.name,usable:index?.status==='completed'&&s.usable,files:(task.materials||[]).filter(f=>s.attachmentIds.includes(f.id)),derived:!!s.derived,legacyKey:!s.derived&&s.attachmentIds.length===1?s.attachmentIds[0]:undefined,error:index!.status==='failed'?index!.error:undefined,volume:{x:s.x,y:s.y,z:s.z,values:new Float32Array(0),spacing:s.spacing,invert:s.invert||false,format:s.format,modality:s.modality,description:s.name,affine:s.affine,orientation:s.affine?.length===4?[0,1].flatMap(j=>[0,1,2].map(i=>s.affine[i][j]*(i<2?-1:1)/s.spacing[j])):[],position:s.affine?.slice(0,3).map((a,i)=>a[3]*(i<2?-1:1))||[],studyId:s.studyId,seriesId:s.seriesUid,studyDate:s.studyDate,thickness:s.spacing[2],windowCenter:s.windowCenter,windowWidth:s.windowWidth,previewShape:s.previewShape,remote:{orderId:task.orderId!,taskId:task.id,assetId:index!.id,seriesId:s.id}}}));
 if(!rows.length&&(current?.error||index?.status==='failed'||index?.status==='missing'))rows.push({id:'load-error',name:'订单影像',files:[],error:current?.error||index?.error||index?.stage||'没有可加载的序列。'});
 return rows
 },[index,current?.error,task.id,task.orderId,task.materials])
 const series:ImagingSeries[]=items.map(item=>({id:item.id,name:item.name,modality:item.volume?.modality||'',format:item.volume?.format==='NIfTI'?'NIfTI':'DICOM',slices:item.volume?.z||0,thickness:item.volume?.thickness?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:3}).format(item.volume.thickness)+' mm':'—',studyId:item.volume?.studyId||item.id,studyName:item.name,studyDate:(item.volume?.studyDate||'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),description:item.error||(item.derived?'派生影像':'订单源影像')}));
 // The backend's explicit default selects a usable CT volume, then largest depth and finest spacing.
 const defaultId=index?.defaultSeriesId?index.id+':'+index.defaultSeriesId:undefined;
 if(defaultId){const at=series.findIndex(s=>s.id===defaultId);if(at>0)series.unshift(...series.splice(at,1));}
 const addSeries=(entry:ImagingSeriesIndex)=>{
   const id=index!.id+':'+entry.id
   setData(prev=>{
     if(!prev?.index||prev.index.id!==index!.id||prev.index.series.some(s=>s.id===entry.id))return prev
     return {...prev,index:{...prev.index,series:[...prev.index.series,entry]}}
   })
   return id
 }
 return {enabled,items,addSeries,error:current?.error,loading:enabled&&!current?.error&&(!index||['queued','processing'].includes(index.status)),series,retry:()=>retry(n=>n+1)};
}
