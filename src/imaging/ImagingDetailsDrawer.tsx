import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {Alert,Button,Drawer,Tag} from 'tdesign-react';
import type {Attachment} from '../sales/model';
import {unifiedRequest} from '../business/unifiedClient';
import {formatDateTime} from '../dateTime';
import {AdminTable} from '../admin/AdminTable';
import {formatBytes} from './limits.mjs';
import {parsingLabels,type ImagingIndex} from './model';
import './imaging.css';
function Fields({items}:{items:[string,ReactNode][]}){return <dl className="project-info-grid">{items.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value===undefined||value===null||value===''?'-':value}</dd></div>)}</dl>}
export function ImagingDetailsDrawer({orderId,file,onClose}:{orderId:string;file:Attachment;onClose:()=>void}){
 const [data,setData]=useState<ImagingIndex|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;const load=async()=>{try{setBusy(true);const result=await unifiedRequest<ImagingIndex>('imaging?orderId='+encodeURIComponent(orderId));if(active){setData(result);setError('');}}catch(e){if(active)setError((e as Error).message);}finally{if(active)setBusy(false);}};
 void load();const timer=setInterval(()=>void load(),3000);return()=>{active=false;clearInterval(timer)};
 },[orderId,file.id,revision]);
 const problems=Array.from(new Set(data?.issues?.filter(i=>i.attachmentIds.includes(file.id)).map(i=>i.message)));
 const series=data?.series.filter(s=>s.attachmentIds.includes(file.id))||[],complete=data?.status==='completed';
 return <Drawer className="admin-details-drawer imaging-details-drawer" visible header="医学影像解析详情" size="720px" footer={<Button variant="outline" onClick={onClose}>关闭</Button>} onClose={onClose} destroyOnClose>
  <div className="admin-drawer-content admin-review-sections">
   <section><div className="imaging-section-heading"><h3>文件基本信息</h3><Button variant="text" loading={busy} onClick={()=>setRevision(v=>v+1)}>刷新</Button></div>
    <Fields items={[["文件名称",file.name],["文件格式",file.name.toLowerCase().endsWith('.nii.gz')?'NIfTI GZIP':file.name.split('.').at(-1)?.toUpperCase()],["文件大小",formatBytes(file.size)],["上传人",file.uploadedByName||'-'],["上传时间",formatDateTime(file.uploadedAt)],["上传状态","上传完成"]]}/>
   </section>
   <section><h3>影像解析结果</h3>{error&&<Alert theme="error" message={error}/>}{!data&&!error&&<p role="status">正在读取解析结果…</p>}
    {data&&<><Fields items={[["解析状态",<Tag theme={data.status==='failed'||problems.length&&!series.length?'danger':problems.length?'warning':complete?'success':'default'} variant="light">{problems.length?(series.length?'部分解析失败':'解析失败'):parsingLabels[data.status]}</Tag>],["解析完成时间",formatDateTime(data.completedAt)],["检查数量",complete?new Set(series.map(s=>s.studyId)).size:'-'],["序列数量",complete?series.length:'-'],["影像实例数量",complete?series.reduce((n,s)=>n+s.instanceCount,0):'-'],["文件完整性",file.sha256?'校验通过':'已归档']]}/>
     {['queued','processing'].includes(data.status)&&<p className="imaging-processing-message" role="status">{data.stage}</p>}
    </>}
   </section>
   {series.length>0&&<section><h3>影像序列</h3><AdminTable paginate={false} fixedLeadingColumns={0} rows={series} columns={[{key:'name',label:'序列名称',width:150,render:s=>s.name},{key:'modality',label:'类型',width:60,render:s=>s.modality||s.format},{key:'shape',label:'影像尺寸',width:145,render:s=>`${s.x} × ${s.y} × ${s.z}`},{key:'spacing',label:'间距(mm)',width:165,render:s=>s.spacing.map(n=>Number(n.toFixed(3))).join(' × ')},{key:'ready',label:'可用于重建',width:100,render:s=>s.usable?'是':'否'}]}/></section>}
   {!!problems.length&&<Alert theme="warning" message={problems.join('；')}/>}
   {(!problems.length&&(data?.error||data?.warnings?.length))?<section><h3>异常说明</h3>{data.error&&<Alert theme="error" message={data.error}/>} {!!data.warnings?.length&&<Alert theme="warning" message={data.warnings.join('；')}/>}</section>:null}
  </div>
 </Drawer>;
}
