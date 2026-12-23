import {requestedDisplay,deliveryLaterThanRequested,lateDeliveryMessage} from '../business/orderTimes.mjs';
import {LeaderOrderAssignmentDialog} from './LeaderOrderAssignmentDialog';
import {canDesignStage} from '../auth/designPermissions.mjs';
import {useRef,useState} from 'react';
import {Alert,Button,DatePicker,Dialog,Select,Textarea} from 'tdesign-react';
import type {LeaderCommand,Engineer,LeaderTask} from './model';
import {LeaderFailure} from './model';
import {StageLabel} from '../projects/ProjectPages';
import {Stages,Fields,date} from './LeaderUI';
import {stageNames,businessDay,assignmentChange} from './leaderRules.mjs';
type Props={initial:LeaderCommand;engineers:Engineer[];tasks:LeaderTask[];asOf:string;onClose:()=>void;onSubmit:(body:unknown)=>Promise<void>;onRebase:(target:LeaderCommand)=>Promise<LeaderCommand>};
export function LeaderCommandDialog(props:Props){return props.initial.kind==='assign-order'?<LeaderOrderAssignmentDialog {...props} initial={props.initial}/>:<LeaderSingleCommandDialog {...props} initial={props.initial}/>;}
function LeaderSingleCommandDialog({initial,engineers,tasks,asOf,onClose,onSubmit,onRebase}:Omit<Props,'initial'>&{initial:Exclude<LeaderCommand,{kind:'assign-order'}>}){
 const [target,setTarget]=useState(initial),[assignee,setAssignee]=useState(initial.kind==='assign'?initial.task.assignee||'':''),[planned,setPlanned]=useState(initial.kind==='assign'?initial.task.plannedDate:initial.order.confirmedDeliveryDate||''),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[conflict,setConflict]=useState(false),[rebasing,setRebasing]=useState(false);
 const lock=useRef(false),assign=target.kind==='assign',adjustDelivery=target.kind==='delivery',adjusting=assign&&!!target.task.assignee;
 const candidates=engineers.filter(e=>assign&&canDesignStage({...e,status:e.status||'已启用'},target.task.stage,target.order.hospitalId)),chosen=candidates.find(e=>e.id===assignee);
 const minimum=businessDay(asOf),upstream=assign?tasks.find(t=>t.id===target.task.upstreamId):undefined,planWarning=assign&&upstream&&planned&&upstream.plannedDate&&planned<upstream.plannedDate?`任务预计交付时间早于前序${stageNames[upstream.stage]}的任务预计交付时间（${date(upstream.plannedDate)}），请核对阶段衔接。提前分配不会解除上游成果门禁。`:'';
 const change=assign?assignmentChange(target.task,assignee,planned):'';
 const liveTask=assign?(tasks.find(t=>t.id===target.task.id)||target.task):undefined;
 const allowed=assign?!!liveTask&&liveTask.status==='未开始'&&liveTask.canAdjustAssignment!==false:adjustDelivery?target.order.status==='处理中':target.order.status==='待审核';
 const send=async()=>{
  if(lock.current||conflict||!allowed)return;
  const validDate=/^\d{4}-\d{2}-\d{2}$/.test(planned)&&Number.isFinite(Date.parse(planned))&&new Date(planned).toISOString().slice(0,10)===planned;
  if(target.kind==='return'&&!reason.trim()){setError('请填写退回原因。');return;}
  if((target.kind==='accept'||adjustDelivery)&&!validDate){setError('请确认有效订单预计交付时间。');return;}
  if(assign&&(assignee&&!chosen||planned&&(!validDate||planned>target.order.confirmedDeliveryDate!))){setError(!chosen?'请选择具备对应专业能力的任务负责人。':'任务预计交付时间不得晚于订单预计交付时间。');return;}
  if(assign&&planned&&planned!==target.task.plannedDate&&planned<minimum){setError('任务预计交付时间不得早于今天。');return;}
  if(adjusting&&change!=='unchanged'&&!reason.trim()){setError('请填写分配调整原因。');return;}
  if(adjustDelivery&&!reason.trim()){setError('请填写交期调整原因。');return;}
  if(adjustDelivery&&tasks.some(t=>t.orderId===target.order.id&&t.plannedDate&&t.plannedDate>planned)){setError('订单预计交付时间不得早于已安排的任务预计交付时间。');return;}
  lock.current=true;setBusy(true);setError('');
  try{await onSubmit(assign?{action:'assign-task',id:target.task.id,version:target.task.version,assignee,plannedDate:planned,reason:reason.trim()}:{action:adjustDelivery?'adjust-order-delivery':'review-order',id:target.order.id,version:target.order.version,result:target.kind==='return'?'returned':'approved',reason:reason.trim(),...(target.kind==='accept'||adjustDelivery?{confirmedDeliveryDate:planned}:{}),...(target.kind==='accept'?{imagingAssetId:target.imagingAssetId,selectedSeriesIds:target.selectedSeriesIds}:{})});onClose();}
  catch(e){setError((e as Error).message);setConflict(e instanceof LeaderFailure&&e.status===409);}
  finally{setBusy(false);lock.current=false;}
 };
 const rebase=async()=>{setRebasing(true);try{const next=await onRebase(target);if(next.kind==='assign-order')throw Error('请重新打开分配入口。');setTarget(next);setConflict(false);setError((next.kind==='assign'?(next.task.status==='未开始'&&next.task.canAdjustAssignment!==false):next.kind==='delivery'?next.order.status==='处理中':next.order.status==='待审核')?'已载入最新记录，请核对保留的输入后重新提交。':'该记录已处理，当前无法继续此操作。');}catch(e){setError((e as Error).message);}finally{setRebasing(false);}};
 const title=target.kind==='accept'?'审核通过并受理':target.kind==='return'?'审核退回':adjustDelivery?'调整订单预计交付时间':adjusting?change==='plan-adjusted'?'调整任务预计交付时间':change==='assignee-adjusted'?'调整任务负责人':'调整任务分配':'分配任务';
 return <Dialog visible header={title} width={560} placement="center" className="leader-command" closeOnOverlayClick={false} closeOnEscKeydown={!busy} onClose={()=>{if(!busy)onClose();}} footer={<div className="leader-command-footer">{error&&<div role="alert" aria-live="polite" className="leader-command-feedback"><span>{error}</span>{conflict&&<Button tag="button" variant="text" theme="primary" loading={rebasing} onClick={()=>void rebase()}>载入最新记录</Button>}</div>}<div className="leader-command-buttons"><Button tag="button" variant="outline" disabled={busy} onClick={onClose}>取消</Button><Button tag="button" theme="primary" loading={busy} disabled={conflict||rebasing||!allowed||change==='unchanged'||adjustDelivery&&planned===target.order.confirmedDeliveryDate} onClick={()=>void send()}>{target.kind==='accept'?'确认受理':target.kind==='return'?'确认退回':adjustDelivery?'保存调整':adjusting?'保存调整':'保存分配'}</Button></div></div>}>
  <div className="admin-command-form leader-command-form"><Fields items={[["订单编号",target.order.businessNo],["项目名称",target.order.name],["医院",target.order.hospital],["医生",target.order.doctor],["患者",target.order.patientName],assign?["设计阶段",<StageLabel stage={stageNames[target.task.stage]}/>]:["设计阶段",<Stages order={target.order}/>]]}/>
   {assign?<><label><span>任务负责人</span><Select clearable aria-label="任务负责人" value={assignee} filterable placeholder={candidates.length?'搜索或选择工程师':'暂无具备该专业权限的在职设计师'} disabled={busy||!candidates.length} options={candidates.map(e=>({label:e.name,value:e.id}))} onChange={v=>{setAssignee(String(v??''));if(!conflict)setError('')}}/></label><label><span>任务预计交付时间</span><DatePicker clearable aria-label="任务预计交付时间" value={planned} format="YYYY-MM-DD" disabled={busy} disableDate={value=>{const day=businessDay(value instanceof Date?value.getTime():value);return day<minimum||day>(target.order.confirmedDeliveryDate||'9999-12-31')}} onChange={v=>{setPlanned(String(v??''));if(!conflict)setError('')}}/></label><aside className="leader-assignment-reminder" aria-label="温馨提醒"><strong>温馨提醒</strong><p>订单预计交付时间：<time dateTime={target.order.confirmedDeliveryDate||undefined}>{date(target.order.confirmedDeliveryDate)}</time>。各任务预计交付时间不得晚于该日期。</p></aside>{planWarning&&<Alert theme="warning" message={planWarning}/>}</>:target.kind==='accept'||adjustDelivery?<><Fields items={[["期望完成时间",requestedDisplay(target.order,date)],...(adjustDelivery?[["当前订单预计交付时间",date(target.order.confirmedDeliveryDate)] as [string,string]]:[])]}/><label><span>订单预计交付时间 <em>*</em></span><DatePicker aria-label="订单预计交付时间" value={planned} disabled={busy} format="YYYY-MM-DD" onChange={v=>{setPlanned(String(v??''));if(!conflict)setError('')}}/></label>{deliveryLaterThanRequested(target.order,planned)&&<Alert theme="warning" message={lateDeliveryMessage}/>}</>:null}
   {(target.kind==='return'||adjusting||adjustDelivery)&&<label><span>{adjustDelivery?'交期调整原因':adjusting?'调整原因':'退回原因'} <em>*</em></span><Textarea aria-label={adjustDelivery?'交期调整原因':adjusting?'调整原因':'退回原因'} value={reason} disabled={busy} maxlength={1000} autosize={{minRows:3,maxRows:6}} onChange={v=>{setReason(v);if(!conflict)setError('')}}/></label>}
  </div>
 </Dialog>;
}
