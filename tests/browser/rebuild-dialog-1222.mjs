import {build} from 'esbuild'
import assert from 'node:assert/strict'
// Exercise the dialog against a deterministic bench adapter. The service's
// actual volume processing and project revisions are covered by bench-1222.mjs.
const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const entry = `
import {createRoot} from 'react-dom/client'
import 'tdesign-react/es/style/index.css'
import './src/design-system/tokens.css'
import './src/reconstruction/bench.css'
import {RebuildDialog,isRebuildDialog} from './src/reconstruction/RebuildDialog'
const root=createRoot(document.querySelector('#root'))
window.openTarget=(dialog,hasMask=true)=>{
 window.calls=[]
 const b={dialog,key:'test',seed:[3,4,5],masks:hasMask?[{fileId:'mask',name:'试件'},{fileId:'mask-beta',name:'第二份'}]:[],tab:'对象',models:[{fileId:'model1',name:'试件模型'}],limits:[-1100,1500],histogram:[1,2,3],volume:{modality:'CT'},g:{revision:1},assets:{},
 setPreview:v=>window.preview=v,setError:()=>{},api:async input=>{calls.push(input);return {previewId:'pv',triangles:241,fileId:'mask-1',revision:2}},
 run:async (_,fn)=>fn(),compute:(...v)=>calls.push(v),select:(...args)=>calls.push(args),open:tool=>calls.push(tool), close:()=>{calls.push('close');root.render(null)}}
 if(!isRebuildDialog(dialog))throw Error('unsupported '+dialog)
 root.render(<RebuildDialog b={b} key={dialog}/>)
}`
const bundle=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},jsx:'automatic',minify:true,bundle:true,platform:'browser',outdir:'unused',write:false,define:{'process.env.NODE_ENV':'"production"','import.meta.env.DEV':'false'},logLevel:'error'})
const browser = await chromium.launch({headless:true})
try {
 const p=await browser.newPage({viewport:{width:1366,height:768}})
 p.on('pageerror',err=>console.log('error',err.message))
 p.setDefaultTimeout(8000)
 await p.setContent('<div id="root"></div>')
 for (const file of bundle.outputFiles){
 if (file.path.endsWith('.js'))await p.addScriptTag({content:file.text})
 else await p.addStyleTag({content:file.text})
 }
 const d=p.locator('.rebuild-dialog').last()
 const ok=d.getByRole('button',{name:'确认重建'})
 const preview=async()=>{
  await d.locator('.bench-form[data-preview-ready=true]').waitFor()
  assert.equal(await p.evaluate(()=>window.preview?.asset.previewId),'pv')
  assert.equal(await d.getByText(/蒙版预览 ·/).count(),0)
 }
 const clickAndLog=async()=>{ await ok.click();return await p.evaluate(()=>calls)}
 await p.evaluate(()=>openTarget('骨骼重建',false))
 await preview()
 assert.equal(await d.locator('.bench-form').evaluate(el=>el.scrollWidth-el.clientWidth),0)
 const shape=await d.locator('.t-dialog').first().boundingBox()
 assert(shape.width===460&&shape.y+shape.height<=768)
 await d.getByText('快速',{exact:true}).click()
 const screenshot=async name=>{
   if(process.env.CLINIVOL_QA_DIALOG_DIR)await d.locator('.t-dialog').screenshot({path:process.env.CLINIVOL_QA_DIALOG_DIR+'/'+name+'.png',animations:'disabled'})
 }
 await screenshot('rebuild-target')
 const actions = await clickAndLog()
 assert.equal(actions[2][1],'low')
 assert.deepEqual(actions.map(x=>x.mode),['preview','apply',undefined])
 assert.equal(actions[1].previewId,'pv')
 assert.equal(actions[2][0][0].fileId,'mask-1')
 assert.equal(actions[2][2],2)
 await p.evaluate(()=>openTarget('器官重建',false))
 await d.getByText('器官重建',{exact:true}).waitFor()
 assert.equal(await d.locator('input.t-input__inner').nth(1).inputValue(),'')
 assert(await d.locator('.t-dialog__footer .t-is-disabled').count())
 await d.locator('input.t-input__inner').nth(1).fill('300')
 await preview()
 assert.equal((await clickAndLog())[1].low,300)
 for(const name of ['肺血管重建','支气管重建','腹部器官重建','脊柱与肋骨重建','腹部大血管重建','肺叶重建','皮肤重建','血管重建']){
  await p.evaluate(name=>openTarget(name),name)
  await d.getByText(name,{exact:true}).waitFor()
  await preview()
  const writes = await clickAndLog()
  assert.equal(writes[0].mode,'fetch')
  assert.equal(writes[1][0][0].fileId,'mask')
  assert(writes[1][0][0].name.startsWith(name.slice(0,-2)))
 }
 await p.evaluate(()=>openTarget('肺叶重建'))
 await d.getByText('肺叶重建',{exact:true}).waitFor()
 await preview()
 await d.locator('.t-select').nth(1).click()
 await p.getByText('第二份',{exact:true}).last().click()
 await p.waitForFunction(()=>window.preview?.replace==='mask-beta')
 await d.getByText('精细',{exact:true}).click()
 const writes = await clickAndLog()
 assert.equal(writes.at(-1)[1],'high')
 assert.equal(writes.at(-1)[0][0].fileId,'mask-beta')
 await p.evaluate(()=>openTarget('器官重建'))
 await d.getByText('器官重建',{exact:true}).waitFor()
 await preview()
 await d.locator('.t-select').first().click()
 await p.getByText('种子生长',{exact:true}).last().click()
 await d.locator('input.t-input__inner').nth(1).fill('2000')
 await d.getByText('阈值下限不能大于上限').waitFor()
 await d.locator('input.t-input__inner').nth(1).fill('100')
 await preview()
 const seeds = await p.evaluate(()=>calls)
 assert.equal(seeds.at(-1).tool,'grow')
 assert.deepEqual(seeds.at(-1).point,[3,4,5])
 await d.getByRole('button',{name:'取消'}).click()
 assert.equal((await p.evaluate(()=>calls)).at(-1),'close')
 await p.evaluate(()=>openTarget('Mesh编辑'))
 await d.getByRole('button',{name:'下一步'}).click()
 assert.deepEqual(await p.evaluate(()=>calls),[['对象',['model1']],'编辑轮廓'])
 await p.evaluate(()=>openTarget('Mesh编辑'))
 await d.getByRole('button',{name:'移动',exact:true}).click()
 await screenshot('rebuild-mesh')
 await d.getByRole('button',{name:'下一步'}).click()
 assert.deepEqual(await p.evaluate(()=>calls),[['对象',['model1']],'移动'])
 console.log('Rebuild component branches passed')
}finally{await browser.close()}
