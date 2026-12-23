// Browser component test. Keep all requests local to this page and simulate slow
// jobs explicitly so tests never compete with the shared QA imaging worker.
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const entry=`
 import {createRoot} from 'react-dom/client'
 import 'tdesign-react/es/style/index.css'
 import './src/design-system/tokens.css'
 import './src/reconstruction/bench.css'
 import {RebuildDialog} from './src/reconstruction/RebuildDialog'
 import MaskSegmentationDialog from './src/reconstruction/MaskSegmentationDialog'
 import {BenchContext} from './src/reconstruction/useBench'
 import {unifiedRequest} from './src/business/unifiedClient'
 const root=createRoot(document.querySelector('#root'))
 const g={revision:1}
 const volume={modality:'CT',remote:{assetId:'fixture',seriesId:'view'},x:8,y:8,z:2,spacing:[1,1,1],windowCenter:0,windowWidth:200}
 const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json'}})
 const models=[
  ['liver','肝脏','器官',[3,1.5]],['pancreas','胰腺','器官',[1.5]],['airways','支气管','支气管',[1.5]],
  ['pulmonary_vessels','肺血管','肺血管',[1.5]],['bone','骨骼','骨骼',[3]],
  ['pulmonary-veins','肺静脉','肺血管',[1.5]],['5-53','肺静脉','血管',[3,1.5]],['2-5','肝脏','腹部器官',[3,1.5]],
 ].map(([id,label,target,resolutions])=>({value:'total:'+id,label,target,resolutions}))
 models.push({value:'fennec:foot',label:'足骨',target:'骨骼',resolutions:[1.5]})
 models.push({value:'onnx:rig',label:'本地测试网络',target:'器官',resolutions:[3]})
 window.calls=[]
 window.aborted=0
 window.fetch=async(url,init)=>{
  if(url.includes('/imaging-plane'))return new Response(new Float32Array(8*8).buffer)
  if(!url.endsWith('/reconstruction-mask'))throw Error('Unexpected network call')
  const input=JSON.parse(init.body)
  calls.push(input)
  if(input.mode==='models'){
   if(window.offline)return json({error:'模型服务未启动'},503)
   return json({modelIds:[],pretrained:window.empty?[]:models})
  }
  if(input.mode==='train')return json({fileId:'mask',samples:256})
  if(input.mode==='preview'){
   if(window.slow)await new Promise((_,reject)=>init.signal.addEventListener('abort',()=>{window.aborted++;reject(new DOMException('Abort','AbortError'))},{once:true}))
   if(window.noDetection)return json({error:'未检出目标'},422)
  }
  return json({previewId:'pv',triangles:241,fileId:'mask-1',revision:2,step:1,mask:{shape:[8,8,2],voxels:1},data:btoa('xxxxxxxxxxxxxxxx'),slice:0,device:'CPU'})
 }
 window.show=(dialog)=>{
  window.calls=[]
  const close=()=>root.render(null)
  const b={dialog,key:'test',taskId:'task',masks:[{fileId:'mask',name:'已核对标注'}],tab:'对象',models:[],limits:[-1100,1500],histogram:[1,2,3],volume,g,assets:{},
   setPreview:v=>window.preview=v,setError:()=>{},api:(input,signal)=>unifiedRequest('reconstruction-mask',input,{signal}),
   run:async (_,fn)=>fn(),compute:(...v)=>calls.push({mode:'compute',v}),close,refresh:()=>{}}
  root.render(['ai','assist'].includes(dialog)?<BenchContext.Provider value={b}><MaskSegmentationDialog volume={volume} taskId="task" tool={dialog} generation={g} onClose={close}/></BenchContext.Provider>:<RebuildDialog b={b} key={dialog}/>)
 }`
