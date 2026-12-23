import {lazy,Suspense,useEffect,useState} from 'react';
import {Alert,Button,Dialog,MessagePlugin,Textarea,Tooltip} from 'tdesign-react';
import {Workspace,type Task,type WorkspaceMode} from '../App';
import {useAuth} from '../auth/AuthContext';
import {PageBack} from '../PageBack';
import {EditIcon,ChevronLeftIcon,ListDemandIcon} from '../design-system/tdesign';
import {SharedResultContent,type ResultRef} from '../business/SharedResultPreview';
import {HistoricalResultTag} from '../WorkspaceTaskActions';
import {historicalResultLabel} from './submissionDisplay';
import {ReviewCommentsPanel} from './ReviewCommentsPanel';
import {useReviewCollaboration} from './useReviewCollaboration';
import type {ReviewAnchor,ReviewComment,ReviewPresentation,SpatialReview} from './types';
import './review.css';
const PrintWorkspace=lazy(()=>import('../print/PrintWorkspace'));
const FeaWorkspace=lazy(()=>import('../fea/FeaWorkspace'));
const CadWorkspace=lazy(()=>import('../cad/CadWorkspace'));
export function ProfessionalReviewWorkspace({task,result,currentResult,assignedFeaReviewer=false,readOnly=false,onBack,onApprove,onReturn,onSubmit,backLabel}:{task:Task;result:ResultRef;currentResult?:ResultRef|null;assignedFeaReviewer?:boolean;readOnly?:boolean;onBack:()=>void;onApprove?:()=>void;onReturn?:()=>void;onSubmit?:()=>void;backLabel?:string}){
 const {user}=useAuth();
 const feaReview=task.taskType==='有限元分析'&&result.isFea===true;
 const printReview=task.taskType==='3D 打印'&&result.isPrint===true;
 const assigned=assignedFeaReviewer&&(feaReview||printReview)&&!!user?.permissions.includes('professional:review');
 const reviewer=user?.role==='doctor'||assigned;
 const review=useReviewCollaboration(result,task.id,assigned),[series,setSeries]=useState(''),[shown,setShown]=useState(result),[mode,setMode]=useState<WorkspaceMode>('view');
 const cadReview=task.taskType==='CAD 设计';
 const reconstructionReview=task.taskType==='三维重建';
 const doctorView=user?.role==='doctor'&&(reconstructionReview||cadReview||feaReview||printReview);
 const professional=printReview||feaReview||cadReview||reconstructionReview;
 const showReviewActions=reviewer&&!(doctorView&&readOnly);
 const useDocumentSidebar=reviewer&&!professional;
 const reviewLocked=readOnly||(!onApprove&&!onReturn);
 const [selected,setSelected]=useState<string|null>(null),[focusRequest,focus]=useState(0),[open,setOpen]=useState(useDocumentSidebar),[placing,setPlacing]=useState(false),[anchor,setAnchor]=useState<ReviewAnchor|null>(null),[note,setNote]=useState('');
 useEffect(()=>{setShown(result);setSelected(null);setPlacing(false)},[result.id,result.version,result.reviewStatus,result.locked]);
 useEffect(()=>{if(reviewer&&(reviewLocked||!review.canCreate)){setPlacing(false);setAnchor(null)}},[reviewer,reviewLocked,review.canCreate]);
 useEffect(()=>{if(!reviewer&&review.loaded&&!review.canView){setOpen(false);setSelected(null)}},[reviewer,review.loaded,review.canView]);
 const doctorReadOnly=doctorView&&readOnly;
 const versionComments=doctorReadOnly?review.comments.filter(c=>c.resultId===shown.id&&c.resultVersion===shown.version):review.comments;
 const comments=versionComments.map(c=>readOnly?{...c,canReply:false,canMarkModified:false,canResolve:false}:c);
 const canPick=!(feaReview||printReview)||(shown.id===result.id&&shown.version===result.version&&placing&&!reviewLocked&&review.canCreate);
 const choose=(c:ReviewComment)=>{if(professional){setPlacing(false);setAnchor(null)}setSelected(c.id);if(c.anchor){setShown({...(printReview?{isPrint:true}:feaReview?{isFea:true}:{}),id:c.resultId!,version:c.resultVersion!,name:task.submissions?.find(a=>a.id===c.resultId)?.name});if(c.seriesId)setSeries(c.seriesId);focus(n=>n+1)}setOpen(true);if(c.unread&&!review.busy)void review.read(c.id).catch(()=>{})};
 const spatial:SpatialReview={placing:placing&&canPick,marks:comments.flatMap((c,i)=>c.anchor&&c.resultId===shown.id&&c.resultVersion===shown.version?[{id:c.id,label:String.fromCharCode(65+i),status:c.status,anchor:c.anchor}]:[]),selectedId:selected,focusRequest,onPick:a=>{if(!canPick)return;setAnchor(a);setPlacing(false);setNote('')},onSelect:id=>{const c=comments.find(c=>c.id===id);if(c)choose(c)}};
 const closePanel=()=>{
  setOpen(false);
  if(!professional||shown.id!==result.id||shown.version!==result.version){setShown(result);setSelected(null)}
 };
 const toggleReviewPanel=reviewer?(open?closePanel:()=>setOpen(true)):undefined;
 const decisions=doctorReadOnly?task.review.filter(r=>r.submissionId===shown.id&&r.version===shown.version&&r.note?.trim()):[];
 const textReviews=doctorReadOnly
   ? decisions.length?decisions:review.textReviews.filter(r=>r.submissionId===shown.id&&r.version===shown.version)
   : reviewer?[]:review.textReviews;
 const panel=(reviewer||review.canView)&&open?<ReviewCommentsPanel requireSelection={professional} comments={comments} selectedCommentId={selected} textReviews={textReviews} readOnlyReason={task.status==='待审核'?'当前成果正在审核，审核退回后可修改并重新提交。':task.status==='已完成'?'当前任务已完成，成果不可修改或重复提交。':'当前成果为只读状态。'} readOnly={readOnly||!onSubmit||!['进行中','审核退回'].includes(task.status)} syncState={review.busy?'syncing':'synced'} syncedAt={review.collaboration.asOf} resetEnabled={false} onSelect={choose} onClose={closePanel} onUpdate={()=>{}} onQueueSync={()=>{}} onReset={()=>{}} onSubmit={()=>onSubmit?.()} collaboration={review.collaboration}/>:useDocumentSidebar?<Tooltip content="展开审核意见"><button className="panel-edge-handle panel-edge-handle-right" aria-label="展开审核意见" onClick={()=>setOpen(true)}><ChevronLeftIcon size={16}/></button></Tooltip>:null;
 const presentation:ReviewPresentation={result:shown,comments,opinionCount:doctorReadOnly?comments.length+textReviews.length:undefined,spatial,panel,onSelect:choose};
 const decide=(action:()=>void)=>{if(shown.id!==result.id||shown.version!==result.version){setShown(result);setSelected(null);void MessagePlugin.info('请核对待审核成果后再确认。');return}action()};
 const historyLabel=historicalResultLabel(shown,currentResult||task.submissions?.at(-1)||result);
 const noop=()=>{};
 return <section className={'professional-review-workspace'+(placing?' review-placing':'')} aria-label={reviewer?'成果专业审核工作区':'成果与医生意见工作区'} data-stage={task.taskType} data-result-id={shown.id} data-result-version={shown.version}>
  <div className="review-workspace-heading"><div className="review-workspace-context"><PageBack label={backLabel||('返回'+(assigned?'成果详情':reviewer?'病例':'任务'))} onBack={onBack}/><HistoricalResultTag label={historyLabel}/></div><div className="review-workspace-actions">{!reviewer&&review.canView&&<Button className={open?'review-opinion-trigger review-opinion-trigger-active':'review-opinion-trigger'} theme="primary" variant="text" icon={<ListDemandIcon size={16}/>} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>审核意见 {comments.length}</Button>}{showReviewActions&&<Button tag="button" disabled={reviewLocked||!review.canCreate||review.busy} className="review-add-suggestion" theme={placing?'default':'primary'} variant="text" icon={placing?undefined:<EditIcon size={16}/>} onClick={()=>{setShown(result);setSelected(null);if(professional&&!placing)setOpen(false);setPlacing(!placing)}}>{placing?'取消':'添加建议'}</Button>}{!reviewer&&!readOnly&&onSubmit&&<Button theme="primary" disabled={review.busy||comments.some(c=>c.status==='待修改')} onClick={onSubmit}>提交审核</Button>}{showReviewActions&&<div className="admin-actions"><Button tag="button" variant="outline" disabled={readOnly||!onReturn||review.busy} onClick={()=>{if(onReturn)decide(onReturn)}}>审核退回</Button><Button tag="button" theme="primary" disabled={readOnly||!onApprove||review.busy} onClick={()=>{if(onApprove)decide(onApprove)}}>审核通过</Button></div>}</div></div>
  {review.error&&!open&&<Alert theme="error" message={review.error}/>}
  {printReview?<Suspense fallback={<div role="status">正在打开打印成果…</div>}><PrintWorkspace key={task.id} task={task} presentation={presentation} reviewing onToggleReview={toggleReviewPanel}/></Suspense>:feaReview?<Suspense fallback={<div role="status">正在打开分析成果…</div>}><FeaWorkspace key={task.id} count={presentation.opinionCount} task={task} reviewing={reviewer} doctorReview={user?.role==='doctor'} presentation={presentation} onToggleReview={toggleReviewPanel}/></Suspense>:reconstructionReview?<Workspace task={task} reviewPresentation={presentation} onToggleReviewPanel={toggleReviewPanel} dirty={false} mode={mode} activeSeriesId={series} comments={comments} reviewFocus={null} reviewResetEnabled={false} onReviewFocusConsumed={noop} onUpdateComment={noop} onResetReview={noop} onSeriesChange={setSeries} onModeChange={setMode} onDirty={noop} onSave={()=>true} onSubmit={noop} onSubmitSalesperson={noop}/>:cadReview?<Suspense fallback={<div role="status">正在打开CAD工作区…</div>}><CadWorkspace task={task} reviewPresentation={presentation} onToggleReviewPanel={toggleReviewPanel} comments={comments} reviewFocus={null} onReviewFocusConsumed={noop} onBack={onBack} onSubmit={onSubmit||noop} onSubmitSalesperson={noop} renderReviewPanel={()=>panel}/></Suspense>:<div className="review-document-body"><SharedResultContent result={shown} review={spatial}/>{panel}</div>}
  <Dialog visible={!!anchor} header="添加修改建议" width={480} confirmBtn={{content:'发送建议',loading:review.busy,disabled:!note.trim()||reviewLocked||!review.canCreate||review.busy}} cancelBtn={{content:'取消',disabled:review.busy}} onClose={()=>{if(!review.busy)setAnchor(null)}} onConfirm={()=>{if(anchor&&!reviewLocked&&review.canCreate)void review.create(note,anchor).then(id=>{setAnchor(null);if(professional)setSelected(id);setOpen(true)}).catch(()=>{})}}>{anchor?.kind==='fea'&&<p>{anchor.feaField==='report'?'分析报告':'计算条件'} · {anchor.feaSection}{anchor.reportPoint&&anchor.feaSection!=='第 '+anchor.reportPoint.page+' 页'&&' · 第 '+anchor.reportPoint.page+' 页'}</p>}<Textarea aria-label="修改建议"  value={note} maxlength={1000} autosize={{minRows:3,maxRows:6}} onChange={setNote} placeholder="请描述需要修改的内容"/>{review.error&&<Alert theme="error" message={review.error}/>}</Dialog>
 </section>;
}
