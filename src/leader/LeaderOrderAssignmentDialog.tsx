import {formatDateTime} from '../dateTime';
import {orderTimeFields} from '../business/orderTimes.mjs';
import {canDesignStage} from '../auth/designPermissions.mjs';
import {useRef,useState} from 'react';
import {Alert,Button,DatePicker,Dialog,Input,Select} from 'tdesign-react';
import {StageLabel} from '../projects/ProjectPages';
import {Fields,Stages,date} from './LeaderUI';
import {businessDay,stageNames} from './leaderRules.mjs';
import {LeaderFailure} from './model';
import type {Engineer,LeaderCommand,LeaderOrderAssignment} from './model';
type Draft=Record<string,{assignee:string;plannedDate:string}>;
export function LeaderOrderAssignmentDialog({initial,engineers,asOf,onClose,onSubmit,onRebase}:{initial:LeaderOrderAssignment;engineers:Engineer[];asOf:string;onClose:()=>void;onSubmit:(body:unknown)=>Promise<void>;onRebase:(target:LeaderCommand)=>Promise<LeaderCommand>}){
 const [reason,setReason]=useState('');
 const assignmentList=useRef<HTMLDivElement>(null);
 const revealStage=()=>assignmentList.current?.querySelector('[data-focus]')?.scrollIntoView({block:'center'});
 const [target,setTarget]=useState(initial),[draft,setDraft]=useState<Draft>(()=>Object.fromEntries(initial.tasks.map(t=>[t.id,{assignee:t.assignee||'',plannedDate:t.plannedDate||''}]))),[error,setError]=useState(''),[busy,setBusy]=useState(false),[conflict,setConflict]=useState(false),[rebasing,setRebasing]=useState(false),lock=useRef(false);
 const tasks=[...target.tasks].sort((a,b)=>a.stage-b.stage),today=businessDay(asOf),due=target.order.confirmedDeliveryDate||'',changed=tasks.filter(t=>t.status==='未开始'&&t.canAdjustAssignment!==false&&((t.assignee||'')!==draft[t.id]?.assignee||(t.plannedDate||'')!==draft[t.id]?.plannedDate)),
  needsReason=changed.some(t=>!!t.assignee&&t.assignee!==draft[t.id].assignee),allowed=target.order.status==='处理中'&&changed.length>0;
 const change=(id:string,patch:Partial<Draft[string]>)=>{setDraft(old=>({...old,[id]:{...old[id],...patch}}));if(!conflict)setError('');};
 const warning=tasks.some((t,i)=>i>0&&draft[t.id]?.plannedDate&&draft[tasks[i-1].id]?.plannedDate&&draft[t.id].plannedDate<draft[tasks[i-1].id].plannedDate)?'后续任务预计交付时间早于前序任务预计交付时间，请核对各阶段衔接。':'';
 const send=async()=>{
  if(lock.current||conflict||!allowed)return;
  if(needsReason&&!reason.trim()){setError('请填写分配调整原因。');return;}
  for(const task of changed){const row=draft[task.id];
   if(row?.assignee&&!engineers.some(e=>e.id===row?.assignee&&canDesignStage({...e,status:e.status||'已启用'},task.stage,target.order.hospitalId))){setError(`请选择${stageNames[task.stage]}的任务负责人。`);return;}
   if(row.plannedDate&&row.plannedDate!==task.plannedDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(row.plannedDate)||!Number.isFinite(Date.parse(row.plannedDate))||new Date(row.plannedDate).toISOString().slice(0,10)!==row.plannedDate||row.plannedDate<today||row.plannedDate>due)){setError(`请为${stageNames[task.stage]}选择今天至订单预计交付时间之间的有效日期。`);return;}
  }
  lock.current=true;setBusy(true);setError('');
  try{await onSubmit({action:'assign-order',id:target.order.id,version:target.order.version,assignments:changed.map(t=>({id:t.id,version:t.version,...draft[t.id],assignee:draft[t.id].assignee||null,reason:needsReason?reason.trim():''}))});onClose();}
  catch(e){setError((e as Error).message);setConflict(e instanceof LeaderFailure&&e.status===409);}
  finally{setBusy(false);lock.current=false;}
 };
 const rebase=async()=>{setRebasing(true);try{const next=await onRebase(target);if(next.kind!=='assign-order')throw Error('分配入口已更新，请重新打开。');setTarget(next);setDraft(old=>Object.fromEntries(next.tasks.map(t=>[t.id,target.tasks.find(prev=>prev.id===t.id)?.version!==t.version?{assignee:t.assignee||'',plannedDate:t.plannedDate}:old[t.id]||{assignee:'',plannedDate:t.plannedDate}])));setConflict(false);setError('已载入最新记录，请核对保留的输入后重新提交。');}catch(e){setError((e as Error).message);}finally{setRebasing(false);}};
 return <Dialog visible header="分配任务" width={800} placement="center" className="leader-command leader-order-assignment" onOpened={revealStage} closeOnOverlayClick={false} closeOnEscKeydown={!busy} onClose={()=>{if(!busy)onClose();}} footer={<div className="leader-command-footer">{error&&<div role="alert" aria-live="polite" className="leader-command-feedback"><span>{error}</span>{conflict&&<Button variant="text" theme="primary" loading={rebasing} onClick={()=>void rebase()}>载入最新记录</Button>}</div>}<div className="leader-command-buttons"><Button variant="outline" disabled={busy} onClick={onClose}>取消</Button><Button theme="primary" loading={busy} disabled={conflict||rebasing||!allowed} onClick={()=>void send()}>确认分配</Button></div></div>}>
  <div className="admin-command-form leader-command-form"><Fields items={[["订单编号",target.order.businessNo],["项目名称",target.order.name],["医院",target.order.hospital],["医生",target.order.doctor],["患者",target.order.patientName],["设计阶段",<Stages order={target.order}/>],...orderTimeFields(target.order,formatDateTime,date)]}/>
   <div className="leader-assignment-list" ref={assignmentList}>{tasks.map(task=>{const candidates=engineers.filter(e=>canDesignStage({...e,status:e.status||'已启用'},task.stage,target.order.hospitalId)),row=draft[task.id],fixed=task.status!=='未开始'||task.canAdjustAssignment===false;return <section key={task.id} className="leader-assignment-row" data-stage={task.stage} data-focus={task.id===target.focusTaskId||undefined}><div className="leader-assignment-stage"><StageLabel stage={stageNames[task.stage]}/></div><label><span>任务负责人</span>{fixed?<span className="leader-assignment-fixed">{task.owner||engineers.find(e=>e.id===task.assignee)?.name||'-'}</span>:<Select clearable autofocus={task.id===target.focusTaskId} aria-label={`${stageNames[task.stage]}任务负责人`} filterable value={row?.assignee||''} placeholder={candidates.length?'搜索或选择工程师':'暂无具备该专业权限的在职设计师'} disabled={busy||!candidates.length} options={candidates.map(e=>({label:e.name,value:e.id}))} onChange={v=>change(task.id,{assignee:String(v??'')})}/>}</label><label><span>任务预计交付时间</span>{fixed?<time className="leader-assignment-fixed">{date(task.plannedDate)}</time>:<DatePicker clearable aria-label={`${stageNames[task.stage]}任务预计交付时间`} value={row?.plannedDate||''} format="YYYY-MM-DD" disabled={busy} disableDate={v=>{const day=businessDay(v instanceof Date?v.getTime():v);return day<today||day>due;}} onChange={v=>change(task.id,{plannedDate:String(v??'')})}/>}</label></section>;})}</div>
   {needsReason&&<label><span>分配调整原因 <em>*</em></span><Input value={reason} disabled={busy} onChange={setReason} maxlength={200}/></label>}
   <aside className="leader-assignment-reminder" aria-label="温馨提醒"><strong>温馨提醒</strong><p>订单预计交付时间：<time dateTime={due}>{date(due)}</time>。负责人和任务日期可分阶段填写，任务日期不得晚于该日期。</p></aside>{warning&&<Alert theme="warning" message={warning}/>}</div>
 </Dialog>;
}
