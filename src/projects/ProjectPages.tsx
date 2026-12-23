import {localHandoff} from '../qaTools'
import {isDemoReconstruction} from '../reconstruction/demoTasks.mjs'
import {printStageProgress,printTaskAction,type PrintEntry} from '../business/printProgress'
import {taskRemaining} from './taskRemaining.mjs';
import {useViewportPagination} from '../tables/useViewportPagination';
import {ClinicalReadOnly} from '../sales/ClinicalEditor';
import {projectDesignDemand} from './demoDesignRequirements';
import {PageBack} from '../PageBack';
import { useEffect, useMemo, useState } from 'react'
import { Button, Card, Input, Pagination, Select, Space, Table, Tag, Tooltip } from 'tdesign-react'
import type { PrimaryTableCol } from 'tdesign-react/es/table'
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, NotificationIcon, TaskCheckedIcon, AssignmentErrorIcon, TaskFilledIcon, WorkFilledIcon, TimeFilledIcon, AssignmentErrorFilledIcon, TaskCheckedFilledIcon } from '../design-system/tdesign'
import type { Task, TaskStatus, TaskType, FlowEvent, Notice } from '../App'
import { projectNumber, isActionableTask, canEnter, cleanOwner, defaultFilters, filterProjects, filterTasks, formatDate, formatTime, formatRecent, recentProjects, formatShortDateTime, formatNoticeTime, noticeTimestamp, inRange, latestTaskActivity, isoDisplayTime, aDashboardCounts, projectStatus, compactText, owns, projectEvents, projectEventPresentation, projectProgress, projectsFor, projectNoticeFields, sortedNotices, stages, statuses, taskAction } from './projectModel'
import type { DateRange, Filters, Period, Project, ProjectTarget } from './projectModel'
import { RangeControl } from './RangeControl'
export { RangeControl } from './RangeControl'
import { DesignStageIcon } from '../design-system/DesignStageIcon'
import {ViewSwitch} from '../design-system/ViewSwitch'
import './projectPages.css'
import './designerTables.css'
const themes:Record<TaskStatus,'default'|'primary'|'warning'|'danger'|'success'>={未开始:'default',进行中:'primary',待审核:'warning',审核退回:'danger',已完成:'success'}
export function ProjectStatus({status}:{status:TaskStatus}){return <Tag className={status==='进行中'?'status-in-progress':undefined} theme={themes[status]} variant="light">{status}</Tag>}
const stageClasses:Record<TaskType,string>={'三维重建':'cyan','CAD 设计':'purple','有限元分析':'yellow','3D 打印':'pink'}
export function StageLabel({stage}:{stage:TaskType}){return <Tag className={`project-stage-label stage-${stageClasses[stage]}`} variant="light" icon={<DesignStageIcon stage={stage}/>}>{compactText(stage)}</Tag>}
export function StageTypeIcon({stage}:{stage:TaskType}){return <Tooltip content={compactText(stage)}><span className={`design-stage-icon stage-${stageClasses[stage]}`} aria-label={compactText(stage)}><DesignStageIcon stage={stage}/></span></Tooltip>}
function StageTags({tasks,iconsOnly=false}:{tasks:Task[];iconsOnly?:boolean}){return <div className="project-stage-tags">{stages.filter(stage=>tasks.some(t=>t.taskType===stage)).map(stage=>iconsOnly?<StageTypeIcon key={stage} stage={stage}/>:<StageLabel key={stage} stage={stage}/>)}</div>}
export function ProjectTable({projects,onOpen,onProject,paginated=false,page=1,onPage}:{projects:Project[];onOpen:(id:string)=>void;onProject:(id:string)=>void;paginated?:boolean;page?:number;onPage?:(page:number)=>void}){
  const columns:PrimaryTableCol<Project>[]=[
    {colKey:'id',title:'项目编号',width:150,fixed:'left',ellipsis:true,cell:({row})=>projectNumber(row)},
    {colKey:'name',title:'项目名称',width:180,fixed:'left',ellipsis:true,cell:({row})=><button className="project-name-link" onClick={()=>onProject(row.id)}><span title={row.name}>{row.name}</span></button>},
    {colKey:'hospital',title:'医院',width:210,fixed:'left',ellipsis:true,cell:({row})=><span className="project-table-bounded-text" title={row.hospital}>{row.hospital}</span>},
    {colKey:'patient',title:'患者',width:150,ellipsis:true,cell:({row})=>row.patientName||'—'},
    {colKey:'stages',title:'设计阶段',width:150,cell:({row})=><StageTags tasks={row.tasks} iconsOnly/>},
    {colKey:'progress',title:'当前状态',width:155,ellipsis:true,cell:({row})=><ProjectStatus status={projectStatus(row)}/>},
    {colKey:'createdAt',title:'创建时间',width:120,cell:({row})=><Tooltip content={row.createdSource==='first-task'?'创建时间依据：同订单最早任务创建记录':'项目创建时间'}><span className="project-date-value">{formatDate(row.createdAt)}</span></Tooltip>},
    {colKey:'dueAt',title:'订单预计交付时间',width:160,cell:({row})=><span className="project-date-value">{formatDate(row.agreedDueAt??'')}</span>},
    {colKey:'actions',title:'操作',width:projects.some(p=>p.tasks.some(isDemoReconstruction))?176:108,align:'left',className:'designer-action-cell',fixed:'right',cell:({row})=>{
      const demo=row.tasks.find(isDemoReconstruction)
      const details=<Button variant="text" theme="primary" onClick={()=>onProject(row.id)}>查看详情</Button>
      return demo?<Space size={16}>{details}<Button variant="text" theme="primary" onClick={()=>onOpen(demo.id)}>进入重建</Button></Space>:details
    }},
  ]
  const paging=useViewportPagination(projects.length,projects.map(p=>p.id).join('|'),{enabled:paginated,page,onChange:onPage})
  const data=paginated?projects.slice(paging.start,paging.end):projects.slice(0,7)
  return <div className="viewport-table" ref={paging.ref}><Table className="app-table project-data-table designer-list-table" rowKey="id" data={data} columns={columns} tableLayout="fixed" resizable={false} hover bordered={false} empty="没有符合条件的手术项目"/>{paging.showPagination&&<div className="project-pagination" data-viewport-pagination><Pagination current={paging.page} pageSize={paging.pageSize} total={projects.length} showPageSize={false} showJumper={false} onCurrentChange={paging.setPage}/></div>}</div>
}
function TaskOperations({task,tasks,onOpen,card=false}:{task:Task;tasks:Task[];onOpen:(id:string,options?:{openComments?:boolean;executionEntry?:PrintEntry})=>void;card?:boolean}) {
  if(isDemoReconstruction(task))return <Button theme="primary" variant={card?'base':'text'} onClick={()=>onOpen(task.id)}>进入重建</Button>
  if(task.sharedBusiness&&!task.assigneeId)return <span>待分配</span>
  if(!card&&task.status==='未开始'&&!task.sharedBusiness)return <span className="task-operation-empty">-</span>
  const allowed=canEnter(task,tasks)&&(task.status!=='未开始'||!!task.sharedBusiness)
  const reason=!owns(task)?`由${cleanOwner(task)}负责`:task.status==='未开始'&&!allowed?(task.upstreamTaskId&&!task.upstreamApproved?'请等待'+(['三维重建','CAD 设计','有限元分析','3D 打印'][task.upstreamStage??-1]||'上游')+'成果审核通过后再开始'+task.taskType+'。':'该任务当前不可开始'):!['三维重建','CAD 设计'].includes(task.taskType)&&!task.sharedBusiness?'此设计阶段尚无可进入的工作区':''
  return <Tooltip content={reason}><span><Button theme={!card||['进行中','审核退回'].includes(task.status)?'primary':'default'} variant={card?(['进行中','审核退回'].includes(task.status)?'base':'outline'):'text'} disabled={!allowed} onClick={()=>onOpen(task.id,{openComments:task.status==='审核退回',executionEntry:printTaskAction(task)?.entry})}>{taskAction(task)}</Button></span></Tooltip>
}
export function ProjectList({projects,tasks,events=[],filters,onFilters,onProject,onOpen}:{projects:Project[];tasks:Task[];events?:FlowEvent[];filters:Filters;onFilters:(filters:Filters)=>void;onProject:(id:string)=>void;onOpen:(id:string,options?:{openComments?:boolean;executionEntry?:PrintEntry})=>void}) {
  const [remainingNow,setRemainingNow]=useState(Date.now);
  useEffect(()=>{const refresh=()=>setRemainingNow(Date.now());const timer=window.setInterval(refresh,60000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}},[]);
  const matchedProjects=filterProjects(projects,filters),matchedTasks=filterTasks(projects,filters,events)
  const taskPaging=useViewportPagination(matchedTasks.length,matchedTasks.map(r=>r.task.id).join('|')+'|'+filters.view,{enabled:filters.view==='tasks',page:filters.page,onChange:page=>onFilters({...filters,page})})
  const change=(patch:Partial<Filters>)=>onFilters({...filters,...patch,source:patch.view==='projects'?undefined:filters.source,page:1})
  const taskColumns:PrimaryTableCol<{project:Project;task:Task}>[]=[
    {colKey:'projectId',title:'项目编号',width:150,fixed:'left',ellipsis:true,cell:({row})=>projectNumber(row.project)},
    {colKey:'name',title:'项目名称',width:180,fixed:'left',ellipsis:true,cell:({row})=><button className="project-name-link" onClick={()=>onProject(row.project.id)}><span title={row.project.name}>{row.project.name}</span></button>},
    {colKey:'hospital',title:'医院',width:210,fixed:'left',ellipsis:true,cell:({row})=><span className="project-table-bounded-text" title={row.project.hospital}>{row.project.hospital}</span>},
    {colKey:'patient',title:'患者',width:150,ellipsis:true,cell:({row})=>row.project.patientName||'—'},
    {colKey:'stage',title:'设计阶段',width:150,cell:({row})=><StageTypeIcon stage={row.task.taskType}/>},
    {colKey:'status',title:'当前状态',width:155,cell:({row})=><ProjectStatus status={row.task.status}/>},
    {colKey:'createdAt',title:'创建时间',width:120,cell:({row})=><span className="project-date-value">{formatDate(row.project.createdAt)}</span>},
    {colKey:'dueAt',title:'任务预计交付时间',width:160,cell:({row})=><span className="project-date-value">{formatDate(isoDisplayTime(row.task.deadline))}</span>},
    {colKey:'remaining',title:'剩余时间',width:160,cell:({row})=>{const value=taskRemaining(row.task,remainingNow,tasks);return <span className={'task-remaining task-remaining-'+value.tone}>{value.text}</span>}},
    {colKey:'operation',title:'操作',width:190,align:'left',className:'designer-action-cell',fixed:'right',cell:({row})=><TaskOperations task={row.task} tasks={tasks} onOpen={onOpen}/>},
  ]
  return <div className="page project-page designer-list-page"><Card bordered={false} className="project-list-card"><div className="project-page-heading"><h1>我的项目</h1><ViewSwitch<Filters['view']> label="列表视角" value={filters.view} onChange={view=>change({view})} options={[{value:'projects',label:'项目视角'},{value:'tasks',label:'任务视角'}]}/></div><div className="project-filters"><label><span>项目编号</span><Input value={filters.search} clearable placeholder="搜索项目编号" onChange={v=>change({search:String(v)})}/></label><div className="project-filter-date"><span>{filters.source?'任务操作时间':'项目创建时间'}</span><RangeControl period={filters.period} range={filters.range} onChange={(period,range)=>change({period,range})}/></div><label><span>设计阶段</span><Select value={filters.stage} options={['全部',...stages].map(value=>({label:compactText(value),value}))} onChange={v=>change({stage:v as Filters['stage']})}/></label><label><span>任务状态</span><Select value={filters.status} options={['全部',...(filters.status==='待处理'?['待处理']:[]),...statuses].map(value=>({label:value==='待处理'?'待处理（进行中＋审核退回）':value,value}))} onChange={v=>change({status:v as Filters['status']})}/></label><Button variant="outline" onClick={()=>onFilters({...defaultFilters(),view:filters.view})}>重置筛选</Button></div>{filters.view==='projects'?<ProjectTable onOpen={onOpen} projects={matchedProjects} onProject={onProject} paginated page={filters.page} onPage={page=>onFilters({...filters,page})}/>:<div className="viewport-table" ref={taskPaging.ref}><Table className="app-table project-data-table designer-list-table" rowKey="task.id" data={matchedTasks.slice(taskPaging.start,taskPaging.end)} columns={taskColumns} tableLayout="fixed" hover bordered={false} empty="没有符合条件的专业任务"/>{taskPaging.showPagination&&<div className="project-pagination" data-viewport-pagination><Pagination current={taskPaging.page} pageSize={taskPaging.pageSize} total={matchedTasks.length} showPageSize={false} showJumper={false} onCurrentChange={taskPaging.setPage}/></div>}</div>}</Card></div>
}
export function ProjectDashboard({onOpen,projects,tasks,events,notices,userName,homeFilter,onHomeFilter,onAll,onAllRecent,onAllNotices,onStat,onProject,onNotice,onDismiss}:{onOpen:(id:string)=>void;projects:Project[];tasks:Task[];events:FlowEvent[];notices:Notice[];userName:string;homeFilter:{period:Period;range:DateRange};onHomeFilter:(filter:{period:Period;range:DateRange})=>void;onAll:()=>void;onAllRecent:()=>void;onAllNotices:()=>void;onStat:(status:Filters['status'])=>void;onProject:(id:string)=>void;onNotice:(notice:Notice)=>void;onDismiss:(id:number)=>void}){
  const [noticeFilter,setNoticeFilter]=useState('全部')
  const [noticeNow,setNoticeNow]=useState(()=>new Date())
  useEffect(()=>{const refresh=()=>setNoticeNow(new Date());const timer=window.setInterval(refresh,15000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}},[])
  const counts=aDashboardCounts(tasks,events)
  const allMy=tasks.filter(owns),actionable=allMy.filter(isActionableTask).length
  const today=new Date(),todayText=`${today.getFullYear()} 年 ${today.getMonth()+1} 月 ${today.getDate()} 日 · ${new Intl.DateTimeFormat('zh-CN',{weekday:'long'}).format(today)}`
  const currentHour=today.getHours();const greeting=currentHour<12?'上午好':currentHour<18?'下午好':'晚上好'
  const recent=recentProjects(projects,events)
  const visibleNotices=sortedNotices(notices.filter(n=>!n.dismissed),events).filter(n=>noticeFilter==='全部'||n.unread===(noticeFilter==='未读')).slice(0,3)
  const stats=[{name:'待处理',title:'待处理任务',note:'含退回修改',icon:TaskFilledIcon,tone:'pending'},{name:'进行中',title:'进行中任务',note:'当前工作项',icon:WorkFilledIcon,tone:'progress'},{name:'待审核',title:'待审核任务',note:'已提交审核',icon:TimeFilledIcon,tone:'review'},{name:'审核退回',title:'审核退回任务',note:'需要修改',icon:AssignmentErrorFilledIcon,tone:'returned'},{name:'已完成',title:'已完成任务',note:'本月累计',icon:TaskCheckedFilledIcon,tone:'complete'}] as const
  const sample=localHandoff?tasks.find(t=>t.id==='001'&&isDemoReconstruction(t)&&canEnter(t,tasks))
    ||tasks.find(t=>isDemoReconstruction(t)&&canEnter(t,tasks)):undefined
  return <div className="page dashboard-page project-dashboard"><section className="dashboard-welcome"><div className="dashboard-welcome-copy"><h1>{greeting}，{userName}</h1><p>今天有 {actionable} 项任务需要处理，{allMy.filter(t=>t.status==='待审核').length} 项成果等待医生审核。</p></div><time className="dashboard-date-text">{todayText}</time></section>
  {sample&&<Card bordered={false} className="cv-sample-project">
    <Space align="center" breakLine><strong>三维重建演示</strong><span>合成 CT · 已含蒙版和模型 · 仅供本机练习</span><Button theme="primary" onClick={()=>onOpen(sample.id)}>进入三维重建</Button></Space>
  </Card>}
  <section className="stat-grid" aria-label="本月专业任务统计">{stats.map(({name,title,note,icon:Icon,tone})=><Card key={name} bordered={false} className={`stat-card stat-${tone}`}><Tooltip content={'本月有操作记录且我有权查看的专业任务'}><button className="project-stat-action" onClick={()=>onStat(name)} aria-label={`查看本月${name}任务`}><div className="stat-card-head"><span>{title}</span><i><Icon size={20}/></i></div><strong>{counts[name]}</strong><small>{note}</small></button></Tooltip></Card>)}</section><section className="dashboard-grid"><Card bordered={false} className="dashboard-card task-card table-card project-home-card"><div className="section-heading"><h2>我的项目</h2><div className="project-home-controls"><RangeControl period={homeFilter.period} range={homeFilter.range} onChange={(period,range)=>onHomeFilter({period,range})}/><Button variant="text" theme="primary" onClick={onAll}>查看全部<ChevronRightIcon size={15}/></Button></div></div><ProjectTable onOpen={onOpen} projects={projects.filter(p=>inRange(p.createdAt,homeFilter.range))} onProject={onProject}/></Card><div className="dashboard-aside"><Card className="dashboard-card recent-card" bordered={false}><div className="section-heading"><h2>最近项目</h2><Button variant="text" theme="primary" onClick={onAllRecent}>查看全部<ChevronRightIcon size={15}/></Button></div><div className="recent-table" role="table" aria-label="最近项目"><div className="recent-table-head" role="row"><span>项目编号</span><span>项目名称</span><span>医院</span><span>最近操作</span><span/></div>{recent.map(({project,at})=><button className="recent-item" role="row" key={project.id} onClick={()=>onProject(project.id)}><Tooltip content={projectNumber(project)}><span>{projectNumber(project)}</span></Tooltip><Tooltip content={project.name}><strong>{project.name}</strong></Tooltip><Tooltip content={project.hospital}><span>{project.hospital}</span></Tooltip><Tooltip content={formatTime(at)}><time>{formatRecent(at,noticeNow)}</time></Tooltip><ChevronRightIcon size={16}/></button>)}</div></Card><Card className="dashboard-card attention-card" bordered={false}><div className="section-heading"><h2>重要通知</h2><div className="dashboard-notice-actions"><div className="notice-filters" aria-label="通知筛选">{['全部','未读','已读'].map(f=><Button variant="text" size="small" key={f} theme={noticeFilter===f?'primary':'default'} className={noticeFilter===f?'notice-filter-active':''} onClick={()=>setNoticeFilter(f)}>{f}</Button>)}</div><Button variant="text" theme="primary" onClick={onAllNotices}>查看全部<ChevronRightIcon size={15}/></Button></div></div><div className="dashboard-notice-table" role="table" aria-label="重要通知"><div className="dashboard-notice-content"><div className="dashboard-notice-head" role="row"><span>审核通知</span><span>项目编号</span><span>项目名称</span><span>医院</span><span>时间</span><span>状态</span><span/></div>{visibleNotices.length?visibleNotices.map(n=>{const fields=projectNoticeFields(n,projects,events);const Icon=n.tone==='warning'?AssignmentErrorIcon:n.tone==='success'?TaskCheckedIcon:NotificationIcon;return <div className={n.unread?'dashboard-notice-row dashboard-notice-unread':'dashboard-notice-row'} role="row" key={n.id}><button className="dashboard-notice-main" onClick={()=>onNotice(n)}><span className="notice-kind"><i className={`notice-symbol notice-symbol-${n.tone}${n.unread?' notice-symbol-unread':''}`}><Icon size={16}/></i><Tooltip content={n.title}><strong>{n.title}</strong></Tooltip></span><Tooltip content={fields.number}><span className="notice-summary">{fields.number}</span></Tooltip><Tooltip content={fields.name}><span className="notice-summary">{fields.name}</span></Tooltip><Tooltip content={fields.hospital}><span className="notice-summary">{fields.hospital}</span></Tooltip><Tooltip content={formatTime(noticeTimestamp(n,events))}><time dateTime={noticeTimestamp(n,events)||undefined}>{formatNoticeTime(noticeTimestamp(n,events),noticeNow)}</time></Tooltip><em>{n.unread?'未读':'已读'}</em><ChevronRightIcon size={16}/></button>{n.tone==='warning'&&<button className="notice-dismiss" aria-label={`关闭${n.title}`} onClick={()=>onDismiss(n.id)}><CloseIcon size={13}/></button>}</div>}):<div className="notice-empty">暂无{noticeFilter}通知</div>}</div></div></Card></div></section></div>
}
function InfoField({label,children,wide=false}:{label:string;children:React.ReactNode;wide?:boolean}){return <div className={wide?'project-info-wide':undefined}><dt>{label}</dt><dd>{children||'—'}</dd></div>}
export function ProjectDetail({project,tasks,events,target,navigationKey,backLabel,onBack,onOpen}:{project:Project|undefined;tasks:Task[];events:FlowEvent[];target?:ProjectTarget;navigationKey?:number;backLabel?:string;onBack:()=>void;onOpen:(id:string,options?:{openComments?:boolean;executionEntry?:PrintEntry})=>void}){
  useEffect(()=>{
    if(!project||!target)return
    const task=project.tasks.find(item=>item.id===target.taskId)
    const event=events.find(item=>item.id===target.eventId&&item.orderNo===project.id&&(!task||item.taskId===task.id))
    const stageElement=task?document.getElementById(`project-stage-${task.id}`):null
    const eventElement=event?document.getElementById(`project-event-${event.id}`):null
    const elements=[stageElement,eventElement].filter((element):element is HTMLElement=>Boolean(element))
    elements.forEach(element=>element.classList.add('project-navigation-focus'))
    const destination=event&&/审核/.test(event.name)?eventElement:stageElement??eventElement
    destination?.scrollIntoView({block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
    const timer=window.setTimeout(()=>elements.forEach(element=>element.classList.remove('project-navigation-focus')),2600)
    return ()=>{window.clearTimeout(timer);elements.forEach(element=>element.classList.remove('project-navigation-focus'))}
  },[project?.id,target?.taskId,target?.eventId,navigationKey])
  if(!project)return <div className="page"><Card bordered={false}><h1>项目不可访问</h1><p>未找到项目，或你未参与此项目。</p><Button onClick={onBack}>返回我的项目</Button></Card></div>
  const demand=projectDesignDemand(project)
  return <div className="page project-page project-detail-page"><PageBack label={backLabel||"返回我的项目"} onBack={onBack}/>
    <Card bordered={false} className="project-info-card"><h2>项目基本信息</h2><dl className="project-info-grid">
      <InfoField label="项目编号">{projectNumber(project)}</InfoField><InfoField label="项目名称">{project.name}</InfoField><InfoField label="医院">{project.hospital}</InfoField><InfoField label="患者">{project.patientName||'—'}</InfoField>
      <InfoField label="任务负责人">{[...new Set(project.tasks.map(cleanOwner).filter(name=>name!=='—'))].join('、')}</InfoField><InfoField label="设计阶段"><StageTags tasks={project.tasks}/></InfoField>
      <InfoField label="设计需求" wide><ClinicalReadOnly owner={demand.owner} value={demand.content} fallback={demand.text}/></InfoField>
      <InfoField label="当前状态"><ProjectStatus status={projectStatus(project)}/></InfoField><InfoField label="创建时间">{formatDate(project.createdAt)}</InfoField><InfoField label="订单预计交付时间">{formatDate(project.agreedDueAt||'')}</InfoField>
    </dl></Card>
    <Card bordered={false} className="project-stages-card"><div className="section-heading"><h2>设计阶段</h2></div><div className="project-stages">{project.tasks.map((task,index)=>{
      const upstream=tasks.find(t=>t.id===task.upstreamTaskId)
      const formal=task.status==='已完成'&&task.taskType==='三维重建'&&task.approvedModel
      const description=printStageProgress(stages.indexOf(task.taskType),task.status,task.printExecution)|| (task.status==='已完成'?(formal?'审核通过，正式成果已锁定':'审核通过，任务已完成'):task.status==='待审核'?'成果已提交，等待审核':task.status==='审核退回'?'审核退回，需根据意见修改':task.status==='未开始'?(task.upstreamTaskId&&!task.upstreamApproved?'等待上游成果审核通过':'任务尚未开始'):upstream&&canEnter(task,tasks)?'上游成果已解锁':'任务正在处理中')
      return <section className="project-stage" data-design-stage={task.taskType.replaceAll(' ','')} id={`project-stage-${task.id}`} key={task.id}><div className="project-stage-title"><h3>{String(index+1).padStart(2,'0')} {compactText(task.taskType)}</h3><ProjectStatus status={task.status}/></div><p>负责人：{cleanOwner(task)}</p><p>{task.sharedBusiness&&!task.upstreamTaskId&&!!task.deadline&&['未开始','进行中'].includes(task.status)?`任务预计交付时间：${formatDate(isoDisplayTime(task.deadline))}`:description}</p><div className="project-stage-actions"><TaskOperations task={task} tasks={tasks} card onOpen={onOpen}/></div></section>

    })}</div></Card><ProjectEventList project={project} events={events}/></div>
}
export function ProjectEventList({project,events}:{project:Project;events:FlowEvent[]}){const rows=projectEvents(project,events);return <Card bordered={false} className="project-flow-card"><h2>项目流转记录</h2><div className="timeline">{rows.map(event=>{const view=projectEventPresentation(event,project);return <div className="timeline-item" id={`project-event-${event.id}`} key={event.id}><i/><div><strong>{view.name}{view.stage&&<span className="flow-source">{view.stage}</span>}</strong><p><span className="timeline-meta">{formatShortDateTime(event.at)} · {event.actor}</span><span className="timeline-note">{view.description}</span></p></div></div>})}</div></Card>}


export function ExtendedTaskDetail({task,tasks,events,onBack}:{task:Task;tasks:Task[];events:FlowEvent[];onBack:()=>void}){const project=useMemo(()=>projectsFor(tasks,events).find(p=>p.id===task.orderNo),[tasks,events]);return <div className="page project-page"><PageBack label="返回项目" onBack={onBack}/><div className="project-page-heading"><h1>{task.title}</h1><StageLabel stage={task.taskType}/><ProjectStatus status={task.status}/></div><Card bordered={false} className="project-info-card"><h2>专业任务信息</h2><dl className="project-info-grid"><div><dt>任务编号</dt><dd>{task.id}</dd></div><div><dt>关联订单</dt><dd>{task.businessNo||task.orderNo}</dd></div><div><dt>负责人</dt><dd>{cleanOwner(task)}</dd></div><div><dt>任务预计交付时间</dt><dd>{formatDate(isoDisplayTime(task.deadline))}</dd></div></dl>{task.upstreamTaskId&&<p>前序任务 {task.upstreamTaskId} · {tasks.find(t=>t.id===task.upstreamTaskId)?.status}</p>}</Card>{project&&<ProjectEventList project={project} events={events.filter(e=>{const stage=tasks.find(t=>t.id===e.taskId)?.taskType;return e.type==='created'||e.type==='assigned'||!!stage&&stages.indexOf(stage)<=stages.indexOf(task.taskType)})}/>}</div>}
