import {printStageProgress} from '../business/printProgress'
import {Button,Card,Popup,Tag} from 'tdesign-react';
import {StageLabel} from '../projects/ProjectPages';
import {ChevronRightIcon} from '../design-system/tdesign';
import {doctorReviewTag} from './orderPresentation';
import {doctorReviewOverview,doctorStageResult,doctorStages} from './model';
import type {DoctorArtifact,DoctorCase} from './model';

const taskTag=(status:string|null)=>status?<Tag variant="light" theme={status==='已完成'?'success':status==='待审核'?'warning':status==='审核退回'?'danger':'default'} className={status==='进行中'?'status-in-progress':undefined}>{status}</Tag>:'-';
export function DoctorReviewOverview({order}:{order:DoctorCase}){
 const {text}=doctorReviewOverview(order);
 return <Popup trigger="click" placement="bottom-left" showArrow content={<section className="doctor-overview-popup" aria-label="各阶段成果审核情况"><h3>设计阶段及审核情况</h3><ul>{(order.stageSummaries||[]).map(s=><li key={s.stage}><StageLabel stage={doctorStages[s.stage]}/><span>{s.reviewStatus||s.taskStatus||'-'}</span></li>)}</ul></section>}><Button variant="text" className="doctor-overview-button" aria-label={'查看各阶段审核情况：'+text}>{text}</Button></Popup>;
}
export function DoctorStagePanel({order,artifacts,onView,onReview,onHistory}:{order:DoctorCase;artifacts:DoctorArtifact[];onView:(a:DoctorArtifact)=>void;onReview:(a:DoctorArtifact)=>void;onHistory:()=>void}){
 return <Card bordered={false} className="project-stages-card doctor-stages-card"><div className="section-heading"><h2>设计阶段及审核情况</h2><Button className="view-all-button" theme="primary" variant="text" onClick={onHistory}><span>查看审核记录</span><ChevronRightIcon size={16}/></Button></div><div className="project-stages doctor-stage-grid">{(order.stageSummaries||[]).map(s=>{
  const current=doctorStageResult(artifacts,order,s,s.currentResult),formal=doctorStageResult(artifacts,order,s,s.formalResult);
  const review=current?.canReview&&current.reviewStatus==='待审核'?current:undefined;
  const view=(s.stage<3||formal?.isPrint)&&s.reviewStatus==='审核通过'?formal||current:current||formal;
  return <section key={s.taskId||s.stage} className="project-stage doctor-stage-card" data-design-stage={doctorStages[s.stage].replaceAll(' ','')} aria-label={doctorStages[s.stage]+'阶段'} data-task-id={s.taskId||''} data-stage={s.stage}>
   <div className="project-stage-title"><h3>{String(s.stage+1).padStart(2,'0')} {doctorStages[s.stage].replaceAll(' ','')}</h3><span className="doctor-stage-task">{s.reviewStatus?doctorReviewTag(s.reviewStatus):taskTag(s.taskStatus)}</span></div>
   <p>负责人：{s.assigneeName||current?.submitter||formal?.submitter||'—'}</p><p>{printStageProgress(s.stage,s.taskStatus,s.printExecution)??(s.taskStatus==='已完成'?(view?.isPrint?'打印方案已通过，待打印':'审核通过，任务已完成'):s.reviewStatus==='待审核'?(view?.isPrint?'打印方案待审核 · 开发测试':'成果已提交，等待审核'):s.reviewStatus==='审核退回'?'审核退回，需根据意见修改':s.taskStatus==='进行中'?'任务正在处理中':'任务尚未开始')}</p><div className="project-stage-actions">{review?<Button theme="primary" onClick={()=>onReview(review)}>审核成果</Button>:view?<Button theme="primary" onClick={()=>onView(view)}>查看成果</Button>:null}</div>
  </section>;
 })}</div></Card>;
}
