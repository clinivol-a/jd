import {useId,useMemo,useState} from 'react';
import {Button,Drawer,Empty,Select,Tooltip} from 'tdesign-react';
import {CheckCircleIcon,ErrorCircleIcon,CheckIcon,ChevronRightIcon,CloseIcon,InfoCircleIcon,NotificationIcon} from '../design-system/tdesign';
import {formatDateTime,formatDynamicTime} from '../dateTime';
import {filterNotifications,notificationCategories} from './notificationModel.mjs';
import type {NotificationCategory,NotificationItem,NotificationReadFilter} from './notificationModel.mjs';
import './notificationCenter.css';

type Props={visible:boolean;items:NotificationItem[];onClose:()=>void;onRead:(ids:string[])=>void;onOpen:(id:string)=>void};
const readOptions=[{label:'全部状态',value:'all'},{label:'只看未读',value:'unread'},{label:'只看已读',value:'read'}];
export function NotificationCenter({visible,items,onClose,onRead,onOpen}:Props){
 const [category,setCategory]=useState<'all'|NotificationCategory>('all'),[read,setRead]=useState<NotificationReadFilter>('all');
 const panelId=useId();
 const unread=items.filter(n=>!n.read).length;
 const rows=useMemo(()=>filterNotifications(items,category,read),[items,category,read]);
 return <Drawer className="cv-notification-drawer" visible={visible} placement="right" size="560px" header={<div className="cv-notification-heading"><span>通知中心</span><span className="cv-notification-unread" aria-live="polite">{unread} 条未读</span></div>} closeBtn={<button className="cv-notification-close" type="button" aria-label="关闭通知中心"><CloseIcon size={20}/></button>} onClose={onClose} footer={<div className="cv-notification-footer"><Button variant="text" theme="primary" icon={<CheckIcon size={16}/>} disabled={!unread} onClick={()=>onRead(items.filter(n=>!n.read).map(n=>n.id))}>全部标为已读</Button><Button variant="outline" onClick={onClose}>关闭</Button></div>}>
  <div className="cv-notification-center">
   <div className="cv-notification-tabs" role="tablist" aria-label="通知分类">{notificationCategories.map((c,index)=><button type="button" role="tab" key={c.value} aria-selected={category===c.value} aria-controls={panelId} tabIndex={category===c.value?0:-1} onClick={()=>setCategory(c.value)} onKeyDown={e=>{let next=index;if(e.key==='ArrowRight')next=(index+1)%notificationCategories.length;else if(e.key==='ArrowLeft')next=(index+notificationCategories.length-1)%notificationCategories.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=notificationCategories.length-1;else return;e.preventDefault();setCategory(notificationCategories[next].value);e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();}}><span className="cv-notification-tab-label">{c.label}<span>{items.filter(n=>c.value==='all'||n.category===c.value).length}</span></span></button>)}</div>
   <div className="cv-notification-toolbar"><span aria-live="polite">{rows.length} 条通知</span><Select aria-label="通知阅读状态" value={read} options={readOptions} onChange={value=>setRead(value as NotificationReadFilter)}/></div>
   <div className="cv-notification-list" id={panelId} role="tabpanel" aria-label="通知列表" tabIndex={0}>
    {rows.length?<ul>{rows.map(n=>{
     const Icon=n.tone==='success'?CheckCircleIcon:n.tone==='warning'?ErrorCircleIcon:n.tone==='info'?InfoCircleIcon:NotificationIcon;
     return <li key={n.id}><button type="button" className={`cv-notification-row${n.read?' is-read':''}`} onClick={()=>{if(!n.read)onRead([n.id]);if(n.actionable)onOpen(n.id);}}>
      <span className={`cv-notification-symbol tone-${n.tone}`}><Icon size={20}/></span>
      <span className="cv-notification-copy"><span className="cv-notification-row-title">{n.title}</span>{n.reference&&<span className="cv-notification-reference">{n.reference}</span>}{n.description&&<span className="cv-notification-description">{n.description}</span>}<span className="cv-notification-meta">{n.at&&<Tooltip content={formatDateTime(n.at)}><time dateTime={n.at}>{formatDynamicTime(n.at)}</time></Tooltip>}{n.actor&&<span>{n.actor}</span>}</span></span>
      <span className="cv-notification-trailing"><span className="cv-notification-sr-only">{n.read?'已读':'未读'}{n.actionable?'，查看详情':''}</span>{!n.read&&<span className="cv-notification-dot" aria-hidden="true"/>}{n.actionable&&<ChevronRightIcon size={16}/>}</span>
     </button></li>;
    })}</ul>:<div className="cv-notification-empty"><Empty title={read==='unread'?'暂无未读通知':read==='read'?'暂无已读通知':'暂无通知'} description={null}/></div>}
   </div>
  </div>
 </Drawer>;
}