const bundle=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},jsx:'automatic',minify:true,bundle:true,platform:'browser',outdir:'unused',write:false,define:{'process.env.NODE_ENV':'"production"','import.meta.env.DEV':'false'},logLevel:'error'})
const browser=await chromium.launch({headless:true})
try{
 const p=await browser.newPage({viewport:{width:1366,height:768}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(5000)
 await p.setContent('<div id="root"></div>')
 for(const file of bundle.outputFiles){
  if(file.path.endsWith('.js'))await p.addScriptTag({content:file.text})
  else await p.addStyleTag({content:file.text})
 }
 const d=p.locator('.t-dialog:visible').last()
 const button=name=>d.getByRole('button',{name,exact:true})
 const select=async (field,label)=>{
  const el=d.locator('label').filter({hasText:field}).locator('.t-select').first()
  await el.click()
  await p.locator('.t-select-option:visible').filter({hasText:label}).last().click()
  await p.locator('.t-select-option:visible').first().waitFor({state:'hidden'})
 }
 const service=d.locator('.mask-service-row')
 async function checkService(name){
  await service.getByText(name,{exact:true}).waitFor()
  await service.getByText('已连接',{exact:true}).waitFor()
  assert(await service.locator('button.t-button--variant-text').getByText('刷新服务').isVisible())
  assert(await service.evaluate(row=>{
   const title=row.previousElementSibling.getBoundingClientRect(),status=row.querySelector('output').getBoundingClientRect()
   return title.bottom<status.top&&Math.abs(title.left-status.left)<1&&row.scrollWidth<=row.clientWidth+1
  }))
 }
 const open=async name=>{
  await p.evaluate(name=>window.show(name),name)
  await button('取消').waitFor()
  assert.equal(await d.locator('.t-dialog__footer .t-button').count(),2)
  assert.equal(await d.locator('.t-dialog__footer .t-button--theme-primary').count(),1)
  await (['ai','assist'].includes(name)?d.getByText('已连接',{exact:true}):button('开始推理')).waitFor()
  assert.equal(await p.evaluate(()=>calls.some(c=>c.mode==='preview')),false)
 }
 async function layout(){
  await button('取消').click({trial:true})
  const box=await d.boundingBox()
  if(await d.locator('.mask-ai-controls').count()){
   const area=await d.locator('.mask-workbench').boundingBox()
   const controls=await d.locator('.mask-ai-controls').boundingBox()
   assert(controls.y+controls.height<=area.y+area.height)
  }
  assert(box.y>=0&&box.y+box.height<=p.viewportSize().height,JSON.stringify(box))
  for(const el of await d.locator('.mask-workbench,.mask-workbench-fields,.bench-form').all())assert(await el.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
 }
 const close=async()=>{await button('取消').click();await d.waitFor({state:'hidden'})}
 try{
  await open('器官重建')
  await layout()
  await select('重建目标','胰腺')
  assert.equal(await d.getByText('快速 3 mm',{exact:true}).count(),0)
  await p.evaluate(()=>window.noDetection=true)
  await button('开始推理').click()
  await d.getByText(/未检出「胰腺」/).waitFor()
  await p.evaluate(()=>window.noDetection=false)
  await button('重新推理').click()
  await button('确认重建').click()
  await p.waitForFunction(()=>calls.some(c=>c.mode==='compute'))
  const writes=await p.evaluate(()=>calls)
  assert.deepEqual(writes.map(c=>c.mode),['models','preview','preview','apply','compute'])
  assert.equal(writes[3].style.name,'胰腺蒙版')
  assert.equal(writes[3].resolution,1.5)
  assert.equal(writes[3].modelId,'total:pancreas')
  assert.equal(writes[3].previewId,'pv')
  await close()
  for(const label of ['肺血管','支气管']){
   await open(label+'重建')
   await d.getByText('精细（专用模型）').waitFor()
   await close()
  }
  await open('骨骼重建')
  await p.evaluate(()=>window.slow=true)
  await button('开始推理').click()
  await p.waitForFunction(()=>calls.some(c=>c.mode==='preview'))
  await close()
  assert.equal(await p.evaluate(()=>window.aborted),1)
  await p.evaluate(()=>window.slow=false)
  await open('assist')
  await checkService('高斯分类器')
  await button('刷新服务').click()
  await p.waitForFunction(()=>calls.filter(c=>c.mode==='models').length===2)
  await checkService('高斯分类器')
  await d.getByText('计算预览',{exact:true}).waitFor()
  assert.equal(await button('推理').count(),0)
  const keySelect=async(name,option,key)=>{
   const group=d.getByRole('radiogroup',{name,exact:true})
   const label=group.locator('.t-radio-button').filter({hasText:option})
   await label.press(key)
   assert.equal(await group.locator('input[type=radio]:checked').count(),1)
   assert(await label.locator('input[type=radio]').isChecked())
  }
  await keySelect('交互工具','套索','Space')
  await keySelect('标记类型','背景 0','Enter')
  await keySelect('交互工具','点选','Enter')
  await keySelect('标记类型','前景 0','Space')
  await close()
  await open('ai')
  await checkService('TotalSegmentator')
  assert.equal(await d.getByPlaceholder('请输入名称').inputValue(),'肝脏蒙版')
  await button('推理').click()
  await d.getByText('已推理 · CPU').waitFor()
  assert.equal(await p.evaluate(()=>calls.at(-1).modelId),'total:liver')
  for(const [entry,id] of [['肺静脉 · 肺血管','total:pulmonary-veins'],['肺静脉 · 血管','total:5-53']]){
   await select('分割目标',entry)
   assert.equal(await d.getByPlaceholder('请输入名称').inputValue(),'肺静脉蒙版')
   await button('推理').click()
   await d.getByText('已推理 · CPU').waitFor()
   assert.equal(await p.evaluate(()=>calls.at(-1).modelId),id)
  }
  await select('分割目标','足骨')
  await checkService('FennecSeg')
  await select('分割方式','支气管')
  await checkService('TotalSegmentator')
  await d.getByText('精细（专用模型）').waitFor()
  await layout()
  await select('分割方式',/^预训练 · 器官$/)
  await select('分割目标','胰腺')
  await button('推理').click()
  await d.getByText('已推理 · CPU').waitFor()
  assert.equal(await p.evaluate(()=>calls.at(-1).modelId),'total:pancreas')
  await select('分割方式','本地模型')
  await checkService('本地测试网络')
  assert(await d.locator('.t-dialog__footer .t-button--theme-primary.t-is-disabled').count())
  await button('推理').click()
  await d.getByText('已推理 · CPU').waitFor()
  assert.equal(await p.evaluate(()=>calls.at(-1).modelId),'onnx:rig')
  await button('训练').click()
  await d.getByText(/已训练 ·/).waitFor()
  await checkService('逻辑回归模型')
  await button('推理').click()
  await d.getByText('已推理 · CPU').waitFor()
  assert.equal(await p.evaluate(()=>calls.at(-1).modelId),'mask')
  await select('分割方式','灰度聚类')
  await checkService('高斯混合模型')
  await button('计算预览').click()
  await button('应用蒙版').click()
  await d.waitFor({state:'hidden'})
  assert.equal(await p.evaluate(()=>calls.at(-1).target),'bright')
  await p.setViewportSize({width:1280,height:610})
  await open('ai')
  await layout()
  await keySelect('推理模式','精细 1.5 mm','Space')
  await keySelect('推理模式','快速 3 mm','Enter')
  await keySelect('推理模式','精细 1.5 mm','Enter')
  await p.evaluate(()=>window.slow=true)
  await button('推理').click()
  await p.waitForFunction(()=>calls.some(c=>c.mode==='preview'))
  assert.equal(await p.evaluate(()=>calls.find(c=>c.mode==='preview').resolution),1.5)
  const resolution=d.getByRole('radiogroup',{name:'推理模式',exact:true})
  assert.equal(await resolution.locator('input[type=radio]:disabled').count(),2)
  await close()
  assert.equal(await p.evaluate(()=>window.aborted),2)
  await p.evaluate(()=>{window.slow=false;window.empty=true})
  await open('ai')
  await d.getByText(/没有可用的预训练目标/).waitFor()
  await p.evaluate(()=>window.offline=true)
  await button('刷新服务').click()
  await d.getByText('模型服务未启动').waitFor()
  await service.getByText('连接失败',{exact:true}).waitFor()
  assert.equal(await service.getByText('已连接').count(),0)
  assert.equal(await button('推理').count(),0)
  await p.evaluate(()=>{window.offline=false;window.empty=false})
  await button('刷新服务').click()
  await checkService('TotalSegmentator')
  await close()
  assert.deepEqual(errors,[])
  console.log('Anatomical target selection, resolution restrictions, retry, abort, fallback and training passed')
 }catch(e){
  console.log((await p.locator('body').innerText()).slice(-850),errors)
  throw e
 }
}finally{await browser.close()}
