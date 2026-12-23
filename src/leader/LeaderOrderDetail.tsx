import {printStageProgress} from '../business/printProgress'
import {DesignStageIcon} from '../design-system/DesignStageIcon';
import {formatDateTime} from '../dateTime';
import {orderTimeFields} from '../business/orderTimes.mjs';
import {OrderImaging,useOrderImaging,attachmentDownload} from './OrderImaging';
import {isImaging} from '../sales/orderRules.mjs';
import {useState} from 'react';
import {Alert,Button,Card,Empty,MessagePlugin} from 'tdesign-react';
import {PageBack} from '../PageBack';
import {AdminTable} from '../admin/AdminTable';
import type {Column} from '../admin/AdminTable';
import {AdminOrderAttachmentPreview} from '../admin/OrderAttachmentPreview';
import {ClinicalReadOnly} from '../sales/ClinicalEditor';
import {designDemand} from '../sales/clinicalContent.mjs';
import {formatBytes} from '../imaging/limits.mjs';
import {fileFormat} from '../admin/orderRules.mjs';
import {ProjectStatus} from '../projects/ProjectPages';
import type {Attachment} from '../sales/model';
import type {LeaderData,LeaderOrder,LeaderCommand} from './model';
import {Fields,Stages,OrderStatus,History,stamp,date} from './LeaderUI';
import {stageNames,riskReasons} from './leaderRules.mjs';
export function LeaderOrderDetail({order,data,onBack,backLabel,onCommand,disabled,success,onSchedule}:{order:LeaderOrder;data:LeaderData;onBack:()=>void;backLabel:string;onCommand:(c:LeaderCommand)=>void;disabled:boolean;success?:string;onSchedule:()=>void}){
 const review=useOrderImaging(order);
 const otherFiles=(order.materials||[]).filter(f=>!isImaging(f));
 const accept=()=>{
  if(review.reason){void MessagePlugin.warning(review.reason);return;}
  onCommand({kind:'accept',order,...(review.required?{imagingAssetId:review.index!.id,selectedSeriesIds:review.ids}:{})});
 };
 const [preview,setPreview]=useState<Attachment|null>(null),tasks=data.tasks.filter(t=>t.orderId===order.id).sort((a,b)=>a.stage-b.stage),demand=designDemand(order);
 const files:Column<Attachment>[]=[{key:'name',label:'文件名',width:210,render:f=>f.name},{key:'format',label:'格式',width:100,render:f=>fileFormat(f)},{key:'size',label:'大小',width:110,render:f=>formatBytes(f.size)},{key:'uploader',label:'上传人',width:130,render:f=>f.uploadedByName||f.uploadedBy||'-'},{key:'time',label:'上传时间',width:180,render:f=>stamp(f.uploadedAt)},{key:'status',label:'状态',width:110,render:f=>f.status==='success'?'上传完成':'-'},{key:'actions',label:'操作',width:210,render:f=><div className="table-actions"><Button variant="text" theme="primary" onClick={()=>setPreview(f)}>预览</Button>{attachmentDownload(order.id,f)}</div>}];

 const warnings=riskReasons(order,tasks,data.asOf).filter(reason=>!['专业任务尚未分配','下游等待上游正式成果'].includes(reason));
 return <><PageBack label={backLabel} onBack={onBack}/><Card bordered={false} className="project-info-card"><div className="section-heading"><h2>订单概况{order.id.startsWith('DEMO-R3-BUSINESS-')?' · 预置演示订单':''}</h2>{order.status==='待审核'&&<div className="admin-actions"><Button variant="outline" disabled={disabled} onClick={()=>onCommand({kind:'return',order})}>审核退回</Button><Button theme="primary" disabled={disabled||review.required&&review.loading} onClick={accept}>审核通过并受理</Button></div>}{order.status==='处理中'&&<Button variant="text" theme="primary" disabled={disabled} onClick={()=>onCommand({kind:'delivery',order})}>调整交期</Button>}</div>{success&&<Alert className="leader-accept-feedback" theme="success" message={<div className="leader-accept-message"><span>{success}</span><Button variant="text" theme="primary" onClick={onSchedule}>去分配任务</Button></div>}/>}<Fields items={[["订单编号",order.businessNo],["项目名称",order.name],["医院",order.hospital],["科室",order.department],["医生",order.doctor],["患者",order.patientName],["设计阶段",<Stages order={order}/>],["订单状态",<OrderStatus status={order.status}/>],["负责销售",order.salesName||'-'],["需求数量",order.quantity],["设计需求",<ClinicalReadOnly owner={order.ownerSalesId||''} value={demand.content||undefined} fallback={demand.text||'-'}/>],...orderTimeFields(order,formatDateTime,date)]}/>{order.status==='审核退回'&&<div className="admin-return-reason"><span>审核意见</span><p>{order.reason||'未记录'}</p></div>}</Card>
  <OrderImaging order={order} review={review} disabled={disabled}/>
  {!!otherFiles.length&&<Card bordered={false} className="project-info-card leader-attachments"><div className="section-heading"><h2>其他附件</h2></div><AdminTable rows={otherFiles} columns={files} paginate={false}/></Card>}
  <Card bordered={false} className="project-stages-card leader-stage-trial">
   <div className="section-heading"><h2>设计阶段</h2>{order.status==='处理中'&&tasks.some(t=>t.status==='未开始'&&(!t.assignee||t.assigneeValid===false))&&<Button theme="primary" disabled={disabled} onClick={()=>onCommand({kind:'assign-order',order,tasks})}>分配任务</Button>}</div>
   {warnings.length>0&&<Alert className="leader-risk-alert" theme="warning" message={warnings.join('；')}/>}
   <div className="project-stages">{order.plannedStages?.map(name=>{
    const index=stageNames.findIndex(n=>n.replaceAll(' ','')===name.replaceAll(' ','')),task=tasks.find(t=>t.stage===index);
    const unassigned=task?.status==='未开始'&&(!task.assignee||task.assigneeValid===false);
    const progress=order.status==='已取消'?'订单已取消':!task?'订单受理后建立专业任务':printStageProgress(index,task.status,task.printExecution)??(unassigned?task.upstreamReady?'专业任务待分配':'等待上游，可提前分配':task.status==='未开始'?task.upstreamReady?'任务已分配，具备开始条件':'等待上游正式成果审核通过并锁定':task.status==='待审核'?'成果已提交，等待实际审核人处理':task.status==='审核退回'?'查看实际审核意见并协调修改':task.status==='已完成'?'专业任务已完成':'设计师正在处理');
    return <section key={name} className={`project-stage admin-design-stage leader-trial-stage stage-${["cyan","purple","yellow","pink"][index]}`} data-design-stage={stageNames[index].replaceAll(' ','')}>
     <div className="project-stage-title"><h3><DesignStageIcon stage={stageNames[index]}/>{stageNames[index]}</h3>{order.status==='已取消'?<OrderStatus status="已取消"/>:task?<ProjectStatus status={task.status}/>:<OrderStatus status={order.status==='审核退回'?'审核退回':'待受理'}/>}</div>
     <p>负责人：{task?.assigneeValid===false&&task.assignee?'负责人已不可用':task?.owner||(task?.upstreamReady===false?'暂未安排':'待分配')}</p>
     <div className="admin-stage-progress"><span className={unassigned?'leader-unassigned-progress':undefined}>{progress}</span></div>
     {task?.assignee&&(task.status==='未开始'&&task.canAdjustAssignment!==false)&&<div className="project-stage-actions"><Button variant="base" theme="primary" disabled={disabled} onClick={()=>onCommand({kind:'assign',order,task})}>调整分配</Button></div>}
    </section>;
   })}</div>
   {!order.plannedStages?.length&&<Empty title="暂无设计阶段" description={null}/>}
  </Card>
  <Card bordered={false} className="project-flow-card"><div className="section-heading"><h2>操作记录</h2></div><History events={data.events.filter(e=>e.orderId===order.id)} tasks={tasks}/></Card>
  {preview&&<AdminOrderAttachmentPreview orderId={order.id} file={preview} onClose={()=>setPreview(null)}/>}
 </>;
}
