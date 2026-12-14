import {lazy,Suspense,useEffect,useState} from 'react';
import {Alert,Button,Dialog,MessagePlugin,Textarea,Tooltip} from 'tdesign-react';
import {Workspace,type Task,type WorkspaceMode} from '../App';
import {useAuth} from '../auth/AuthContext';
import {PageBack} from '../PageBack';
import {EditIcon,ChevronLeftIcon,ListDemandIcon} from '../design-system/tdesign';
import {SharedResultContent,type ResultRef} from '../business/SharedResultPreview';
import {ReviewCommentsPanel} from './ReviewCommentsPanel';
import {useReviewCollaboration} from './useReviewCollaboration';
import type {ReviewAnchor,ReviewComment,ReviewPresentation,SpatialReview} from './types';
import './review.css';
const CadWorkspace=lazy(()=>import('../cad/CadWorkspace'));
export function ProfessionalReviewWorkspace({task,result,readOnly=false,onBack,onApprove,onReturn,onSubmit,backLabel}:{task:Task;result:ResultRef;readOnly?:boolean;onBack:()=>void;onApprove?:()=>void;onReturn?:()=>void;onSubmit?:()=>void;backLabel?:string}){
 const {user}=useAuth(),doctor=user?.role==='doctor',review=useReviewCollaboration(result,task.id),[series,setSeries]=useState(''),[shown,setShown]=useState(result),[mode,setMode]=useState<WorkspaceMode>('view');
 const cadReview=task.taskType==='CAD 设计';
 const reconstructionReview=task.taskType==='三维重建';
 const useDocumentSidebar=doctor&&!cadReview&&!reconstructionReview;
 const doctorReviewLocked=readOnly||(!onApprove&&!onReturn);
 const [selected,setSelected]=useState<string|null>(null),[focusRequest,focus]=useState(0),[open,setOpen]=useState(useDocumentSidebar),[placing,setPlacing]=useState(false),[anchor,setAnchor]=useState<ReviewAnchor|null>(null),[note,setNote]=useState('');
 useEffect(()=>{setShown(result);setSelected(null);setPlacing(false)},[result.id,result.version,result.reviewStatus,result.locked]);
 useEffect(()=>{if(doctor&&(doctorReviewLocked||!review.canCreate)){setPlacing(false);setAnchor(null)}},[doctor,doctorReviewLocked,review.canCreate]);
 useEffect(()=>{if(!doctor&&review.loaded&&!review.canView){setOpen(false);setSelected(null)}},[doctor,review.loaded,review.canView]);
 const comments=review.comments.map(c=>readOnly?{...c,canReply:false,canMarkModified:false,canResolve:false}:c);
 const choose=(c:ReviewComment)=>{setSelected(c.id);if(c.anchor){setShown({id:c.resultId!,version:c.resultVersion!,name:task.submissions?.find(a=>a.id===c.resultId)?.name});if(c.seriesId)setSeries(c.seriesId);focus(n=>n+1)}setOpen(true);if(c.unread&&!review.busy)void review.read(c.id).catch(()=>{})};
 const spatial:SpatialReview={placing,marks:comments.flatMap((c,i)=>c.anchor&&c.resultId===shown.id&&c.resultVersion===shown.version?[{id:c.id,label:String.fromCharCode(65+i),status:c.status,anchor:c.anchor}]:[]),selectedId:selected,focusRequest,onPick:a=>{setAnchor(a);setPlacing(false);setNote('')},onSelect:id=>{const c=comments.find(c=>c.id===id);if(c)choose(c)}};
 const closePanel=()=>{setOpen(false);setShown(result);setSelected(null)};
 const toggleReviewPanel=doctor?(open?closePanel:()=>setOpen(true)):undefined;
 const panel=(doctor||review.canView)&&open?<ReviewCommentsPanel comments={comments} selectedCommentId={selected} textReviews={doctor?[]:review.textReviews} readOnlyReason={task.status==='待审核'?'当前成果正在审核，审核退回后可修改并重新提交。':task.status==='已完成'?'当前任务已完成，成果不可修改或重复提交。':'当前成果为只读状态。'} readOnly={readOnly||!onSubmit||!['进行中','审核退回'].includes(task.status)} syncState={review.busy?'syncing':'synced'} syncedAt={review.collaboration.asOf} resetEnabled={false} onSelect={choose} onClose={closePanel} onUpdate={()=>{}} onQueueSync={()=>{}} onReset={()=>{}} onSubmit={()=>onSubmit?.()} collaboration={review.collaboration}/>:useDocumentSidebar?<Tooltip content="展开审核意见"><button className="panel-edge-handle panel-edge-handle-right" aria-label="展开审核意见" onClick={()=>setOpen(true)}><ChevronLeftIcon size={16}/></button></Tooltip>:null;
 const presentation:ReviewPresentation={result:shown,comments,spatial,panel,onSelect:choose};
 const decide=(action:()=>void)=>{if(shown.id!==result.id||shown.version!==result.version){setShown(result);setSelected(null);void MessagePlugin.info('请核对待审核成果后再确认。');return}action()};
 const noop=()=>{};
 return <section className={'professional-review-workspace'+(placing?' review-placing':'')} aria-label={doctor?'成果专业审核工作区':'成果与医生意见工作区'} data-stage={task.taskType} data-result-id={shown.id} data-result-version={shown.version}>
  <div className="review-workspace-heading"><div className="review-workspace-context"><PageBack label={backLabel||('返回'+(doctor?'病例':'任务'))} onBack={onBack}/></div><div className="review-workspace-actions">{!doctor&&review.canView&&<Button className={open?'review-opinion-trigger review-opinion-trigger-active':'review-opinion-trigger'} theme="primary" variant="text" icon={<ListDemandIcon size={16}/>} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>审核意见 {comments.length}</Button>}{doctor&&<Button tag="button" disabled={doctorReviewLocked||!review.canCreate||review.busy} className="review-add-suggestion" theme={placing?'default':'primary'} variant="text" icon={placing?undefined:<EditIcon size={16}/>} onClick={()=>{setShown(result);setSelected(null);setPlacing(!placing)}}>{placing?'取消':'添加建议'}</Button>}{!doctor&&!readOnly&&onSubmit&&<Button theme="primary" disabled={review.busy||comments.some(c=>c.status==='待修改')} onClick={onSubmit}>提交审核</Button>}{doctor&&<div className="admin-actions"><Button tag="button" variant="outline" disabled={readOnly||!onReturn||review.busy} onClick={()=>{if(onReturn)decide(onReturn)}}>审核退回</Button><Button tag="button" theme="primary" disabled={readOnly||!onApprove||review.busy} onClick={()=>{if(onApprove)decide(onApprove)}}>审核通过</Button></div>}</div></div>
  {review.error&&!open&&<Alert theme="error" message={review.error}/>}
  {reconstructionReview?<Workspace task={task} reviewPresentation={presentation} onToggleReviewPanel={toggleReviewPanel} dirty={false} mode={mode} activeSeriesId={series} comments={comments} reviewFocus={null} reviewResetEnabled={false} onReviewFocusConsumed={noop} onUpdateComment={noop} onResetReview={noop} onSeriesChange={setSeries} onModeChange={setMode} onDirty={noop} onSave={()=>true} onSubmit={noop} onSubmitSalesperson={noop}/>:cadReview?<Suspense fallback={<div role="status">正在打开CAD工作区…</div>}><CadWorkspace task={task} reviewPresentation={presentation} onToggleReviewPanel={toggleReviewPanel} comments={comments} reviewFocus={null} onReviewFocusConsumed={noop} onBack={onBack} onSubmit={onSubmit||noop} onSubmitSalesperson={noop} renderReviewPanel={()=>panel}/></Suspense>:<div className="review-document-body"><SharedResultContent result={shown} review={spatial}/>{panel}</div>}
  <Dialog visible={!!anchor} header="添加修改建议" width={480} confirmBtn={{content:'发送建议',loading:review.busy,disabled:!note.trim()||doctorReviewLocked||!review.canCreate||review.busy}} cancelBtn={{content:'取消',disabled:review.busy}} onClose={()=>{if(!review.busy)setAnchor(null)}} onConfirm={()=>{if(anchor&&!doctorReviewLocked&&review.canCreate)void review.create(note,anchor).then(()=>{setAnchor(null);setOpen(true)}).catch(()=>{})}}><Textarea aria-label="修改建议" value={note} maxlength={1000} autosize={{minRows:3,maxRows:6}} onChange={setNote} placeholder="请描述需要修改的内容"/>{review.error&&<Alert theme="error" message={review.error}/>}</Dialog>
 </section>;
}
