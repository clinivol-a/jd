import assert from 'node:assert/strict'
import {join} from 'node:path'
import {withMultiOrder} from '../helpers/ct1221.mjs'

const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
try {
 await withMultiOrder(()=>{}, {bench:async x=>{
  const {p,go,c}=await x.browserClient(browser,'engineer',{viewport:{width:1280,height:610}})
  await c.routeWebSocket('ws://127.0.0.1:5278/**',()=>{})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(12000)
  const axial=p.locator('.view-0 .source-slice-canvas')
  const dialog=p.locator('.bench-dialog .t-dialog:visible')
  const ready=()=>dialog.locator('.bench-form[data-preview-ready=true]').waitFor()
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true}).first()
  async function checkLayout(file){
   await p.mouse.move(3,3)
   await p.waitForTimeout(350)
   const metrics=await dialog.evaluate(node=>{
    const body=node.querySelector('.t-dialog__body'),form=node.querySelector('.bench-form')
    const header=node.querySelector('.t-dialog__header').getBoundingClientRect()
    const checkbox=form.querySelector('.t-checkbox').getBoundingClientRect()
    return [node.getBoundingClientRect().bottom<=innerHeight,body.scrollWidth-body.clientWidth,
     form.scrollWidth-form.clientWidth,Math.round(checkbox.left-header.left),checkbox.bottom<=body.getBoundingClientRect().bottom]
   })
   assert.deepEqual(metrics,[true,0,0,0,true],file)
   await dialog.screenshot({path:join(x.run.directory,file),animations:'disabled'})
   x.run.keep(file)
  }
  async function apply(name,tool,count){
   await ready()
   await button('确定',dialog).click()
   await dialog.waitFor({state:'hidden'})
   await p.locator('.bench-layer-name').getByText(name,{exact:true}).waitFor()
   const {masks,models}=await x.status()
   assert.equal(masks.length,count)
   assert.equal(models.length,0)
   assert.equal(masks[0].reconstruction.operation.tool,tool)
   assert(masks[0].reconstruction.mask.voxels>0)
   console.log(name,tool,masks[0].reconstruction.mask.voxels)
   return masks[0]
  }
  await go('workspace/'+x.recon.id)
  await axial.waitFor()
  await button('分割').click()
  await button('新建蒙版').click()
  await ready()
  await dialog.locator('input').first().fill('定制蒙版')
  await checkLayout('mask-create.png')
  await apply('定制蒙版','range',1)
  await button('阈值分割').click()
  await ready()
  const low=dialog.locator('.cv-professional-number input').first()
  await low.fill('1500')
  await low.blur()
  await dialog.locator('.t-alert').waitFor()
  await low.fill('320')
  await low.blur()
  await ready()
  await checkLayout('mask-threshold.png')
  assert.equal((await apply('阈值蒙版','range',2)).reconstruction.operation.low,320)
  await button('区域生长').click()
  await dialog.getByText('待选取').waitFor()
  await dialog.locator('.t-dialog__footer .t-is-disabled').waitFor()
  const box=await axial.boundingBox()
  await axial.click({position:{x:box.width*.78,y:box.height*.5}})
  await ready()
  await checkLayout('mask-grow.png')
  const grown=await apply('生长蒙版','grow',3)
  assert.equal(grown.reconstruction.operation.point.length,3)
  assert.equal(grown.reconstruction.operation.sourceMask,true)
  assert.equal(grown.reconstruction.operation.keepSource,true)
  await p.reload()
  await p.locator('.bench-row').nth(2).waitFor()
  assert.deepEqual(await p.locator('.bench-layer-name>span').allTextContents(),['生长蒙版','阈值蒙版','定制蒙版'])
  assert.deepEqual(errors,[])
  console.log('mask entry points and short viewport passed')
 }})
}finally{await browser.close()}
