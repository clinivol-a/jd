import { qaTools } from '../qaTools'
import {clearCadAccountSession} from '../cad/cadModelSession'
import {PublicOrderResults} from '../sales/business/OrderResults';
import '../sales/business/business.css';
import {lazy,Suspense,useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Button,Dialog,Input,Tag} from 'tdesign-react'
import App from '../App'
import AuthPages,{ScanPhonePage} from './AuthPages'
import {AuthContext} from './AuthContext'
import {authRequest} from './client'
import type {Session} from './client'
import SalesWorkspace from '../sales/SalesWorkspace'
import {SalesInvitePage} from '../sales/SalesInvite'
import {roleName,AccountAvatar} from './AccountMenu'
const ReviewerWorkspace=lazy(()=>import('../business/ReviewerWorkspace'))
const DoctorWorkspace=lazy(()=>import('../doctor/DoctorWorkspace'))
const LeaderWorkspace=lazy(()=>import('../leader/LeaderWorkspace'))
const AdminWorkspace=lazy(()=>import('../admin/AdminWorkspace'))
const DevConsole=qaTools?lazy(()=>import('./DevConsole')):null
const empty:Session={user:null,candidate:null,accounts:[],locked:false,capabilities:{wechat:false,sms:false,scan:false,mode:'unavailable'}}
async function flushWorkspace(){const checks:Promise<boolean>[]=[];window.dispatchEvent(new CustomEvent('clinivol-before-account-change',{detail:{checks}}));if((await Promise.all(checks)).some(v=>!v))throw new Error('工程尚未保存成功，请先处理保存错误。')}
export default function IntegrationRoot(){const [session,setSession]=useState<Session>(empty),[loading,setLoading]=useState(true),[error,setError]=useState(''),[route,setRoute]=useState(location.hash),[logoutOpen,setLogoutOpen]=useState(false),[unlock,setUnlock]=useState(''),[lockError,setLockError]=useState(''),[lockBusy,setLockBusy]=useState(false);const sessionRef=useRef(session);sessionRef.current=session
 const authGeneration=useRef(0),sessionRequest=useRef<AbortController|null>(null),retryTimer=useRef<ReturnType<typeof setTimeout>|null>(null),retryDelay=useRef(500),mounted=useRef(true);
 const cancelRefresh=useCallback(()=>{authGeneration.current++;sessionRequest.current?.abort();if(retryTimer.current){clearTimeout(retryTimer.current);retryTimer.current=null}},[])
 const handoff=location.hash.startsWith('#doctor/assisted/')?location.hash:null; if(handoff)sessionStorage.setItem('clinivol-doctor-assistance-route',handoff)
 const accept=useCallback((next:Session,keepRoute=false)=>{const previous=sessionRef.current.user;if(previous&&!next.user)clearCadAccountSession(previous.id);const scan=location.hash.startsWith('#scan/');if(previous&&previous.id!==next.user?.id&&!location.hash.startsWith('#auth/')&&!scan)sessionStorage.setItem(`clinivol-auth-route:${previous.id}`,location.hash);if(!scan&&!keepRoute){if(next.user&&(!previous||previous.id!==next.user.id||location.hash.startsWith('#auth/')))history.replaceState(null,'',next.user.role==='doctor'?(sessionStorage.getItem('clinivol-doctor-assistance-route')||(sessionStorage.getItem(`clinivol-auth-route:${next.user.id}`)?.startsWith('#doctor/')?sessionStorage.getItem(`clinivol-auth-route:${next.user.id}`):null)||'#doctor/home'):(sessionStorage.getItem(`clinivol-auth-route:${next.user.id}`)||'#home'));else if(!next.user&&next.candidate)history.replaceState(null,'','#auth/status');else if(!next.user&&!location.hash.startsWith('#auth/'))history.replaceState(null,'','#auth/wechat')};sessionRef.current=next;setSession(next);setError('');setRoute(location.hash)},[])
 const refresh=useCallback(async()=>{
  cancelRefresh();const generation=authGeneration.current,controller=new AbortController();sessionRequest.current=controller;
  try{
   const next=await authRequest<Session>('session',undefined,{signal:controller.signal});
   if(!mounted.current||generation!==authGeneration.current)return;
   retryDelay.current=500;
   const explicitAccountEntry=sessionStorage.getItem('clinivol-auth-add-account')==='1';
   const keepRoute=!!sessionRef.current.user&&location.hash.startsWith('#auth/')||explicitAccountEntry||(!sessionRef.current.user&&!!next.user&&!location.hash.startsWith('#auth/')&&!location.hash.startsWith('#scan/'));
   accept(next,keepRoute);setLoading(false);
  }catch(e){
   if(controller.signal.aborted||!mounted.current||generation!==authGeneration.current)return;
   setError((e as Error).message);
   const delay=retryDelay.current;retryDelay.current=Math.min(5000,delay*2);
   retryTimer.current=setTimeout(()=>{retryTimer.current=null;void refresh()},delay);
  }
 },[accept,cancelRefresh]);
 useEffect(()=>{
  mounted.current=true;void refresh();const interval=setInterval(()=>void refresh(),30000),reconnect=()=>void refresh();
  let historyNavigationPending=false
  const hash=(event:Event)=>{
   const cad=document.querySelector<HTMLElement>('.app .cad-editor:not(.fea-editor)'),next=location.hash
   const fea=document.querySelector<HTMLElement>('.app .fea-editor:not(.professional-review-workspace *)')
   // The doctor's read-only CAD review uses DoctorWorkspace's own hashchange listener.
   const doctorNavigation=sessionRef.current.user?.role==='doctor'&&next.startsWith('#doctor/')
   if((cad||fea)&&!doctorNavigation&&/^#(?:admin|leader|reviewer|sales|doctor|auth|scan)(?:\/|$)/.test(next)){
    event.stopImmediatePropagation()
    const previous=import.meta.env.DEV&&fea?.dataset.taskId==='fea-local'?'#fea-local':(fea?'#workspace/':'#cad/')+encodeURIComponent((fea||cad)!.dataset.taskId!)
    history.replaceState(null,'',previous)
    if(historyNavigationPending)return
    historyNavigationPending=true
    const checks:(boolean|Promise<boolean>)[]=[]
    window.dispatchEvent(new CustomEvent(fea?'clinivol-fea-before-leave':'clinivol-cad-before-leave',{detail:{checks}}))
    void Promise.all(checks).then(result=>{if(result.every(Boolean)){history.replaceState(null,'',next);setRoute(next)}}).finally(()=>{historyNavigationPending=false})
    return
   }
   setRoute(next)
  },logout=()=>setLogoutOpen(true);window.addEventListener('hashchange',hash,true);window.addEventListener('popstate',hash,true);window.addEventListener('clinivol-request-logout',logout);window.addEventListener('online',reconnect);window.addEventListener('focus',reconnect);
  const channel=new BroadcastChannel('clinivol-auth-session');channel.onmessage=reconnect;
  return()=>{mounted.current=false;cancelRefresh();clearInterval(interval);channel.close();window.removeEventListener('hashchange',hash,true);window.removeEventListener('popstate',hash,true);window.removeEventListener('clinivol-request-logout',logout);window.removeEventListener('online',reconnect);window.removeEventListener('focus',reconnect)}
 },[refresh,cancelRefresh]);
 const announce=()=>{const c=new BroadcastChannel('clinivol-auth-session');c.postMessage('changed');c.close()}
 const mutate=async(action:string,body:unknown)=>{cancelRefresh();try{const next=await authRequest<Session>(action,body);cancelRefresh();sessionStorage.removeItem('clinivol-auth-add-account');accept(next);announce()}catch(e){void refresh();throw e}}
 const perform=async(action:string,body:unknown)=>{await flushWorkspace();const owner=sessionRef.current.user?.id;await mutate(action,body);if(action==='logout'&&owner)clearCadAccountSession(owner)}
 const auth={session,user:session.user,loading,error,refresh,accept:(s:Session)=>{cancelRefresh();sessionStorage.removeItem('clinivol-auth-add-account');accept(s);setLoading(false);announce()},switchAccount:async(id:string)=>perform('switch',{accountId:id}),switchDoctorDemo:async()=>perform('dev/select-doctor',{}),logout:async()=>perform('logout',{}),addAccount:()=>{void flushWorkspace().then(()=>{if(session.user)sessionStorage.setItem(`clinivol-auth-route:${session.user.id}`,location.hash);sessionStorage.setItem('clinivol-auth-add-account','1');location.hash='auth/wechat'}).catch(e=>setError(e.message))},lock:async()=>mutate('lock',{}),unlock:async(password:string)=>mutate('unlock',{password}),updateProfile:async(profile:{name:string;email:string;avatar?:string})=>mutate('profile',profile)}
 useEffect(()=>{const stored=localStorage.getItem('clinivol-theme-preference');const dark=stored==='dark'||stored==='system'&&matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.setAttribute('theme-mode',dark?'dark':'light');document.documentElement.dataset.theme=dark?'dark':'light'},[])
 useLayoutEffect(()=>{document.documentElement.dataset.authScreen=String(!session.user||session.user.role==='member'&&!session.user.managementRole||route.startsWith('#auth/')||route.startsWith('#scan/'));return()=>{delete document.documentElement.dataset.authScreen}},[session.user?.id,session.user?.role,session.user?.managementRole,route])
 if((import.meta.env.DEV||import.meta.env.VITE_PRESENTATION_DEMO==='1')&&location.pathname==='/order-results')return <PublicOrderResults/>
 if((import.meta.env.DEV||import.meta.env.VITE_PRESENTATION_DEMO==='1')&&location.pathname==='/sales-invite')return <SalesInvitePage/>
 if(loading)return <div className="auth-initial-loading" role="status">{error?<section><p>正在重新连接本地服务…{import.meta.env.DEV&&<span> 请在同一工程运行 pnpm demo，打开终端显示的地址。</span>}</p><Button variant="text" onClick={()=>void refresh()}>重新连接</Button></section>:'正在校验登录状态…'}</div>
 const user=session.user
 return <AuthContext.Provider value={auth}>{route.startsWith('#scan/')?<ScanPhonePage/>:!user||route.startsWith('#auth/')?<AuthPages route={route}/>:route.startsWith('#doctor/assisted/')&&user.role!=='doctor'?<div className="auth-initial-loading"><section><h1>请医生本人确认身份</h1><p>当前为{roleName(user)}账号。请使用被指定的医生账号登录，核对成果版本后作出审核决定。</p><Button theme="primary" onClick={auth.addAccount}>使用医生账号登录</Button>{qaTools&&session.capabilities.doctorDemo&&<Button variant="outline" onClick={()=>void auth.switchDoctorDemo().catch(e=>setError(e.message))}>本机合成演示：切换林知远医生</Button>}{error&&<p role="alert">{error}</p>}</section></div>:user.role==='doctor'?<Suspense fallback={<div className="auth-initial-loading">正在载入医生工作台…</div>}><DoctorWorkspace key={user.id}/></Suspense>:user.role==='member'&&!user.managementRole&&!user.permissions.includes('professional:review')?<AuthPages route="#auth/access-pending"/>:user.permissions.includes('professional:review')&&(route.startsWith('#reviewer')||user.role==='member'&&!user.managementRole)?<Suspense fallback={<div className="auth-initial-loading">正在载入专业审核工作台…</div>}><ReviewerWorkspace key={user.id}/></Suspense>:user.managementRole==='leader'&&(user.role==='member'||route.startsWith('#leader')||route.startsWith('#admin'))?<Suspense fallback={<div className="auth-initial-loading">正在载入工作台…</div>}><LeaderWorkspace key={user.id}/></Suspense>:(user.role==='super_admin'||user.managementRole&&(route.startsWith('#admin')||user.role==='member'))?<Suspense fallback={<div className="auth-initial-loading">正在载入工作台…</div>}><AdminWorkspace key={user.id}/></Suspense>:user.role==='designer'?<App key={user.id}/>:<SalesWorkspace key={user.id}/>}
 {DevConsole&&(!user||route.startsWith('#auth/'))&&<Suspense fallback={null}><DevConsole/></Suspense>}
 <Dialog visible={logoutOpen} header="退出登录" confirmBtn="退出登录" cancelBtn="取消" onClose={()=>setLogoutOpen(false)} onConfirm={()=>void auth.logout().then(()=>setLogoutOpen(false)).catch(e=>setError(e.message))}>确定要退出当前账号吗？{error&&<p role="alert">{error}</p>}</Dialog>
 {user&&session.locked&&!route.startsWith('#auth/')&&<div className="lock-screen"><form className="lock-panel auth-integration-lock" onSubmit={e=>{e.preventDefault();setLockBusy(true);setLockError('');void auth.unlock(unlock).then(()=>setUnlock('')).catch(e=>setLockError(e.message)).finally(()=>setLockBusy(false))}}><img className="auth-lock-brand" src={`/assets/clinivol-logo-${document.documentElement.getAttribute('theme-mode')==='dark'?'dark':'light'}.png`} alt="科立沃"/><div className="auth-lock-person"><AccountAvatar account={user} size={58}/><h2>已锁定</h2><p>{user.name} · {roleName(user)}</p><Tag theme="warning" variant="light">当前账号处于锁定状态</Tag></div><div className="auth-lock-input"><Input type="password" value={unlock} onChange={v=>{setUnlock(v);setLockError('')}} placeholder={session.capabilities.demoUnlock?'请输入数字解锁码':'请输入账号密码'} status={lockError?'error':undefined} tips={lockError||undefined}/></div><Button theme="primary" block type="submit" loading={lockBusy}>解锁并返回</Button></form></div>}
 </AuthContext.Provider>
}
