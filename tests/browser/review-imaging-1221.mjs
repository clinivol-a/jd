// Isolated sales → leader UI exercise. Vite serves assets, all API traffic goes to the temporary backend.
import assert from 'node:assert/strict'
import { randomBytes,createHash } from 'node:crypto'
import {createServer,request} from 'node:http'
import { once } from 'node:events'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { readFileSync,writeFileSync } from 'node:fs'
import { createArtifactManager } from '../../scripts/local-artifacts.mjs'
import { AuthService } from '../../server/auth/service.mjs'
import { seedSuperAdmin } from '../../server/admin/seedAccount.mjs'
import { AdminService } from '../../server/admin/service.mjs'
import { createAuthServer } from '../../server/auth/http.mjs'
import { adminHandler } from '../../server/admin/http.mjs'
import { salesDemoPlugin } from '../../server/sales-demo.mjs'
import { businessDesignPlugin } from '../../server/business/plugin.mjs'
import { BusinessService } from '../../server/business/service.mjs'

const vite='http://127.0.0.1:5278'
const dir=process.env.CLINIVOL_CT_PACKAGES||join(homedir(),'Desktop')
const files=['CliniVol-合成CT-分包1-序列AB.zip','CliniVol-合成CT-分包2-序列C.zip'].map(name=>join(dir,name))
const hashes=files.map(file=>createHash('sha256').update(readFileSync(file)).digest('hex')).sort()
assert(!process.env.VERCEL&&process.env.NODE_ENV!=='production')
const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const button=(p,name)=>p.getByRole('button',{name,exact:true})
async function date(p,input){
  await input.click()
  const panel=p.locator('.t-date-picker__panel:visible')
  await panel.locator('.t-date-picker__header-controller-year').click()
  await p.locator('.t-select-option:visible').filter({hasText:String(new Date().getFullYear()+1)}).last().click()
  await panel.locator('td:not(.t-is-disabled)').getByText('28',{exact:true}).last().click()
}
async function salesOrder(p,extra,doctor,hospital,origin){
  const select=async(label,text)=>{
    await p.getByPlaceholder(label,{exact:true}).click()
    await p.locator('.t-select-option:visible').filter({hasText:text}).last().click()
  }
  await p.goto(origin+'/#sales/order-new')
  await select('选择医院',hospital.name)
  await select('选择科室',doctor.department)
  await select('选择医生',doctor.name)
  await p.getByPlaceholder('填写患者姓名').fill(extra?'合成验收甲':'合成验收乙')
  await p.locator('.t-form__item').filter({has:p.locator('.t-form__label').filter({hasText:'性别'})}).locator('.t-select').click()
  await p.locator('.t-select-option:visible').filter({hasText:'女'}).click()
  await p.getByPlaceholder('填写18位居民身份证号码').fill('110101199001010015')
  await button(p,'下一步').click()
  await select('选择项目名称','手术导板')
  await p.getByPlaceholder('填写设计需求').fill('仅隔离测试，检查两份合成影像的分组与审核选择。')
  await p.locator('.t-form__item').filter({has:p.locator('.t-form__label').filter({hasText:'设计阶段'})}).locator('.t-select').click()
  for(const stage of ['CAD设计','有限元分析','3D打印'])await p.locator('.t-select-option:visible').filter({hasText:stage}).click()
  await p.keyboard.press('Escape')
  await date(p,p.locator('.t-date-picker input').first())
  await button(p,'下一步').click()
  await p.locator('input[accept*=".zip"]').first().setInputFiles(files)
  await p.getByText(/已解析 3 组影像序列，共 45 张/).waitFor({timeout:30000})
  if(extra){
    const finished=p.waitForResponse(r=>/uploads\/[^/]+\/complete$/.test(r.url()))
    await p.locator('input[accept*=".txt"]').first().setInputFiles({name:'其他附件.txt',mimeType:'text/plain',buffer:Buffer.from('合成测试附件')})
    assert((await finished).ok())
  }
  await button(p,'下一步').click()
  const submitted=p.waitForResponse(r=>r.url().endsWith('/business/submit'))
  await button(p,'提交订单').click()
  const response=await submitted
  assert(response.ok())
  await p.waitForURL(/sales\/orders/)
  return response.request().postDataJSON().order.id
}
const manager=createArtifactManager()
await manager.withRun('review-imaging-1221',async run=>{
  const auth=new AuthService({directory:join(run.directory,'auth'),mode:'local',demoMode:true,riskEnforced:false})
  auth.seedLocal()
  seedSuperAdmin(auth,{enabled:true})
  const admin=new AdminService({directory:join(run.directory,'admin'),authService:auth,leaderExamples:true})
  const server=createServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const baseHandler=createAuthServer(auth,{origin,adminHandler:adminHandler(auth,admin,{origin})}).listeners('request')[0]
  let middleware,salesMiddleware
  server.on('request',(req,res)=>{
    if(req.url.startsWith('/api/'))return salesMiddleware(req,res,()=>middleware(req,res,()=>baseHandler(req,res)))
    const proxy=request(vite+req.url,upstream=>{
      res.writeHead(upstream.statusCode,upstream.headers)
      upstream.pipe(res)
    })
    proxy.on('error',()=>{res.writeHead(502);res.end()})
    proxy.end()
  })
  const api=origin
  const errors=[]
  let browser,current
  try{
    await businessDesignPlugin({authOrigin:api,service:new BusinessService(),lan:false}).configureServer({middlewares:{use:f=>{middleware=f}}})
    await salesDemoPlugin(api,undefined,{loadRecords:async()=>({leads:[],invites:[]}),saveRecords:async()=>{}}).configureServer({middlewares:{use:f=>{salesMiddleware=f}}})
    browser=await chromium.launch({headless:true})
    const client=async id=>{
      const account=auth.accounts.find(a=>a.id===id)
      const password=randomBytes(20).toString('hex')+'Aa1'
      auth.setPassword(account,password)
      auth.persist()
      const ctx=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true})
      const login=await ctx.request.post(api+'/api/auth/login/password',{headers:{Origin:origin,'X-CliniVol-Request':'1'},data:{phone:account.phone,password,accepted:true}})
      assert.equal(login.status(),200)
      await ctx.routeWebSocket('**/*',()=>{})
      const page=await ctx.newPage()

      page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
      page.setDefaultTimeout(7000)
      return page
    }
    const directory=admin.institutions.snapshot()
    const doctor=directory.doctors.find(d=>d.id==='DEMO-R3-DOCTOR-east')
    const hospital=directory.hospitals.find(h=>h.id===doctor.hospitalId)
    const sales=await client('DEMO-R3-sales-east'),leader=await client(hospital.leaderId)
    const evidence=[]
    for(const extra of [true,false]){
      current=sales
      const id=await salesOrder(sales,extra,doctor,hospital,origin)
      admin.shared.reload()
      const order=()=>admin.shared.state.orders.find(o=>o.id===id)
      assert.equal(order().plannedStages.length,4)
      const index=admin.shared.imaging.view(id)
      assert.deepEqual(index.attachments.map(f=>f.sha256).sort(),hashes)
      assert.deepEqual(index.series.map(s=>s.name),['A - Original Hole','B - Large Hole','C - Small Hole'])
      assert.deepEqual(index.series.map(s=>s.instanceCount),[15,15,15])
      current=leader
      await leader.goto(origin+'/#leader/order/'+id)
      await leader.getByText(/共 2 个原始文件，解析出 3 组影像序列/).waitFor()
      const headings=await leader.locator('.project-page h2').allTextContents()
      assert.deepEqual(headings,['订单概况','医学影像',...extra?['其他附件']:[],'设计阶段','操作记录'])
      const result={files:index.attachments.length,series:index.series.length,images:index.instanceCount,extra,stages:4}
      if(extra)await previewAndAccept(leader,index,order,admin,result,run)
      evidence.push(result)
    }
    assert.deepEqual(errors,[])
    writeFileSync(join(run.directory,'summary.json'),JSON.stringify({hashes,evidence},null,2))
    run.keep('summary.json')
    run.keep('sources.png')
    run.keep('preview.png')
    console.log(JSON.stringify(evidence))
  } catch(err) {
    if(current)console.log((await current.locator('body').innerText().catch(()=>'' )).slice(-500))
    throw err
  } finally {
    await browser?.close()
    admin.shared.imaging.close()
    await new Promise(resolve=>server.close(resolve))
  }
})

