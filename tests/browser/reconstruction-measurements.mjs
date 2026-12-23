import assert from 'node:assert/strict'
import {join} from 'node:path'
import {withMultiOrder} from '../helpers/ct1221.mjs'
const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
try{
 await withMultiOrder(()=>{},{bench:async x=>{
  const {p,c,go}=await x.browserClient(browser,'engineer',{viewport:{width:1920,height:960}})
  await c.routeWebSocket('ws://127.0.0.1:5278/**',()=>{})
  p.setDefaultTimeout(12000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true}).first()
  const mode=name=>button(name,p.locator('.workspace-mode-group')).click()
  const panel=p.locator('.bench'),prompt=panel.locator('.bench-measurement')
  const tab=name=>panel.getByRole('tab',{name,exact:true}).click()
  const cancel=button('取消',prompt)
  const canvas=p.locator('[data-working-model] canvas:not(.bench-ruler)').first()
  const save=async (name,area=panel)=>{
   await p.mouse.move(5,4)
   await area.screenshot({path:join(x.run.directory,name+'.png'),animations:'disabled'})
   x.run.keep(name+'.png')
  }
  const pick=async(dx,dy=0)=>{
   const r=await canvas.boundingBox()
   await p.mouse.click(r.x+r.width*(.5+dx),r.y+r.height*(.5+dy))
  }
  const check=async(name,progress)=>{
   await prompt.getByText(name,{exact:true}).waitFor()
   await prompt.getByText(progress,{exact:true}).waitFor()
   assert.equal(await panel.getByText('在三维模型上添加测量').count(),0)
   const rect=await prompt.boundingBox(),action=await cancel.boundingBox()
   assert.equal(Math.round(rect.x+rect.width-action.x-action.width),16)
   assert(Math.abs((action.y+action.height/2)-(rect.y+rect.height/2))<1)
   assert.equal(await prompt.evaluate(el=>el.scrollWidth>el.clientWidth),false)
  }
  try{
   await go('workspace/'+x.recon.id)
   await p.locator('.view-0 .source-slice-canvas').waitFor()
   await mode('重建')
   await button('快速重建').click()
   await canvas.waitFor()
   await p.locator('.bench-progress').waitFor({state:'hidden'})
   await mode('图像')
   for(const [tool,name,n,target] of [['测量距离','距离测量',2,'蒙版'],['测量角度','角度测量',3,'模型']]){
    const trigger=button(tool)
    if(n===3){
     const handle=await p.getByLabel('调整对象管理面板宽度').boundingBox()
     await p.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2)
     await p.mouse.down()
     await p.mouse.move(handle.x+85,handle.y+handle.height/2,{steps:8})
     await p.mouse.up()
     assert.equal(Math.round((await panel.boundingBox()).width),252)
    }
    await trigger.hover()
    await p.mouse.down()
    const active=()=>trigger.evaluate(el=>getComputedStyle(el).backgroundColor)
    assert.equal(await active(),'rgb(232, 245, 240)')
    await p.mouse.up()
    await check(name,'0 / '+n)
    assert.equal(await active(),'rgb(232, 245, 240)')
    const initial=await cancel.boundingBox()
    if(n===2)await save('distance',p.locator('.workspace-shell'))
    await pick(-.12)
    await check(name,'1 / '+n)
    assert.deepEqual(await cancel.boundingBox(),initial)
    if(n===3){
     await prompt.getByText('请选择角的顶点').waitFor()
     await save('angle')
    }
    await tab(target)
    await prompt.waitFor({state:'detached'})
    assert.equal(await trigger.getAttribute('aria-pressed'),'false')
    assert.equal(await panel.getByRole('tab',{name:target}).getAttribute('aria-selected'),'true')
    await pick(.12)
    // Normal surface selection should now open the object, never continue measuring.
    await panel.getByRole('tab',{name:'模型',selected:true}).waitFor()
    await tab('测量')
    assert.equal(await prompt.count(),0)
    assert.equal(await panel.getByText('在三维模型上添加测量').count(),1)
    await trigger.click()
    await check(name,'0 / '+n)
    await cancel.click()
    assert.equal(await trigger.getAttribute('aria-pressed'),'false')
    await trigger.click()
    await p.keyboard.press('Escape')
    await prompt.waitFor({state:'detached'})
   }
   assert.equal((await x.status()).models.flatMap(m=>m.annotations).length,0)
   for(const [tool,name,n] of [['测量距离','距离测量',2],['测量角度','角度测量',3]]){
    await button(tool).click()
    for(const [index,[dx,dy]] of [[-.12,0],[.12,0],[.12,.04]].slice(0,n).entries()){
     await check(name,index+' / '+n)
     await pick(dx,dy)
    }
    await panel.locator('.bench-layer-name').getByText(name,{exact:true}).waitFor()
   }
   await button('测量距离').click()
   await tab('蒙版')
   await save('mask')
   const results=(await x.status()).models.flatMap(m=>m.annotations)
   assert.equal(results.length,2)
   for(const type of ['distance','angle'])assert(results.some(a=>a.type===type&&a.value>0))
   assert.deepEqual(errors,[])
   console.log('Distance and angle layout, progress, tab exits, Escape, cancel and saved measurements passed')
  }catch(e){
   await save('measurement-failure',p.locator('.workspace-shell'))
   throw e
  }
 }})
}finally{await browser.close()}
