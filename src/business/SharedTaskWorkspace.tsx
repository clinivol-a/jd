import {useState} from 'react';
import {Button,Card,Empty} from 'tdesign-react';
import type {Task} from '../App';
import type {Attachment} from '../sales/model';
import {PageBack} from '../PageBack';
import {AdminTable} from '../admin/AdminTable';
import {ProjectStatus,StageLabel} from '../projects/ProjectPages';
import {formatDate,formatDateTime} from '../dateTime';
import {SharedResultPreview,type ResultRef} from './SharedResultPreview';
import {SharedAttachmentPreview} from './SharedTaskFiles';
import {submissionLabel} from '../review/submissionDisplay';
import {ProfessionalReviewWorkspace} from '../review/ProfessionalReviewWorkspace';
import './sharedWorkflow.css';
import FiniteElementInput from './FiniteElementInput';
/** Shared handoff uses the order's actual files; an unavailable image never loads a different patient's display asset. */
export function SharedTaskWorkspace({task,onBack,onSubmit}:{task:Task;onBack:()=>void;onSubmit:()=>void}){
 const [feedback,setFeedback]=useState<ResultRef|null>(task.submissions?.at(-1)||null);
 const [file,setFile]=useState<Attachment|null>(null),[result,setResult]=useState<ResultRef|null>(null);
 if(feedback)return <ProfessionalReviewWorkspace task={task} result={feedback} onBack={()=>setFeedback(null)} onSubmit={['进行中','审核退回'].includes(task.status)?onSubmit:undefined}/>;
 return <main className="platform-main shared-task-main"><div className="page project-page project-detail-page"><PageBack label="返回项目详情" onBack={onBack}/><Card bordered={false} className="project-info-card"><div className="section-heading"><h2>{task.title}</h2><div className="admin-actions"><StageLabel stage={task.taskType}/><ProjectStatus status={task.status}/>{task.taskType!=='有限元分析'&&['进行中','审核退回'].includes(task.status)&&<Button theme="primary" onClick={onSubmit}>提交审核</Button>}</div></div><dl className="project-info-grid"><div><dt>订单编号</dt><dd>{task.businessNo}</dd></div><div><dt>患者</dt><dd>{task.patientName}</dd></div><div><dt>任务预计交付时间</dt><dd>{formatDate(task.deadline)}</dd></div><div className="project-info-wide"><dt>设计需求</dt><dd>{task.surgery||'-'}</dd></div></dl>{task.upstreamTaskId&&task.inputArtifact&&!task.inputArtifact.isFea&&<Button variant="text" theme="primary" onClick={()=>setResult(task.inputArtifact!)}>查看上游正式成果</Button>}</Card>
 {(task.taskType==='有限元分析'||(task.taskType==='3D 打印'&&task.inputArtifact?.isFea))&&<FiniteElementInput key={task.id} task={task}/>}
 <Card bordered={false} className="project-stages-card"><div className="section-heading"><h2>订单资料</h2></div><AdminTable paginate={false} rows={task.materials||[]} columns={[{key:'name',label:'文件名',width:280,render:f=>f.name},{key:'size',label:'大小',width:100,render:f=>(f.size/1024).toFixed(1)+' KB'},{key:'action',label:'操作',width:100,render:f=><Button theme="primary" variant="text" onClick={()=>setFile(f)}>预览</Button>}]}/></Card>
 <Card bordered={false} className="project-stages-card"><div className="section-heading"><h2>提交成果</h2></div>{task.submissions?.length?<AdminTable paginate={false} rows={task.submissions} columns={[{key:'round',label:'提交轮次',width:120,render:a=>submissionLabel(a.version)},{key:'name',label:'成果文件',width:260,render:a=>a.name||'历史提交成果'},{key:'status',label:'审核状态',width:130,render:a=>a.reviewStatus},{key:'time',label:'提交时间',width:180,render:a=>formatDateTime(a.submittedAt)},{key:'action',label:'操作',width:100,render:a=><Button theme="primary" variant="text" onClick={()=>setFeedback(a)}>查看成果与意见</Button>}]}/>:<Empty title="暂无提交成果" description={null}/>}</Card>
 <Card bordered={false} className="project-flow-card"><h2>审核记录</h2>{task.review.length?<div className="timeline">{[...task.review].reverse().map((r,i)=><div className="timeline-item" key={r.submissionId+':'+i}><i/><div><strong>{r.status}{r.version&&' · '+submissionLabel(r.version)}</strong><p><span className="timeline-meta">{formatDateTime(r.time)} · {r.actor}</span><span className="timeline-note">{r.note}</span></p></div></div>)}</div>:<Empty title="暂无审核记录" description={null}/>}</Card></div>{file&&<SharedAttachmentPreview orderId={task.orderId!} file={file} onClose={()=>setFile(null)}/>} {result&&<SharedResultPreview result={result} onClose={()=>setResult(null)}/>}</main>;
}
