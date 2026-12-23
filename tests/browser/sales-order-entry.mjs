// Start the local admin:dev UI on 127.0.0.1:5278 first. Browser traffic
// always goes to this run’s temporary services, never the user's orders.
import { withCtOrder } from './reconstruction-ct-20261214.mjs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { syntheticVolume } from '../../server/business/syntheticVolume.mjs'
import { BusinessService } from '../../server/business/service.mjs'
import { businessDesignPlugin } from '../../server/business/plugin.mjs'
import { salesDemoPlugin } from '../../server/sales-demo.mjs'
import assert from 'node:assert/strict'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
await withCtOrder(async x => {
  const handlers = []
  const vite = { middlewares: { use: fn => handlers.push(fn) } }
  await salesDemoPlugin(x.api, undefined, { loadRecords: async () => ({invites:[],leads:[]}) }).configureServer(vite)
  await businessDesignPlugin({ authOrigin:x.api, lan:false, service:new BusinessService() }).configureServer(vite)
  const helper=createServer((req,res)=>{
    req.headers.host=new URL(x.origin).host
    handlers[0](req,res,()=>handlers[1](req,res,()=>{res.statusCode=404;res.end()}))
  })
  helper.listen(0,'127.0.0.1')
  await once(helper,'listening')
  const browser=await chromium.launch({headless:true})
  try {
    for(const [role,accountId,modes] of [
      ['blank','DEMO-R3-sales-central',['手动录入','报告识别导入','PACS导入']],
      ['south','DEMO-R3-sales-south',['报告识别导入']],
      ['north','LEADER-SALES-NORTH',['PACS导入']],
      ['noScope','review-account-2',[]]
    ]) {
      x.roles[role]=accountId
      await x.login(role)
      const {p,c,go,call}=await x.browserClient(browser,role,{viewport:{width:1740,height:1160}})
      await c.routeWebSocket('ws://127.0.0.1:5278/**',()=>{})
      await c.route(/\/api\/(business-v31|sales-demo)\//,async r=>{
        const u=new URL(r.request().url())
        const response=await r.fetch({url:'http://127.0.0.1:'+helper.address().port+u.pathname+u.search})
        await r.fulfill({response})
      })
      // Cover environments missing secure-context-only Web Crypto features.
      if(role==='blank')await p.addInitScript(()=>{Object.defineProperty(crypto,'randomUUID',{value:undefined});Object.defineProperty(crypto,'subtle',{value:undefined})})
      const directory=await call('directory')
      p.setDefaultTimeout(30000)
      const errors=[]
      p.on('pageerror',e=>errors.push(e.message))
      p.on('response',r=>{
        const path=new URL(r.url()).pathname
        if(role==='noScope' && r.status()===403 && path==='/api/business-v31/start')return
        if(r.status()>=400 && path.startsWith('/api/'))errors.push(r.status()+' '+path)
      })
      const checkOrderUI=async()=>{
        await p.locator('.sales-order-content').waitFor()
        assert.doesNotMatch(await p.locator('body').innerText(),/本机演示|销售测试控制台|填入示例资料|载入示例图片|载入合成 CT/)
      }
      const button=(name,exact=true)=>p.getByRole('button',{name,exact}).first()
      const select=async (placeholder,text)=>{
        await p.getByPlaceholder(placeholder,{exact:true}).click()
        await p.locator('.t-select-option:visible').filter({hasText:text}).last().click()
      }
      await go('sales/orders')
      if(role==='blank')assert.equal((await call('sales')).orders.length,0)
      if(role==='noScope'){
        assert.equal(directory.hospitals.length,0)
        await button('新建订单').click()
        await button('手动录入',false).click()
        await p.getByText(/没有可用的授权医院/).waitFor()
        assert.equal(await p.getByPlaceholder('选择医院').count(),0)
        const denied=await p.evaluate(async()=> (await fetch('/api/business-v31/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'pacs',hospital:'H-A'})})).status)
        assert.equal(denied,403)
        console.log('未授权医院拒绝访问')
      }
      for(const mode of modes){
        await button('新建订单').click()
        await button(mode,false).click()
        await checkOrderUI()
        if(mode==='手动录入'){
          const doctor=directory.orderDoctors[0]
          const hospital=directory.hospitals.find(h=>h.id===doctor.hospitalId)
          await select('选择医院',hospital.name)
          await select('选择科室',doctor.department)
          await select('选择医生',doctor.name)
          assert.equal(await p.getByPlaceholder('填写患者姓名').inputValue(),'')
          await p.locator('.sales-order-form .t-select').last().click()
          await p.locator('.t-select-option:visible').filter({hasText:'女'}).last().click()
          await p.getByPlaceholder('填写18位居民身份证号码').fill('110101199001010015')
          await p.getByPlaceholder('填写患者姓名').fill('手动建单样本')
        }else if(mode==='报告识别导入'){
          const files=await p.evaluate(()=>['资料','报告'].map((text,i)=>{
            const canvas=document.createElement('canvas')
            canvas.getContext('2d').fillText(text,15,30)
            return canvas.toDataURL(i?'image/webp':'image/png').split(',')[1]
          }))
          await p.locator('input[type=file]').first().setInputFiles(files.map((f,i)=>({
            name:i?'test.webp':'test.png',mimeType:i?'image/webp':'image/png',buffer:Buffer.from(f,'base64')
          })))
          await button('开始识别').click()
          await button('下一步').click()
        }else{
          await button('查询检查').click()
          await button('选择检查').click()
          await button('导入数据').click()
          await p.getByText('骨窗重建',{exact:true}).click()
          await button('下一步').click()
        }
        await p.getByPlaceholder('填写患者姓名').waitFor()
        assert(await p.getByPlaceholder('填写患者姓名').inputValue())
        await button('下一步').click()
        await select('选择项目名称','手术导板')
        await p.getByPlaceholder('填写设计需求').fill('仅隔离业务验收使用合成样本')
        await p.locator('.t-date-picker input').first().click()
        const panel=p.locator('.t-date-picker__panel:visible')
        await panel.locator('.t-date-picker__header-controller-year').click()
        await p.locator('.t-select-option:visible').filter({hasText:String(new Date().getFullYear()+1)}).last().click()
        await panel.locator('td:not(.t-is-disabled)').getByText('28',{exact:true}).last().click()
        await button('下一步').click()
        await p.locator('.sales-order-upload').first().waitFor()
        await checkOrderUI()
        if(mode==='手动录入'){
          const chooser=p.waitForEvent('filechooser')
          await button('选择文件').click()
          await (await chooser).setFiles({name:'scan.nii',mimeType:'application/octet-stream',buffer:Buffer.from(syntheticVolume())})
          await p.getByText('scan.nii',{exact:true}).first().waitFor()
        }
        const count=mode==='PACS导入'?2:1
        await p.getByText(new RegExp('已解析 '+count+' 组影像序列，共 '+(count===1?48:72)+' 张')).waitFor({timeout:30000})
        await button('下一步').click()
        const submission=p.waitForResponse(r=>r.url().endsWith('/business/submit'))
        await button('提交订单').click()
        const response=await submission
        const row=await response.json()
        assert(response.ok(),row.error)
        assert.equal(row.status,'待审核')
        assert.equal(row.materials.length,mode==='报告识别导入'?3:count)
        assert(row.materials.every(f=>f.uploadStatus==='completed'&&f.storage==='shared-order'))
        assert.equal(row.ownerSalesId,accountId)
        if(role==='south')assert(row.materials.some(f=>f.name==='test（WebP 转存）.png'))
        await p.waitForURL(/sales\/orders/)
        await p.reload()
        await p.locator('.sales-order-list-card').waitFor()
        await p.locator('.sales-order-list-card').getByText(row.businessNo,{exact:true}).first().waitFor()
        const index=await call('imaging?orderId='+encodeURIComponent(row.id))
        assert.equal(index.status,'completed')
        assert.equal(index.series.length,count)
        assert.equal(index.instanceCount,count===1?48:72)
        const saved=(await call('sales')).orders.find(o=>o.id===row.id)
        assert.equal(saved.status,'待审核')
        assert.equal(saved.businessNo,row.businessNo)
        assert.equal(saved.doctorId,directory.orderDoctors[0].id)
        console.log(role,mode,'已提交并回读',count,'组影像')
      }
      assert.deepEqual(errors,[])
      await c.close()
    }
  }finally{await browser.close();helper.closeAllConnections();helper.close()}
},{customCreate:()=>({}),source:{}})
