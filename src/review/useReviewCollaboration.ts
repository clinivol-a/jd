import {useCallback,useEffect,useRef,useState} from 'react';
import {unifiedRequest} from '../business/unifiedClient';
import {subscribeBusinessChanges} from '../business/businessSync';
import {useAuth} from '../auth/AuthContext';
import type {ReviewAnchor,ReviewComment,ReviewCollaboration} from './types';
import type {Task} from '../App';
import type {ResultRef} from '../business/SharedResultPreview';
type Snapshot={result:ResultRef&{taskId:string};canView:boolean;canCreate:boolean;textReviews?:Task['review'];comments:ReviewComment[];asOf:string};
type CachedSnapshot=Snapshot&{accountId:string};
// Opening opinions must never silently switch to an older submission.
export function firstFeaOpinion(comments: ReviewComment[], result?: ResultRef) {
  return result && comments.find(c => c.anchor && c.resultId === result.id && c.resultVersion === result.version)
}

export function useReviewCollaboration(result?:ResultRef,taskId?:string,assignedFeaReviewer=false){
 const {user}=useAuth(),accountId=user?.id||'',[data,setData]=useState<CachedSnapshot|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),mounted=useRef(true),seq=useRef(0),flight=useRef(false);
 const requests=useRef(new Map<string,string>());
 const ref=useRef(result);ref.current=result;
 const refresh=useCallback(async()=>{if(!result)return;const n=++seq.current;try{const next=await unifiedRequest<Snapshot>('review-collaboration?'+new URLSearchParams({resultId:result.id,version:result.version}));if(mounted.current&&seq.current===n){setData({...next,accountId});setError('')}return next}catch(e){if(mounted.current&&seq.current===n)setError((e as Error).message);throw e}},[result?.id,result?.version,accountId]);
 useEffect(()=>{mounted.current=true;setError('');const load=()=>void refresh().catch(()=>{});load();const id=setInterval(()=>{if(!document.hidden)load()},4000),off=subscribeBusinessChanges(load);window.addEventListener('focus',load);return()=>{mounted.current=false;seq.current++;clearInterval(id);off();window.removeEventListener('focus',load)}},[refresh]);
 const command=async(action:string,id?:string,extra?:Record<string,unknown>)=>{if(!ref.current||flight.current)throw Error('正在保存，请稍候。');const requested=ref.current;const selected=data?.comments.find(c=>c.id===id),selectedResult=selected?.resultId?{id:selected.resultId,version:selected.resultVersion!}:ref.current;const requestKey=JSON.stringify([action,selectedResult.id,selectedResult.version,id,extra]);const requestId=requests.current.get(requestKey)||crypto.randomUUID();requests.current.set(requestKey,requestId);flight.current=true;setBusy(true);setError('');try{const next=await unifiedRequest<Snapshot & {id:string}>('review-comment',{resultId:selectedResult.id,version:selectedResult.version,action,id,revision:selected?.revision,requestId,...extra});requests.current.delete(requestKey);if(mounted.current&&ref.current?.id===requested.id&&ref.current.version===requested.version)setData(current=>({result:{...requested,taskId:next.result.taskId},accountId,canView:next.canView,textReviews:next.textReviews,comments:next.comments,asOf:next.asOf,canCreate:selectedResult.id===ref.current?.id&&selectedResult.version===ref.current?.version?next.canCreate:current?.canCreate||false}));void refresh().catch(()=>{});return next.id}catch(e){setError((e as Error).message);throw e}finally{flight.current=false;if(mounted.current)setBusy(false)}};
 const collaboration:ReviewCollaboration={role:user?.role==='doctor'?'doctor':assignedFeaReviewer&&(result?.isFea||result?.isPrint)&&user?.permissions.includes('professional:review')?'reviewer':'designer',busy,error,asOf:data?.asOf||'',onReply:async(id,content)=>{await command('reply',id,{content})},onModified:async id=>{await command('modified',id)},onResolve:async id=>{await command('resolve',id)},retry:()=>void refresh().catch(()=>{})};
 // Keep only already-published opinions during a new-version refresh of this same task/account.
 const published=data?.comments.filter(c=>c.released)||[];
 const currentData=!result||data?.accountId!==accountId?null:data.result.id===result.id&&data.result.version===result.version?data:taskId&&data.result.taskId===taskId&&(published.length||data.textReviews?.length)?{...data,canView:true,canCreate:false,comments:published}:null;
 return {canView:!!currentData?.canView,comments:currentData?.comments||[],textReviews:currentData?.textReviews||[],canCreate:!!currentData?.canCreate,busy,error,loaded:!!currentData,collaboration,refresh,create:(content:string,anchor:ReviewAnchor)=>command('create',undefined,{content,anchor}),read:(id:string)=>command('read',id)};
}
