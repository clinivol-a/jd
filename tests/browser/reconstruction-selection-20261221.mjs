import assert from 'node:assert/strict'
import {withMultiOrder} from '../helpers/ct1221.mjs'

const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
try{
  await withMultiOrder(()=>{},{bench:async x=>assert.equal((await x.status()).models.length,2),beforeStart:async x=>{
    const {p,c,go}=await x.browserClient(browser,'engineer',{viewport:{width:1680,height:950}})
    const errors=[],started=[],generated=[]
    p.setDefaultTimeout(15000)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('request',r=>{
      const url=new URL(r.url())
      if(url.pathname.endsWith('/task')&&r.method()==='POST'&&r.postDataJSON().action==='start')started.push(r.postDataJSON())
      if(url.pathname.endsWith('/reconstruction-mask')&&r.method()==='POST'&&r.postDataJSON().tool==='compute')generated.push(r.postDataJSON().seriesId)
      if(url.searchParams.get('seriesId')===x.B.id)errors.push('未选择的序列被读取')
    })
    const task=()=>x.tasks()[0]
    const action=p.getByRole('button',{name:'开始设计',exact:true}).first()
    await go('workspace/'+x.recon.id)
    await go('project/'+x.recon.projectId)
    await action.waitFor()
    assert.equal(task().status,'未开始')
    let fail=true
    await p.route('**/api/admin/business/imaging?*',route=>{
      if(fail&&new URL(route.request().url()).searchParams.get('taskId')===x.recon.id)
        return route.fulfill({status:503,json:{error:'影像读取失败，请重试。'}})
      return route.fallback()
    })
    await action.click()
    await p.getByText('影像读取失败，请重试。',{exact:true}).first().waitFor()
    assert.equal(task().status,'未开始')
    assert.equal(started.length,0)
    assert.equal(generated.length,0)
    fail=false
    await action.click()
    const rows=p.locator('.series-options .series-option')
    const model=p.locator('[data-working-model] canvas:visible').first()
    const quick=async()=>{
      await p.locator('.source-slice-canvas:visible').first().waitFor()
      await p.locator('[data-parts="0"]').waitFor()
      await p.getByRole('button',{name:'重建',exact:true}).first().click()
      await p.getByRole('button',{name:'快速重建',exact:true}).first().click()
      await model.waitFor()
      await p.getByRole('button',{name:'视图',exact:true}).first().click()
    }
    assert.equal(generated.length,0)
    await quick()
    await p.waitForFunction(()=> {
      const tab=document.querySelector('.task-tabs-scroll .global-tab-active')
      return tab && getComputedStyle(tab).backgroundColor==='rgb(232, 245, 240)' &&
        getComputedStyle(tab.querySelector('.global-tab-main')).color==='rgb(13, 122, 93)'
    })
    assert.equal(task().status,'进行中')
    assert.equal(started.length,1)
    assert.equal(await rows.count(),2)
    const list=await rows.allTextContents()
    for(const s of [x.A,x.C])assert(list.some(t=>t.includes(s.name)))
    const id=async()=>p.locator('[data-working-model]').first().getAttribute('data-working-model')
    const first=generated[0]===x.A.id?x.A:x.C
    const second=first.id===x.A.id?x.C:x.A
    const one=await id()
    await rows.filter({hasText:second.name}).click()
    await quick()
    await p.locator('[data-working-model]:not([data-working-model="'+one+'"]) canvas:visible').first().waitFor()
    const two=await id()
    const saved=p.waitForResponse(r=>r.url().endsWith('/reconstruction-project-save')&&r.ok()&&r.request().postDataJSON().view.activeSeries.endsWith(first.id))
    await rows.filter({hasText:first.name}).click()
    await p.locator('[data-working-model="'+one+'"] canvas:visible').first().waitFor()
    await saved
    await p.reload()
    await model.waitFor()
    assert.equal(await rows.count(),2)
    await rows.filter({hasText:second.name}).click()
    await p.locator('[data-working-model="'+two+'"] canvas:visible').first().waitFor()
    assert.deepEqual(generated,[first.id,second.id])
    assert.equal(started.length,1)
    const slice=p.locator('.source-slice-canvas:visible').first()
    const rect=await slice.boundingBox()
    const x0=rect.x+rect.width/2,y0=rect.y+rect.height/2
    const drag=async()=>{
      await p.mouse.move(x0,y0)
      await p.mouse.down({button:'right'})
      await p.mouse.move(x0+30,y0-25,{steps:6})
      await p.mouse.up({button:'right'})
      assert.equal(await p.locator('.bench-menu').count(),0)
    }
    await drag()
    await p.keyboard.down('Control')
    await drag()
    await p.keyboard.up('Control')
    assert((await slice.boundingBox()).width>rect.width)
    const collapse=p.getByRole('button',{name:'收起对象管理',exact:true})
    const webgl=p.locator('[data-working-model] canvas:not(.bench-ruler)').first()
    await webgl.click({position:{x:30,y:40}})
    await collapse.click()
    await collapse.waitFor({state:'hidden'})
    await p.waitForTimeout(600)
    const box=await webgl.boundingBox()
    await p.mouse.click(box.x+.38*box.width,box.y+box.height*.5)
    await collapse.waitFor({timeout:3000})
    console.log('right drag, ctrl zoom, blank click and panel recovery passed')
    assert.deepEqual(errors,[])
    await c.close()
    console.log('通过。加载失败未启动，重试一次启动；A、C 切换和刷新保持两份工作模型，未读取 B。')
  }})
}finally{await browser.close()}
