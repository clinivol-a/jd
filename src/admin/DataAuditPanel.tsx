import {orderTimeFields} from '../business/orderTimes.mjs';
import {deliveryEventTitle} from '../deliveryTerminology.mjs';
import {useEffect,useRef,useState} from 'react';
import {Button,Card,Empty,Input,Select,Tabs,Tag} from 'tdesign-react';
import {AdminTable,FullText} from './AdminTable';
import type {Column} from './AdminTable';
import type {AdminState,AuditEvent,Share} from './model';
import {RangeControl} from '../projects/RangeControl';
import {periodRange} from '../projects/projectModel';
import type {DateRange,Period} from '../projects/projectModel';
import {StageTypeIcon} from '../projects/ProjectPages';
import {formatAuditTime as auditTime,formatDate,parseTimestamp,clockTime,formatDateTime} from '../dateTime';
import {dataAuditTheme,auditBusinessType,auditCategoryOptions,canonicalAuditCategory,auditMatches,auditObjectName,auditOrderId,businessLabel,chronologicalRecords} from './dataAuditRules.mjs';
import {useWorkspaceStorage} from '../auth/AuthContext';
import {orderAssetRows,assetProgressText,assetExportSelection} from './assetRules.mjs';
import type {AssetExportScope,AssetOrderRow} from './assetRules.mjs';
const formatAuditTime=(value:string|undefined)=>{const text=auditTime(value);return text==='—'?'-':text};
function useAuditFilters<T extends object>(key:string,defaults:T){
 const storage=useWorkspaceStorage();
 const [value,setValue]=useState<T>(()=>{try{const saved=JSON.parse(storage.getItem(key)||'null');return saved&&typeof saved==='object'?Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,(Array.isArray(v)?Array.isArray(saved[k]):typeof saved[k]===typeof v)?saved[k]:v])) as T:defaults}catch{return defaults}});
 useEffect(()=>{storage.setItem(key,JSON.stringify(value))},[key,storage,value]);
 const previous=useRef(JSON.stringify(value));useEffect(()=>{const next=JSON.stringify(value);if(previous.current!==next){window.dispatchEvent(new Event('clinivol-admin-reset-pages'));previous.current=next}},[value]);
 return [value,setValue] as const;
}
const stages=['三维重建','CAD 设计','有限元分析','3D 打印'] as const;
export function DataAuditStatus({value}:{value:string}){const progress=['进行中','处理中'].includes(value);return <Tag variant="light" theme={progress?'primary':value==='已完成'?'success':dataAuditTheme(value)} className={progress?'status-in-progress':undefined}>{businessLabel(value||'-')}</Tag>}
const options=(values:string[])=>[{label:'全部',value:''},...values.filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).map(label=>({label:businessLabel(label),value:label}))];
export function DataAssetPanel({data,canExport,tab,onTab,onOrder,onOrderResults,onShare,onExport}:{data:AdminState;canExport:boolean;tab:string;onTab:(tab:string)=>void;onOrder:(id:string)=>void;onOrderResults:(id:string)=>void;onShare:(s:Share)=>void;onExport:(scope:AssetExportScope)=>void}){
 const [filters,setFilters]=useAuditFilters('admin-assets-results-v2',{orderNo:'',hospitalId:'',stage:'',completion:''});
 const [shareFilters,setShareFilters]=useAuditFilters('admin-assets-shares-v2',{orderNo:'',hospitalId:''});
 const active=tab==='shares'?'shares':'results';
 const scope:AssetExportScope={view:'orders',filters:{orderNo:filters.orderNo,hospitalId:filters.hospitalId,stage:filters.stage,completion:filters.completion}};
 const selection=assetExportSelection(data,scope),orders=orderAssetRows(data,scope.filters);
 const change=(key:keyof typeof filters,value:string)=>setFilters(previous=>({...previous,[key]:value}));
 const reset=()=>active==='shares'?setShareFilters({orderNo:'',hospitalId:''}):setFilters(previous=>({...previous,orderNo:'',hospitalId:'',stage:'',completion:''}));
 const order=(id:string)=>data.orders.find(o=>o.id===id),hospital=(id:string)=>data.hospitals.find(h=>h.id===order(id)?.hospitalId)?.name||'-';
 const orderLink=(id:string)=><Button className="admin-business-number" theme="default" variant="text" onClick={()=>onOrder(id)}>{order(id)?.businessNo||'-'}</Button>;
 const hospitalOptions=[{label:'全部',value:''},...data.hospitals.map(h=>({label:h.name,value:h.id}))];
 const orderFields:Column<AssetOrderRow>[]=[
  {key:'order',label:'订单编号',width:155,render:r=>orderLink(r.id)},
  {key:'surgery',label:'项目名称',width:220,render:r=><FullText>{r.order.name}</FullText>},
  {key:'hospital',label:'医院',width:220,render:r=><FullText>{hospital(r.id)}</FullText>},
  {key:'stage',label:'设计阶段',width:150,render:r=><div className="project-stage-tags">{r.stages.map(s=><StageTypeIcon key={s} stage={stages[s]}/>)}</div>},
  {key:'progress',label:'成果进度',width:180,render:assetProgressText},
  ...['created','requestedDueDate','due'].map((key,i)=>({key,label:['创建时间','期望完成时间','订单预计交付时间'][i],width:160,render:(r:AssetOrderRow)=>orderTimeFields(r.order,formatDateTime,formatDate)[i][1]})),
  {key:'action',label:'操作',width:110,render:r=><Button theme="primary" variant="text" onClick={()=>onOrderResults(r.id)}>查看详情</Button>}
 ];
 const shares=data.shares.filter(s=>(!shareFilters.orderNo||String(order(s.orderId)?.businessNo||'').toLowerCase().includes(shareFilters.orderNo.trim().toLowerCase()))&&(!shareFilters.hospitalId||order(s.orderId)?.hospitalId===shareFilters.hospitalId));
 return <Card bordered={false} className="project-list-card admin-data-audit-card">
  <div className="project-page-heading"><h1>数据资产</h1>{active!=='shares'&&<Button theme="primary" disabled={!canExport||!selection.orders.length} onClick={()=>onExport(scope)}>导出资产信息</Button>}</div>
  <Tabs value={active} onChange={value=>{onTab(String(value));window.dispatchEvent(new Event('clinivol-admin-reset-pages'))}}><Tabs.TabPanel value="results" label="专业成果"/><Tabs.TabPanel value="shares" label="成果分享管理"/></Tabs>
  <div className="project-filters admin-filters">
   {active==='shares'?<label><span>订单编号</span><Input aria-label="分享订单编号" value={shareFilters.orderNo} clearable placeholder="搜索订单编号" onChange={orderNo=>setShareFilters(v=>({...v,orderNo}))}/></label>:<label><span>订单编号</span><Input aria-label="成果订单编号" value={filters.orderNo} clearable placeholder="搜索订单编号" onChange={v=>change('orderNo',v)}/></label>}
   <label><span>医院</span><Select aria-label="资产医院" filterable value={active==='shares'?shareFilters.hospitalId:filters.hospitalId} options={hospitalOptions} onChange={v=>active==='shares'?setShareFilters(p=>({...p,hospitalId:String(v)})):change('hospitalId',String(v))}/></label>
   {active!=='shares'&&<><label><span>设计阶段</span><Select aria-label="资产设计阶段" value={filters.stage} options={[{label:'全部',value:''},...stages.map((label,index)=>({label:label.replace(/ /g,''),value:String(index)}))]} onChange={v=>change('stage',String(v))}/></label><label><span>成果进度</span><Select aria-label="成果进度" value={filters.completion} options={[{label:'全部',value:''},{label:'尚无阶段通过',value:'none'},{label:'部分阶段通过',value:'partial'},{label:'全部阶段通过',value:'complete'}]} onChange={v=>change('completion',String(v))}/></label></>}
   <Button variant="outline" onClick={reset}>重置筛选</Button>
  </div>
  {active==='shares'?<AdminTable rows={shares} columns={[{key:'order',label:'订单编号',width:155,render:r=>orderLink(r.orderId)},{key:'name',label:'成果名称',width:200,render:r=><FullText>{r.name}</FullText>},{key:'hospital',label:'医院',width:220,render:r=><FullText>{hospital(r.orderId)}</FullText>},{key:'stage',label:'设计阶段',width:100,render:r=>r.stage===undefined||r.stage===null?'-':<StageTypeIcon stage={stages[r.stage]}/>},{key:'version',label:'成果版本',width:100,render:r=>r.resultVersion||'-'},{key:'initiator',label:'分享发起人',width:110,render:r=>r.initiatorName||'-'},{key:'views',label:'成功查看次数',width:130,render:r=>r.successCount},{key:'recent',label:'最近查看时间',width:155,render:r=>formatAuditTime(r.lastViewedAt)},{key:'action',label:'操作',width:110,render:r=><Button theme="primary" variant="text" onClick={()=>onShare(r)}>查看详情</Button>}]}/>:<AdminTable rows={orders} columns={orderFields}/>}
 </Card>;
}
export function AuditLogPanel({data,onInspect}:{data:AdminState;onInspect:(e:AuditEvent)=>void}){
 const defaults={actorId:'',category:'',result:'',orderNo:'',automatic:true,period:'3m' as Period,range:periodRange('3m')};
 const [filters,setFilters]=useAuditFilters('admin-audit-filters-r3',defaults);
 const [view,setView]=useState('people'),[limit,setLimit]=useState(30);
 const {actorId,category,result,orderNo,automatic,period,range}=filters;
 const change=(next:Partial<typeof defaults>)=>{setLimit(30);setFilters(v=>({...v,...next}))};
 const categories=auditCategoryOptions(data.events,data);
 const categoryValue=categories.includes(canonicalAuditCategory(category))?canonicalAuditCategory(category):'';
 const actors=data.auditActors||[];
 const candidates=actors.filter(a=>a.name?.trim()&&!['-','—','–','身份未记录','系统'].includes(a.name.trim()));
 const actorOptions=candidates.map(a=>({value:a.id,label:a.name}));
 const records=chronologicalRecords(data.events);
 const candidateIds=new Set(candidates.map(a=>a.id));
 const selectedId=automatic||!!actorId&&!candidateIds.has(actorId)?records.find(e=>candidateIds.has(e.actorId)&&auditMatches(e,data,{range}))?.actorId||'':actorId;
 const peopleRows=records.filter(e=>(selectedId?e.actorId===selectedId:candidateIds.has(e.actorId))&&auditMatches(e,data,{range}));
 const grouped=new Map<string,AuditEvent[]>();
 for(const event of peopleRows.slice(0,limit)){
  const day=formatDate(event.at);
  const entries=grouped.get(day)||[];
  entries.push(event);grouped.set(day,entries);
 }
 const q=orderNo.trim().toLowerCase();
 const globalRows=records.filter(e=>{
  const id=q?auditOrderId(e,data):null,order=id?data.orders.find(o=>o.id===id):null;
  return (!q||[order?.businessNo,order?.id,e.auditScenarioOrder].some(v=>v?.toLowerCase().includes(q)))&&auditMatches(e,data,{category:categoryValue,result,range});
 });
 const dateControl=<div className="project-filter-date"><span>操作时间</span><RangeControl ariaLabel="审计操作时间" period={period} range={range as DateRange} onChange={(period,range)=>change({period,range})}/></div>;
 const reset=()=>change(view==='people'?{actorId:'',automatic:true,period:'3m',range:periodRange('3m')}:{category:'',result:'',orderNo:'',period:'3m',range:periodRange('3m')});
 return <Card bordered={false} className="project-list-card admin-data-audit-card">
  <div className="project-page-heading"><h1>审计日志</h1></div>
  <Tabs value={view} onChange={v=>{setView(String(v));setLimit(30)}}>
   <Tabs.TabPanel value="people" label="人员操作记录"/><Tabs.TabPanel value="global" label="全局事件查询"/>
  </Tabs>
  <div className="project-filters admin-filters">
  {view==='people'?<>
   <label><span>操作人</span><Select aria-label="操作人" value={selectedId||'all'} filterable placeholder="搜索并选择人员" options={[{label:'全部',value:'all'},...actorOptions]} onChange={v=>change({actorId:v==='all'?'':String(v),automatic:false})}/></label>
  </>:<>
   <label><span>订单编号</span><Input aria-label="审计订单编号" value={orderNo} clearable placeholder="搜索订单编号" onChange={orderNo=>change({orderNo})}/></label>
   <label><span>业务类型</span><Select aria-label="审计业务类型" value={categoryValue} options={options(categories)} onChange={v=>change({category:String(v)})}/></label>
   <label><span>操作结果</span><Select aria-label="审计操作结果" value={result} options={options(data.events.map(e=>e.result))} onChange={v=>change({result:String(v)})}/></label>
  </>}
  {dateControl}<Button variant="outline" onClick={reset}>重置筛选</Button>
  </div>
  {view==='people'?<div className="admin-audit-timeline">
   {!peopleRows.length&&<div className="admin-audit-empty"><Empty title="暂无操作记录" description={null}/></div>}
   {[...grouped].map(([day,events])=><section key={day}><h2>{day}</h2><ol>{events.map(event=>{
    const at=parseTimestamp(event.at),object=auditObjectName(event,data);
    return <li key={event.id}><button className="admin-audit-event" type="button" onClick={()=>onInspect(event)}>
     <span><strong>{businessLabel(deliveryEventTitle(event.title,event.type))}</strong><DataAuditStatus value={event.result}/></span>
     <span>{at?clockTime(at):'-'}{!selectedId&&` · ${event.actor}`}{object!=='-'&&` · ${object}`}</span>
    </button></li>;
   })}</ol></section>)}
   {limit<peopleRows.length&&<Button variant="outline" onClick={()=>setLimit(n=>n+30)}>加载更多</Button>}
  </div>:<AdminTable rows={globalRows} columns={[
   {key:'title',label:'事件',width:210,render:r=><FullText>{businessLabel(deliveryEventTitle(r.title,r.type))}</FullText>},{key:'category',label:'业务类型',width:130,render:r=>auditBusinessType(r,data)},
   {key:'object',label:'业务对象',width:180,render:r=><FullText>{auditObjectName(r,data)}</FullText>},{key:'actor',label:'操作人',width:110,render:r=>r.actor||'-'},
   {key:'time',label:'操作时间',width:155,render:r=>formatAuditTime(r.at)},{key:'result',label:'操作结果',width:110,render:r=><DataAuditStatus value={r.result}/>},
   {key:'reason',label:'操作说明',width:250,render:r=><FullText>{[r.reason,r.basis].filter(Boolean).join('；')||'-'}</FullText>},
   {key:'action',label:'操作',width:110,render:r=><Button theme="primary" variant="text" onClick={()=>onInspect(r)}>查看详情</Button>}
  ]}/>}
 </Card>;
}
