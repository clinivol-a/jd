import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {Drawer,Empty} from 'tdesign-react';
import {CloseIcon} from '../design-system/tdesign';
import {useWorkspaceStorage} from '../auth/AuthContext';
import '../doctors/doctorDetails.css';
import {submissionLabel} from '../review/submissionDisplay';
import {DoctorTimeline} from '../doctors/DoctorDetails';
import {doctorHistory,doctorReviewNote,doctorStages} from './model';
import type {DoctorCase,DoctorData} from './model';
export function DoctorHistoryDrawer({order,data,visible,focusEventId,focusRequest=0,onClose}:{order:DoctorCase;data:DoctorData;visible:boolean;focusEventId?:string;focusRequest?:number;onClose:()=>void}){
 const storage=useWorkspaceStorage(),key='doctor-case-history:'+order.id;
 const position=useRef((()=>{try{return Math.max(0,Number(JSON.parse(storage.getItem(key)||'{}').scrollTop)||0)}catch{return 0}})()),focused=useRef('');
 const [body,setBody]=useState<HTMLElement|null>(null),contentRef=useCallback((node:HTMLDivElement|null)=>setBody(node?.closest<HTMLElement>('.t-drawer__body')||null),[]);
 const events=doctorHistory(data,order.id),focusKey=(focusEventId||'')+':'+focusRequest;
 useLayoutEffect(()=>{if(!visible||!body)return;const focus=!!focusEventId&&focused.current!==focusKey;if(focus)focused.current=focusKey;const frame=requestAnimationFrame(()=>{body.scrollTop=position.current;if(focus){[...body.querySelectorAll<HTMLElement>('[data-event-id]')].find(el=>el.dataset.eventId===focusEventId)?.scrollIntoView({block:'nearest'})}});const save=()=>{position.current=body.scrollTop;storage.setItem(key,JSON.stringify({scrollTop:position.current}))};body.addEventListener('scroll',save,{passive:true});return()=>{cancelAnimationFrame(frame);body.removeEventListener('scroll',save)}},[visible,body,focusEventId,focusRequest]);
 return <Drawer visible={visible} header={<div className="doctor-history-title"><span>审核记录</span><span>{order.businessNo}</span></div>} size="min(640px, 100vw)" footer={false} closeOnEscKeydown closeBtn={<button className="admin-close-button" aria-label="关闭审核记录"><CloseIcon size={16}/></button>} onClose={onClose} className="doctor-history-drawer"><div ref={contentRef} className="doctor-history-content"><DoctorTimeline doctorId={order.id} events={events.map(event=>({...event,objectId:order.id,title:doctorStages[event.stage]+' · '+submissionLabel(event.resultVersion)+' · '+event.reviewStatus,reason:doctorReviewNote(event)}))}/></div></Drawer>;
}
