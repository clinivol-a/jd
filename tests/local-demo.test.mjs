import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {once} from 'node:events'
import {createArtifactManager} from '../scripts/local-artifacts.mjs'
import {LocalDemoAuth} from '../scripts/demo-password.mjs'
import {random} from '../server/auth/service.mjs'
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs'
import {createAuthServer} from '../server/auth/http.mjs'
import {adminHandler} from '../server/admin/http.mjs'
import {AdminService} from '../server/admin/service.mjs'
import {demoAccounts,prepareHandoff} from '../server/admin/localDemo.mjs'

test('fresh local demo provides approved examples, device-bound login codes and an editable CT',async()=>{
  await createArtifactManager().withRun('local-demo-accounts',async run=>{
    const origin='http://127.0.0.1:5278',devConsoleKey=random()
    const auth=new LocalDemoAuth({directory:join(run.directory,'auth'),mode:'local',demoMode:true,testConsole:true,smsProvider:async()=>{}})
    auth.seedLocal()
    seedSuperAdmin(auth,{enabled:true})
    const admin=new AdminService({directory:join(run.directory,'admin'),authService:auth,leaderExamples:true})
    await prepareHandoff(admin)
    await prepareHandoff(admin)
    const server=createAuthServer(auth,{origin,devConsoleKey,devConsoleOrigins:[origin],adminHandler:adminHandler(auth,admin,{origin})})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const base='http://127.0.0.1:'+server.address().port
    const device=()=>{
      let cookie=''
      return async (path,data={},status=200,key=devConsoleKey)=>{
        const response=await fetch(base+'/api/'+path,{method:'POST',headers:{
          'X-CliniVol-Dev-Console':key,'X-CliniVol-Request':'1',origin,cookie,'content-type':'application/json'
        },body:JSON.stringify(data)})
        cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie
        const body=await response.json()
        assert.equal(response.status,status,path+' '+(body.error||''))
        return body
      }
    }
    try{
      const first=device()
      await first('auth/dev/demo-accounts',{},404,'bad-key')
      const accounts=await first('auth/dev/demo-accounts')
      assert.equal(accounts.length,12)
      assert.deepEqual(demoAccounts({...auth,mode:'production'}),[])
      assert.deepEqual(demoAccounts({...auth,accounts:auth.accounts.map(a=>({...a,status:'disabled'}))}),[])
      const state=await first('auth/dev/state')
      assert.deepEqual(state.accounts.slice(0,5).map(a=>a.name),['陈屿','李明','周景明','赵启明','林知远'])
      assert.equal(state.accounts.length,auth.accounts.length)
      assert.ok(state.accounts.some(a=>a.status==='pending'))
      assert.ok(state.accounts.every(a=>!('passwordHash' in a)&&!('salt' in a)))
      await first('auth/dev/state',{},404,'bad-key')
      const health=await first('auth/dev/imaging-health')
      assert.ok(health.ready)
      assert.equal(health.instance.length,10)
      assert.equal((await first('auth/dev/imaging-health')).instance,health.instance)
      await first('auth/dev/demo-code',{phone:'13800000999'},403)
      {
        const {setupDemoPassword}=await import('../scripts/demo-password.mjs')
        const secret=process.env.CV_TEST_PASSWORD||('test9'+random())
        await setupDemoPassword(auth.directory,secret)
        const body={phone:accounts[1].phone,password:secret,accepted:true}
        const previous=process.env.CV_HANDOFF_DEMO
        try{
          process.env.CV_HANDOFF_DEMO='1'
          process.env.CV_HANDOFF_DEMO='0'
          await first('auth/login/password',body,401)
          process.env.CV_HANDOFF_DEMO='1'
          await first('auth/login/password',{...body,accepted:false},400)
          await first('auth/login/password',{...body,password:'incorrect'},401)
          await first('auth/login/password',{...body,phone:'13800000999'},401)
          for(const row of accounts){
            const a=auth.accounts.find(a=>a.phone===row.phone)
            const pending=a.activationStatus==='pending'
            const oldHash=a.passwordHash
            const result=await device()('auth/login/password',{...body,phone:row.phone},pending?403:200)
            if(!pending)assert.equal(result.user.id,a.id)
            assert.equal(a.passwordHash,oldHash)
          }
        }finally{
          if(previous===undefined)delete process.env.CV_HANDOFF_DEMO
          else process.env.CV_HANDOFF_DEMO=previous
        }
      }
      for(const row of accounts){
        const call=device(),input={phone:row.phone,purpose:'login'}
        const risk=await call('auth/security/start',input)
        await call('auth/otp/send',{...input,riskPermit:risk.permit})
        const {code}=await call('auth/dev/demo-code',input)
        assert.ok(code)
        assert.equal((await first('auth/dev/demo-code',input)).code,null)
        const {proof}=await call('auth/otp/verify',{...input,code})
        const {user}=await call('auth/login/sms',{proof,accepted:true})
        assert.equal(user.name,row.name)
        if(user.id==='chen-yu'){
          const project=await call('admin/business/reconstruction-project-demo',{parentTaskId:'001'})
          assert.equal(project.demo,true)
          assert.equal(project.materials.length,1)
        }
      }
    }finally{
      admin.shared.imaging.close()
      await new Promise(resolve=>server.close(resolve))
    }
  })
})
