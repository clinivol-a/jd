import {useLayoutEffect,useRef,useState} from 'react';
import type {CSSProperties,KeyboardEvent,PointerEvent} from 'react';
const minimum=56,handleSize=6;
export function useReviewSplit(enabled:boolean,layoutKey:string){
 const panelRef=useRef<HTMLElement>(null),listRef=useRef<HTMLDivElement>(null);
 const [height,setHeight]=useState<number|null>(null),[resizing,setResizing]=useState(false),[range,setRange]=useState({max:280,current:224});
 const drag=useRef<{pointerId:number;y:number;height:number}|null>(null);
 const limits=()=>{
  const panel=panelRef.current;if(!panel)return {max:280,current:224};
  const size=(selector:string)=>{const el=panel.querySelector(selector);if(!el)return 0;const style=getComputedStyle(el);return el.getBoundingClientRect().height+(parseFloat(style.marginTop)||0)+(parseFloat(style.marginBottom)||0)};
  const fixed=size('.review-panel-header')+size('.t-alert')+size('.shared-text-review-opinions')+size('.review-spatial-heading')+size('.review-action-dock')+handleSize;
  const controls=size('.review-thread>header')+size('.review-composer');
  const available=panel.clientHeight-fixed;
  // Preserve three ordinary issue rows where practical, and keep the composer usable.
  const messages=Math.max(26,Math.min(88,available-controls-3*minimum));
  const thread=panel.querySelector('.review-thread');
  const minThread=thread?parseFloat(getComputedStyle(thread).minHeight)||0:0;
  const discussion=Math.max(minThread,controls+messages);
  return {max:Math.max(minimum,Math.floor(available-discussion)),current:listRef.current?.getBoundingClientRect().height||minimum};
 };
 const clamp=(value:number,max:number)=>Math.round(Math.max(minimum,Math.min(max,value)));
 useLayoutEffect(()=>{
  if(!enabled||!panelRef.current)return;
  const update=()=>{const next=limits();setRange(old=>old.max===next.max&&old.current===next.current?old:next);setHeight(current=>current===null?null:clamp(current,next.max))};
  const observer=new ResizeObserver(update);observer.observe(panelRef.current);
  if(listRef.current)observer.observe(listRef.current);
  for(const selector of ['.review-panel-header','.shared-text-review-opinions','.review-spatial-heading','.review-thread>header','.review-composer','.review-action-dock']){const el=panelRef.current.querySelector(selector);if(el)observer.observe(el)}
  update();return()=>observer.disconnect();
 },[enabled,layoutKey]);
 const onPointerDown=(event:PointerEvent<HTMLDivElement>)=>{
  if(event.button!==0)return;event.preventDefault();const next=limits(),current=clamp(next.current,next.max);
  event.currentTarget.focus();event.currentTarget.setPointerCapture(event.pointerId);drag.current={pointerId:event.pointerId,y:event.clientY,height:current};setHeight(current);setResizing(true);
 };
 const onPointerMove=(event:PointerEvent<HTMLDivElement>)=>{const start=drag.current;if(start?.pointerId===event.pointerId)setHeight(clamp(start.height+event.clientY-start.y,limits().max))};
 const stop=(event:PointerEvent<HTMLDivElement>)=>{drag.current=null;setResizing(false);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId)};
 const onKeyDown=(event:KeyboardEvent<HTMLDivElement>)=>{
  const next=limits(),value=height??next.current,keys:Record<string,number>={ArrowUp:value-16,ArrowDown:value+16,Home:minimum,End:next.max};
  if(event.key in keys){event.preventDefault();setHeight(clamp(keys[event.key],next.max))}
 };
 const listStyle:CSSProperties|undefined=!enabled?undefined:height===null
  ? {flexShrink:0,maxHeight:Math.min(280,range.max)}
  : {height,flex:`0 0 ${height}px`,maxHeight:'none'};
 return {panelRef,listRef,listStyle,resizing,resizerProps:{role:'separator' as const,'aria-label':'调整意见列表和讨论区域高度','aria-orientation':'horizontal' as const,'aria-valuemin':minimum,'aria-valuemax':range.max,'aria-valuenow':Math.round(height??range.current),tabIndex:0,onPointerDown,onPointerMove,onPointerUp:stop,onPointerCancel:stop,onLostPointerCapture:stop,onKeyDown}};
}
