import assert from 'node:assert/strict'
import {join} from 'node:path'
import {withMultiOrder} from '../helpers/ct1221.mjs'

const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
try {
 await withMultiOrder(()=>{}, {bench:async x=>{
  const {p,go,c:context}=await x.browserClient(browser,'engineer',{viewport:{width:1820,height:960}})
  // Keep this isolated project on the same code revision throughout the test.
  await context.routeWebSocket(/^ws:\/\/127\.0\.0\.1:5278\//,()=>{})
  const errors=[]
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>errors.push(e.message))
  const dialog=p.locator('.t-dialog:visible').last()
  const canvas=dialog.locator('.mask-workbench-frame canvas')
  const button=(root,name)=>root.getByRole('button',{name,exact:true})
  const mode=name=>button(p.locator('.workspace-mode-group'),name).click()
  async function open(tool,name){
   const inline=button(p.locator('.reconstruction-tool-slot[data-hidden=false]'),name)
   if(await inline.count())await inline.click()
   else{
    await p.locator('.toolbar-more').click()
    await button(p.locator('.reconstruction-more:visible'),name).click()
   }
   await dialog.locator('[data-mask-tool="'+tool+'"]').waitFor()
   await canvas.waitFor()
   assert.deepEqual(await dialog.locator('.reconstruction-dialog-hint').evaluate(el=>[getComputedStyle(el).fontSize,getComputedStyle(el).lineHeight]),['14px','22px'])
   assert(await dialog.locator('.t-button.t-is-disabled').filter({hasText:'应用蒙版'}).count())
  }
  async function settleSwitches(){
   // TDesign measures the newly selected label in an effect, then moves the
   // indicator. Wait for that layout and the actual transitions before capture.
   await p.mouse.move(2,2)
   await dialog.evaluate(async el=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const animations=[...el.querySelectorAll('.project-view-switch')].flatMap(group=>group.getAnimations({subtree:true}))
    await Promise.allSettled(animations.map(a=>a.finished))
   })
  }
  async function shot(name){
   await settleSwitches()
   await dialog.screenshot({path:join(x.run.directory,name),animations:'disabled'})
   x.run.keep(name)
   const box=await dialog.boundingBox()
   assert(box.y+box.height<=p.viewportSize().height)
   assert.equal(await dialog.locator('.mask-workbench').evaluate(el=>el.scrollWidth-el.clientWidth),0)
  }
  async function checkSwitches(expected){
   const groups=dialog.locator('.mask-preview-field .project-view-switch[role=radiogroup]')
   assert.deepEqual(await groups.evaluateAll(items=>items.map(el=>el.getAttribute('aria-label'))),Object.keys(expected))
   await settleSwitches()
   for(const [name,label] of Object.entries(expected)){
    const group=dialog.getByRole('radiogroup',{name,exact:true}).locator('.t-radio-group--primary-filled')
    const selected=group.locator('.t-radio-button:has(input[type=radio]:checked)')
    assert.equal(await selected.count(),1)
    assert.match(await selected.innerText(),label)
    const layout=await group.evaluate(el=>{
     const style=getComputedStyle(el)
     const block=el.querySelector('.t-radio-group__bg-block')
     const bg=block.getBoundingClientRect()
     const options=Array.from(el.querySelectorAll('.t-radio-button'),button=>{
      const text=button.querySelector('.t-radio-button__label')
      const css=getComputedStyle(text)
      const box=button.getBoundingClientRect()
      const rect=text.getBoundingClientRect()
      return {color:css.color,width:box.width,height:box.height,font:css.fontSize,
        centered:Math.abs(rect.left+rect.right-box.left-box.right)<2&&Math.abs(rect.top+rect.bottom-box.top-box.bottom)<2,
        overflows:button.scrollWidth>button.clientWidth+1||rect.width>button.clientWidth+1,
        checked:button.querySelector('input[type=radio]').checked,
        aligned:['x','y','width','height'].every(key=>Math.abs(box[key]-bg[key])<1)}
     })
     return {options,background:getComputedStyle(block).backgroundColor,height:el.offsetHeight,
       gap:style.gap,padding:style.padding,overflows:el.scrollWidth>el.clientWidth+1}
    })
    assert.equal(layout.height,40)
    assert.equal(layout.padding,'4px')
    assert.equal(layout.gap,'4px')
    assert.equal(layout.background,'rgb(13, 122, 93)')
    assert(!layout.overflows)
    assert.equal(layout.options.length,name==='局部工具'?3:2)
    for(const option of layout.options){
     assert.equal(option.height,32)
     assert.equal(option.font,'14px')
     assert(option.centered&&!option.overflows,name+' '+JSON.stringify(option))
     assert(Math.abs(option.width-layout.options[0].width)<1)
     assert.equal(option.aligned,option.checked,name+' '+JSON.stringify(layout))
     if(option.checked)assert.match(option.color,/^rgba?\(255, 255, 255(, 0\.9)?\)$/)
     else assert.doesNotMatch(option.color,/^rgba?\(255, 255, 255/)
    }
   }
  }
  async function pick(xIndex,yIndex){
   await p.waitForFunction(()=>document.querySelector('.mask-workbench-frame canvas')?.style.cursor==='crosshair')
   await canvas.click({trial:true})
   const box=await canvas.boundingBox()
   await canvas.click({position:{x:(xIndex+.5)*box.width/88,y:(yIndex+.5)*box.height/44}})
  }
  const response=mode=>p.waitForResponse(r=>r.url().endsWith('/reconstruction-mask')&&r.request().postDataJSON().mode===mode)
  async function apply(tool,count,prior){
   const before=await x.status()
   const calculated=response('preview')
   await button(dialog,'计算预览').click()
   const preview=await (await calculated).json()
   assert(preview.mask?.voxels>0&&preview.triangles>0,preview.error||tool)
   await dialog.locator('.t-dialog__footer .t-button--theme-primary:not(.t-is-disabled)').waitFor()
   assert.equal(await dialog.getByText(/个三角面|个体素/).count(),0)
   assert.deepEqual((await x.status()).masks,before.masks)
   const committed=response('apply')
   await button(dialog,'应用蒙版').click()
   const applied=await (await committed).json()
   assert(applied.fileId,applied.error||tool)
   await dialog.waitFor({state:'hidden'})
   const state=await x.status()
   assert.equal(state.masks.length,count)
   assert.equal(state.models.length,0)
   const row=state.masks.find(m=>m.fileId===applied.fileId)
   assert.equal(row.style.color,await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--cv-brand-color-hover').trim()))
   const result=row.reconstruction
   assert.equal(result.operation.tool,tool)
   assert.equal(result.mask.sha256,preview.mask.sha256)
   assert.equal(result.maskVersion,(prior?.maskVersion||0)+1)
   if(prior){
    assert.equal(result.maskId,prior.maskId)
    assert.notEqual(result.mask.sha256,prior.mask.sha256)
   }
   await p.waitForFunction(n=>document.querySelectorAll('.bench-row').length===n,count)
   const selected=p.locator('#bench-'+applied.fileId+' .bench-row[aria-selected=true] .bench-layer-name>span')
   await selected.filter({hasText:row.objectName}).waitFor()
   console.log(tool,result.mask.voxels,result.maskVersion)
   return result
  }
  try{
   await go('workspace/'+x.recon.id)
   await p.locator('.view-0 .source-slice-canvas').waitFor()
   await mode('重建')
   await open('ai','AI 分割')
   await dialog.getByText('已连接',{exact:true}).waitFor()
   // New installations may have anatomical models selected by default.
   if(!await dialog.getByText('高灰度区',{exact:true}).count()){
    await dialog.locator('.mask-preview-field').filter({hasText:'分割方式'}).locator('.t-select').click()
    await p.locator('.t-select-option:visible').filter({hasText:'灰度聚类'}).click()
   }
   await dialog.getByPlaceholder('请输入名称').fill('灰度聚类甲')
   await checkSwitches({分割目标:/高灰度区/})
   await shot('dialog-ai.png')
   const ai=await apply('ai',1)
   assert.equal((await x.status()).masks[0].style.name,'灰度聚类甲')
   await open('ai','AI 分割')
   await button(dialog,'训练').click()
   await dialog.getByText(/已训练 ·/).waitFor()
   await dialog.getByText('精细 1.5 mm',{exact:true}).click()
   await checkSwitches({推理模式:/精细/})
   const inference=response('preview')
   await button(dialog,'推理').click()
   assert.equal((await inference).request().postDataJSON().resolution,1.5)
   await dialog.getByText(/已推理 ·/).waitFor()
   await shot('dialog-ai-trained.png')
   await button(dialog,'取消').click()
   await dialog.waitFor({state:'hidden'})
   await open('assist','AI 辅助分割')
   await pick(23,22)
   assert(await dialog.locator('.t-button.t-is-disabled').filter({hasText:'计算预览'}).count())
   const marking=dialog.getByRole('radiogroup',{name:'标记类型'})
   const motion=await marking.locator('.t-radio-group__bg-block').evaluateHandle(block=>{
    const result={slid:false}
    block.addEventListener('transitionrun',e=>{if(e.propertyName==='left')result.slid=true})
    return result
   })
   await marking.getByText('背景 0',{exact:true}).click()
   await checkSwitches({交互工具:/点选/,标记类型:/背景/})
   assert.equal(await motion.evaluate(result=>result.slid),await p.evaluate(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches))
   await motion.dispose()
   assert.deepEqual(await marking.locator('.t-is-checked').evaluate(el=>{
    const css=getComputedStyle(el)
    return [css.borderWidth,css.outlineStyle,css.boxShadow]
   }),['0px','none','none'])
   await pick(2,2)
   await button(dialog,'清空选点').click()
   assert.equal(await dialog.locator('.mask-workbench-point').count(),0)
   await pick(2,2)
   await dialog.getByText('前景 0',{exact:true}).click()
   await pick(23,22)
   await dialog.getByText('套索',{exact:true}).click()
   const clip=await canvas.boundingBox()
   const move=(x,y)=>p.mouse.move(clip.x+(x+.5)*clip.width/88,clip.y+(y+.5)*clip.height/44,{steps:4})
   await move(19,19)
   await p.mouse.down()
   await move(24,19)
   await move(24,23)
   await move(19,23)
   await p.mouse.up()
   await dialog.locator('polygon[data-fg=true]').waitFor()
   await checkSwitches({交互工具:/套索/,标记类型:/前景/})
   await shot('dialog-assist.png')
   const assist=await apply('assist',2)
   assert.notEqual(ai.maskId,assist.maskId)
   await mode('分割')
   await p.setViewportSize({width:1280,height:610})
   await open('fill','智能填充')
   await dialog.getByText('全局填充',{exact:true}).click()
   await dialog.getByText('孔洞闭合距离（体素）',{exact:true}).waitFor()
   await dialog.getByText('局部填充',{exact:true}).click()
   await checkSwitches({填充范围:/局部填充/,局部工具:/标记孔洞/})
   await dialog.getByText('浏览切片',{exact:true}).click()
   await checkSwitches({填充范围:/局部填充/,局部工具:/浏览切片/})
   assert.equal(await canvas.evaluate(el=>el.style.cursor),'default')
   await dialog.getByText('标记孔洞',{exact:true}).click()
   await pick(44,22)
   await shot('dialog-fill.png')
   await button(dialog,'重置填充').click()
   assert.equal(await dialog.locator('.mask-workbench-point').count(),0)
   await pick(44,22)
   const filled=await apply('fill',2,assist)
   assert(filled.mask.voxels>assist.mask.voxels)
   await open('maskFilter','过滤蒙版')
   await shot('dialog-filter.png')
   const filtered=await apply('maskFilter',2,filled)
   assert.equal(filtered.operation.filter,'median')
   await open('maskFilter','过滤蒙版')
   const before=await x.status()
   for(const name of ['仅保留最大连通区','移除小连通区']){
    await dialog.locator('.mask-filter-control .t-select:not(.t-is-disabled)').click()
    await p.locator('.t-select-option:visible').filter({hasText:name}).click()
    const calculated=response('preview')
    await button(dialog,'计算预览').click()
    assert.equal((await (await calculated).json()).unchanged,true)
    await dialog.getByText('过滤前后蒙版相同，已保留原蒙版。').waitFor()
    assert(await dialog.locator('.t-button.t-is-disabled').filter({hasText:'应用蒙版'}).count())
   }
   await button(dialog,'取消').click()
   await dialog.waitFor({state:'hidden'})
   assert.deepEqual((await x.status()).masks,before.masks)
   assert.deepEqual(errors,[])
   console.log('AI, assisted segmentation, hole fill and median filtering passed.')
  }catch(e){
   console.log((await p.locator('body').innerText()).slice(-650))
   throw e
  }
 }})
}finally{await browser.close()}
