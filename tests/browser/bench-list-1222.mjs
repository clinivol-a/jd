import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {withMultiOrder} from '../helpers/ct1221.mjs'
const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
try{
 await withMultiOrder(()=>{},{bench:async x=>{
  let revision=0
  for(let i=1;i<=15;i++){
   const args={...x.input,library:true,revision,tool:'range',low:300,high:2500,filter:'all',minVoxels:4,style:{name:'试件 '+i,color:i%2?'#26ae89':'#cc7755',opacity:i%2?.5:.6,visible:i<=2}}
   const api=extra=>x.call('engineer','reconstruction-mask',{...args,...extra})
   const {previewId}=await api({mode:'preview'})
   revision=(await api({mode:'apply',previewId})).revision
  }
  const {p,go,c}=await x.browserClient(browser,'engineer',{viewport:{width:1366,height:768}})
  await c.routeWebSocket('ws://127.0.0.1:5278/**',()=>{})
  p.setDefaultTimeout(15000)
  await go('workspace/'+x.recon.id)
  const rows=p.locator('.bench-row'),button=name=>p.getByRole('button',{name,exact:true}).first()
  const menu=name=>p.locator('.bench-menu').getByText(name,{exact:true}).click()
  const confirm=async()=>{await p.locator('.bench-dialog .t-dialog__footer button').last().click();await p.locator('.bench-dialog').waitFor({state:'hidden'})}
  await rows.nth(14).click()
  await p.locator('.bench-fields').waitFor()
  assert(await p.locator('.bench-list').evaluate(el=>el.scrollTop>0))
  await button('收起属性').click()
  await rows.first().click()
  const eye=rows.first().getByRole('button',{name:/^(隐藏|显示)/})
  const toggle=async()=>{
   const done=p.waitForResponse(r=>r.url().endsWith('/reconstruction-mask')&&r.request().postDataJSON().mode==='style'&&r.ok())
   await eye.click()
   await done
   await p.locator('.bench-hint[role=status]').waitFor({state:'hidden'})
  }
  await toggle()
  await toggle()
  await rows.first().click({button:'right'})
  await menu('重命名')
  await p.locator('.bench-form input').first().fill('试件复核')
  await confirm()
  await rows.getByText('试件复核').waitFor()
  await p.waitForTimeout(650)
  await p.screenshot({path:'docs/reconstruction-1222/16-list.png'})
  console.log('15 masks, scroll, fold, visibility, rename')
  await rows.first().click()
  await rows.nth(1).click({modifiers:['Shift']})
  await rows.first().click({button:'right'})
  await menu('计算零件')
  await p.locator('.bench-calc').getByText('已选 2 / 15',{exact:false}).first().waitFor()
  await p.waitForTimeout(650)
  await p.screenshot({path:'docs/reconstruction-1222/17-batch.png'})
  await confirm()
  await p.waitForFunction(()=>document.querySelectorAll('.bench-row').length===2)
  assert.equal((await x.status()).models.length,2)
  await rows.first().click()
  await button('导出 STL').click()
  await p.locator('.bench-export input').first().fill('模型复核')
  const [file]=await Promise.all([p.waitForEvent('download'),button('开始导出').click()])
  assert.equal(file.suggestedFilename(),'模型复核.stl')
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),button('导入 STL').click()])
  await chooser.setFiles({name:'导入复核.stl',mimeType:'model/stl',buffer:await readFile(await file.path())})
  await rows.getByText('导入复核').waitFor()
  assert.equal((await x.status()).models.length,3)
  console.log('batch calculate, export, import passed')
 }})
}finally{await browser.close()}
