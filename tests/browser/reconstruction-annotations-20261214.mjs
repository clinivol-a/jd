// Run locally against Vite with the same variables as reconstruction-ct-20261214.mjs.
// The screen hits below are specific to this authorized CT, viewport and initial camera.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {withCtOrder} from './reconstruction-ct-20261214.mjs'

const btn=(page,name)=>page.getByRole('button',{name,exact:true})
const overlay='svg.engineering-annotations'
async function checkCenter(page) {
  const svg=page.locator(overlay)
  await svg.locator('[data-selected=true] circle[data-point-index]').first().waitFor()
  await page.waitForTimeout(550)
  const delta=await svg.evaluate(el=>{
    const points=[...el.querySelectorAll('[data-selected=true] circle[data-point-index]')]
    const mean=k=>points.reduce((sum,p)=>sum+Number(p.getAttribute(k)),0)/points.length
    return Math.hypot(mean('cx')-el.clientWidth/2,mean('cy')-el.clientHeight/2)
  })
  assert(delta<1,'focus offset in CSS pixels: '+delta)
  return delta
}

async function verify(x) {
  const expectedHash = process.env.CLINIVOL_QA_CT_SHA256?.trim().toLowerCase()
  assert.match(expectedHash || '', /^[a-f0-9]{64}$/, '请设置 CLINIVOL_QA_CT_SHA256，核对取点脚本使用的授权样本')
  assert(x.source.sha256 === expectedHash, '样本校验失败，请核对授权影像及取点坐标')
  const options={viewport:{width:1600,height:1000}}
  const e=await x.browserClient(browser,'engineer',options),d=await x.browserClient(browser,'doctor',options)
  const p=e.p,q=d.p,errors=[]
  for(const page of [p,q]){
    page.setDefaultTimeout(15000)
    page.on('pageerror',error=>errors.push(error.message))
  }
  async function shot(page,name){
    await page.waitForTimeout(400)
    await page.screenshot({path:join(x.run.directory,name+'.png')})
    x.run.keep(name+'.png')
    console.log(name)
  }
  const canvas=p.locator('[data-working-model] canvas')
  const hit=([x,y])=>canvas.click({position:{x,y}})
  async function mark(point,a,b) {
    await p.getByRole('tab',{name:'测量'}).click()
    await btn(p,'标注点').click()
    await hit(point)
    await p.locator('.series-annotation').first().waitFor()
    await btn(p,'测量距离').click()
    await hit(a)
    await hit(b)
    await p.locator('.series-annotation').nth(1).waitFor()
    await p.locator('.workspace-persistence-saved').waitFor()
    const saved=(await x.status()).model
    assert.deepEqual(saved.annotations.map(a=>a.type),['point','distance'])
    return saved
  }
  async function submitAndOpen(model,version,name) {
    await p.locator('.review-submit-main').click()
    const summary=p.locator('.submission-annotations summary')
    await summary.click()
    assert.match(await summary.textContent(),/2 项/)
    if(version==='V01')await shot(p,'03-submit')
    await btn(p,'确认提交审核').click()
    await p.locator('.result-submission-content').waitFor({state:'hidden'})
    const art=x.results().at(-1)
    assert.equal(art.version,version)
    assert.equal(art.fileHash,model.key)
    assert.deepEqual(art.annotations.map(a=>a.points),model.annotations.map(a=>a.points))
    assert(art.annotations.every(a=>a.resultVersion===version&&a.fileHash===art.fileHash&&a.fileId===art.fileId))
    await d.go('doctor/review/'+art.id+'/'+art.version)
    await q.locator('[data-formal-version="'+version+'"] canvas').waitFor()
    await q.locator('[data-tree-group=delivery] [aria-current=true]').waitFor()
    await q.locator(overlay+' [data-annotation-id]').nth(1).waitFor()
    assert.equal(await q.locator('.review-comments-panel:visible').count(),0)
    await shot(q,name)
    return art
  }
  await e.go('workspace/'+x.recon.id)
  await canvas.waitFor({timeout:60000})
  await p.locator('[data-work-id] button').click()
  await shot(p,'01-tree')
  const first=await mark([266,208],[256,90],[267,150])
  await shot(p,'02-mark')
  await p.reload()
  await canvas.waitFor()
  await p.locator('.series-annotation button').first().click()
  const center={working:await checkCenter(p)}
  const original=await submitAndOpen(first,'V01','04-doctor')
  await btn(q,'审核退回').click()
  await q.locator('.t-dialog:visible textarea').fill('请重新核对阈值与标注位置。')
  await btn(q,'确认退回').click()
  await q.locator('.t-dialog:visible').waitFor({state:'hidden'})
  await p.reload()
  await canvas.waitFor()
  await btn(p,'重建参数').click()
  const field=p.locator('.t-dialog:visible input').last()
  await field.fill('350')
  await field.blur()
  await btn(p,'重新生成').click()
  await p.getByText('42,554',{exact:true}).waitFor({timeout:45000})
  await canvas.waitFor()
  await p.waitForTimeout(500)
  assert.equal(await p.locator('.series-annotation').count(),0)
  const revised=await mark([247,212],[255,58],[259,133])
  assert.notEqual(first.key,revised.key)
  await shot(p,'05-revised')
  const checkDistance=(model)=>p.locator(overlay+' text').filter({hasText:Number(model.annotations[1].value.toFixed(2))+' mm'}).waitFor()
  await p.locator('[data-tree-group=delivery] .series-delivery-row button').click()
  await p.locator('[data-formal-version=V01] canvas').waitFor()
  await checkDistance(first)
  await p.locator('[data-work-id] button').click()
  await canvas.waitFor()
  await checkDistance(revised)
  const second=await submitAndOpen(revised,'V02','06-review')
  await btn(q,'审核通过').click()
  await btn(q,'确认通过').click()
  await q.locator('.t-dialog:visible').waitFor({state:'hidden'})
  await p.reload()
  await p.locator('[data-formal-version=V02] canvas').waitFor()
  await p.getByText('最终成果',{exact:true}).waitFor()
  await shot(p,'07-locked')
  assert.deepEqual(x.results()[0].annotations,original.annotations)
  assert.equal(x.results()[1].locked,true)
  const input=x.tasks()[1].inputArtifact
  assert.equal(input.id,second.id)
  assert.equal(input.fileHash,revised.key)
  await e.go('cad/'+x.cad.id)
  await p.locator('.cad-editor[data-task-id="'+x.cad.id+'"]').waitFor({timeout:30000})
  await p.locator('.cad-viewport .engineering-annotations').waitFor({timeout:30000})
  await p.locator('.cad-load-overlay').waitFor({state:'hidden'})
  const tree=p.locator('[data-node-kind=upstream-annotation] .cad-tree-select')
  await tree.nth(1).click()
  center.cadDistance=await checkCenter(p)
  await checkDistance(revised)
  await shot(p,'08-cad')
  await tree.first().click()
  center.cadPoint=await checkCenter(p)
  await btn(p,'显示').click()
  await shot(p,'09-menu')
  await p.keyboard.press('Escape')
  const visible=()=>p.locator(overlay+' [data-annotation-id]').evaluateAll(es=>es.map(el=>el.getAttribute('aria-label')))
  const toggle=async()=>{
    const item=p.locator('.cad-menu-state').filter({hasText:'上游标注'})
    if(!await item.isVisible())await btn(p,'显示').click()
    await item.click()
    await p.waitForTimeout(200)
    return visible()
  }
  await btn(p,'隐藏标注点').click()
  const visibility={single:await visible(),off:await toggle(),on:await toggle()}
  assert.deepEqual(visibility,{single:['距离测量'],off:[],on:['距离测量']})
  await p.reload()
  await p.locator('.cad-viewport .engineering-annotations [data-annotation-id]').first().waitFor()
  visibility.reload=await visible()
  assert.deepEqual(visibility.reload,visibility.on)
  await btn(p,'显示标注点').click()
  visibility.restored=await visible()
  assert.deepEqual(visibility.restored,['标注点','距离测量'])
  assert.deepEqual(errors,[])
  const versions=x.results().map(({id,version,fileId,fileHash,models,annotations,reviewStatus,locked,submittedAt,reviewedAt})=>
    ({id,version,fileId,fileHash,reviewStatus,locked:!!locked,submittedAt,reviewedAt,threshold:models[0].reconstruction.threshold,
      triangles:models[0].reconstruction.triangles,annotationRevision:models[0].annotationRevision,
      annotations:annotations.map(({id,fileId,fileHash,resultVersion,type,unit,value,createdAt,updatedAt,deliver})=>
        ({id,fileId,fileHash,resultVersion,type,unit,value,createdAt,updatedAt,deliver}))}))
  writeFileSync(join(x.run.directory,'browser.json'),JSON.stringify({order:x.orderId,source:x.source,versions,input,visibility,center,errors},null,2),{mode:0o600})
  x.run.keep('browser.json')
  console.log('PASS',x.orderId,center,visibility)
}

const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  await withCtOrder(async x=>{
    try{await verify(x)}
    catch(error){
      for(const c of browser.contexts())for(const page of c.pages())
        console.warn(page.url(),await page.locator('.cad-load-overlay,[role=alert]').allTextContents())
      throw error
    }
  })
}finally{await browser.close()}
