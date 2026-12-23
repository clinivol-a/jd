import {useEffect,useState} from 'react';
import {Alert,Button,Card,Checkbox,Collapse,Tag} from 'tdesign-react';
import {AdminTable} from '../admin/AdminTable';
import {fileFormat} from '../admin/orderRules.mjs';
import {formatDateTime} from '../dateTime';
import {ImagingDetailsDrawer} from '../imaging/ImagingDetailsDrawer';
import {SeriesPreview} from '../imaging/IndexedImagingPreview';
import type {ImagingIndex,ImagingSeriesIndex} from '../imaging/model';
import {formatBytes} from '../imaging/limits.mjs';
import {isImaging} from '../sales/orderRules.mjs';
import type {Attachment} from '../sales/model';
import {leaderRequest,type LeaderOrder} from './model';

export function attachmentDownload(orderId:string,file:Attachment){
  const href=file.storage==='shared-order'?'/api/admin/business/order-file?id='+encodeURIComponent(file.id):
    '/api/admin/order-attachment?'+new URLSearchParams({orderId,fileId:file.id});
  return <Button variant="text" theme="primary" onClick={()=>{
    const a=document.createElement('a');a.href=href;a.download=file.name;a.click();
  }}>下载</Button>;
}

export function useOrderImaging(order:LeaderOrder){
  const [data,setData]=useState<ImagingIndex>(),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  const [draft,setDraft]=useState<{assetId:string;ids:string[]}>();
  const required=order.plannedStages.includes('三维重建');
  const editing=order.status==='待审核'&&required;
  const index=(!order.imaging?.assetId||order.imaging.assetId===data?.id)?data:undefined;
  useEffect(()=>{
    let active=true,timer:ReturnType<typeof setTimeout>;
    setError('');
    const load=async()=>{
      try{
        const next=await leaderRequest<ImagingIndex>('imaging?orderId='+encodeURIComponent(order.id));
        if(!active)return;
        setData(next);
        if(['processing','queued'].includes(next.status))timer=setTimeout(load,1500);
      }catch(e){if(active)setError((e as Error).message)}
    };
    void load();
    return ()=>{active=false;clearTimeout(timer)};
  },[order.id,order.imaging?.assetId,attempt]);
  const loading=!error&&(!index||['processing','queued'].includes(index.status));
  const available=index?.status==='completed'?index.series.filter(s=>s.usable):[];
  const ids=!editing?order.imagingSelection?.seriesIds||[]:
    draft&&draft.assetId===index?.id?draft.ids:available.length===1?[available[0].id]:[];
  const change=(id:string,checked:boolean)=>{
    if(!editing||!index||!available.some(s=>s.id===id))return;
    const chosen=new Set(ids);
    if(checked)chosen.add(id);else chosen.delete(id);
    setDraft({assetId:index.id,ids:available.filter(s=>chosen.has(s.id)).map(s=>s.id)});
  };
  const [retrying,setRetrying]=useState(false);
  const [retryError,setRetryError]=useState('');
  const reparse=async()=>{
    if(!editing||retrying||index?.status!=='failed')return;
    setRetrying(true);setRetryError('');
    try{
      const next=await leaderRequest<ImagingIndex>('imaging-retry',{orderId:order.id,assetId:index.id});
      setData(next);setDraft(undefined);setAttempt(v=>v+1);
    }catch(e){setRetryError((e as Error).message);setAttempt(v=>v+1)}
    finally{setRetrying(false)}
  };
  const warning=editing&&!error&&!loading&&index?.status==='completed'&&!index.issues?.length&&!available.length?'暂无可用于三维重建的影像，请退回销售补充医学影像。':'';
  const reason=!required?'':error||(loading?'医学影像尚未解析完成，暂不能审核受理。':warning||(index?.status==='failed'?'影像解析失败，请检查原始文件并重新解析。':'')||(!ids.length?'请至少选择一组用于三维重建的医学影像。':''));
  return {index,error,reparse,retrying,retryError,retry:()=>setAttempt(v=>v+1),loading,warning,reason,required,editing,ids,change};
}

