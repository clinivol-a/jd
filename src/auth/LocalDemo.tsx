import {useEffect,useState} from 'react'
import {Button,MessagePlugin} from 'tdesign-react'
import {authRequest} from './client'
import './localDemo.css'

type Account={name:string;label:string;phone:string}
export default function LocalDemo({selected,sms,onChoose}:{selected:string;sms:boolean;onChoose:(phone:string)=>void}){
  const [open,setOpen]=useState(false)
  useEffect(()=>{
    if(!open)return
    const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)}
    window.addEventListener('keydown',close)
    return ()=>window.removeEventListener('keydown',close)
  },[open])
  const [expanded,expand]=useState(false)
  const [pending,download]=useState('')
  async function sample(series:'AB'|'C'){
    download(series)
    try{
      const {archive}=await authRequest<{archive:string}>('dev/demo-ct',{series})
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(archive),c=>c.charCodeAt(0))],{type:'application/zip'}))
      a.download='CliniVol-合成CT-分包'+(series==='AB'?1:2)+'-序列'+series+'.zip'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),10000)
    }catch(e){void MessagePlugin.error((e as Error).message)}
    finally{download('')}
  }
  const [accounts,setAccounts]=useState<Account[]>([])
  const [instance,setInstance]=useState('')
  const [ready,setReady]=useState<boolean>()
  const [error,setError]=useState(false)
  const [attempt,refresh]=useState(0)
  useEffect(()=>{
    if(!open)return
    let live=true
    setReady(undefined)
    setInstance('')
    setError(false)
    void authRequest<Account[]>('dev/demo-accounts',{}).then(rows=>{
      if(live)setAccounts(rows)
    }).catch(()=>{if(live)setError(true)})
    void authRequest<{ready:boolean;instance?:string}>('dev/imaging-health',{}).then(result=>{
      if(live){setReady(result.ready);setInstance(result.instance||'')}
    }).catch(()=>{if(live)setError(true)})
    return ()=>{live=false}
  },[attempt,open])
  return <aside className="cv-demo-launcher" aria-label="本机演示账号">
    {open&&<section className="cv-demo-card" id="cv-demo-accounts">
    <header><strong>演示数据</strong>
      <span role="status">{error?'本机服务连接失败':ready===undefined?'正在检查影像环境…':ready?'影像环境就绪':'影像环境未就绪'}</span>
    </header>
    {(error||ready===false)&&<div className="cv-demo-alert" role="alert">
      {error?'请从同一份工程运行 pnpm demo 并打开终端显示的地址。':'请在工程目录运行 pnpm imaging:setup，完成后重新检查。'}
      <Button size="small" theme="primary" variant="text" onClick={()=>refresh(v=>v+1)}>重新检查</Button>
    </div>}
    {instance&&<p>服务标识 {instance}（重启后更新）</p>}
    <p>{sms?'选择账号并获取验证码，测试码将自动填入。':'选择账号后自动填写手机号，输入演示密码即可登录。待激活账号首次请先切换到验证码登录。'}</p>
    <div className="cv-demo-accounts">
      {accounts.slice(0,expanded?accounts.length:6).map(a=><button key={a.phone} type="button" aria-pressed={selected===a.phone} onClick={()=>{setOpen(false);onChoose(a.phone)}}>
        <span>{a.label}</span><b>{a.name}</b><span>{a.phone}</span>
      </button>)}
      {accounts.length>6&&<button type="button" aria-expanded={expanded} onClick={()=>expand(v=>!v)}>{expanded?'收起其他账号':'更多演示账号'}</button>}
    </div>
    <p><b>试用重建</b>　陈屿登录后在首页点「进入三维重建」。</p>
    {accounts.some(a=>a.name==='李明')&&accounts.some(a=>a.name==='林知远')
      ? <p><b>测试订单</b>　李明建单，选择林知远医生。赵启明受理，陈屿负责重建和 CAD，沈言负责有限元和打印。</p>
      : accounts.length>0&&<p><b>测试订单</b>　江映舟建单，选择郭予衡医生。赵启明受理后分配给林墨舟。</p>}
    <footer>合成 CT 样例　{(['AB','C'] as const).map(key=><Button key={key} size="small" theme="primary" variant="text" disabled={!ready||!!pending} loading={pending===key} onClick={()=>void sample(key)}>下载序列 {key==='AB'?'A、B':'C'}</Button>)}</footer>
    </section>}
    <Button theme="primary" variant="outline" aria-expanded={open} aria-controls={open?'cv-demo-accounts':undefined} onClick={()=>setOpen(v=>!v)}>演示数据</Button>
  </aside>
}
