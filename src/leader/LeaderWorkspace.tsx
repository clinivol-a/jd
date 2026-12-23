import {formatDateTime} from '../dateTime';
import {orderTimeFields,requestedDisplay} from '../business/orderTimes.mjs';
import {NotificationCenter} from '../notifications/NotificationCenter';
import {notificationCategory,notificationTone} from '../notifications/notificationModel.mjs';
import {subscribeBusinessChanges} from '../business/businessSync';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {CSSProperties,ReactNode} from 'react';
import {Alert,Button,Card,Drawer,Empty,Input,Menu,MessagePlugin,Select,Tooltip} from 'tdesign-react';
import {HomeIcon,TaskIcon,WorkIcon,ViewListIcon,ChevronRightIcon,TaskFilledIcon,TimeFilledIcon,WorkFilledIcon,AssignmentErrorFilledIcon,TaskCheckedFilledIcon,CloseIcon} from '../design-system/tdesign';
import {GlobalHeader,SettingsPage} from '../App';
import {useAuth,useWorkspaceStorage} from '../auth/AuthContext';
import {PageBack} from '../PageBack';
import {AssetResultViewer} from '../admin/AssetResultViewer';
import type {Asset} from '../admin/model';
import {AdminTable} from '../admin/AdminTable';
import type {Column} from '../admin/AdminTable';
import {RangeControl} from '../projects/RangeControl';
import {periodRange} from '../projects/projectModel';
import {ProjectStatus,StageLabel} from '../projects/ProjectPages';
import {deliveryDisplay} from '../sales/orderRules.mjs';
import {formatDate,localDay} from '../dateTime';
import {LeaderCommandDialog} from './LeaderCommandDialog';
import {LeaderOrderDetail} from './LeaderOrderDetail';
import {leaderRequest,LeaderFailure} from './model';
import type {LeaderData,LeaderOrder,LeaderFilters,LeaderCommand,Cohort} from './model';
import {dashboardCounts,isUnassigned,ordersInFilter,stageNames,taskState,riskReasons,newestPending,assignmentPriority,leaderNotifications} from './leaderRules.mjs';
import {Fields,History,OrderStatus,Stages,TaskRows,date,stamp} from './LeaderUI';
import '../admin/admin.css';
import './leader.css';
const HOME_SUMMARY_LIMIT=7;
const menus=[['home','工作台',HomeIcon],['orders','订单管理',TaskIcon],['tasks','任务调度',WorkIcon]] as const;
const cohortFilterFields=(cohort:Cohort)=>({status:cohort==='pending'?'待审核':cohort==='processing'?'处理中':cohort==='returned'?'审核退回':'',assignment:cohort==='unassigned'?'unassigned':''});
const defaultFilters=():LeaderFilters=>({number:'',period:'3m',range:periodRange('3m'),hospital:'',department:'',stage:'',status:'',cohort:'',assignment:''});
const readRoute=()=>location.hash.replace(/^#(?:leader|admin)\/?/,'').replace(/^#/,'')||'home';
const allowedSections=['home','orders','tasks','order','profile','security','preferences'];
export default function LeaderWorkspace(){
 const auth=useAuth(),storage=useWorkspaceStorage(),account=auth.user!,user={...account,role:'业务组长'};
 const [route,setRoute]=useState(readRoute),section=route.split('/')[0],detailId=decodeURIComponent(route.split('/')[1]||'');
 const [data,setData]=useState<LeaderData|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[configuration,setConfiguration]=useState(false);
 const [collapsed,setCollapsed]=useState(storage.getItem('leader-collapsed')==='1'),[dark,setDark]=useState(document.documentElement.getAttribute('theme-mode')==='dark');
 const [command,setCommand]=useState<LeaderCommand|null>(null),[inspectId,setInspectId]=useState(''),[notices,setNotices]=useState(false),[resultAsset,setResultAsset]=useState<Asset|null>(null),[expanded,setExpanded]=useState<string[]>([]),[focusedOrder,setFocusedOrder]=useState(''),[success,setSuccess]=useState<{orderId:string;message:string}|null>(null);
 const [readIds,setReadIds]=useState<string[]>(()=>{try{return JSON.parse(storage.getItem('leader-read-events')||'[]')}catch{return []}});
 const [preferences,setPreferences]=useState({taskAssigned:true,reviewResult:true,doctorComments:true,systemMessages:true});
 const [filters,setFilters]=useState<Record<string,LeaderFilters>>(()=>{try{const saved=JSON.parse(storage.getItem('leader-filters-v1')||'{}');return {orders:{...defaultFilters(),...saved.orders,...(saved.orders?.cohort?cohortFilterFields(saved.orders.cohort):{})},tasks:{...defaultFilters(),...saved.tasks,...(saved.tasks?.cohort?cohortFilterFields(saved.tasks.cohort):{})}}}catch{return {orders:defaultFilters(),tasks:defaultFilters()}}});
 const main=useRef<HTMLElement>(null),positions=useRef<Record<string,number>>({}),backRoute=useRef(storage.getItem('leader-detail-origin')||'orders'),requestVersion=useRef(0),mounted=useRef(true),taskTrigger=useRef<HTMLElement|null>(null),drawerTransfer=useRef(false);
 const closeTask=()=>setInspectId('');
 useEffect(()=>{if(!inspectId)return;const panel=()=>document.querySelector<HTMLElement>('.leader-task-drawer');const tabbable=()=>Array.from(panel()?.querySelectorAll<HTMLElement>('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')||[]).filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');const frame=requestAnimationFrame(()=>tabbable()[0]?.focus());const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setInspectId('');}else if(event.key==='Tab'){const items=tabbable(),first=items[0],last=items.at(-1);if(!first){event.preventDefault();panel()?.focus();return;}if(event.shiftKey&&(document.activeElement===first||!panel()?.contains(document.activeElement))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||!panel()?.contains(document.activeElement))){event.preventDefault();first.focus();}}};document.addEventListener('keydown',key,true);return()=>{cancelAnimationFrame(frame);document.removeEventListener('keydown',key,true);if(!drawerTransfer.current)requestAnimationFrame(()=>{if(taskTrigger.current?.isConnected)taskTrigger.current.focus()});};},[inspectId]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;requestVersion.current++}},[]);
 const refresh=useCallback(async()=>{
  const version=++requestVersion.current;
  try{const next=await leaderRequest<LeaderData>();if(mounted.current&&version===requestVersion.current){setData(next);setError('');setConfiguration(false);}return next;}
  catch(e){if(mounted.current&&version===requestVersion.current){setError((e as Error).message);if(e instanceof LeaderFailure&&[401,403].includes(e.status)){setData(null);setConfiguration(true);setCommand(null);setInspectId('');}}throw e;}
  finally{if(mounted.current&&version===requestVersion.current)setLoading(false);}
 },[]);
 useEffect(()=>{void refresh().catch(()=>{});const id=setInterval(()=>{if(document.visibilityState==='visible')void refresh().catch(()=>{})},8000),focus=()=>void refresh().catch(()=>{}),unsubscribe=subscribeBusinessChanges(focus);window.addEventListener('focus',focus);return()=>{unsubscribe();clearInterval(id);window.removeEventListener('focus',focus)}},[refresh]);
 useEffect(()=>{const hash=()=>setRoute(readRoute());window.addEventListener('hashchange',hash);return()=>window.removeEventListener('hashchange',hash)},[]);
 useEffect(()=>{storage.setItem('leader-filters-v1',JSON.stringify(filters))},[filters,storage]);
 const startScheduleAtTop=useRef(route==='tasks');
 useLayoutEffect(()=>{
  const frame=requestAnimationFrame(()=>{
   if(route==='tasks'&&!loading&&startScheduleAtTop.current){
    // Reset the newly mounted schedule, leaving detail-page returns untouched.
    startScheduleAtTop.current=false;
    window.dispatchEvent(new Event('clinivol-admin-reset-pages'));
   }
   main.current?.scrollTo({top:positions.current[route]||0,left:0});
  });
  return()=>cancelAnimationFrame(frame);
 },[route,loading]);
 const resetSchedulePosition=()=>{
  positions.current.tasks=0;
  if(section==='tasks'){
   main.current?.scrollTo(0,0);
   window.dispatchEvent(new Event('clinivol-admin-reset-pages'));
  }else startScheduleAtTop.current=true;
 };
 const go=(next:string)=>{setResultAsset(null);positions.current[route]=main.current?.scrollTop||0;setInspectId('');location.hash='leader/'+next;};
 useEffect(()=>{if(!allowedSections.includes(section))location.hash='leader/home'},[section]);
 const openOrder=(o:LeaderOrder)=>{backRoute.current=['orders','tasks'].includes(section)?section:'home';storage.setItem('leader-detail-origin',backRoute.current);go('order/'+encodeURIComponent(o.id));};
 const theme=(value:'light'|'dark'|'system')=>{const resolved=value==='system'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):value;localStorage.setItem('clinivol-theme-preference',value);document.documentElement.setAttribute('theme-mode',resolved);document.documentElement.dataset.theme=resolved;setDark(resolved==='dark');};
 const f=filters[section==='tasks'?'tasks':'orders'];
 const updateFilter=(patch:Partial<LeaderFilters>)=>{setFilters(previous=>({...previous,[section]:{...previous[section],...patch}}));setExpanded([]);setFocusedOrder('');window.dispatchEvent(new Event('clinivol-admin-reset-pages'));};
 const openCohort=(cohort:Cohort,scope='orders')=>{
  if(scope==='tasks')resetSchedulePosition();
  const oldest=data?.orders.reduce((day,o)=>o.created.slice(0,10)<day?o.created.slice(0,10):day,localDay(new Date()))||periodRange('3m')[0];
  setFilters(previous=>({...previous,[scope]:{...defaultFilters(),period:'custom',range:[oldest,localDay(new Date())],cohort,...cohortFilterFields(cohort)}}));setExpanded([]);setFocusedOrder('');
  if(scope!=='tasks')window.dispatchEvent(new Event('clinivol-admin-reset-pages'));
  go(scope);
 };
 const counts=useMemo(()=>data?dashboardCounts(data.orders,data.tasks,data.asOf):null,[data]);
 const rows=useMemo(()=>data?ordersInFilter(data.orders,data.tasks,f,data.asOf,section==='tasks'):[],[data,f,section]);
 const ownTasks=(o:LeaderOrder)=>data?.tasks.filter(t=>t.orderId===o.id).sort((a,b)=>a.stage-b.stage)||[];
 const orderIdentity:Column<LeaderOrder>[]=[{key:'number',label:'订单编号',width:148,render:o=>o.businessNo},{key:'name',label:'项目名称',width:166,render:o=>o.id.startsWith('DEMO-R3-BUSINESS-')?'[演示] '+o.name:o.name},{key:'hospital',label:'医院',width:200,render:o=>o.hospital}];
 const departmentColumn:Column<LeaderOrder>={key:'department',label:'科室',width:140,render:o=>o.department};
 const patientColumn:Column<LeaderOrder>={key:'patient',label:'患者',width:90,render:o=>o.patientName};
 const stageColumn:Column<LeaderOrder>={key:'stages',label:'设计阶段',width:148,render:o=><Stages order={o} icons/>};
 const statusColumn:Column<LeaderOrder>={key:'status',label:'订单状态',width:110,render:o=><OrderStatus status={o.status}/>};
 const salesColumn:Column<LeaderOrder>={key:'sales',label:'负责销售',width:110,render:o=>o.salesName||'-'};
 const dueColumn:Column<LeaderOrder>={key:'due',label:'订单预计交付时间',width:160,render:o=>deliveryDisplay(o)};
 const actionColumn:Column<LeaderOrder>={key:'actions',label:'操作',width:96,render:o=><Button variant="text" theme="primary" onClick={()=>openOrder(o)}>查看详情</Button>};
 const doctorColumn:Column<LeaderOrder>={key:'doctor',label:'医生',width:90,render:o=>o.doctor};
 const requestedColumn:Column<LeaderOrder>={key:'requestedDueDate',label:'期望完成时间',width:160,render:o=>requestedDisplay(o,date)};
 const createdColumn:Column<LeaderOrder>={key:'created',label:'创建时间',width:154,render:o=>formatDateTime(o.created)};
 const orderColumns=[...orderIdentity,departmentColumn,doctorColumn,patientColumn,stageColumn,statusColumn,salesColumn,createdColumn,requestedColumn,dueColumn,actionColumn];
 const assignmentCount=(o:LeaderOrder)=>{const tasks=ownTasks(o);return `${tasks.filter(t=>!!t.assignee&&t.assigneeValid!==false).length} / ${tasks.length} 已分配`;};
 const assignmentColumn:Column<LeaderOrder>={key:'assignment',label:'分配进度',width:120,render:assignmentCount};
 const taskStatusColumn:Column<LeaderOrder>={key:'status',label:'当前状态',width:100,render:o=><ProjectStatus status={taskState(ownTasks(o))}/>};
 const scheduleColumns=[...orderIdentity,departmentColumn,doctorColumn,patientColumn,stageColumn,assignmentColumn,taskStatusColumn,createdColumn,requestedColumn,dueColumn,actionColumn];
 const assignPending=(order:LeaderOrder,focusTaskId?:string)=>setCommand({kind:'assign-order',order,tasks:ownTasks(order),focusTaskId});
 const scheduleTable=(orders:LeaderOrder[],paginate=true)=>(
  <AdminTable rows={orders} columns={scheduleColumns} paginate={paginate} fixedLeadingColumns={1}
   showExpandIcon focusRowKey={paginate?focusedOrder:undefined} expandedRowKeys={expanded} onExpandChange={setExpanded}
   expandedRow={order=>{
    const tasks=ownTasks(order);
    return <TaskRows tasks={tasks} disabled={!!error}
     onAssign={task=>setCommand({kind:'assign',task,order})}
     onAssignOrder={()=>assignPending(order,tasks.find(isUnassigned)?.id)}/>;
   }}/>
 );
 const openMenu=(value:string)=>{
  if(value==='tasks'){
   if(filters.tasks.cohort||focusedOrder)setFilters(previous=>({...previous,tasks:defaultFilters()}));
   setExpanded([]);
   setFocusedOrder('');
   resetSchedulePosition();
  }
  go(value);
 };
 const openSchedule=(o:LeaderOrder)=>{
  const oldest=data?.orders.reduce((day,row)=>row.created.slice(0,10)<day?row.created.slice(0,10):day,o.created.slice(0,10))||o.created.slice(0,10);
  setFilters(previous=>({...previous,tasks:{...defaultFilters(),period:'custom',range:[oldest,localDay(new Date())],number:o.businessNo||''}}));
  setExpanded([o.id]);setFocusedOrder(o.id);window.dispatchEvent(new Event('clinivol-admin-reset-pages'));go('tasks');
 };
 const settings=['profile','security','preferences'].includes(section),inspected=data?.tasks.find(t=>t.id===inspectId),inspectedOrder=data?.orders.find(o=>o.id===inspected?.orderId),pending=newestPending(data?.orders||[]),unassigned=assignmentPriority(data?.orders||[],data?.tasks||[]);
 const notifications=useMemo(()=>data?leaderNotifications(data.orders,data.tasks,data.events,data.asOf,account.id):[],[data,account.id]);
 const unread=notifications.filter(n=>!n.own&&!readIds.includes(n.id)).length;
 const markRead=(ids:string[])=>setReadIds(previous=>{const next=[...new Set([...previous,...ids])];storage.setItem('leader-read-events',JSON.stringify(next));return next;});
 const tableFilters=<div className="project-filters admin-filters admin-order-filters leader-filters"><label><span>订单编号</span><Input aria-label="订单编号" value={f.number} placeholder="搜索订单编号" onChange={v=>updateFilter({number:v})}/></label><div className="project-filter-date"><span>订单创建时间</span><RangeControl ariaLabel="订单创建时间范围" period={f.period} range={f.range} maxDate={localDay(new Date())} onChange={(period,range)=>updateFilter({period,range})}/></div><label><span>医院</span><Select aria-label="医院" value={f.hospital||'all'} filterable options={[{label:'全部',value:'all'},...Array.from(new Map(data?.orders.map(o=>[o.hospitalId,{label:o.hospital,value:o.hospitalId}])).values())]} onChange={v=>updateFilter({hospital:v==='all'?'':String(v),department:''})}/></label><label><span>科室</span><Select aria-label="科室" value={f.department||'all'} options={[{label:'全部',value:'all'},...[...new Set(data?.orders.filter(o=>!f.hospital||o.hospitalId===f.hospital).map(o=>o.department))].map(value=>({label:value,value}))]} onChange={v=>updateFilter({department:v==='all'?'':String(v)})}/></label><label><span>设计阶段</span><Select aria-label="设计阶段" value={f.stage||'all'} options={[{label:'全部',value:'all'},...stageNames.map((label,i)=>({label,value:String(i)}))]} onChange={v=>updateFilter({stage:v==='all'?'':String(v)})}/></label><label><span>{section==='tasks'?'任务状态':'订单状态'}</span><Select aria-label={section==='tasks'?'任务状态':'订单状态'} value={f.status||'all'} options={[{label:'全部',value:'all'},...(section==='tasks'?['未开始','进行中','待审核','审核退回','已完成']:['待审核','审核退回','处理中','已完成','已取消']).map(value=>({label:value,value}))]} onChange={v=>updateFilter({status:v==='all'?'':String(v),cohort:''})}/></label>{section==='tasks'&&<label><span>分配情况</span><Select aria-label="分配情况" value={f.assignment||'all'} options={[{label:'全部',value:'all'},{label:'未分配',value:'unassigned'},{label:'已分配',value:'assigned'}]} onChange={v=>updateFilter({assignment:v==='all'?'':String(v),cohort:''})}/></label>}<Button variant="outline" onClick={()=>updateFilter(defaultFilters())}>重置筛选</Button></div>;
 let content:ReactNode;
 if(settings)content=<SettingsPage section={section as 'profile'|'security'|'preferences'} onSectionChange={go} onBack={()=>go('home')} returnLabel="返回工作台" user={user} onUserChange={v=>auth.updateProfile({name:v.name,email:v.email,avatar:v.avatar})} themePreference={dark?'dark':'light'} onThemePreferenceChange={theme} notificationPreferences={preferences} onNotificationPreferencesChange={setPreferences} onLogout={()=>window.dispatchEvent(new Event('clinivol-request-logout'))}/>;
 else if(resultAsset)content=<AssetResultViewer asset={resultAsset} backLabel="返回专业任务详情" onBack={()=>{setInspectId(resultAsset.taskId);setResultAsset(null)}}/>;
 else if(loading)content=<Card bordered={false}><div className="leader-service-state" role="status">正在载入业务记录…</div></Card>;
 else if(!data)content=<Card bordered={false}><div className="leader-service-state"><Empty title={configuration?'等待权限配置':'业务记录暂不可用'} description={error}/><Button theme="primary" onClick={()=>{setLoading(true);void refresh().catch(()=>{});}}>刷新状态</Button>{configuration&&<Button variant="text" onClick={()=>auth.addAccount()}>切换账号</Button>}</div></Card>;
 else if(section==='home'&&counts){
  const stats=[{key:'pending',label:'待审核订单',count:counts.pending,note:'笔订单等待受理',Icon:TimeFilledIcon,tone:'pending'},{key:'unassigned',label:'待分配任务',count:counts.unassigned,note:'项专业任务待分配',Icon:TaskFilledIcon,tone:'review'},{key:'processing',label:'进行中订单',count:counts.processing,note:'笔已受理订单',Icon:WorkFilledIcon,tone:'progress'},{key:'returned',label:'审核退回任务',count:counts.returned,note:'项任务需要修改',Icon:AssignmentErrorFilledIcon,tone:'returned'},{key:'risk',label:'交付风险',count:counts.risk,note:'笔订单超过确认交期',Icon:TaskCheckedFilledIcon,tone:'returned'}] as const;
  const homePendingColumns=orderColumns;
  content=<><section className="dashboard-welcome"><div className="dashboard-welcome-copy"><h1>{new Date().getHours()<12?'上午好':new Date().getHours()<18?'下午好':'晚上好'}，{account.name}</h1><p>有 {counts.pending} 笔订单等待审核，{counts.unassigned} 项专业任务等待分配。</p></div><time className="dashboard-date-text">{formatDate(data.asOf)}</time></section><section className="stat-grid" aria-label="业务组长统计">{stats.map(s=><Card bordered={false} className={`stat-card stat-${s.tone}`} key={s.key}><button className="project-stat-action" aria-label={`${s.label} ${s.count}`} onClick={()=>openCohort(s.key,['unassigned','returned'].includes(s.key)?'tasks':'orders')}><div className="stat-card-head"><span>{s.label}</span><i><s.Icon size={20}/></i></div><strong>{s.count}</strong><small>{s.note}</small></button></Card>)}</section><section className="dashboard-grid leader-home-grid">{[{title:'待审核订单',records:pending,cohort:'pending'},{title:'待分配任务',records:unassigned,cohort:'unassigned'}].map(s=><Card bordered={false} className="dashboard-card table-card" key={s.title}><div className="section-heading"><h2>{s.title}</h2><Button className="view-all-button" theme="primary" variant="text" onClick={()=>openCohort(s.cohort as Cohort,s.cohort==='unassigned'?'tasks':'orders')}><span>查看全部</span><ChevronRightIcon size={15}/></Button></div>{s.cohort==='unassigned'
   ?scheduleTable(s.records.slice(0,HOME_SUMMARY_LIMIT),false)
   :<AdminTable rows={s.records.slice(0,HOME_SUMMARY_LIMIT)} columns={homePendingColumns} paginate={false} fixedLeadingColumns={1}/>}</Card>)}</section></>;
 }else if(section==='order'){
  const order=data.orders.find(o=>o.id===detailId);content=order?<LeaderOrderDetail key={order.id} data={data} order={order} onBack={()=>go(backRoute.current)} backLabel={`返回${backRoute.current==='tasks'?'任务调度':backRoute.current==='home'?'工作台':'订单管理'}`} onCommand={setCommand} success={success?.orderId===order.id?success.message:undefined} onSchedule={()=>ownTasks(order).some(t=>!t.assignee)?setCommand({kind:'assign-order',order,tasks:ownTasks(order)}):openSchedule(order)} disabled={!!error}/>:<><PageBack label="返回订单管理" onBack={()=>go('orders')}/><Card bordered={false}><div className="leader-service-state"><Empty title="订单不存在或无访问权限" description={null}/></div></Card></>;
 }else{
  content=<Card bordered={false} className="project-list-card"><div className="project-page-heading"><h1>{section==='tasks'?'任务调度':'订单管理'}</h1></div>{tableFilters}{section==='tasks'?scheduleTable(rows):<AdminTable rows={rows} columns={orderColumns} fixedLeadingColumns={1}/>}</Card>;
 }
 return <div className="app admin-app leader-app" style={{'--layout-sidebar-width':'224px','--layout-sidebar-collapsed-width':'64px'} as CSSProperties}><GlobalHeader showTaskTabs={false} screen={{kind:'home'}} openTabs={[]} tasks={[]} user={user} theme={dark?'dark':'light'} goHome={()=>go('home')} openWorkspace={()=>{}} closeTab={()=>{}} unreadCount={unread} onThemeToggle={()=>theme(dark?'light':'dark')} onNotifications={()=>setNotices(true)} onLock={()=>void auth.lock()} onOpenSettings={go} onLogout={()=>window.dispatchEvent(new Event('clinivol-request-logout'))}/><div className="content-stage"><div className={`platform-shell${collapsed?' nav-collapsed':''}`}><aside className={`business-nav${collapsed?' is-collapsed':''}`}><Menu value={section==='order'?backRoute.current:section} collapsed={collapsed} width={[224,64]}>{menus.map(([value,label,Icon])=><Menu.MenuItem key={value} value={value} icon={<span className="nav-menu-icon"><Icon size={20}/></span>} onClick={()=>openMenu(value)}>{label}</Menu.MenuItem>)}</Menu><Tooltip content={collapsed?'展开导航':'收起导航'} placement="right"><button className="nav-collapse" aria-label={collapsed?'展开导航':'收起导航'} onClick={()=>{storage.setItem('leader-collapsed',collapsed?'0':'1');setCollapsed(!collapsed)}}><ViewListIcon size={20}/></button></Tooltip></aside><main className="platform-main" ref={main}>{settings?content:<div className={`page admin-page leader-page ${section==='home'?'dashboard-page':'project-page'}${section==='order'?' project-detail-page admin-order-page':''}`}>{error&&data&&<Alert theme="error" message={`记录更新失败：${error}`} operation={<Button variant="text" onClick={()=>void refresh().catch(()=>{})}>重新加载</Button>}/>} {content}</div>}</main></div></div>
 {command&&data&&<LeaderCommandDialog key={command.kind+command.order.id+(command.kind==='assign'?command.task.id:'')} initial={command} engineers={data.engineers} tasks={data.tasks} asOf={data.asOf} onClose={()=>{setCommand(null);if(drawerTransfer.current){drawerTransfer.current=false;requestAnimationFrame(()=>{if(taskTrigger.current?.isConnected)taskTrigger.current.focus()})}}} onSubmit={async body=>{const result=await leaderRequest<{change?:string}>('leader-command',body);const completed=command;let latest:LeaderData|undefined;try{latest=await refresh()}catch{/* The write succeeded; the page error preserves the separate refresh failure. */}
   if(completed.kind==='accept'){const taskCount=latest?.tasks.filter(t=>t.orderId===completed.order.id).length??completed.order.plannedStages.length;setSuccess({orderId:completed.order.id,message:`订单已受理，已创建${taskCount}项专业任务。`});}
   else{if(completed.kind==='assign-order')setSuccess(null);void MessagePlugin.success(completed.kind==='return'?'订单已审核退回，已同步销售。':completed.kind==='delivery'?'订单预计交付时间已调整。':'任务分配已保存。');}}} onRebase={async target=>{const latest=await refresh(),order=latest.orders.find(o=>o.id===target.order.id);if(!order)throw new Error('责任归属已变更，当前无订单访问权限。');if(target.kind==='assign-order')return {...target,order,tasks:latest.tasks.filter(t=>t.orderId===order.id)};if(target.kind!=='assign')return {...target,order};const task=latest.tasks.find(t=>t.id===target.task.id);if(!task)throw new Error('当前任务不存在或无访问权限。');return {...target,order,task};}}/>}
 <Drawer visible={!!inspected&&!!inspectedOrder} header="专业任务详情" size="640px" closeOnEscKeydown closeBtn={<button className="admin-close-button" aria-label="关闭专业任务详情"><CloseIcon size={16}/></button>} footer={<div className="leader-drawer-footer"><Button variant="outline" onClick={closeTask}>关闭</Button>{inspected&&(inspected.status==='未开始'&&inspected.canAdjustAssignment!==false)&&<Button theme="primary" disabled={!!error} onClick={()=>{if(inspected&&inspectedOrder){drawerTransfer.current=true;setCommand(data!.tasks.some(t=>t.orderId===inspectedOrder.id&&!t.assignee)?{kind:'assign-order',order:inspectedOrder,tasks:data!.tasks.filter(t=>t.orderId===inspectedOrder.id)}:{kind:'assign',task:inspected,order:inspectedOrder});setInspectId('')}}}>{data?.tasks.some(t=>t.orderId===inspectedOrder?.id&&!t.assignee)?'分配任务':'调整分配'}</Button>}</div>} onClose={closeTask} className="leader-task-drawer">{inspected&&inspectedOrder&&<div className="admin-drawer-content"><section><h2>基本资料</h2><Fields items={[["订单编号",inspectedOrder.businessNo],["项目名称",inspectedOrder.name],["医院",inspectedOrder.hospital],["设计阶段",<StageLabel stage={stageNames[inspected.stage]}/>],["当前任务状态",<ProjectStatus status={inspected.status}/>],["任务负责人",inspected.owner||'待分配'],["任务预计交付时间",date(inspected.plannedDate)],...orderTimeFields(inspectedOrder,formatDateTime,date),["上游执行条件",!inspected.upstreamId?'无上游依赖':inspected.upstreamReady?'上游正式成果已通过并锁定':`等待${stageNames[inspected.upstreamStage??0]}正式成果审核通过并锁定`]]}/></section><section><h2>审核情况</h2>{inspected.review.length?<ol className="timeline">{[...inspected.review].reverse().map((r,i)=><li key={r.submissionId+':'+i} className="timeline-item"><i/><div><strong>{r.status}</strong><p><span className="timeline-meta">{stamp(r.time)} · {r.actor||'身份未记录'}</span>{r.note&&r.note!==r.status&&<span className="timeline-note">{r.note}</span>}</p></div></li>)}</ol>:<Empty title="暂无审核记录" description={null}/>}</section><section><h2>专业成果</h2>{inspected.formalResult?<><Fields items={[["成果版本",inspected.formalResult.version],["审核状态",inspected.formalResult.reviewStatus],["审核时间",stamp(inspected.formalResult.reviewedAt)]]}/>{data?.permissions.includes('assets:read')?<Button variant="text" theme="primary" onClick={()=>{const r=inspected.formalResult!;setResultAsset({id:r.id,fileId:r.fileId,version:r.version,orderId:inspected.orderId,projectId:inspected.projectId,taskId:inspected.id,stage:inspected.stage,name:stageNames[inspected.stage],reviewStatus:r.reviewStatus,type:'model',source:'isolated-shared',sourceFileAvailable:false,revision:1});setInspectId('')}}>查看成果</Button>:<p className="admin-muted">请联系管理员配置专业成果查看权限。</p>}</>:<p className="admin-muted">暂无正式成果</p>}</section><section><h2>风险提示</h2>{riskReasons(inspectedOrder,[inspected],data?.asOf||'').length?<ul>{riskReasons(inspectedOrder,[inspected],data?.asOf||'').map(s=><li key={s}>{s}</li>)}</ul>:<p className="admin-muted">暂无风险提示</p>}</section><section><h2>操作记录</h2><History events={data?.events.filter(e=>e.taskId===inspected.id)||[]} tasks={[inspected]}/></section></div>}</Drawer>
 <NotificationCenter visible={notices} items={notifications.map(n=>({id:n.id,title:n.title,description:n.reason,reference:[data?.orders.find(o=>o.id===n.orderId)?.businessNo,n.taskId!==undefined?stageNames[data?.tasks.find(t=>t.id===n.taskId)?.stage??-1]:undefined].filter(Boolean).join(' · '),actor:n.actor,at:n.at,category:notificationCategory(n.title,n.type),tone:notificationTone(n.title),read:n.own||readIds.includes(n.id),actionable:!!data?.orders.some(o=>o.id===n.orderId)}))} onClose={()=>setNotices(false)} onRead={markRead} onOpen={id=>{const n=notifications.find(n=>n.id===id),o=data?.orders.find(o=>o.id===n?.orderId);if(n&&o){setNotices(false);if(n.type==='pending-assignment'&&n.taskId)assignPending(o,n.taskId);else if(n.taskId)openSchedule(o);else openOrder(o)}}}/>

 </div>;
}
