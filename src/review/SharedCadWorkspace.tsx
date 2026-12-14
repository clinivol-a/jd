import{useState}from'react';
import type{Task}from'../App';
import CadWorkspace from'../cad/CadWorkspace';
import{ReviewCommentsPanel}from'./ReviewCommentsPanel';
import{useReviewCollaboration}from'./useReviewCollaboration';
import type{ReviewComment,ReviewPresentation,SpatialReview}from'./types';
import type{ResultRef}from'../business/SharedResultPreview';

/** Keep the saved editable CAD project separate from the exact submitted snapshot used for feedback. */
export default function SharedCadWorkspace({task,onBack,onSubmit}:{task:Task;onBack:()=>void;onSubmit:()=>void}){
 const latest=task.submissions?.at(-1),review=useReviewCollaboration(latest,task.id);
 const[selected,setSelected]=useState<string|null>(null),[snapshot,setSnapshot]=useState<ResultRef|null>(null),[focusRequest,setFocusRequest]=useState(0);
 const readOnly=!['进行中','审核退回'].includes(task.status),blocked=review.busy||review.comments.some(c=>c.status==='待修改');
 const[submissionRequest,setSubmissionRequest]=useState(0);
 const submit=()=>{if(!readOnly&&!blocked){setSnapshot(null);setSubmissionRequest(n=>n+1)}};
 const choose=(comment:ReviewComment)=>{setSelected(comment.id);if(comment.anchor&&comment.resultId&&comment.resultVersion){setSnapshot({id:comment.resultId,version:comment.resultVersion});setFocusRequest(n=>n+1)}if(comment.unread&&!review.busy)void review.read(comment.id).catch(()=>{})};
 const panel=(close:()=>void)=><ReviewCommentsPanel comments={review.comments} textReviews={review.textReviews} selectedCommentId={selected} readOnly={readOnly} readOnlyReason={task.status==='待审核'?'当前成果正在审核，审核退回后可修改并重新提交。':'当前任务已完成，成果不可修改或重复提交。'} syncState={review.busy?'syncing':'synced'} syncedAt={review.collaboration.asOf} resetEnabled={false} collaboration={review.collaboration} onSelect={choose} onClose={close} onUpdate={()=>{}} onQueueSync={()=>{}} onReset={()=>{}} onSubmit={submit}/>;
 if(snapshot){
  const spatial:SpatialReview={placing:false,marks:review.comments.flatMap((c,i)=>c.anchor&&c.resultId===snapshot.id&&c.resultVersion===snapshot.version?[{id:c.id,label:String.fromCharCode(65+i),status:c.status,anchor:c.anchor}]:[]),selectedId:selected,focusRequest,onPick:()=>{},onSelect:id=>{const c=review.comments.find(c=>c.id===id);if(c)choose(c)}};
  const closeSnapshot=()=>{setSnapshot(null);setSelected(null)};
  const presentation:ReviewPresentation={result:snapshot,spatial,comments:review.comments,panel:panel(closeSnapshot),onSelect:choose};
  return <CadWorkspace key={'feedback:'+snapshot.id+':'+snapshot.version} task={task} reviewPresentation={presentation} onToggleReviewPanel={closeSnapshot} comments={[]} reviewFocus={null} onReviewFocusConsumed={()=>{}} onBack={onBack} onSubmit={submit} onSubmitSalesperson={()=>{}} renderReviewPanel={()=>null}/>;
 }
 return <CadWorkspace submissionRequest={submissionRequest} key={'editing:'+task.id} task={task} reviewOpinionCount={review.canView?review.comments.length:0} reviewAvailable={review.canView} comments={[]} reviewFocus={null} onReviewFocusConsumed={()=>{}} onBack={onBack} onSubmit={submit} onSubmitSalesperson={()=>{}} renderReviewPanel={bridge=>panel(bridge.onClose)}/>;
}
