import {orderTimeChangeSummary} from '../business/orderTimes.mjs';
import {deliveryEventTitle} from '../deliveryTerminology.mjs';
import {Button,Tag,Empty,Tooltip} from 'tdesign-react';
import type {ReactNode} from 'react';
import {StageLabel,StageTypeIcon,ProjectStatus} from '../projects/ProjectPages';
import {AdminTable} from '../admin/AdminTable';
import type {Column} from '../admin/AdminTable';
import type {LeaderOrder,LeaderTask,LeaderEvent} from './model';
import {stageNames} from './leaderRules.mjs';
import {formatDate,formatAuditTime} from '../dateTime';
export const date=(value?:string)=>value?formatDate(value):'-';
export const stamp=(value?:string)=>value?formatAuditTime(value):'-';
export function OrderStatus({status}:{status:string}){return <Tag theme={status==='待审核'?'warning':status==='审核退回'?'danger':status==='已完成'?'success':status==='处理中'?'primary':'default'} variant="light" className={status==='处理中'?'status-in-progress':undefined}>{status}</Tag>}
export function Stages({order,icons=false}:{order:LeaderOrder;icons?:boolean}){return <div className="project-stage-tags">{stageNames.filter(s=>order.plannedStages?.some(n=>n.replaceAll(' ','')===s.replaceAll(' ',''))).map(stage=>icons?<StageTypeIcon key={stage} stage={stage}/>:<StageLabel key={stage} stage={stage}/>)}</div>}
export function Fields({items}:{items:[string,ReactNode][]}){return <dl className="project-info-grid">{items.map(([label,value])=><div key={label} style={label==='创建时间'&&items.some(([name])=>name==='期望完成时间')?{gridColumn:1}:undefined} className={label==='设计需求'?'admin-field-demand':undefined}><dt>{label}</dt><dd>{value===undefined||value===null||value===''?'-':value}</dd></div>)}</dl>}
export function History({events,tasks}:{events:LeaderEvent[];tasks:LeaderTask[]}){const sorted=[...new Map(events.map(e=>[e.id,e])).values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));return sorted.length?<ol className="timeline">{sorted.map(e=>{const task=tasks.find(t=>t.id===e.taskId);return <li className="timeline-item" key={e.id}><i/><div><strong>{deliveryEventTitle(e.title,e.type)}{task&&<span className="flow-source">{stageNames[task.stage]}</span>}</strong><p><span className="timeline-meta">{stamp(e.at)} · {e.actor||'身份未记录'}</span>{e.previousAssignee&&e.previousAssignee!==e.assigneeName&&<span className="timeline-note">负责人：{e.previousAssignee} → {e.assigneeName}</span>}{e.plannedDate&&(e.type==='assigned'||e.initialOrderAssignment?<span className="timeline-note">任务预计交付时间：{date(e.plannedDate)}</span>:e.previousPlannedDate&&e.previousPlannedDate!==e.plannedDate?<span className="timeline-note">任务预计交付时间：{date(e.previousPlannedDate)} → {date(e.plannedDate)}</span>:null)}{orderTimeChangeSummary(e)&&<span className="timeline-note">{orderTimeChangeSummary(e)}</span>}{e.reason&&<span className="timeline-note">{e.reason}</span>}</p></div></li>})}</ol>:<Empty title="暂无操作记录" description={null}/>}
export function TaskRows({tasks,onAssign,onAssignOrder,disabled=false}:{tasks:LeaderTask[];onAssign:(t:LeaderTask)=>void;onAssignOrder:()=>void;disabled?:boolean}){
 const ready=tasks.length>0&&tasks.every(t=>!!t.assignee);
 const columns:Column<LeaderTask>[]=[{key:'stage',label:'设计阶段',width:130,render:t=><StageTypeIcon stage={stageNames[t.stage]}/>},{key:'status',label:'当前任务状态',width:135,render:t=><ProjectStatus status={t.status}/>},{key:'owner',label:'任务负责人',width:150,render:t=>t.owner||'待分配'},{key:'planned',label:'任务预计交付时间',width:160,render:t=>date(t.plannedDate)},{key:'upstream',label:'上游执行条件',width:260,render:t=>!t.upstreamId?'无上游依赖':t.upstreamReady?'上游正式成果已通过并锁定':`等待${stageNames[t.upstreamStage??0].replaceAll(' ','')}正式成果`},{key:'actions',label:'操作',width:190,render:t=>ready&&(t.status==='未开始'&&t.canAdjustAssignment!==false)?<div className="admin-actions"><Button variant="base" theme="primary" disabled={disabled} onClick={()=>onAssign(t)}>调整分配</Button></div>:null}];
 return <div className="leader-task-rows"><AdminTable rows={tasks} columns={columns} paginate={false} fixedLeadingColumns={1}/>{!ready&&tasks.length>0&&<div className="leader-order-assign-action"><Button theme="primary" disabled={disabled} onClick={onAssignOrder}>分配任务</Button></div>}</div>;
}
export function FullLabel({text}:{text:string}){return <Tooltip content={text} attach="body"><span>{text}</span></Tooltip>}
