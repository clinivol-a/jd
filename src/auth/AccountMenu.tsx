import { qaTools } from '../qaTools'
import {useEffect,useRef,useState} from 'react'
import {Avatar,Popup} from 'tdesign-react'
import {UserCircleIcon,UserSafetyIcon,SettingIcon,LogoutIcon,ChevronRightIcon,ChevronDownIcon,CheckIcon} from '../design-system/tdesign'
import {useAuth} from './AuthContext'
import type {AuthAccount} from './client'
import './accountMenu.css'
export const roleName=(a:AuthAccount)=>a.role==='designer'?(a.roleName||'工程设计师'):a.role==='sales'?'销售':a.role==='super_admin'?'管理员':a.role==='doctor'?'医生':a.role==='member'?(a.managementRole==='super_admin'?'管理员':a.managementRole==='leader'?'业务组长':'无专业岗位'):'尚未授予岗位'
export function AccountAvatar({account,size=32}:{account:Pick<AuthAccount,"name"|"avatar">&{id?:string};size?:number}){
 const [failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{setFailed(false);setAttempt(0)},[account.id,account.name,account.avatar]);
 useEffect(()=>{
  if(!failed||!account.avatar)return;
  // A temporary image error must not permanently replace a saved photo.
  // Stop automatic retries after two attempts; explicit recovery events can try again.
  const recover=()=>{setAttempt(0);setFailed(false)};
  window.addEventListener('online',recover);
  window.addEventListener('focus',recover);
  const delay=[500,1500][attempt];
  const timer=delay===undefined?undefined:window.setTimeout(()=>{setAttempt(value=>value+1);setFailed(false)},delay);
  return()=>{
   if(timer!==undefined)window.clearTimeout(timer);
   window.removeEventListener('online',recover);
   window.removeEventListener('focus',recover);
  };
 },[failed,attempt,account.avatar]);
 return <Avatar shape="circle" size={String(size)} image={!failed?account.avatar||undefined:undefined} onError={()=>setFailed(true)} icon={!account.avatar||failed?<UserCircleIcon/>:undefined} alt={`${account.name}头像`}/>;
}
export default function AccountMenu({onSettings,beforeChange=(action)=>action()}:{onSettings:(section:'profile'|'security'|'preferences')=>void;beforeChange?:(action:()=>void)=>void}){
 const auth=useAuth(),a=auth.user!,demoDoctor=auth.session.capabilities.doctorDemoProfile,[open,setOpen]=useState(false),[sub,setSub]=useState(false),[error,setError]=useState('');const panel=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),switcher=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(!open)return;const id=requestAnimationFrame(()=>panel.current?.querySelector('button')?.focus());return()=>cancelAnimationFrame(id)},[open]);useEffect(()=>{if(!sub)return;const id=requestAnimationFrame(()=>switcher.current?.querySelector('button')?.focus());return()=>cancelAnimationFrame(id)},[sub])
 const content=<div className="auth-account-menu" ref={panel} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();if(sub){setSub(false);panel.current?.querySelector('button')?.focus()}else{setOpen(false);trigger.current?.focus()}}}} onBlur={e=>{if(e.relatedTarget instanceof Node&&!e.currentTarget.contains(e.relatedTarget)){setOpen(false);setSub(false)}}}>
  <button className={sub?'auth-menu-person is-open':'auth-menu-person'} aria-label="切换个人账号" aria-expanded={sub} onClick={()=>setSub(v=>!v)}><AccountAvatar account={a} size={36}/><span><strong>{a.name}</strong><small title={roleName(a)}>{roleName(a)}</small></span><ChevronRightIcon/></button>
  {sub&&<div className="auth-account-switcher" ref={switcher} role="group" aria-label="已添加账号"><div className="auth-switcher-title">切换账号</div>{auth.session.accounts.map(account=><button key={account.id} onClick={()=>beforeChange(()=>{void auth.switchAccount(account.id).then(()=>{setOpen(false);setSub(false)}).catch(e=>setError(e.message))})}><AccountAvatar account={account}/><span><strong>{account.name}</strong><small>{roleName(account)}</small></span>{account.id===a.id&&<CheckIcon/>}</button>)}{qaTools&&auth.session.capabilities.doctorDemo&&demoDoctor&&!auth.session.accounts.some(row=>row.id===demoDoctor.id)&&<button onClick={()=>beforeChange(()=>{void auth.switchDoctorDemo?.().then(()=>{setOpen(false);setSub(false)}).catch(e=>setError(e.message))})}><AccountAvatar account={demoDoctor}/><span><strong>{demoDoctor.name}</strong><small>医生 · 13800000005</small></span></button>}<button className="auth-add-account" onClick={()=>beforeChange(()=>{setOpen(false);auth.addAccount()})}><UserCircleIcon/><span>添加账号</span></button>{error&&<p role="alert">{error}</p>}</div>}
  <div className="auth-menu-items" role="group" aria-label="个人账户">{[{id:'profile',name:'个人资料',icon:UserCircleIcon},{id:'security',name:'账号安全',icon:UserSafetyIcon},{id:'preferences',name:'偏好设置',icon:SettingIcon}].map(i=><button key={i.id} onClick={()=>{setOpen(false);onSettings(i.id as 'profile'|'security'|'preferences')}}><i.icon/><span>{i.name}</span></button>)}{a.managementRole&&a.role!=='super_admin'&&a.role!=='member'&&<button onClick={()=>beforeChange(()=>{setOpen(false);location.hash=location.hash.startsWith('#admin')||location.hash.startsWith('#leader')?'home':a.managementRole==='leader'?'leader/home':'admin/home'})}><UserSafetyIcon/><span>{location.hash.startsWith('#admin')||location.hash.startsWith('#leader')?'返回工作台':a.managementRole==='leader'?'业务组长工作台':'管理工作台'}</span></button>}{a.permissions.includes('professional:review')&&a.role!=='doctor'&&<button onClick={()=>beforeChange(()=>{setOpen(false);location.hash=location.hash.startsWith('#reviewer')?'home':'reviewer/pending'})}><UserSafetyIcon/><span>{location.hash.startsWith('#reviewer')?'返回工作台':'专业审核工作台'}</span></button>}<div className="auth-logout-group"><button onClick={()=>beforeChange(()=>{setOpen(false);window.dispatchEvent(new Event('clinivol-request-logout'))})}><LogoutIcon/><span>退出登录</span></button></div></div>
 </div>
 return <Popup content={content} placement="bottom-right" trigger="click" visible={open} onVisibleChange={v=>{setOpen(v);if(!v)setSub(false)}} overlayClassName="auth-account-overlay"><button ref={trigger} className="account-trigger" aria-label={`${a.name} ${roleName(a)} 个人账户`}><AccountAvatar account={a}/><span><strong>{a.name}</strong><small title={roleName(a)}>{roleName(a)}</small></span><ChevronDownIcon size={14}/></button></Popup>
}
