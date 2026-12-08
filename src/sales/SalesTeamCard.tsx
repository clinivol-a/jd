import {useEffect,useState} from 'react';
import {Alert,Card,Tabs} from 'tdesign-react';
import {AdminTable,FullText} from '../admin/AdminTable';
import {unifiedRequest} from '../business/unifiedClient';
import type {TeamPermission} from './teamAccess.mjs';

type Data={summary:{id:string;region:string;hospital:string;orders:number;doctors:number}[];totals:{orders:number;doctors:number}|null;orders:{id:string;number:string;name:string;hospital:string;sales:string;status:string}[];doctors:{id:string;name:string;hospital:string;sales:string;status:string}[];permissions:TeamPermission[]};

export function SalesTeamCard({revision}:{revision:string}){
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[tab,setTab]=useState('');
 useEffect(()=>{
  let active=true;
  const load=()=>void unifiedRequest<Data>('sales-team').then(value=>{if(active){setData(value);setError('')}}).catch(e=>{if(active){setData(null);setError(e.message)}});
  load();const timer=setInterval(()=>{if(!document.hidden)load()},30000);
  return()=>{active=false;clearInterval(timer)};
 },[revision]);
 const summary=!!data?.permissions.some(p=>p==='regional'||p==='crossRegion');
 const tabs=[...(summary?[{id:'summary',label:'销售汇总'}]:[]),...(data?.permissions.includes('orders')?[{id:'orders',label:'团队订单'}]:[]),...(data?.permissions.includes('doctors')?[{id:'doctors',label:'团队医生'}]:[])];
 const visible=tabs.some(t=>t.id===tab)?tab:tabs[0]?.id;
 if(!data&&!error||data&&!tabs.length)return null;
 return <Card bordered={false} className="dashboard-card table-card">
  <div className="section-heading"><h2>销售团队</h2></div>
  {error&&<Alert theme="error" message={error}/>}
  {!!tabs.length&&<Tabs value={visible} onChange={v=>setTab(String(v))}>{tabs.map(t=><Tabs.TabPanel key={t.id} value={t.id} label={t.label}/>)}</Tabs>}
  {data&&visible==='summary'&&<>{data.totals&&<p>授权范围合计 · {data.totals.orders} 笔订单 · {data.totals.doctors} 位医生</p>}<AdminTable rows={data.summary} columns={[
   {key:'region',label:'区域',render:r=><FullText>{r.region}</FullText>},{key:'hospital',label:'医院',render:r=><FullText>{r.hospital}</FullText>},
   {key:'orders',label:'订单数',render:r=>r.orders},{key:'doctors',label:'医生数',render:r=>r.doctors}
  ]}/></>}
  {data&&visible==='orders'&&<AdminTable rows={data.orders} columns={[
   {key:'number',label:'订单编号',render:r=>r.number},{key:'name',label:'项目名称',render:r=><FullText>{r.name}</FullText>},{key:'hospital',label:'医院',render:r=><FullText>{r.hospital}</FullText>},{key:'sales',label:'负责销售',render:r=>r.sales},{key:'status',label:'当前状态',render:r=>r.status}
  ]}/>}
  {data&&visible==='doctors'&&<AdminTable rows={data.doctors} columns={[
   {key:'name',label:'医生',render:r=>r.name},{key:'hospital',label:'医院',render:r=><FullText>{r.hospital}</FullText>},{key:'sales',label:'负责销售',render:r=>r.sales},{key:'status',label:'资质审核状态',render:r=>r.status}
  ]}/>}
 </Card>;
}
