import{useEffect,useRef,useState}from'react';
import {MessagePlugin} from 'tdesign-react';
import {readCadReview,type CadReviewData} from '../cad/cadLoading';
import {medicalSource} from '../cad/medicalContext';
import type{Task}from'../App';
import CadWorkspace from'../cad/CadWorkspace';
import{ReviewCommentsPanel}from'./ReviewCommentsPanel';
import{useReviewCollaboration}from'./useReviewCollaboration';
import type{ReviewComment,SpatialReview}from'./types';


/** Keep the saved editable CAD project separate from the exact submitted snapshot used for feedback. */
export default function SharedCadWorkspace({task,onBack,onSubmit}:{task:Task;onBack:()=>void;onSubmit:()=>void}){
 const latest=task.submissions?.at(-1),review=useReviewCollaboration(latest,task.id);
 const [selected,setSelected]=useState<string|null>(null)
 const [snapshot,setSnapshot]=useState<{id:string;data:CadReviewData}>()
 const [focusRequest,setFocusRequest]=useState(0)
 const request=useRef<AbortController>()
 useEffect(()=>()=>request.current?.abort(),[task.id])
 const readOnly=!['进行中','审核退回'].includes(task.status),blocked=review.busy||review.comments.some(c=>c.status==='待修改');
 const[submissionRequest,setSubmissionRequest]=useState(0);
 const closeReview=()=>{request.current?.abort();setSelected(null)}
 const leaveFeedback=()=>{closeReview();setSnapshot(undefined)}
 const submit=()=>{if(!readOnly&&!blocked){leaveFeedback();setSubmissionRequest(n=>n+1)}}
 const choose=async(comment:ReviewComment)=>{
   request.current?.abort()
   const {id,anchor,resultId,resultVersion}=comment
   if(comment.unread&&!review.busy)void review.read(id).catch(()=>{})
   if(!anchor||!resultId||!resultVersion){setSelected(id);return}
   if(snapshot?.id!==resultId||snapshot.data.version!==resultVersion){
     const controller=new AbortController()
     request.current=controller
     try{
       const {cad}=await readCadReview({id:resultId,version:resultVersion},controller.signal,medicalSource(task).reference)
       if(controller.signal.aborted)return
       if(!cad)throw new Error('该版本缺少 CAD 工程快照')
       setSnapshot({id:resultId,data:cad})
     }catch(error){
       if(!controller.signal.aborted)void MessagePlugin.error(error instanceof Error?error.message:'审核成果加载失败')
       return
     }
   }
   setSelected(id)
   setFocusRequest(n=>n+1)
 }
 const panel=(close:()=>void,editing:boolean)=><ReviewCommentsPanel requireSelection comments={review.comments} textReviews={review.textReviews} selectedCommentId={selected} readOnly={readOnly} readOnlyReason={task.status==='待审核'?'当前成果正在审核，审核退回后可修改并重新提交。':'当前任务已完成，成果不可修改或重复提交。'} syncState={review.busy?'syncing':'synced'} syncedAt={review.collaboration.asOf} resetEnabled={false} collaboration={review.collaboration} onSelect={comment=>{if(editing)void MessagePlugin.info('请先完成或取消当前 CAD 操作');else void choose(comment)}} onClose={close} onUpdate={()=>{}} onQueueSync={()=>{}} onReset={()=>{}} onSubmit={submit}/>;
 const spatial:SpatialReview|undefined=snapshot&&selected?{
   placing:false,selectedId:selected,focusRequest,
   marks:review.comments.flatMap((c,i)=>c.anchor&&c.resultId===snapshot.id&&c.resultVersion===snapshot.data.version
     ?[{id:c.id,label:String.fromCharCode(65+i),status:c.status,anchor:c.anchor}]:[]),
   onPick:()=>{},
   onSelect:id=>{const c=review.comments.find(c=>c.id===id);if(c)void choose(c)},
 }:undefined
 return <CadWorkspace submissionRequest={submissionRequest} key={task.id}
   feedback={{snapshot,spatial,close:closeReview,leave:leaveFeedback}} task={task} reviewOpinionCount={review.canView?review.comments.length:0} reviewAvailable={review.canView} comments={[]} reviewFocus={null} onReviewFocusConsumed={()=>{}} onBack={onBack} onSubmit={submit} onSubmitSalesperson={()=>{}} renderReviewPanel={bridge=>panel(bridge.onClose,bridge.editing)}/>;
}