export function OrderImaging({order,review,disabled}:{order:LeaderOrder;review:ReturnType<typeof useOrderImaging>;disabled:boolean}){
  const [preview,setPreview]=useState(''),[details,setDetails]=useState<Attachment>();
  const {index,error,loading,warning,required,editing,ids,change}=review;
  const sources=(order.materials||[]).filter(isImaging);
  const names=(ids:string[])=>sources.filter(f=>ids.includes(f.id)).map(f=>f.name).join('、');
  const rows=(index?.series||[]).map((s,i)=>({...s,name:s.name?.trim()||((s.modality||s.format)+' 序列 '+(i+1))}));
  const confirmed=order.imagingSelection;
  const readOnly=disabled||!editing;
  return <Card bordered={false} className="project-info-card leader-attachments leader-imaging">
    <div className="section-heading"><h2>医学影像</h2></div>
    <div className="leader-imaging-summary">
      {order.id.startsWith('DEMO-R3-BUSINESS-')&&<span>这是预置样例。查看销售新提交的订单，请按销售端的订单编号查找。</span>}
      {!!sources.length&&<span style={{overflowWrap:'anywhere'}}>原始文件　{sources.slice(0,2).map(f=>f.name).join('、')}{sources.length>2?' 等 '+sources.length+' 个文件':''}</span>}
      {error?<Alert theme="warning" message={error} operation={<Button variant="text" onClick={review.retry}>重试</Button>}/>:
        loading?<span role="status">{index?.stage||'正在读取医学影像…'}</span>:
        <span>共 {sources.length} 个原始文件，解析出 {rows.length} 组影像序列{index?.instanceCount?'（'+index.instanceCount+' 张）':''}
          {editing||confirmed?'，已选择 '+ids.length+' 组':''}{index?.duplicates?'，已去重 '+index.duplicates+' 个实例':''}</span>}
      {confirmed&&<span>确认时间 {formatDateTime(confirmed.confirmedAt)}</span>}
      {!editing&&required&&!confirmed&&order.status==='处理中'&&<span>历史订单沿用原影像来源。</span>}
      {index?.error&&!index.issues?.length&&<Alert theme="warning" message={index.error}/>}
      {index?.issues?.slice(0,5).map((item,i)=><Alert key={i} theme="warning"
        message={[item.name,names(item.attachmentIds),item.message].filter(Boolean).join(' · ')}/>)}
      {(index?.issues?.length||0)>5&&<span>共 {index?.issues?.length} 项异常，详见原始文件。</span>}
      {editing&&index?.status==='failed'&&<><Button size="small" variant="outline" loading={review.retrying} disabled={disabled} onClick={()=>void review.reparse()}>重新解析</Button>
        {review.retryError&&<span role="alert">{review.retryError}</span>}</>}
      {warning&&<Alert theme="warning" message={warning}/>}
    </div>
    {!!rows.length&&<AdminTable<ImagingSeriesIndex> rows={rows} paginate={false} fixedLeadingColumns={2} columns={[
      ...(required?[{key:'choice',label:'用于重建',width:110,render:(s:ImagingSeriesIndex)=>
        <Checkbox aria-label={'用于重建 '+s.name} disabled={readOnly||!s.usable} checked={ids.includes(s.id)} onChange={checked=>change(s.id,checked)}/>}]:[]),
      {key:'name',label:'影像序列',width:204,render:s=>s.name},
      {key:'modality',label:'类型',width:80,render:s=>s.modality||s.format},
      {key:'count',label:'影像数量',width:108,render:s=>(s.instanceCount||s.z)+' 张'},
      {key:'spacing',label:'层间距',width:110,render:s=>Number(s.spacing[2].toFixed(3))+' mm'},
      {key:'source',label:'原始文件',width:205,render:s=>names(s.attachmentIds)},
      {key:'status',label:'解析状态',width:135,render:s=>s.usable?<Tag theme="success" variant="light">解析成功</Tag>:s.warnings?.join(' ')||'不可用于重建'},
      {key:'actions',label:'操作',width:90,render:s=><Button theme="primary" variant="text" onClick={()=>setPreview(s.id)}>预览</Button>},
    ]}/>}
    {!!sources.length&&<Collapse borderless expandIconPlacement="left">
      <Collapse.Panel header={'原始文件（'+sources.length+'）'} value="originals">
        <AdminTable rows={sources} paginate={false} fixedLeadingColumns={1} columns={[
          {key:'name',label:'文件名',width:261,render:f=>f.name},
          {key:'format',label:'格式',width:88,render:fileFormat},
          {key:'size',label:'大小',width:100,render:f=>formatBytes(f.size)},
          {key:'at',label:'上传时间',width:170,render:f=>f.uploadedAt?formatDateTime(f.uploadedAt):'-'},
          {key:'count',label:'关联影像序列',width:140,render:f=>!index||loading?'-':rows.filter(s=>s.attachmentIds.includes(f.id)).length+' 组'},
          ...(index?.issues?.length?[{key:'error',label:'异常原因',width:200,render:(f:Attachment)=>Array.from(new Set(index.issues?.filter(i=>i.attachmentIds.includes(f.id)).map(i=>i.message))).join('；')}]:[]),
          {key:'actions',label:'操作',width:192,render:f=><div className="table-actions"><Button variant="text" theme="primary" onClick={()=>setDetails(f)}>查看解析详情</Button>{attachmentDownload(order.id,f)}</div>},
        ]}/>
      </Collapse.Panel>
    </Collapse>}
    {details&&<ImagingDetailsDrawer orderId={order.id} file={details} onClose={()=>setDetails(undefined)}/>}
    {preview&&index&&<SeriesPreview index={index} initial={preview} choice={required?{ids,disabled:readOnly,change}:undefined} onClose={()=>setPreview('')}/>}
  </Card>;
}