async function previewAndAccept(p,index,order,admin,result,run){
  const card=p.locator('.leader-imaging')
  const checks=card.locator('input[type=checkbox]')
  const selected=()=>checks.evaluateAll(nodes=>nodes.map(n=>n.checked))
  assert.deepEqual(await selected(),[false,false,false])
  await button(p,'审核通过并受理').click()
  await p.getByText('请至少选择一组用于三维重建的医学影像。').waitFor()
  await card.getByText('原始文件（2）').click()
  assert.equal(await button(card,'下载').count(),2)
  await card.scrollIntoViewIfNeeded()
  await p.getByText('请至少选择一组用于三维重建的医学影像。').waitFor({state:'hidden'})
  await card.screenshot({path:join(run.directory,'sources.png')})
  await button(card,'查看解析详情').first().click()
  await p.getByText('医学影像解析详情',{exact:true}).waitFor()
  await button(p.locator('.imaging-details-drawer:visible').first(),'关闭').click()
  await p.getByText('医学影像解析详情',{exact:true}).waitFor({state:'hidden'})
  const attachment=p.locator('.leader-attachments').filter({has:p.getByRole('heading',{name:'其他附件'})})
  await button(attachment,'预览').click()
  await p.locator('.admin-order-file-preview').waitFor()
  await p.locator('.t-dialog__close:visible').first().click()
  await p.locator('.admin-order-file-preview').waitFor({state:'hidden'})
  const downloaded=p.waitForEvent('download')
  await button(attachment,'下载').click()
  const saved=await downloaded
  assert.equal(saved.suggestedFilename(),'其他附件.txt')
  assert.equal(readFileSync(await saved.path(),'utf8'),'合成测试附件')
  await button(card,'预览').first().click()
  const modal=p.locator('.imaging-preview-dialog:visible').first()
  const canvas=modal.locator('canvas')
  const fingerprint=()=>canvas.evaluate(c=>c.toDataURL())
  const hashes=[]
  const ready=()=>modal.locator('.imaging-preview-stage[aria-busy=false] canvas:visible').waitFor()
  for(let i=0;i<3;i++){
    if(i)await button(modal,'下一组').click()
    await ready()
    const initial=await fingerprint()
    hashes.push(initial)
    if(i===0){
      const viewport=p.viewportSize()
      for(const size of [{width:620,height:768},{width:680,height:768},viewport]){
        await p.setViewportSize(size)
        await modal.locator('.t-checkbox__label').hover()
        const layout=await modal.locator('.imaging-preview-content').evaluate(el=>{
          const rect=s=>el.querySelector(s).getBoundingClientRect()
          const zoom=rect('.imaging-preview-zoom'),win=rect('.imaging-preview-window')
          const rule=getComputedStyle(el.querySelector('.imaging-preview-window'),'::before')
          return {divider:rule.borderLeftWidth==='1px',inline:Math.abs(zoom.top-win.top)<1,
            gap:rect('.t-checkbox__label').left-rect('.t-checkbox__input').right,
            separation:Math.max(win.left-zoom.right,win.top-zoom.bottom),
            overflow:el.scrollWidth-el.clientWidth}
        })
        assert(Math.abs(layout.gap-8)<0.1,JSON.stringify(layout))
        assert.equal(layout.divider,layout.inline,JSON.stringify(layout))
        assert(layout.separation>=16)
        assert.equal(layout.overflow,0)
      }
      const width=modal.locator('.imaging-preview-window input').first()
      const center=modal.locator('.imaging-preview-window input').last()
      const grays=()=>canvas.evaluate(c=>{
        const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data
        return [...new Set(rgba.filter((_,i)=>i%4===0))].sort((a,b)=>a-b)
      })
      assert.deepEqual(await grays(),[0,255])
      await width.fill('1000')
      await p.getByText('已应用，当前切片与默认显示相同。',{exact:true}).waitFor()
      assert.deepEqual(await grays(),[0,255])
      await width.fill('4400')
      await p.getByText('已应用，当前切片与默认显示相同。',{exact:true}).waitFor({state:'hidden'})
      assert.deepEqual(await grays(),[64,191])
      await center.fill('500')
      await p.getByText('窗位控制亮度。数值越大，画面越暗。',{exact:true}).waitFor()
      assert.deepEqual(await grays(),[41,168])
      await button(modal,'复位').click()
      assert.equal(await fingerprint(),initial)
      await canvas.hover()
      await p.mouse.wheel(0,100)
      await modal.getByText('第 9 / 15 层').waitFor()
      await ready()
      await button(modal,'放大').click()
      await modal.getByText('125%').waitFor()
      const before=await canvas.boundingBox()
      const x=before.x+before.width/2,y=before.y+before.height/2
      await p.mouse.move(x,y)
      await p.mouse.down()
      await p.mouse.move(x+30,y+10,{steps:3})
      await p.mouse.up()
      assert(Math.abs((await canvas.boundingBox()).x-before.x-30)<1)
      const level=modal.locator('.t-input-number input')
      const original=await fingerprint()
      for(const [n,v] of ['6400','-50'].entries()){
        await level.nth(n).fill(v)
        await level.nth(n).press('Enter')
      }
      await p.waitForTimeout(150)
      assert((await fingerprint())!==original,'窗宽窗位改变应更新实际渲染像素')
      await modal.screenshot({path:join(run.directory,'preview.png')})
      await button(modal,'复位').click()
      await modal.getByText('100%').waitFor()
      await p.waitForTimeout(150)
      assert.equal(await fingerprint(),original)
    }
    if(i!==1)await modal.getByText('用于三维重建',{exact:true}).click()
  }
  assert.equal(new Set(hashes).size,3)
  await button(modal,'上一组').click()
  await ready()
  assert.equal(await fingerprint(),hashes[1])
  await p.keyboard.press('Escape')
  await modal.waitFor({state:'hidden'})
  assert.deepEqual(await selected(),[true,false,true])
  await button(p,'审核通过并受理').click()
  await date(p,p.locator('.t-dialog:visible .t-date-picker input'))
  const accepted=p.waitForResponse(r=>r.url().endsWith('/leader-command'))
  await button(p,'确认受理').click()
  assert((await accepted).ok())
  await p.getByText(/订单已受理，已创建/).waitFor()
  await p.reload()
  await card.getByText(/已选择 2 组/).waitFor()
  assert.deepEqual(await selected(),[true,false,true])
  assert.equal(await checks.evaluateAll(nodes=>nodes.every(n=>n.disabled)),true)
  admin.shared.reload()
  const selection=order().imagingSelection
  assert.equal(selection.assetId,index.id)
  assert.equal(selection.orderId,order().id)
  assert.equal(selection.confirmedBy,order().leaderId)
  assert(Number.isFinite(Date.parse(selection.confirmedAt)))
  assert.deepEqual(selection.series,[index.series[0],index.series[2]].map(s=>({id:s.id,attachmentIds:s.attachmentIds})))
  Object.assign(result,{previewed:3,windowReset:true,pan:true,zoom:true,wheel:true,confirmed:['A','C'],persisted:true})
}
