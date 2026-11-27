import {managementPermissionNames} from './memberPolicy.mjs';
import {isBusinessLeader,hasManagementPermission} from '../auth/memberAccess.mjs';
import {AssetResultViewer} from './AssetResultViewer';
import {AssetOrderDetails,AssetVersionDetail} from './AssetOrderDetails';
import type {AssetExportScope} from './assetRules.mjs';
import {DataAssetPanel,AuditLogPanel,DataAuditStatus} from './DataAuditPanel';
import {auditObjectName,auditOrderId,auditChanges,auditBusinessType,businessLabel} from './dataAuditRules.mjs';
import {DataIcon,FileSafetyIcon} from '../design-system/tdesign';
import {RolePanel} from './RolePanel';
import {MemberAccessForm} from './MemberAccessForm';
import {anhuiCities,hospitalMatches,memberMatches,eligibleHospitalLeaders} from './institutionRules.mjs';
// Operate: extend the confirmed A workbench using its Header/Menu/Card/Table/PageBack.
// Source: authenticated local admin service; isolated records never overwrite sales/engineering data.
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {CSSProperties,ReactNode} from 'react';
import {Button,Card,DatePicker,DateRangePicker,Dialog,Dropdown,Drawer,Empty,Form,Input,Menu,MessagePlugin,Select,Switch,Tabs,Tag,Textarea,Tooltip} from 'tdesign-react';
import {GlobalHeader,SettingsPage} from '../App';
import {PageBack} from '../PageBack';
import {useAuth,useWorkspaceStorage} from '../auth/AuthContext';
import {roleName} from '../auth/AccountMenu';
import {formatAuditTime as auditTime,formatDate as date,formatDateTime as dateTime} from '../dateTime';
import {ClinicalReadOnly} from '../sales/ClinicalEditor';
import {StageLabel,StageTypeIcon} from '../projects/ProjectPages';
import {HomeIcon,TaskIcon,UserBusinessIcon,ListDemandIcon,FileIcon,WorkIcon,CloseIcon,ViewListIcon,TaskFilledIcon,TimeFilledIcon,WorkFilledIcon,TaskCheckedFilledIcon,TaskCheckedIcon,AssignmentErrorFilledIcon} from '../design-system/tdesign';
import {EllipsisIcon} from '../design-system/tdesign';
import {deliveryDisplay} from '../sales/orderRules.mjs';
import {HospitalForm,DepartmentForm} from './InstitutionForms';
import {ChevronRightIcon} from '../design-system/tdesign';
import {RangeControl} from '../projects/RangeControl';
import {periodRange} from '../projects/projectModel';
import type {DateRange} from '../projects/projectModel';
import {orderMatches,recentOrders,orderActions,historyEvents,fileFormat,fileCategory,fileSize} from './orderRules.mjs';
import {AdminTable,FullText} from './AdminTable';
import type {Column} from './AdminTable';
import {adminRequest,downloadAssetWorkbook,dashboardBuckets,STAGES} from './model';
import type {AdminState,Approval,Asset,AuditEvent,Department,Doctor,Hospital,Order,Person,Share,Task} from './model';
import {AdminOrderAttachmentPreview} from './OrderAttachmentPreview';
import type {Attachment} from '../sales/model';
import './admin.css';
import {doctorFields as doctorFieldConfig,doctorSales,doctorSource} from '../doctors/doctorDisplay.mjs';
import {DoctorMaterials,DoctorTimeline} from '../doctors/DoctorDetails';
import {DoctorMaterialPreview} from '../doctors/DoctorMaterialPreview';
import {OrganizationPanel} from './OrganizationPanel';
import {reviewState,isAccountApplication,applicationRole,accountReviewFields,permissionReviewFields} from './approvalDisplay.mjs';
import {pendingApprovals} from './reviewRules.mjs';
const emptyValue=(value:string)=>value==='—'?'-':value;
const formatAuditTime=(...args:Parameters<typeof auditTime>)=>emptyValue(auditTime(...args));
const formatDate=(...args:Parameters<typeof date>)=>emptyValue(date(...args));
const formatDateTime=(...args:Parameters<typeof dateTime>)=>emptyValue(dateTime(...args));
type Setting='profile'|'security'|'preferences';
type Command={assetIds?:string[];assetScope?:AssetExportScope;action:string;id:string;version?:number;title:string;kind?:'doctor'|'order'|'task'|'hospital'|'approval'|'person'|'asset';result?:string;date?:string;basis?:string;options?:{label:string;value:string}[];selectLabel?:string};
const stageNames=['三维重建','CAD 设计','有限元分析','3D 打印'] as const;
const menu=[['home','工作台',HomeIcon],['orders','订单管理',TaskIcon],['tasks','任务调度',WorkIcon],['reviews','审核中心',TaskCheckedIcon],['organizations','机构与成员',UserBusinessIcon],['assets','数据资产',DataIcon],['audit','审计日志',FileSafetyIcon]] as const;
function Status({value}:{value:string}){value=reviewState(value);const theme=['处理中','进行中'].includes(value)?'primary':['待审核','待审批'].includes(value)?'warning':['审核退回','审批退回','已停用'].includes(value)?'danger':['审核通过','已完成','已启用','审批通过','已发布','已授权'].includes(value)?'success':'default';return <Tag variant="light" theme={theme} className={['处理中','进行中'].includes(value)?'status-in-progress':''}>{value}</Tag>}
function Fields({items}:{items:[string,ReactNode][]}){return <dl className="project-info-grid">{items.map(([label,value])=><div key={label} className={label==='设计需求'?'admin-field-demand':undefined}><dt>{label}</dt><dd>{value===null||value===undefined||value===''?'-':value}</dd></div>)}</dl>}
function History({events,tasks=[]}:{events:AuditEvent[];tasks?:Task[]}){return events.length?<ol className="timeline">{historyEvents(events).map(e=>{const stage=tasks.find(t=>t.id===e.objectId)?.stage;return <li className="timeline-item" key={e.id}><i/><div><strong>{e.title.replaceAll('审批','审核')}{stage!==undefined&&<span className="flow-source">{STAGES[stage]}</span>}</strong><p><span className="timeline-meta">{formatAuditTime(e.at)} · {e.actor}</span>{(e.noteSource!=='system-default'&&e.reason||e.note&&e.noteSource!=='system-default')&&<span className="timeline-note">{e.reason||e.note}</span>}{e.basis&&<span className="timeline-note">依据：{e.basis}</span>}</p></div></li>})}</ol>:<Empty title="暂无操作记录" description={null}/>}
export default function AdminWorkspace(){
 const auth=useAuth(),storage=useWorkspaceStorage(),account={...auth.user!,role:auth.user!.managementRole||auth.user!.role};
 const [route,setRoute]=useState(location.hash.replace(/^#(?:admin\/?)?/,'')||'home');
 const [moduleTabs,setModuleTabs]=useState<Record<string,string>>({});
 const currentModule=route.split('/')[0];
 const requestedTab=moduleTabs[currentModule]||({reviews:'accounts',organizations:'hospitals',assets:'results'} as Record<string,string>)[currentModule]||'';
 const institutionTabs:Record<string,string>={directory:'organizations:manage',hospitals:'hospitals:manage',roles:'roles:manage',people:'people:manage'};
 const tab=currentModule==='organizations'&&!hasManagementPermission(account,institutionTabs[requestedTab])?Object.keys(institutionTabs).find(key=>hasManagementPermission(account,institutionTabs[key]))||'hospitals':requestedTab;
 const setModuleTab=(module:string,value:string)=>setModuleTabs(previous=>({...previous,[module]:value}));
 const setTab=(value:string)=>setModuleTab(currentModule,value);
 const [data,setData]=useState<AdminState|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [collapsed,setCollapsed]=useState(storage.getItem('admin-collapsed')==='1'),[dark,setDark]=useState(document.documentElement.getAttribute('theme-mode')==='dark');
 const [stageFilter,setStageFilter]=useState(''),[assigneeFilter,setAssigneeFilter]=useState('');
 const [notices,setNotices]=useState(false),[query,setQuery]=useState(''),[status,setStatus]=useState(''),[hospitalId,setHospitalId]=useState(''),[leaderId,setLeaderId]=useState(''),[range,setRange]=useState<string[]>(()=>periodRange('3m'));
 const [department,setDepartment]=useState(''),[hospitalRegion,setHospitalRegion]=useState(''),[organizationCreate,setOrganizationCreate]=useState(false),[roleCreate,setRoleCreate]=useState(false),[memberRole,setMemberRole]=useState(''),[memberOrg,setMemberOrg]=useState('');
 const tableFilterSignature=JSON.stringify([query,status,hospitalId,leaderId,department,range,tab,stageFilter,assigneeFilter,hospitalRegion,memberRole,memberOrg]);
 const previousTableFilter=useRef({route,signature:tableFilterSignature});
 useEffect(()=>{const previous=previousTableFilter.current;if(previous.route===route&&previous.signature!==tableFilterSignature)window.dispatchEvent(new Event('clinivol-admin-reset-pages'));previousTableFilter.current={route,signature:tableFilterSignature}},[route,tableFilterSignature]);
 const [inspect,setInspect]=useState<Doctor|Approval|Person|Asset|AuditEvent|Task|Share|null>(null),[inspectKind,setInspectKind]=useState('');
 const [memberFooterTarget,setMemberFooterTarget]=useState<HTMLDivElement|null>(null);
 const [memberOpenVersion,setMemberOpenVersion]=useState(0);
 const [command,setCommand]=useState<Command|null>(null),[reason,setReason]=useState(''),[basis,setBasis]=useState(''),[selection,setSelection]=useState(''),[date,setDate]=useState(''),[commandError,setCommandError]=useState(''),[commandConflict,setCommandConflict]=useState(false),[busy,setBusy]=useState(false),[preview,setPreview]=useState('');
 const [hospitalEdit,setHospitalEdit]=useState<Hospital|null|undefined>(undefined),[departmentEdit,setDepartmentEdit]=useState<{hospital:Hospital;initial?:Department}|null>(null);
 const [orderFile,setOrderFile]=useState<{orderId:string;file:Attachment}|null>(null);
 const [preferences,setPreferences]=useState({taskAssigned:true,reviewResult:true,doctorComments:true,systemMessages:true});
 const refresh=useCallback(async()=>{try{setData(await adminRequest<AdminState>());setError('')}catch(e){setError((e as Error).message)}finally{setLoading(false)}},[]);
 useEffect(()=>{void refresh()},[refresh]);
 useEffect(()=>{const update=()=>{const value=location.hash.replace(/^#(?:admin\/?)?/,'');if(value==='permissions'||value.startsWith('permissions/')){history.replaceState(history.state,'','#admin/organizations');setRoute('organizations');return}setRoute(value.startsWith('auth/')?'home':value==='home'?'home':value||'home')};update();window.addEventListener('hashchange',update);window.addEventListener('popstate',update);return()=>{window.removeEventListener('hashchange',update);window.removeEventListener('popstate',update)}},[]);
 useEffect(()=>{storage.setItem('admin-collapsed',collapsed?'1':'0')},[collapsed,storage]);
 const returnContext=useRef<{route:string;query:string;status:string;hospitalId:string;leaderId:string;department:string;range:string[];tab:string;stage:string;assignee:string;scroll:number}[]>([]);
 const moduleContexts=useRef<Record<string,{query:string;status:string;hospitalId:string;leaderId:string;department:string;range:string[];stage:string;assignee:string}>>({});
 const go=(value:string,remember=true,reset=false)=>{if(remember&&!route.includes('/'))moduleContexts.current[route]={query,status,hospitalId,leaderId,department,range,stage:stageFilter,assignee:assigneeFilter};if(remember&&(value.startsWith('order/')||value.startsWith('hospital/')||value.startsWith('asset-order/')||value.startsWith('asset-result/')))returnContext.current.push({route,query,status,hospitalId,leaderId,department,range,tab,stage:stageFilter,assignee:assigneeFilter,scroll:document.querySelector('.platform-main')?.scrollTop||0});else if(remember)returnContext.current=[];setQuery('');setStatus('');setHospitalId('');setLeaderId('');setDepartment('');setRange(value==='orders'||value==='orders/risk'?periodRange('3m'):[]);setStageFilter('');setAssigneeFilter('');const saved=!reset?moduleContexts.current[value]:undefined;if(saved){setQuery(saved.query);setStatus(saved.status);setHospitalId(saved.hospitalId);setLeaderId(saved.leaderId);setDepartment(saved.department);setRange(saved.range);setStageFilter(saved.stage);setAssigneeFilter(saved.assignee)}location.hash=`admin/${value}`;setRoute(value)};
 const goBack=(fallback:string)=>{const previous=returnContext.current.pop();if(!previous){go(fallback);return}go(previous.route,false);setQuery(previous.query);setStatus(previous.status);setHospitalId(previous.hospitalId);setLeaderId(previous.leaderId);setDepartment(previous.department);setRange(previous.range);setStageFilter(previous.stage);setAssigneeFilter(previous.assignee);setModuleTab(previous.route.split('/')[0],previous.tab);requestAnimationFrame(()=>{const main=document.querySelector('.platform-main');if(main)main.scrollTop=previous.scroll})};
 const backLabel=(fallback:string)=>{const section=returnContext.current.at(-1)?.route.split('/')[0];return '返回'+(section==='order'?'订单详情':section==='asset-order'?'订单成果详情':menu.find(([key])=>key===section)?.[1]||fallback)};
 const theme=(value:'light'|'dark'|'system')=>{const next=value==='dark'||value==='system'&&matchMedia('(prefers-color-scheme:dark)').matches;setDark(next);document.documentElement.setAttribute('theme-mode',next?'dark':'light');document.documentElement.dataset.theme=next?'dark':'light';localStorage.setItem('clinivol-theme-preference',value)};
 const start=(value:Command)=>{setCommand(value);setReason('');setBasis(value.basis||'');setSelection(value.options?.length===1?value.options[0].value:'');setDate(value.date||'');setCommandError('');setCommandConflict(false)};
 const commandFlight=useRef(false);
 const commit=async()=>{if(!command||busy||commandFlight.current)return;const invalid=command.options&&!selection?'请选择'+(command.selectLabel||'操作对象')+'。':(['assign-task'].includes(command.action)||command.action==='review-order'&&command.result==='approved')&&!/^\d{4}-\d{2}-\d{2}$/.test(date)?'请选择有效日期。':(command.action==='revoke-permission'||command.result==='approved'&&['review-doctor','review-account','approve-permission'].includes(command.action)||command.action==='request-permission')&&!basis.trim()?'请填写书面审核依据。':command.result!=='approved'&&!reason.trim()?'请填写'+(command.result==='returned'?'退回原因':command.action==='export-metadata'?'导出用途':'操作原因')+'。':'';if(invalid){setCommandError(invalid);return}commandFlight.current=true;setBusy(true);setCommandError('');try{if(command.action==='export-metadata'){await downloadAssetWorkbook({action:'export-metadata',id:'metadata',format:'xlsx',...command.assetScope,reason,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone})}else{await adminRequest('command',{action:command.action,id:command.id,version:command.version,result:command.result,reason,basis,leaderId:selection,assignee:selection,reviewerId:selection,permission:selection,plannedDate:date,confirmedDeliveryDate:date})}await refresh();await auth.refresh();setCommand(null);if(!['review-doctor','review-account','approve-permission','doctor-status','reopen-doctor-review','reopen-permission-review'].includes(command.action))setInspect(null);void MessagePlugin.success('操作已完成')}catch(e){setCommandError((e as Error).message);if((e as Error & {status?:number}).status===409){setCommandConflict(true);await refresh()}}finally{commandFlight.current=false;setBusy(false)}};
 useEffect(()=>{setInspect(null);setCommand(null);setPreview('')},[route]);
 useEffect(()=>{if(route.startsWith('reviews/doctor/')&&data){const d=data.doctors.find(d=>d.id===route.split('/')[2]);if(d){setInspectKind('doctor');setInspect(d);setModuleTab('reviews','doctors')}}if(route.startsWith('reviews/application/')&&data){const a=data.approvals.find(a=>a.id===route.split('/')[2]);if(a){setInspectKind('approval');setInspect(a);setModuleTab('reviews',isAccountApplication(a)?'accounts':'permissions')}}},[route,data]);
 const closeInspector=()=>{setInspect(null);if(/^reviews\/(doctor|application)\//.test(route)){history.replaceState(null,'','#admin/reviews');setRoute('reviews')}};
 const user={...account,role:roleName(auth.user!)};
 const section=route.split('/')[0],detail=route.split('/')[1],settings=['profile','security','preferences'].includes(section),active=section==='order'?'orders':section==='hospital'?'organizations':['asset-order','asset-result'].includes(section)?'assets':section;
 const buckets=useMemo(()=>data?dashboardBuckets(data,new Date(),account.permissions):null,[data,account.permissions]);
 const person=(id?:string|null)=>id===account.id?account.name:data?.people.find(p=>p.id===id)?.name||'未分配';
 const businessNo=(id:string)=>{const o=data?.orders.find(o=>o.id===id);return o?.status==='草稿'?'-':o?.businessNo||'-'};
 const orderLink=(id:string)=><Button className="admin-business-number" variant="text" theme="default" disabled={!data?.orders.some(o=>o.id===id)} onClick={()=>go(`order/${id}`)}>{businessNo(id)}</Button>;
 const can=(permission:string)=>hasManagementPermission(account,permission);
 const canInstitutions=['organizations:manage','hospitals:manage','roles:manage','people:manage'].some(can);
 const canReview=['doctors:review','accounts:approve','permissions:grant'].some(can);
 const doctorReviewMode=inspectKind==='doctor'&&(section==='reviews'||section==='home');
 const visibleMenu=menu.filter(([value])=>value!=='tasks'&&(value==='home'||value==='reviews'&&canReview||value==='organizations'&&canInstitutions||value!=='organizations'&&can(({orders:'orders:read',tasks:'tasks:assign',reviews:'doctors:review',organizations:'people:manage',assets:'assets:read',audit:'audit:read'} as Record<string,string>)[value])));
 const navGroup=(value?:string)=>['orders','tasks','reviews'].includes(value||'')?'业务工作':value==='organizations'?'组织与权限':['assets','audit'].includes(value||'')?'数据与审计':'';
 const chronological=<T extends {id:string}>(rows:T[],at:(r:T)=>string)=>[...rows].sort((a,b)=>(Date.parse(at(b))||0)-(Date.parse(at(a))||0)||a.id.localeCompare(b.id));
 const hospital=(id:string)=>data?.hospitals.find(h=>h.id===id)?.name||'-';
 const doctor=(id:string)=>data?.doctors.find(d=>d.id===id)?.name||'-';

 const leaders=()=>data?.people.filter(p=>isBusinessLeader(p)&&p.status==='已启用').map(p=>({label:p.name,value:p.id}))||[];
 const show=(kind:string,row:Doctor|Approval|Person|Asset|AuditEvent|Task|Share)=>{if(kind==='person')setMemberOpenVersion(v=>v+1);setInspectKind(kind);setInspect(row)};
 const button=(text:string,fn:()=>void,disabled=false)=><Button variant="text" theme="primary" disabled={disabled} onClick={fn}>{text}</Button>;
 const actionNames={'assign-leader':'指派负责组长','change-leader':'变更负责组长',accept:'审核受理',return:'审核退回'};
 const moreActions=(o:Order)=>{const options=orderActions(o,account).map(value=>({content:actionNames[value],value}));return options.length?<Dropdown trigger="click" options={options} onClick={({value})=>{
  if(value==='assign-leader'||value==='change-leader')start({action:'reassign',id:o.id,version:o.version,title:actionNames[value],options:eligibleHospitalLeaders(data?.people||[],data?.hospitals.find(h=>h.id===o.hospitalId)||{id:o.hospitalId}).filter(p=>p.id!==o.leaderId).map(p=>({value:p.id,label:p.name})),selectLabel:'负责组长'});
  else start({action:'review-order',id:o.id,version:o.version,title:value==='accept'?'审核受理':'审核退回',result:value==='accept'?'approved':'returned',kind:'order',date:o.requestedDueDate});
 }}><Button variant="text" theme="default" className="admin-more-button" aria-label={`更多订单操作 ${businessNo(o.id)}`} icon={<EllipsisIcon size={20}/>}/></Dropdown>:null};
 const selectFilter=(label:string,value:string,setValue:(value:string)=>void,options:{label:string;value:string}[])=><label><span>{label}</span><Select aria-label={label+'筛选'} value={value||'__all__'} options={[{label:'全部',value:'__all__'},...options]} onChange={v=>setValue(v==='__all__'?'':String(v||''))}/></label>;
 const resetOrderFilters=()=>{setQuery('');setStatus('');setHospitalId('');setDepartment('');setLeaderId('');setStageFilter('');setRange(periodRange('3m'));window.dispatchEvent(new Event('clinivol-admin-reset-pages'))};
 const orderFilters=<div className="project-filters admin-filters admin-order-filters">
  <label><span>订单编号</span><Input value={query} clearable placeholder="搜索订单编号" aria-label="搜索订单编号" onChange={setQuery}/></label>
  <div className="project-filter-date"><span>订单创建时间</span><RangeControl ariaLabel="订单创建时间" period={(['3m','6m','12m'] as const).find(period=>JSON.stringify(periodRange(period))===JSON.stringify(range))||'custom'} range={range as DateRange} maxDate={formatDate(new Date().toISOString())} onChange={(_,next)=>setRange(next)}/></div>
  {selectFilter('医院',hospitalId,value=>{setHospitalId(value);if(!data?.hospitals.some(h=>(!value||h.id===value)&&h.departments.includes(department)))setDepartment('')},data?.hospitals.map(h=>({label:h.name,value:h.id}))||[])}
  {selectFilter('科室',department,setDepartment,[...new Set(data?.hospitals.filter(h=>!hospitalId||h.id===hospitalId).flatMap(h=>h.departments)||[])].map(label=>({label,value:label})))}
  {selectFilter('设计阶段',stageFilter,setStageFilter,STAGES.map((label,i)=>({label,value:String(i)})))}
  {selectFilter('订单状态',status,setStatus,['待审核','审核退回','处理中','已完成','已取消'].map(label=>({label,value:label})))}
  {selectFilter('负责组长',leaderId,setLeaderId,[...leaders(),{label:account.name,value:account.id}].filter((p,i,a)=>a.findIndex(x=>x.value===p.value)===i))}
  <Button variant="outline" onClick={resetOrderFilters}>重置筛选</Button>
 </div>;
 const allTimeOrders=()=>{const dates=data?.orders.map(o=>formatDate(o.createdAt)).filter(v=>/^\d{4}-\d{2}-\d{2}$/.test(v)).sort()||[];setRange(dates.length?[dates[0],dates.at(-1)!]:periodRange('3m'))};
 const orderColumns:Column<Order>[]=[
 {key:'id',label:'订单编号',width:155,render:r=>orderLink(r.id)},
 {key:'name',label:'手术项目名称',width:200,render:r=><FullText>{r.name}</FullText>},
 {key:'hospital',label:'医院',width:200,render:r=><FullText>{hospital(r.hospitalId)}</FullText>},
 {key:'department',label:'科室',width:160,render:r=><FullText>{r.department||'-'}</FullText>},
 {key:'doctor',label:'医生',width:100,render:r=>doctor(r.doctorId)},
 {key:'patient',label:'患者',width:100,render:r=>r.patientName||'-'},
 {key:'stage',label:'设计阶段',width:145,render:r=><div className="project-stage-tags">{r.requestedStages.map(stage=><StageTypeIcon key={stage} stage={stageNames[stage]}/>)}</div>},
 {key:'status',label:'订单状态',width:110,render:r=><Status value={r.status}/>},
 {key:'leader',label:'负责组长',width:110,render:r=>person(r.leaderId)},
 {key:'updated',label:'最近更新时间',width:160,render:r=>r.updated?formatDateTime(r.updated):'-'},
 {key:'created',label:'创建时间',width:160,render:r=>formatDateTime(r.createdAt)},
 {key:'due',label:'预计交付时间',width:135,render:r=>emptyValue(deliveryDisplay(r,formatDate))},
 {key:'actions',label:'操作',width:155,render:r=><div className="admin-actions">{button('查看详情',()=>go(`order/${r.id}`))}{moreActions(r)}</div>}];
 const assign=(r:Task)=>start({action:'assign-task',id:r.id,version:r.version,title:r.assignee?'调整任务分配':'分配专业任务',kind:'task',date:r.plannedDate,selectLabel:'负责人 · 当前负载',options:data?.people.filter(p=>['工程师','designer'].includes(p.roleKey||p.role)&&p.status==='已启用'&&p.stages.includes(r.stage)).map(p=>({label:`${p.name} · ${data.tasks.filter(t=>t.assignee===p.id&&t.status!=='已完成').length} 项`,value:p.id}))});
 const execution=(t:Task)=>t.status==='已完成'?'已完成':!t.upstreamId||data?.tasks.find(p=>p.id===t.upstreamId)?.status==='已完成'?'上游条件已满足':'等待上游成果审核通过';
 const taskColumns:Column<Task>[]=[
 {key:'order',label:'订单编号',width:155,render:r=>orderLink(r.orderId)},
 {key:'name',label:'手术项目名称',width:200,render:r=><FullText>{data?.orders.find(o=>o.id===r.orderId)?.name||'-'}</FullText>},
 {key:'hospital',label:'医院',width:200,render:r=><FullText>{hospital(data?.orders.find(o=>o.id===r.orderId)?.hospitalId||'')}</FullText>},
 {key:'stage',label:'设计阶段',width:100,render:r=><StageTypeIcon stage={stageNames[r.stage]}/>},
 {key:'status',label:'当前状态',width:110,render:r=><Status value={r.status}/>},
 {key:'owner',label:'任务负责人',width:110,render:r=>person(r.assignee)},
 {key:'ready',label:'执行条件',width:190,render:execution},
 {key:'date',label:'计划时间',width:125,render:r=>r.plannedDate||'-'},
 {key:'actions',label:'操作',width:110,render:r=>button('查看任务',()=>show('task',r))}];
 const approvalColumns=(accountMode:boolean):Column<Approval>[]=>[...(accountMode?[{key:'type',label:'申请事项',width:130,render:()=> '账号注册'},{key:'applicant',label:'申请人',width:120,render:(a:Approval)=><FullText>{a.applicant}</FullText>}]:[{key:'type',label:'申请事项',width:150,render:()=> '历史订单访问'},{key:'applicant',label:'申请人',width:120,render:(a:Approval)=><FullText>{a.applicant}</FullText>},{key:'subject',label:'被申请人',width:120,render:(a:Approval)=><FullText>{a.subjectName}</FullText>}]),{key:'organization',label:'所属组织',width:180,render:a=><FullText>{a.organization||'-'}</FullText>},{key:'role',label:'申请岗位',width:140,render:a=>applicationRole(a)},{key:'status',label:'审核状态',width:110,render:a=><Status value={a.status}/>},{key:'at',label:'申请时间',width:160,render:a=>formatDateTime(a.at)},{key:'actions',label:'操作',width:110,render:a=>button('查看详情',()=>show('approval',a))}];
 const fieldFilters=(states:string[],extra=false)=><div className="project-filters admin-filters"><label><span>{section==='orders'?'订单编号':'关键词'}</span><Input value={query} clearable placeholder={section==='orders'?'搜索订单编号':'搜索名称或人员'} aria-label={section==='orders'?'搜索订单编号':'搜索名称或人员'} onChange={setQuery}/></label>{states.length>0&&<label><span>状态</span><Select value={status} clearable placeholder="全部" aria-label="状态筛选" options={[{label:'全部',value:''},...states.map(v=>({label:v.replaceAll('审批','审核'),value:v}))]} onChange={v=>setStatus(String(v||''))}/></label>}{extra&&<><label><span>医院</span><Select value={hospitalId} clearable placeholder="全部" aria-label="医院筛选" options={data?.hospitals.map(h=>({label:h.name,value:h.id}))} onChange={v=>setHospitalId(String(v||''))}/></label><label><span>负责组长</span><Select value={leaderId} clearable placeholder="全部" aria-label="组长筛选" options={[...leaders(),{label:account.name,value:account.id}]} onChange={v=>setLeaderId(String(v||''))}/></label><label><span>创建时间</span><DateRangePicker value={range} allowInput clearable onChange={v=>setRange(v as string[])}/></label></>}<Button variant="outline" onClick={()=>{setQuery('');setStatus('');setHospitalId('');setLeaderId('');setRange([]);setStageFilter('');setAssigneeFilter('');if(section==='audit')setTab('');window.dispatchEvent(new Event('clinivol-admin-reset-pages'))}}>重置筛选</Button></div>;
 const matches=(text:string,state?:string)=>text.toLowerCase().includes(query.toLowerCase())&&(!status||state===status);
 const title=(value:string,actions?:ReactNode)=><div className="project-page-heading"><h1>{value}</h1><div>{actions}</div></div>;
 const filteredOrders=data?.orders.filter(o=>orderMatches(o,{query,status,hospitalId,department,leaderId,stage:stageFilter,range},formatDate)&&(!route.endsWith('/risk')||buckets?.risks.some(r=>r.id===o.id))&&(!route.endsWith('/unassigned')||buckets?.tasks.some(t=>t.orderId===o.id)))||[];
 let content:ReactNode;
 if(settings)content=<SettingsPage section={section as Setting} onSectionChange={go} onBack={()=>go('home')} returnLabel="返回工作台" user={user} onUserChange={v=>auth.updateProfile({name:v.name,email:v.email,avatar:v.avatar})} themePreference={dark?'dark':'light'} onThemePreferenceChange={theme} notificationPreferences={preferences} onNotificationPreferencesChange={setPreferences} onLogout={()=>window.dispatchEvent(new Event('clinivol-request-logout'))}/>;
 else if(loading)content=<Card bordered={false}>正在读取管理数据…</Card>;
 else if(error||!data||!buckets)content=<Card bordered={false}><Empty description={error||'管理数据未加载'}/><Button onClick={()=>void refresh()}>重新加载</Button></Card>;
 else if((section==='reviews'&&!canReview)||section==='organizations'&&!canInstitutions||({tasks:'tasks:assign',hospital:'hospitals:manage',assets:'assets:read',audit:'audit:read'} as Record<string,string>)[section]&&!can(({tasks:'tasks:assign',reviews:'doctors:review',hospital:'hospitals:manage',assets:'assets:read',audit:'audit:read'} as Record<string,string>)[section]))content=<Empty title="无此模块访问权限" description={null}/>;
 else if(section==='home'){
  const stats=[{label:'待审核订单',count:buckets.orders.length,note:'由当前负责组长处理',tone:'review',Icon:TimeFilledIcon,run:()=>{go('orders',true,true);setStatus('待审核');allTimeOrders()}},{label:'待分配任务',count:buckets.tasks.length,note:'已受理订单中的专业任务',tone:'pending',Icon:TaskFilledIcon,run:()=>{go('orders/unassigned',true,true);allTimeOrders()}},{label:'待审核事项',count:buckets.reviews.length,note:'账号、资质及权限申请',tone:'review',Icon:TaskCheckedFilledIcon,run:()=>{go('reviews',true,true);setModuleTab('reviews','accounts')}},{label:'进行中订单',count:buckets.processing.length,note:'专业设计处理中',tone:'progress',Icon:WorkFilledIcon,run:()=>{go('orders',true,true);setStatus('处理中');allTimeOrders()}},{label:'交付风险',count:buckets.risks.length,note:'已超过约定交付日期',tone:'returned',Icon:AssignmentErrorFilledIcon,run:()=>{go('orders/risk',true,true);allTimeOrders()}}];
  const pending=pendingApprovals(data,account.permissions);
  content=<><section className="dashboard-welcome"><div className="dashboard-welcome-copy"><h1>{new Date().getHours()<12?'上午好':new Date().getHours()<18?'下午好':'晚上好'}，{account.name}</h1><p>当前有 {buckets.orders.length+buckets.tasks.length+buckets.reviews.length+buckets.risks.length} 项事项需要关注，其中 {pending.length} 项审核待处理。</p></div><time className="dashboard-date-text">{formatDate(new Date().toISOString())}</time></section><section className="stat-grid" aria-label="管理员业务统计">{stats.map(s=><Card bordered={false} className={`stat-card stat-${s.tone}`} key={s.label}><Tooltip content="统计范围：全部授权历史；首页订单摘要为近三个月"><button className="project-stat-action" aria-label={`${s.label} ${s.count}`} onClick={s.run}><div className="stat-card-head"><span>{s.label}</span><i><s.Icon size={20}/></i></div><strong>{s.count}</strong><small>{s.note}</small></button></Tooltip></Card>)}</section><section className="dashboard-grid admin-home-grid">
   <Card bordered={false} className="dashboard-card table-card"><div className="section-heading"><h2>订单管理</h2><Button theme="primary" variant="text" onClick={()=>go('orders',true,true)}>查看全部<ChevronRightIcon size={16}/></Button></div><AdminTable paginate={false} rows={recentOrders(data.orders,periodRange('3m'),formatDate)} columns={orderColumns}/></Card>
   {pending.length>0&&<Card bordered={false} className="dashboard-card table-card"><div className="section-heading"><h2>待审核事项</h2><Button theme="primary" variant="text" onClick={()=>{go('reviews',true,true);setModuleTab('reviews','accounts')}}>查看全部<ChevronRightIcon size={16}/></Button></div><AdminTable paginate={false} rows={pending.slice(0,7)} columns={[{key:'type',label:'申请事项',render:r=>r.type},{key:'name',label:'申请人',render:r=>r.applicant},{key:'state',label:'当前状态',render:r=><Status value={r.status}/>},{key:'action',label:'操作',render:r=>button('查看详情',()=>{go(r.kind==='doctor'?'reviews/doctor/'+r.row.id:'reviews/application/'+r.row.id);setModuleTab('reviews',r.kind==='doctor'?'doctors':isAccountApplication(r.row as Approval)?'accounts':'permissions')})}]}/></Card>}

   {buckets.tasks.length>0&&<Card bordered={false} className="dashboard-card table-card"><div className="section-heading"><h2>任务调度概况</h2>{button('查看全部',()=>{go('orders/unassigned',true,true);allTimeOrders()})}</div><AdminTable paginate={false} rows={chronological(buckets.tasks,t=>data.orders.find(o=>o.id===t.orderId)?.createdAt||'').slice(0,7)} columns={[{key:'order',label:'订单编号',render:r=>businessNo(r.orderId)},{key:'stage',label:'设计阶段',render:r=><StageTypeIcon stage={stageNames[r.stage]}/>},{key:'leader',label:'负责组长',render:r=>person(data.orders.find(o=>o.id===r.orderId)?.leaderId)},{key:'status',label:'状态',render:r=><Status value={r.status}/>}]}/></Card>}
   {buckets.risks.length>0&&<Card bordered={false} className="dashboard-card table-card"><div className="section-heading"><h2>风险与提醒</h2>{button('查看全部',()=>go('orders/risk'))}</div><AdminTable paginate={false} rows={[...buckets.risks].sort((a,b)=>(a.confirmedDeliveryDate||'').localeCompare(b.confirmedDeliveryDate||'')||a.id.localeCompare(b.id)).slice(0,7)} columns={[{key:'id',label:'订单编号',render:r=>orderLink(r.id)},{key:'due',label:'预计交付时间',render:r=>r.confirmedDeliveryDate},{key:'leader',label:'负责组长',render:r=>person(r.leaderId)},{key:'status',label:'当前状态',render:r=><Status value={r.status}/>}]}/></Card>}
  </section></>;
 }
 else if(section==='orders')content=<Card bordered={false} className="project-list-card">{title(route.endsWith('/risk')?'交付风险订单':route.endsWith('/unassigned')?'待分配任务订单':'订单管理')}{orderFilters}<AdminTable rows={filteredOrders} columns={orderColumns}/></Card>;
 else if(section==='asset-result'){const asset=data.assets.find(a=>a.id===decodeURIComponent(route.split('/')[1]||'')&&a.version===decodeURIComponent(route.split('/')[2]||''));content=asset?<AssetResultViewer key={JSON.stringify([asset.id,asset.version])} asset={asset} onBack={()=>goBack(`asset-order/${asset.orderId}`)} backLabel={backLabel('订单成果详情')}/>:<Empty title="成果不存在或无访问权限" description={null}/>;}
 else if(section==='asset-order'){
  const order=data.orders.find(o=>o.id===detail);content=can('assets:read')?(order?<AssetOrderDetails data={data} order={order} onAsset={a=>go(`asset-result/${encodeURIComponent(a.id)}/${encodeURIComponent(a.version)}`)} onBack={()=>goBack('assets')} backLabel={backLabel('数据资产')}/>:<><PageBack label="返回数据资产" onBack={()=>go('assets')}/><Card bordered={false} className="admin-result-empty"><Empty title="暂无数据" description={null}/></Card></>):<Empty title="无此模块访问权限" description={null}/>;
 }
 else if(section==='order'){
  const order=data.orders.find(o=>o.id===detail);
  const orderTasks=data.tasks.filter(t=>t.orderId===detail).sort((a,b)=>a.stage-b.stage);
  content=order?<><PageBack label={backLabel('订单管理')} onBack={()=>goBack('orders')}/>
   <Card bordered={false} className="project-info-card admin-order-overview"><div className="project-page-heading"><h2>订单概览</h2>{can('assets:read')&&<Button theme="primary" variant="text" onClick={()=>go(`asset-order/${order.id}`)}>查看成果</Button>}</div><Fields items={[
    ['订单编号',businessNo(order.id)],['手术项目名称',order.name],['医院',hospital(order.hospitalId)],
    ['科室',order.department],['医生',doctor(order.doctorId)],['患者',order.patientName],
    ['设计阶段',<div className="project-stage-tags">{order.requestedStages.map(stage=><StageLabel key={stage} stage={stageNames[stage]}/>)}</div>],['订单状态',<Status value={order.status}/>],['负责组长',person(order.leaderId)],
    ['需求数量',order.quantity??'-'],['设计需求',<ClinicalReadOnly owner={order.ownerSalesId||order.salesId} value={order.clinicalContent} fallback={order.designRequirements||order.clinicalRequirements||order.requirements||'-'}/>],
    ['预计交付时间',emptyValue(deliveryDisplay(order,formatDate))],['创建时间',formatDateTime(order.createdAt)],['最近更新时间',order.updated?formatDateTime(order.updated):'-']
   ]}/>{order.status==='审核退回'&&<div className="admin-return-reason"><span>审核退回原因</span><p>{order.reason||'未记录'}</p></div>}</Card>
   <Card bordered={false} className="project-info-card"><h2>资料附件</h2>{order.materials?.length?<AdminTable paginate={false} rows={order.materials} columns={[
    {key:'name',label:'文件名',width:260,render:r=><FullText>{r.name}</FullText>},
    {key:'category',label:'类别',width:110,render:fileCategory},
    {key:'type',label:'格式',width:85,render:fileFormat},
    {key:'size',label:'大小',width:90,render:fileSize},
    {key:'uploader',label:'上传人',width:110,render:r=>r.uploadedByName||data.people.find(p=>p.id===r.uploadedBy)?.name||'未记录'},
    {key:'at',label:'上传时间',width:155,render:r=>r.uploadedAt?formatDateTime(r.uploadedAt):'未记录'},
    {key:'status',label:'状态',width:100,render:r=>r.status==='success'?'已上传':'旧记录待核验'},
    {key:'actions',label:'操作',width:110,render:r=>button('预览',()=>setOrderFile({orderId:order.id,file:r}))}
   ]}/>:<p className="admin-muted">暂无附件</p>}</Card>
   <Card bordered={false} className="project-stages-card"><div className="section-heading"><h2>设计阶段</h2></div><div className="project-stages">{order.requestedStages.map((stage,index)=>{const task=orderTasks.find(t=>t.stage===stage);return <section className="project-stage admin-design-stage" key={stage}><div className="project-stage-title"><h3>{String(index+1).padStart(2,'0')} {STAGES[stage]}</h3><Status value={task?.status||'未开始'}/></div><p>负责人：{task?.assignee?person(task.assignee):'待分配'}</p><div className="admin-stage-progress"><span>{!task?'订单受理后建立专业任务':task.upstreamId&&data.tasks.find(t=>t.id===task.upstreamId)?.status!=='已完成'?'等待上游成果审核通过':task.status==='已完成'?'审核通过，正式成果已锁定':task.status==='待审核'?'成果已提交，等待审核':task.status==='审核退回'?'审核退回，需根据意见修改':task.status==='进行中'?'专业任务正在处理中':task.assignee?'已分配，尚未开始':'待分配专业任务'}</span></div></section>})}</div></Card>
   <Card bordered={false} className="project-flow-card"><h2>操作记录</h2><History tasks={orderTasks} events={data.events.filter(e=>e.objectId===order.id||orderTasks.some(t=>t.id===e.objectId))}/></Card>
  </>:<Empty title="订单不存在或无查看权限" description={null}/>;
 }
 else if(section==='tasks'&&account.role==='super_admin')content=<Empty title="请通过订单管理查看专业进度" description={null}/>;
 else if(section==='tasks')content=<Card bordered={false} className="project-list-card">{title(route.endsWith('/unassigned')?'待分配任务':'任务调度')}<div className="project-filters admin-filters">
 <label><span>订单编号</span><Input value={query} placeholder="搜索订单编号" clearable onChange={setQuery}/></label>
 <label><span>设计阶段</span><Select value={stageFilter} clearable placeholder="全部" options={[{label:'全部',value:''},...STAGES.map((label,i)=>({label,value:String(i)}))]} onChange={v=>setStageFilter(String(v??''))}/></label>
 <label><span>当前状态</span><Select value={status} clearable placeholder="全部" options={[{label:'全部',value:''},...['未开始','进行中','待审核','审核退回','已完成'].map(label=>({label,value:label}))]} onChange={v=>setStatus(String(v||''))}/></label>
 <label><span>任务负责人</span><Select value={assigneeFilter} clearable placeholder="全部" options={[{label:'全部',value:''},{label:'未分配',value:'unassigned'},...data.people.filter(p=>['工程师','designer'].includes(p.roleKey||p.role)).map(p=>({label:p.name,value:p.id}))]} onChange={v=>setAssigneeFilter(String(v||''))}/></label>
 <Button variant="outline" onClick={()=>{setQuery('');setStatus('');setStageFilter('');setAssigneeFilter('')}}>重置筛选</Button></div>
 <AdminTable rows={data.tasks.filter(t=>matches(businessNo(t.orderId),t.status)&&(!stageFilter||String(t.stage)===stageFilter)&&(!assigneeFilter||(assigneeFilter==='unassigned'?!t.assignee:t.assignee===assigneeFilter))&&(!route.endsWith('/unassigned')||!t.assignee&&t.status==='未开始'))} columns={taskColumns}/></Card>;
 else if(section==='reviews'){
  const reviewTab=['doctors','accounts','permissions'].includes(tab)?tab:'accounts';
  const accountMode=reviewTab==='accounts',type=accountMode?'账号注册':'历史订单访问';
  const reviewFilters=<div className="project-filters admin-filters"><label><span>申请事项类型</span><Select aria-label="申请事项类型" value={query||'all'} options={[{label:'全部',value:'all'},{label:type,value:type}]} onChange={v=>setQuery(v==='all'?'':String(v))}/></label><label><span>审核状态</span><Select aria-label="审核状态" value={status||'all'} options={[{label:'全部',value:'all'},...['待审核','审核通过','审核退回'].map(label=>({label,value:label}))]} onChange={v=>setStatus(v==='all'?'':String(v))}/></label><Button variant="outline" onClick={()=>{setQuery('');setStatus('')}}>重置筛选</Button></div>;
  const applications=data.approvals.filter(a=>(accountMode?isAccountApplication(a)&&a.source==='local-auth':a.type==='历史订单访问')&&(!status||reviewState(a.status)===status));
  content=<Card bordered={false} className="project-list-card admin-review-card">{title('审核中心')}<Tabs value={reviewTab} onChange={v=>{setTab(String(v));setQuery('');setStatus('')}}><Tabs.TabPanel value="accounts" label="账号注册审核" disabled={!can('accounts:approve')}/><Tabs.TabPanel value="doctors" label="医生档案审核" disabled={!can('doctors:review')}/><Tabs.TabPanel value="permissions" label="权限申请审核" disabled={!can('permissions:grant')}/></Tabs>{reviewTab==='doctors'?fieldFilters(['待审核','审核退回','审核通过','已停用']):reviewFilters}{reviewTab==='doctors'&&can('doctors:review')?<AdminTable rows={data.doctors.filter(d=>d.status!=='草稿'&&matches(`${d.name} ${hospital(d.hospitalId)}`,d.status))} columns={doctorColumns()}/>:can(accountMode?'accounts:approve':'permissions:grant')?<AdminTable rows={applications} columns={approvalColumns(accountMode)}/>:<Empty title="无此审核权限" description={null}/>}</Card>;
 }
 else if(section==='organizations')content=<Card bordered={false} className="project-list-card">{title('机构与成员',tab==='directory'&&can('organizations:manage')?<Button theme="primary" onClick={()=>setOrganizationCreate(true)}>新增组织</Button>:tab==='roles'&&can('roles:manage')&&account.role==='super_admin'?<Button theme="primary" onClick={()=>setRoleCreate(true)}>新增岗位</Button>:tab==='hospitals'&&can('hospitals:manage')?<Button theme="primary" onClick={()=>setHospitalEdit(null)}>新建医院</Button>:undefined)}<Tabs value={['hospitals','people','roles','directory'].includes(tab)?tab:'hospitals'} onChange={v=>{setTab(String(v));setQuery('');setStatus('');setHospitalRegion('')}}><Tabs.TabPanel value="directory" label="组织管理" disabled={!can('organizations:manage')}/><Tabs.TabPanel value="hospitals" label="医院管理" disabled={!can('hospitals:manage')}/><Tabs.TabPanel value="roles" label="岗位管理" disabled={!can('roles:manage')}/><Tabs.TabPanel value="people" label="成员管理" disabled={!can('people:manage')}/></Tabs>{tab==='directory'?<OrganizationPanel data={data} onSaved={refresh} canManage={account.role==='super_admin'&&can('organizations:manage')} createOpen={organizationCreate} onCreateClose={()=>setOrganizationCreate(false)}/>:tab==='roles'?<RolePanel createOpen={roleCreate} onCreateClose={()=>setRoleCreate(false)} items={data.applicationRoles||[]} canManage={can('roles:manage')&&account.role==='super_admin'} onSaved={refresh}/>:tab==='people'?<><div className="project-filters admin-filters"><label><span>姓名</span><Input aria-label="成员姓名搜索" value={query} placeholder="搜索姓名" clearable onChange={setQuery}/></label>{selectFilter('岗位',memberRole,setMemberRole,[...new Set(data.people.map(p=>p.role))].map(label=>({label,value:label})))}{selectFilter('所属组织',memberOrg,setMemberOrg,data.organizations.map(o=>({label:o.name,value:o.id})))}{selectFilter('当前状态',status,setStatus,['已启用','已停用'].map(label=>({label,value:label})))}<Button variant="outline" onClick={()=>{setQuery('');setMemberRole('');setMemberOrg('');setStatus('')}}>重置筛选</Button></div><AdminTable rows={data.people.filter(p=>memberMatches(p,{name:query,role:memberRole,organizationId:memberOrg,status}))} columns={peopleColumns()}/></>:<><div className="project-filters admin-filters"><label><span>医院</span><Input aria-label="医院搜索" placeholder="搜索医院" clearable value={query} onChange={setQuery}/></label>{selectFilter('区域',hospitalRegion,setHospitalRegion,anhuiCities.map(label=>({label,value:label})))}{selectFilter('当前状态',status,setStatus,['已启用','已停用'].map(label=>({label,value:label})))}<Button variant="outline" onClick={()=>{setQuery('');setHospitalRegion('');setStatus('')}}>重置筛选</Button></div><AdminTable rows={data.hospitals.filter(h=>hospitalMatches(h,{name:query,region:hospitalRegion,status}))} columns={hospitalColumns()}/></>}</Card>;
 else if(section==='hospital'){
  const h=data.hospitals.find(h=>h.id===detail);content=h?<><PageBack label={backLabel('机构与成员')} onBack={()=>goBack('organizations')}/><Card bordered={false} className="project-info-card"><div className="project-page-heading"><h2>基本资料</h2><div className="admin-actions"><Button variant="outline" onClick={()=>start({action:'hospital-status',id:h.id,version:h.version,title:h.status==='已启用'?'停用医院':'启用医院'})}>{h.status==='已启用'?'停用医院':'启用医院'}</Button><Button theme="primary" onClick={()=>setHospitalEdit(h)}>编辑医院</Button></div></div><Fields items={[["医院",h.name],["区域",h.region],["联系电话",h.contact],["当前负责组长",person(h.leaderId)],["关联医生",data.doctors.filter(d=>d.hospitalId===h.id).length],["当前状态",<Status value={h.status}/>]]}/></Card>
  <Card bordered={false} className="project-info-card"><div className="project-page-heading"><h2>科室</h2><Button theme="primary" onClick={()=>setDepartmentEdit({hospital:h})}>新增科室</Button></div><AdminTable fixedPageSize={6} rows={h.departmentRecords||[]} columns={[
   {key:'name',label:'科室',render:r=>r.name},{key:'status',label:'当前状态',render:r=><Status value={r.status}/>},{key:'doctors',label:'关联医生',render:r=>data.doctors.filter(d=>d.hospitalId===h.id&&d.department===r.name).map(d=>d.name).join('、')||'-'},
   {key:'actions',label:'操作',render:r=><div className="admin-actions">{button('编辑',()=>setDepartmentEdit({hospital:h,initial:r}))}{button(r.status==='已启用'?'停用':'启用',()=>start({action:'department-status',id:r.id,version:r.version,title:r.status==='已启用'?'停用科室':'启用科室'}))}</div>}
  ]}/></Card><Card bordered={false} className="table-card"><div className="section-heading"><h2>关联医生</h2></div><AdminTable fixedPageSize={6} rows={data.doctors.filter(d=>d.hospitalId===h.id)} columns={doctorColumns()}/></Card></>:<Empty description="医院不存在"/>;
 }
 else if(section==='assets')content=<DataAssetPanel data={data} canExport={can('assets:export-metadata')} tab={tab} onTab={setTab} onOrder={id=>go(`order/${id}`)} onOrderResults={id=>go(`asset-order/${id}`)} onShare={row=>show('share',row)} onExport={assetScope=>start({action:'export-metadata',id:'metadata',title:'导出资产信息',assetScope})}/>;
 else if(section==='audit')content=<AuditLogPanel data={data} onInspect={row=>show('audit',row)}/>;
 else content=<Empty description="页面不存在"/>;
 function doctorValue(d:Doctor,key:string):ReactNode{
  if(key==='hospitalId')return hospital(d.hospitalId);
  if(key==='status')return <Status value={d.status}/>;
  if(key==='phone')return d.phone?d.phone.replace(/(\d{3})\d{4}(\d{4})/,'$1****$2'):'-';
  if(key==='source')return doctorSource(d);
  if(key==='sales')return doctorSales(d,data?.people);
  return String(d[key as keyof Doctor]||'-');
 }
 function doctorColumns():Column<Doctor>[]{return [...doctorFieldConfig.slice(0,8).map(([key,label])=>({key,label,width:['hospitalId'].includes(key)?180:['phone','source','status'].includes(key)?135:110,render:(d:Doctor)=>key==='status'?doctorValue(d,key):<FullText>{String(doctorValue(d,key))}</FullText>})),{key:'actions',label:'操作',width:110,render:d=>button('查看详情',()=>show('doctor',d))}]}
 function peopleColumns():Column<Person>[]{return [{key:'name',label:'姓名',width:110,render:r=><FullText>{r.name}</FullText>},{key:'role',label:'岗位',width:130,render:r=><FullText>{r.role}</FullText>},{key:'accessRole',label:'角色',width:130,render:r=><FullText>{r.accessRoleName||'普通员工'}</FullText>},{key:'organization',label:'所属组织',width:210,render:r=><FullText>{r.organization||'-'}</FullText>},{key:'scope',label:'生效范围',width:240,render:r=><FullText>{[...(r.regions||[]),...r.scope.map(hospital)].join('、')||(r.permissions.includes('projects:own')?'本人任务':'-')}</FullText>},{key:'permissions',label:'具体权限',width:250,render:r=><FullText>{r.permissions.map(permissionName).join('、')||'-'}</FullText>},{key:'status',label:'当前状态',width:110,render:r=><Status value={r.status}/>},{key:'actions',label:'操作',width:100,render:r=>button('编辑',()=>show('person',r))}]}
 function hospitalColumns():Column<Hospital>[]{return [{key:'name',label:'医院',width:220,render:r=><FullText>{r.name}</FullText>},{key:'region',label:'区域',width:100,render:r=>r.region||'-'},{key:'contact',label:'联系电话',width:150,render:r=>r.contact||'-'},{key:'leader',label:'当前负责组长',width:130,render:r=>person(r.leaderId)},{key:'doctors',label:'关联医生',width:110,render:r=>data?.doctors.filter(d=>d.hospitalId===r.id).length},{key:'status',label:'当前状态',width:110,render:r=><Status value={r.status}/>},{key:'actions',label:'操作',width:180,render:r=><div className="admin-actions">{button('查看详情',()=>go(`hospital/${r.id}`))}{button('编辑',()=>setHospitalEdit(r))}</div>}]}
 function inspector(){if(!inspect||!data)return null;
  if(inspectKind==='task'){const t=data.tasks.find(t=>t.id===inspect.id);if(!t)return <Empty title="任务不存在或无查看权限" description={null}/>;const o=data.orders.find(o=>o.id===t.orderId);return <><Fields items={[
 ['订单编号',businessNo(t.orderId)],['手术项目名称',o?.name],['医院',o?hospital(o.hospitalId):'-'],['设计阶段',<StageLabel stage={stageNames[t.stage]}/>],['当前状态',<Status value={t.status}/>],['任务负责人',person(t.assignee)],['执行条件',execution(t)],['计划时间',t.plannedDate||'-']
 ]}/><div className="admin-drawer-actions">{button('查看订单',()=>go(`order/${t.orderId}`),!o)}<Tooltip placement="top-right" content={o?.leaderId!==account.id?'请由当前负责组长处理':t.status!=='未开始'?'当前任务状态不允许重新分配':'按专业能力及启用状态选择负责人'}><span><Button theme="primary" disabled={account.role==='super_admin'||!can('tasks:assign')||!o||o.leaderId!==account.id||t.status!=='未开始'} onClick={()=>assign(t)}>{t.assignee?'调整分配':'分配任务'}</Button></span></Tooltip></div><h3>操作记录</h3><History events={data.events.filter(e=>e.objectId===t.id)}/></>}
  if(inspectKind==='doctor'){const d=data.doctors.find(d=>d.id===inspect.id);if(!d)return <Empty title="档案不存在或无查看权限" description={null}/>;return <div className="admin-review-sections"><section><h3>基本资料</h3><Fields items={doctorFieldConfig.slice(0,8).map(([key,label])=>[label,doctorValue(d,key)])}/></section><section><h3>资质材料</h3><DoctorMaterials certificate={d.certificate} files={data.materials.filter(m=>m.doctorId===d.id)} onPreview={setPreview}/></section><section><h3>操作记录</h3><DoctorTimeline doctorId={d.id} events={data.doctorHistory}/></section></div>}

  if(inspectKind==='approval'){const a=data.approvals.find(a=>a.id===inspect.id);if(!a)return <Empty title="申请不存在或无查看权限" description={null}/>;const fields=isAccountApplication(a)?accountReviewFields(a):permissionReviewFields(a);return <div className="admin-review-sections"><section><h3>基本资料</h3><Fields items={[...fields.map(([label,value]):[string,ReactNode]=>[label,label==='审核状态'?<Status value={a.status}/>:label==='申请时间'?formatDateTime(String(value)):value]),...(a.status==='审批退回'?[['审核意见',a.reviewNote||'未记录'] as [string,ReactNode]]:[])]}/></section></div>}
  if(inspectKind==='person'){const p=data.people.find(p=>p.id===inspect.id);if(!p)return <Empty title="成员不存在或无查看权限" description={null}/>;return <MemberAccessForm key={p.id+':'+p.version+':'+p.accountVersion+':'+memberOpenVersion} person={p} data={data} footerTarget={memberFooterTarget} canManage={account.role==='super_admin'&&can('people:manage')} onSaved={async()=>{await refresh();await auth.refresh()}} renderFields={items=><Fields items={items}/>} statusControl={<Tooltip placement="left" content={p.managementEditable?'变更须确认操作原因':'当前账号暂不支持在此启用或停用'}><span className="admin-tooltip-trigger"><Switch aria-label="人员启用状态" value={p.status==='已启用'} disabled={!can('people:manage')||!p.managementEditable} onChange={()=>start({action:'person-status',id:p.id,version:p.version,title:p.status==='已启用'?'停用人员登记':'启用人员登记'})}/></span></Tooltip>}/>}
  if(inspectKind==='asset'){
   const selected=inspect as Asset,a=data.assets.find(a=>a.id===selected.id&&a.version===selected.version);if(!a)return <Empty title="暂无数据" description={null}/>;
   return <AssetVersionDetail asset={a} data={data} onAsset={a=>show('asset',a)} renderHistory={events=><History events={events}/>}/>;
  }
  if(inspectKind==='share'){
   const r=data.shares.find(s=>s.id===inspect.id);if(!r)return <Empty title="暂无数据" description={null}/>;
   return <div className="admin-review-sections admin-share-records"><section><h3>基本资料</h3><Fields items={[["订单编号",businessNo(r.orderId)],["手术项目名称",data.orders.find(o=>o.id===r.orderId)?.name||'-'],["成果名称",r.name],["医院",hospital(data.orders.find(o=>o.id===r.orderId)?.hospitalId||'')],["设计阶段",r.stage===undefined||r.stage===null?'-':<StageLabel stage={stageNames[r.stage]}/>],["成果版本",r.resultVersion||'-'],["分享发起人",r.initiatorName||'-'],["成果查看次数",r.successCount],["最近查看时间",formatAuditTime(r.lastViewedAt)]]}/></section><section><h3>访问记录</h3><AdminTable rows={r.visits||[]} columns={[{key:'name',label:'访问者',width:140,render:v=><FullText>{v.name}</FullText>},{key:'role',label:'访问身份',width:100,render:v=>v.role},{key:'at',label:'访问时间',width:155,render:v=>formatAuditTime(v.at)},{key:'result',label:'访问结果',width:130,render:v=><DataAuditStatus value={v.outcome}/>}]}/></section></div>;
  }
  const e=inspect as AuditEvent,changes=auditChanges(e,data);return <div className="admin-review-sections"><section><h3>基本资料</h3><Fields items={[["事件",businessLabel(e.title)],["业务类型",auditBusinessType(e,data)],["业务对象",auditObjectName(e,data)],["操作人",e.actor],["操作时间",formatAuditTime(e.at)],["操作结果",<DataAuditStatus value={e.result}/>],["操作说明",e.reason],["审核依据",e.basis]]}/></section>{changes.length>0&&<section><h3>变更明细</h3><AdminTable paginate={false} rows={changes} columns={[{key:'label',label:'字段',width:120,render:r=>r.label},{key:'before',label:'变更前',width:210,render:r=><FullText>{r.before}</FullText>},{key:'after',label:'变更后',width:210,render:r=><FullText>{r.after}</FullText>}]}/></section>}</div>;

 }
 function inspectorFooter(){
  if(!inspect||!data)return false;
  if(inspectKind==='person')return <div ref={setMemberFooterTarget}/>;
  if(inspectKind==='doctor'){
   const d=data.doctors.find(d=>d.id===inspect.id);if(!d)return false;
   if(doctorReviewMode&&d.managementEditable&&d.status==='待审核'&&can('doctors:review'))return <><Button variant="outline" onClick={()=>start({action:'review-doctor',id:d.id,version:d.version,title:'医生档案审核退回',kind:'doctor',result:'returned'})}>审核退回</Button><Button theme="primary" onClick={()=>start({action:'review-doctor',id:d.id,version:d.version,title:'医生档案审核通过',kind:'doctor',result:'approved'})}>审核通过</Button></>;
   if(doctorReviewMode&&d.status==='审核退回'&&d.managementEditable&&can('doctors:review'))return <Button variant="outline" onClick={()=>start({action:'reopen-doctor-review',id:d.id,version:d.version,title:'撤销审核退回'})}>撤销审核退回</Button>;
   if(!doctorReviewMode&&d.status==='待审核'&&can('doctors:review'))return <Button theme="primary" onClick={()=>{go('reviews/doctor/'+d.id);setModuleTab('reviews','doctors')}}>前往审核中心</Button>;
   if(d.managementEditable&&can('doctors:review')&&['审核通过','已停用'].includes(d.status))return <Button theme={d.status==='已停用'?'primary':'danger'} variant="outline" onClick={()=>start({action:'doctor-status',id:d.id,version:d.version,title:d.status==='已停用'?'恢复医生档案':'停用医生档案'})}>{d.status==='已停用'?'恢复档案':'停用档案'}</Button>;
  }
  if(inspectKind==='approval'){
   const a=data.approvals.find(a=>a.id===inspect.id);if(!a||!can(isAccountApplication(a)?'accounts:approve':'permissions:grant'))return false;
   if(a.status==='审批退回')return isAccountApplication(a)?false:<Button variant="outline" onClick={()=>start({action:'reopen-permission-review',id:a.id,version:a.version,title:'撤销审核退回'})}>撤销审核退回</Button>;
   if(a.status!=='待审批')return false;
   const action=isAccountApplication(a)?'review-account':'approve-permission';return <><Button variant="outline" onClick={()=>start({action,id:a.id,version:a.version,title:'审核退回',kind:'approval',result:'returned'})}>审核退回</Button><Button theme="primary" onClick={()=>start({action,id:a.id,version:a.version,title:'审核通过',kind:'approval',result:'approved',basis:a.basis})}>审核通过</Button></>;

  }
  if(inspectKind==='asset'||inspectKind==='share'||inspectKind==='audit'){
   const orderId=inspectKind==='audit'?auditOrderId(inspect as AuditEvent,data):(inspect as Asset|Share).orderId;
   if(orderId&&data.orders.some(o=>o.id===orderId))return <Button theme="primary" onClick={()=>{setInspect(null);go(`order/${orderId}`)}}>查看订单</Button>;
  }
  return false;
 }
 return <div className="app admin-app" style={{'--layout-sidebar-width':'224px','--layout-sidebar-collapsed-width':'64px'} as CSSProperties}><GlobalHeader showTaskTabs={false} screen={{kind:'home'}} openTabs={[]} tasks={[]} user={user} theme={dark?'dark':'light'} goHome={()=>go('home')} openWorkspace={()=>{}} closeTab={()=>{}} unreadCount={0} onThemeToggle={()=>theme(dark?'light':'dark')} onNotifications={()=>setNotices(true)} onLock={()=>void auth.lock()} onOpenSettings={go} onLogout={()=>window.dispatchEvent(new Event('clinivol-request-logout'))}/><div className="content-stage"><div className={`platform-shell${collapsed?' nav-collapsed':''}`}><aside className={`business-nav${collapsed?' is-collapsed':''}`}><Menu value={active} collapsed={collapsed} width={[224,64]}>{visibleMenu.map(([value,label,Icon],index)=><div key={value}>{!collapsed&&navGroup(value)&&navGroup(value)!==navGroup(visibleMenu[index-1]?.[0])&&<div className="admin-nav-group">{navGroup(value)}</div>}<Menu.MenuItem key={value} value={value} icon={<span className="nav-menu-icon"><Icon size={20}/></span>} onClick={()=>go(value)}>{label}</Menu.MenuItem></div>)}</Menu><Tooltip content={collapsed?'展开导航':'收起导航'} placement="right"><button className="nav-collapse" aria-label={collapsed?'展开导航':'收起导航'} onClick={()=>setCollapsed(!collapsed)}><ViewListIcon size={20}/></button></Tooltip></aside><main className="platform-main">{settings?content:<div className={`page ${section==='home'?'dashboard-page':'project-page'} admin-page${section==='order'?' project-detail-page admin-order-page':section==='asset-order'?' project-detail-page admin-asset-order-page':''}`}>{content}</div>}</main></div></div>
 {hospitalEdit!==undefined&&data&&<HospitalForm initial={hospitalEdit} data={data} onClose={()=>setHospitalEdit(undefined)} onSaved={refresh}/>}
 {departmentEdit&&<DepartmentForm {...departmentEdit} onClose={()=>setDepartmentEdit(null)} onSaved={refresh}/>}
 <Drawer className="admin-details-drawer" closeBtn={<button type="button" className="admin-close-button" aria-label="关闭详情"><CloseIcon size={16}/></button>} visible={!!inspect} header={inspectKind==='doctor'?(doctorReviewMode?'医生档案审核':'医生档案详情'):inspectKind==='approval'?(isAccountApplication(inspect as Approval)?'账号注册审核':'历史订单访问审核'):inspectKind==='person'?'成员与权限':inspectKind==='asset'?'成果详情':inspectKind==='share'?'成果分享记录':inspectKind==='task'?'专业任务详情':'审计详情'} size="680px" footer={inspectorFooter()} onClose={closeInspector} destroyOnClose><div className="admin-drawer-content">{inspector()}</div></Drawer>
 <Drawer visible={notices} header="通知中心" size="400px" footer={false} onClose={()=>setNotices(false)}><Empty title="暂无通知" description={null}/></Drawer>
 {orderFile&&<AdminOrderAttachmentPreview orderId={orderFile.orderId} file={orderFile.file} onClose={()=>setOrderFile(null)}/>}
 {preview&&<DoctorMaterialPreview id={preview} onClose={()=>setPreview('')}/>}
 <Dialog visible={!!command} header={command?.title} confirmBtn={{content:command?.action==='export-metadata'?'导出':'确认',loading:busy,disabled:busy||commandConflict}} cancelBtn="取消" onConfirm={()=>void commit()} onClose={()=>{if(!busy)setCommand(null)}} destroyOnClose>{command?.kind==='order'&&data&&(()=>{const o=data.orders.find(o=>o.id===command.id);return o?<div className="admin-command-summary"><Fields items={[["订单编号",businessNo(o.id)],["手术项目名称",o.name],["医院",hospital(o.hospitalId)],["患者",o.patientName],["当前状态",<Status value={o.status}/>],["设计阶段",<div className="project-stage-tags">{o.requestedStages.map(stage=><StageLabel key={stage} stage={stageNames[stage]}/>)}</div>]]}/></div>:null})()}<Form className="admin-command-form" labelAlign="top">
 {command?.options&&<Form.FormItem label={command.selectLabel} requiredMark status={commandError.startsWith('请选择')?'error':undefined} tips={commandError.startsWith('请选择')?commandError:undefined}><><Select aria-label={command.selectLabel} value={selection} options={command.options} placeholder="请选择" onChange={v=>{setSelection(String(v));setCommandError('')}}/></></Form.FormItem>}
 {(command?.action==='assign-task'||command?.action==='review-order'&&command?.result==='approved')&&<Form.FormItem label={command.action==='assign-task'?'计划时间':'预计交付时间'} requiredMark status={commandError.includes('日期')?'error':undefined} tips={commandError.includes('日期')?commandError:undefined}><><DatePicker aria-label="操作日期" value={date} onChange={v=>{setDate(String(v));setCommandError('')}}/></></Form.FormItem>}
 {(command?.action==='request-permission'||command?.action==='revoke-permission'||command?.result==='approved'&&['review-doctor','review-account','approve-permission'].includes(command.action))&&<Form.FormItem label="书面审核依据" requiredMark status={commandError.includes('依据')?'error':undefined} tips={commandError.includes('依据')?commandError:undefined}><><Input aria-label="书面审核依据" value={basis} onChange={v=>{setBasis(v);setCommandError('')}} placeholder="审核材料或依据编号"/></></Form.FormItem>}
 <Form.FormItem label={command?.result==='approved'?'审核备注（选填）':command?.result==='returned'?'退回原因':command?.action==='export-metadata'?'导出用途':'操作原因'} requiredMark={command?.result!=='approved'} status={commandError.includes('原因')||commandError.includes('用途')?'error':undefined} tips={commandError.includes('原因')||commandError.includes('用途')?commandError:undefined}><><Textarea aria-label={command?.action==='export-metadata'?'导出用途':'操作原因'} value={reason} onChange={v=>{setReason(v);setCommandError('')}} maxlength={1000} autosize={{minRows:3,maxRows:5}}/></></Form.FormItem>
 {commandConflict&&<Button variant="outline" onClick={()=>{setCommand(null);void refresh()}}>关闭并刷新</Button>}
 {commandError&&!['请选择','请填写'].some(prefix=>commandError.startsWith(prefix))&&<p className="admin-error" role="alert">{commandError}</p>}
 </Form></Dialog>
 </div>;
}
function permissionName(value:string){return managementPermissionNames[value]||({'professional:review':'专业成果审核','projects:own':'本人专业任务',reconstruction:'三维重建',cad:'CAD设计','sales:landing':'销售工作台'} as Record<string,string>)[value]||value}
