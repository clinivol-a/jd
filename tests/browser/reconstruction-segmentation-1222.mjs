import assert from 'node:assert/strict'
import {join} from 'node:path'
import {withMultiOrder} from '../helpers/ct1221.mjs'

const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
try {
  await withMultiOrder(()=>{}, {bench:async x=>{
    const {p,go,c:context}=await x.browserClient(browser,'engineer',{viewport:{width:1760,height:1000}})
    // Keep this isolated project on the same code revision throughout the test.
    await context.routeWebSocket(/^ws:\/\/127\.0\.0\.1:5278\//,()=>{})
    const errors=[]
    p.setDefaultTimeout(13000)
    p.on('pageerror',e=>errors.push(e.message))
    const dialog=p.locator('.bench-dialog')
    const shot=async name=>{
      await dialog.locator('.t-dialog').screenshot({path:join(x.run.directory,name),animations:'disabled'})
      x.run.keep(name)
    }
    const axial=p.locator('.view-0 .source-slice-canvas')
    const tool=async name=>{
      const inline=p.locator('.reconstruction-tool-slot[data-hidden=false]').getByRole('button',{name,exact:true})
      if(await inline.count())await inline.click()
      else{
        await p.locator('.toolbar-more').click()
        await p.locator('.reconstruction-more').getByRole('button',{name,exact:true}).click()
      }
      await dialog.waitFor()
      await p.waitForTimeout(320)
    }
    const pick=async xIndex=>{
      const box=await axial.boundingBox()
      await axial.click({position:{x:(xIndex+.5)*box.width/88,y:22.5*box.height/44}})
    }
    const apply=async(count,cancel=false)=>{
      await dialog.locator('.bench-form[data-preview-ready=true]').waitFor()
      assert.equal(await dialog.getByText(/预览 · |另一侧 · /).count(),0)
      const box=await dialog.locator('.t-dialog').boundingBox()
      assert.equal(box.width,460)
      assert(box.y+box.height<=p.viewportSize().height)
      assert.equal(await dialog.locator('.bench-form').evaluate(el=>el.scrollWidth-el.clientWidth),0)
      const before=await x.status()
      await dialog.getByRole('button',{name:cancel?'取消':'确定',exact:true}).click()
      await dialog.waitFor({state:'hidden'})
      await p.waitForFunction(n=>document.querySelectorAll('.bench-row').length===n,count)
      const state=await x.status()
      assert.equal(state.masks.length,count)
      assert.equal(state.models.length,0)
      if(cancel)assert.deepEqual(state.masks,before.masks)
      else console.log(state.masks[0].reconstruction.operation.tool,state.masks[0].reconstruction.mask.voxels)
      return state.masks[0]?.reconstruction.mask
    }
    try{
      await go('workspace/'+x.recon.id)
      await axial.waitFor()
      await p.getByRole('button',{name:'分割',exact:true}).first().click()
      await tool('动态区域生长')
      const hint=dialog.locator('.reconstruction-dialog-hint')
      assert.match(await hint.innerText(),/二维切面.*种子点/)
      assert.deepEqual(await hint.evaluate(el=>[getComputedStyle(el).fontSize,getComputedStyle(el).lineHeight,el.nextElementSibling.className]),['14px','22px','bench-form'])
      await pick(62)
      await dialog.getByText('1200 HU',{exact:true}).waitFor()
      await dialog.getByText('1100 至 1300 HU',{exact:true}).waitFor()
      const changed=p.waitForResponse(r=>r.url().endsWith('/reconstruction-mask')&&r.request().postDataJSON().singleSlice)
      await dialog.locator('.t-input-number__increase').last().click()
      await dialog.getByText('1100 至 1301 HU',{exact:true}).waitFor()
      await dialog.getByText('单层（轴状位）').click()
      const single=(await (await changed).json()).mask.voxels
      await shot('dialog-dynamic-grow.png')
      await dialog.getByRole('button',{name:'清除选点'}).click()
      await dialog.getByText('待选取').waitFor()
      assert.equal(await dialog.locator('.bench-form[data-preview-ready=true]').count(),0)
      await pick(62)
      await apply(0,true)
      await tool('动态区域生长')
      await pick(62)
      await dialog.getByPlaceholder('请输入名称').fill('动态生长甲')
      const a=await apply(1)
      assert(single>0&&single<a.voxels)
      assert.equal((await x.status()).masks[0].style.name,'动态生长甲')
      await tool('3D 蒙版擦除')
      await pick(62)
      const b=await apply(1)
      assert(b.voxels<a.voxels)
      await tool('多断层编辑')
      await dialog.getByText('涂抹',{exact:true}).click()
      // A 3 mm brush can bridge the central hole to its rim on this coarse grid.
      const decrease=dialog.locator('.t-input-number__decrease').last()
      await decrease.click()
      await p.waitForTimeout(400)
      await decrease.click()
      await p.waitForTimeout(400)
      assert.equal(Number(await dialog.locator('input').last().inputValue()),1)
      await pick(44)
      const c=await apply(1)
      assert(c.voxels>b.voxels)
      await tool('分离蒙版')
      await pick(44)
      const d=await apply(2)
      assert.equal(d.voxels,c.voxels-b.voxels)
      await p.setViewportSize({width:1366,height:768})
      await p.waitForTimeout(500)
      await tool('布尔操作')
      await dialog.getByPlaceholder('请输入名称').fill('合并甲乙')
      const union=await apply(3)
      assert.equal((await x.status()).masks[0].style.name,'合并甲乙')
      assert.equal(union.sha256,c.sha256)
      await p.setViewportSize({width:1280,height:610})
      await tool('拆分蒙版')
      await dialog.locator('.bench-form[data-preview-ready=true]').waitFor()
      await dialog.getByPlaceholder('请输入名称').first().fill('拆分区域甲')
      await dialog.getByPlaceholder('请输入名称').last().fill('拆分区域甲')
      await dialog.getByText('两份蒙版的名称不能相同。').waitFor()
      await dialog.getByPlaceholder('请输入名称').last().fill('拆分区域乙')
      await shot('dialog-split.png')
      const portion=await apply(5)
      assert.deepEqual((await x.status()).masks.slice(0,2).map(row=>row.style.name),['拆分区域甲','拆分区域乙'])
      await p.setViewportSize({width:1760,height:1000})
      await tool('编辑蒙版')
      // Move the non-modal panel away from the left half of the selected slice.
      const header=await dialog.locator('.t-dialog__header').first().boundingBox()
      await p.mouse.move(header.x+70,header.y+10)
      await p.mouse.down()
      await p.mouse.move(header.x-240,header.y+10,{steps:8})
      await p.mouse.up()
      await pick(23)
      await dialog.locator('.bench-form[data-preview-ready=true]').waitFor()
      await shot('dialog-brush.png')
      const brush=await apply(5)
      const row=(await x.status()).masks[0]
      assert.equal(row.reconstruction.operation.first,row.reconstruction.operation.last)
      assert.equal(row.reconstruction.operation.tool,'sliceBrush')
      assert.equal(row.style.name,'拆分区域甲')
      assert(brush.voxels<portion.voxels)
      assert.deepEqual(errors,[])
      console.log('Seven toolbar operations, cancel and overflow passed.')
    } catch(e){
      console.log((await p.locator('body').innerText()).slice(-780))
      throw e
    }
  }})
} finally {await browser.close()}
