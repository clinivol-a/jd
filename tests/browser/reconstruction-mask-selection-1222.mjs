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
      const option=async label=>dialog.getByText(label,{exact:true}).first().click()
      const ready=()=>dialog.locator('[data-preview-ready=true]').waitFor()
      const draw=async(points,axis=0)=>{
        const overlay=p.locator('.view-'+axis+' .mask-drawing-layer')
        await overlay.waitFor()
        const {x,y,width,height}=await overlay.boundingBox()
        const move=(pair,steps=1)=>p.mouse.move(x+width*pair[0],y+height*pair[1],{steps})
        await move(points[0]);await p.mouse.down()
        for(const pair of points.slice(1))await move(pair,6)
        await p.mouse.up()
      }
      const stepAside=async()=>{
        const header=await dialog.locator('.t-dialog__header').first().boundingBox()
        await p.mouse.move(header.x+70,header.y+10)
        await p.mouse.down()
        await p.mouse.move(header.x-400,header.y+10,{steps:8})
        await p.mouse.up()
      }
      await tool('新建蒙版')
      const base=await apply(1)
      await tool('区域生长')
      await stepAside()
      const model=p.locator('.view-3 .business-model-viewer canvas:not(.bench-ruler)').first()
      const panel=await model.boundingBox()
      await model.click({position:{x:panel.width*.61,y:panel.height*.54}})
      await ready()
      await apply(1,true)
      await tool('编辑蒙版')
      await stepAside();await option('套索')
      await draw([[.23,.42],[.32,.42],[.32,.56],[.23,.56]])
      await ready();await option('撤销')
      assert.equal(await dialog.locator('[data-preview-ready=true]').count(),0)
      await draw([[.23,.42],[.32,.42],[.32,.56],[.23,.56]])
      const cut=await apply(1)
      assert(cut.voxels<base.voxels)
      await tool('多断层编辑')
      await stepAside();await option('矩形')
      await draw([[.67,.42],[.77,.56]])
      await ready()
      await shot('mask-rectangle.png')
      await apply(1,true)
      await tool('3D 蒙版擦除')
      await stepAside();await option('套索')
      await draw([[.54,.18],[.83,.18],[.83,.84],[.54,.84]],3)
      await ready()
      const eroded=await apply(1)
      assert(eroded.voxels<cut.voxels)
      await tool('拆分蒙版')
      await stepAside();await option('区域标记')
      await draw([[.18,.46],[.18,.52]])
      await option('区域 B')
      await draw([[.35,.46],[.35,.52]])
      await ready();await shot('mask-seed-split.png')
      await apply(3)
      const {masks}=await x.status()
      assert.equal(masks[0].reconstruction.mask.voxels+masks[1].reconstruction.mask.voxels,eroded.voxels)
      assert.deepEqual(errors,[])
      console.log('Lasso, undo, rectangle, 3D erase, seed split passed.')
    } catch(e){
      console.log((await p.locator('body').innerText()).slice(-780),errors)
      await p.screenshot({path:join(x.run.directory,'draw-failure.png')});x.run.keep('draw-failure.png')
      throw e
    }
  }})
} finally {await browser.close()}
