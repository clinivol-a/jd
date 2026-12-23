// Run with CLINIVOL_CT_PACKAGES set to the directory containing both original archives.
import assert from 'node:assert/strict'
import {withMultiOrder} from './helpers/ct1221.mjs'
import {checkShape,mirror,solve,versions} from './helpers/printFlow.mjs'
import {verifyPrint} from './helpers/printFlowCases.mjs'
import {leaderNotifications,dashboardCounts} from '../src/leader/leaderRules.mjs'

const browser=process.argv.includes('--browser')?await (await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')).chromium.launch({args:['--enable-unsafe-swiftshader']}):null
async function openEditor(x,stage){
  const task=x.tasks()[stage],role=['engineer','cad','fea','other'][stage]
  const {p,c,go}=await x.browserClient(browser,role,{viewport:{width:1600,height:980}})
  const canvas=['','.cad-webgl-host canvas','.fea-view-canvas canvas','.fea-view-canvas canvas'][stage]
  const requests=[]
  p.setDefaultTimeout(15000)
  p.on('request',r=>{if(r.url().endsWith('/business/task')&&r.method()==='POST'&&r.postDataJSON().action==='start')requests.push(r.postDataJSON())})
  try{
    const action=p.getByRole('button',{name:'开始设计',exact:true}).first()
    await go('workspace/'+task.id)
    await action.waitFor()
    assert.equal(x.tasks()[stage].status,'未开始')
    assert.equal(requests.length,0)
    await p.reload()
    await action.waitFor()
    if(stage===1){
      await p.locator('.global-header button[aria-label^="通知中心"]').click()
      await p.locator('.cv-notification-row').filter({hasText:'CAD 设计任务已解锁'}).filter({hasText:x.businessNo}).first().click()
      await action.waitFor()
      assert.equal(requests.length,0)
    }
    const url='**/api/admin/business/'+['','result-preview','fea-project','print-project'][stage]+'?*'
    await p.route(url,r=>r.fulfill({status:503,json:{error:'模拟源数据暂不可用，请重试。'}}),{times:1})
    const failure=p.waitForResponse(r=>r.status()===503,{timeout:10000})
    await action.click()
    await failure
    await p.locator('.t-message').first().waitFor()
    assert.equal(requests.length,0)
    assert.equal(x.tasks()[stage].status,'未开始')
    await action.click()
    await p.locator(canvas).first().waitFor()
    const first=x.tasks()[stage].workOpenedAt
    assert(first)
    assert.equal(requests.length,1)
    await p.reload()
    await p.locator(canvas).first().waitFor()
    assert.equal(x.tasks()[stage].workOpenedAt,first)
    assert.equal(requests.length,1)
    console.log('Browser startup and retry passed',role)
  }catch(error){
    console.error('Entry failed',role,(await p.locator('body').innerText()).slice(0,510))
    throw error
  }finally{await c.close()}
}
try {
 await withMultiOrder(async x=>{
  const leader=()=>x.call('leader','leader')
  const notices=data=>leaderNotifications(data.orders,data.tasks,data.events,data.asOf,data.actor.id).filter(n=>n.type==='pending-assignment'&&n.orderId===x.orderId)
  const count=data=>dashboardCounts(data.orders,data.tasks,data.asOf).unassigned
  const admin=async()=> (await x.call('admin','/api/admin/state')).tasks.filter(t=>t.orderId===x.orderId)
  const compareRoles=async()=>{
    const sales=(await x.call('sales','sales')).orders.find(o=>o.id===x.orderId)
    const group=await leader()
    const oversight=await admin()
    assert.equal(sales.businessNo,x.businessNo)
    assert.equal(sales.status,group.orders.find(o=>o.id===x.orderId).status)
    for(const task of x.tasks()){
      const stage=sales.stages.find(s=>s.taskId===task.id)
      const assigned=group.tasks.find(t=>t.id===task.id)
      const managed=oversight.find(t=>t.id===task.id)
      assert.equal(stage.status,task.status)
      assert.equal(assigned.status,task.status)
      assert.equal(managed.status,task.status)
      assert.equal(managed.assignee,task.assignee)
      assert.equal(managed.assignmentPending,assigned.assignmentPending)
      assert.equal(stage.artifactId,task.approvedModel?.id)
      assert.equal(stage.artifactVersion,task.approvedModel?.version)
    }
  }
  const baseline=count(await leader())
  await compareRoles()
  const assertPending=async stage=>{
    await compareRoles()
    const id=x.tasks()[stage].id
    assert.deepEqual(await x.pending(),[id])
    const data=await leader()
    assert.equal(count(data),baseline+1)
    assert.deepEqual(notices(data).map(n=>n.taskId),[id])
    assert.deepEqual(notices(await leader()).map(n=>n.id),notices(data).map(n=>n.id))
    assert.deepEqual((await admin()).filter(t=>t.assignmentPending).map(t=>t.id),[id])
    if(browser){
      const {p,c,go}=await x.browserClient(browser,'leader')
      try{
        p.setDefaultTimeout(10000)
        await go('leader/home')
        await p.getByRole('button',{name:'待分配任务 '+(baseline+1),exact:true}).waitFor()
        const open=()=>p.locator('.global-header button[aria-label^="通知中心"]').click()
        await open()
        const row=p.locator('.cv-notification-row').filter({hasText:x.businessNo}).filter({hasText:'有新的专业任务待分配'})
        await row.click()
        await p.locator('.leader-assignment-row[data-focus="true"][data-stage="'+stage+'"]').waitFor()
        await p.waitForFunction(()=>{
          const row=document.querySelector('.leader-assignment-row[data-focus]')
          if(!row)return false
          const viewport=row.closest('.t-dialog__body').getBoundingClientRect(), box=row.getBoundingClientRect()
          return box.top>=viewport.top+7&&box.bottom<=viewport.bottom-7
        })
        await p.reload()
        await open()
        await row.locator('.cv-notification-sr-only').filter({hasText:'已读'}).waitFor()
        assert.deepEqual(await x.pending(),[id])
      }finally{await c.close()}
    }
    await x.assign(stage)
    const now=await leader()
    assert.equal(count(now),baseline)
    assert.deepEqual(notices(now),[])
    const t=x.tasks()[stage]
    assert.equal(t.status,'未开始')
    assert(!t.workOpenedAt)
    const role=stage===2?'fea':'other'
    const snapshot=await x.call(role,'designer')
    assert.equal(snapshot.events.filter(e=>e.taskId===id&&e.type==='assigned').length,1)
    assert.equal(snapshot.tasks.find(t=>t.id===id).status,'未开始')
    assert.equal((await admin()).find(t=>t.id===id).assignee,x.roles[role])
    assert.deepEqual(await x.pending(),[])
    await compareRoles()
    console.log('Stage ready',stage,id)
  }
  x.schedule=assertPending
  const start=x.start
  if(browser)x.start=stage=>x.tasks()[stage].status==='未开始'?openEditor(x,stage):start(stage)
  assert.deepEqual(notices(await leader()),[])
  assert.equal((await x.unlocks()).length,1)
  const recon=checkShape(x.model,x.source)
  console.log('A+C recovered, V01 returned, V02 approved',x.businessNo,recon)
  const {object,metrics}=await mirror(x,x.approved,x.model)
  const cad={...checkShape(object.model,x.source),operation:'mirror-reference',metrics}
  const fea=await solve(x,object)
  console.log('FEA result',fea.metrics)
  const summary={orderId:x.orderId,versions:versions(x).filter(v=>v.locked),cad,fea:fea.metrics}
  const evidence=new Map()
  await verifyPrint({...x,summary,object,feaPdf:fea.pdf},evidence)
  assert.deepEqual(await x.pending(),[])
  assert.deepEqual(notices(await leader()),[])
  const proof=JSON.parse(evidence.get('manifest.json'))
  const print=x.tasks()[3]
  const execution=await x.call('other','print-execution?taskId='+print.id)
  assert.equal(execution.resultId,proof.resultId)
  assert.equal(execution.version,proof.version)
  assert.equal(execution.fileHash,proof.verification.sha256)
  assert.equal(execution.jobs.length,0)
  const designer=(await x.call('other','designer')).tasks.find(t=>t.id===print.id)
  assert.equal(designer.printExecution.status,'awaiting-production')
  console.log('Approved G-code is pinned in production; no device job',execution.version)
  await compareRoles()
  assert((await admin()).every(t=>t.status==='已完成'))
  for(const t of x.tasks()){
    const data=await x.call(['engineer','cad','fea','other'][t.stage],'designer')
    const starts=data.events.filter(e=>e.taskId===t.id&&e.type==='started')
    assert.equal(starts.length,1)
    assert.equal(starts[0].at,t.workOpenedAt)
  }
  console.log('Passed',x.orderId,JSON.parse(evidence.get('manifest.json')).stats,JSON.parse(evidence.get('flow.json')).productionStatus)
 })
} finally {await browser?.close()}
