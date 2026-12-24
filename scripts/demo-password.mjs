// The local demo password is set by the person running the demo. Nothing is
// committed or copied to the application's user accounts or browser bundle.
import {existsSync,mkdirSync,renameSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {randomBytes,scryptSync} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'

export async function setupDemoPassword(directory,provided,reset=false){
  if(process.env.VERCEL||process.env.NODE_ENV==='production'||process.env.AUTH_PUBLIC_ORIGIN||process.env.ADMIN_AUTH_IMPORT_DIR)return
  const file=join(directory,'.env.demo-password')
  if(existsSync(file)&&!reset)return
  let value=provided
  if(!value&&process.stdin.isTTY){
    const rl=createInterface({input:process.stdin,output:new Writable({write(_c,_e,cb){cb()}}),terminal:true,historySize:0})
    try{
      process.stdout.write('请设置团队约定的本机演示密码（输入不显示，直接回车仅用验证码）：')
      value=await rl.question('')
    }finally{rl.close();console.log()}
  }
  if(!value){console.log('本次未设置新密码，演示账号可使用验证码登录。');return}
  if(!/^(?=.*[a-zA-Z])(?=.*[0-9]).{8,64}$/.test(value))throw Error('请设置 8 至 64 位且包含字母和数字的演示密码。')
  const salt=randomBytes(24).toString('hex')
  const passwordHash=scryptSync(value,salt,32).toString('hex')
  mkdirSync(directory,{recursive:true,mode:0o700})
  const temp=file+'.'+randomBytes(8).toString('hex')
  writeFileSync(temp,JSON.stringify({salt,passwordHash}),{mode:0o600,flag:'wx'})
  renameSync(temp,file)
  console.log('本机演示密码已设置。')
}

import {AuthService} from '../server/auth/service.mjs'
import {demoAccounts} from '../server/admin/localDemo.mjs'

// Only instantiated in the local-only handoff process. Keep the ordinary
// password route, throttling, account checks and session handling.
export class LocalDemoAuth extends AuthService {
  testState(device){
    const state=super.testState(device)
    // Keep the five prototype identities first without changing the stored account order.
    const primary=['chen-yu','li-ming','super-admin','ADM-L01','DOCTOR-DEMO-05']
    const rank=a=>primary.indexOf(a.id)<0?primary.length:primary.indexOf(a.id)
    state.accounts.sort((a,b)=>rank(a)-rank(b))
    if(process.env.CV_HANDOFF_DEMO==='1' && this.directory && !process.env.ADMIN_AUTH_IMPORT_DIR &&
       existsSync(join(this.directory,'.env.demo-password'))){
      const eligible=new Set(demoAccounts(this).map(a=>a.phone))
      for(const row of state.accounts){
        const account=this.accounts.find(a=>a.id===row.id)
        if(eligible.has(row.phone)&&account?.activationStatus!=='pending') row.hasPassword=true
      }
    }
    return state
  }
  passwordLogin(device,body){
    if(process.env.CV_HANDOFF_DEMO==='1' && this.mode==='local' && this.demoMode && this.testConsole &&
       !this.publicOrigin && !process.env.ADMIN_AUTH_IMPORT_DIR && this.directory && body.accepted===true &&
       demoAccounts(this).some(item=>item.phone===body.phone)){
      const matches=this.accounts.filter(a=>a.phone===body.phone)
      const file=join(this.directory,'.env.demo-password')
      if(matches.length===1 && existsSync(file) && this.verifyPassword(JSON.parse(readFileSync(file,'utf8')),body.password)){
        this.assertEnabled()
        return this.login(device,matches[0],'local-demo-password')
      }
    }
    return super.passwordLogin(device,body)
  }
}
