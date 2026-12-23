import {withToolbarFixture} from './helpers/reconstructionToolbarFixture.mjs'
import {join} from 'node:path'
import {writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
// Private CT acceptance never writes screenshots, logs with patient fields, or video evidence.
const privateCT=process.env.CV_TOOLBAR_CT_ZIP
const evidence=privateCT?undefined:process.env.EVIDENCE
if(evidence)mkdirSync(evidence,{recursive:true})
await withToolbarFixture(async({task,apiOrigin,directory,headers,designer})=>{
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:2280,height:920},acceptDownloads:true})
const errors=[]
const calls=[]
page.setDefaultTimeout(privateCT?12500:9000)
page.on('framenavigated',f=>{if(f===page.mainFrame())console.log('navigated',f.url())})
page.on('pageerror',e=>{console.error(e.message.slice(0,200));errors.push(e.message)})
page.on('dialog',async d=>{console.log(d.message());await d.accept()})
try{
await page.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:5278'?r.continue():r.abort())
await page.route('**/api/**',async route=>{
 const req=route.request()
 const target=new URL(req.url())
 const h={...req.headers()}
 for(const [k,v] of Object.entries(headers))h[k.toLowerCase()]=v
 try{
  const response=await route.fetch({url:apiOrigin+target.pathname+target.search,headers:h})
  if(!privateCT&&!response.ok())console.log(target.pathname,response.status(),(await response.text()).slice(0,155))
  calls.push([target.pathname.split('/').at(-1),response.status()])
  await route.fulfill({response})
 }catch(e){if(!page.isClosed()){console.log('QA request failed',target.pathname);await route.abort().catch(()=>{})}}
})
await page.route('**/src/main.tsx*',r=>r.fulfill({contentType:'application/javascript',body:'window.started=true'}))
await page.goto('http://127.0.0.1:5278/',{waitUntil:'domcontentloaded'})
await page.evaluate(async({task,designer})=>{
 const [react,dom,auth,app]=await Promise.all(['/node_modules/.vite/deps/react.js','/node_modules/.vite/deps/react-dom_client.js','/src/auth/AuthContext.tsx','/src/App.tsx'].map(s=>import(s)))
 await Promise.all(['/node_modules/tdesign-react/es/style/index.css','/src/index.css','/src/design-system/tokens.css','/src/design-system/components.css','/src/design-system/stageCards.css'].map(s=>import(s)))
 const {createElement:h,useState}=react.default
 const root=dom.default.createRoot(document.getElementById('root'))
 const noop=()=>{}
 const user={...designer,role:'designer',department:'设计部',employeeId:'TEST',avatar:'',phone:'',email:''}
 function Test(){
  const [mode,onModeChange]=useState('ai'),[series,onSeriesChange]=useState(''),[dirty,setDirty]=useState(false),[exit,setExit]=useState(false)
  const [theme,setTheme]=useState('light')
  document.documentElement.dataset.theme=theme
  document.documentElement.setAttribute('theme-mode',theme)
  document.documentElement.style.colorScheme=theme
  const onExit=async()=>{
    const checks=[]
    window.dispatchEvent(new CustomEvent('clinivol-reconstruction-before-leave',{detail:{checks}}))
    if((await Promise.all(checks)).every(Boolean))setExit(true)
  }
  return h(auth.AuthContext.Provider,{value:{user,session:{accounts:[user],capabilities:{},user}}},h('div',{className:'app',style:{'--layout-sidebar-width':'220px'}},
    h(app.GlobalHeader,{theme,onThemeToggle:()=>setTheme(theme==='light'?'dark':'light'),screen:{kind:'workspace',taskId:task.id},openTabs:[task.id],tasks:[task],user:{...user,role:'工程设计师'},unreadCount:0}),
    h('div',{className:'content-stage'},exit?'已退出工程':h(app.Workspace,{task,dirty,mode,activeSeriesId:series,comments:[],reviewFocus:null,reviewResetEnabled:false,onReviewFocusConsumed:noop,onUpdateComment:noop,onResetReview:noop,onSeriesChange,onModeChange,onDirty:()=>setDirty(true),onSave:()=>{setDirty(false);return true},onSubmit:noop,onSubmitSalesperson:noop,onExit}))))
 }
 root.render(h(Test))
},{task,designer})
const wait=ms=>page.waitForTimeout(ms)
const loc=selector=>page.locator(selector)
const clickText=(text,scope=page)=>scope.getByText(text,{exact:true}).filter({visible:true}).first().click()
const mode=async label=>{await clickText(label,loc('.workspace-mode-group'));await wait(100)}
const tool=id=>loc('.reconstruction-tools [data-tool-id="'+id+'"]:visible')
const click=async id=>{await tool(id).click();await wait(90)}
const shot=async(name,sel)=>{
 if(!evidence)return
 await page.mouse.move(200,320)
 await wait(300)
 await (sel?loc(sel):page).screenshot({path:join(evidence,name+'.png'),animations:'disabled'})
}
const buttons=()=>loc('.reconstruction-tools .context-tool:visible').allTextContents()
const model=loc('.view-3 .business-model-viewer canvas:visible').first()
await model.waitFor({timeout:20000})
await wait(450)
console.log('initial',await buttons())
const dialog=loc('.t-dialog:visible').first()
const loadFile=async (id,name)=>{
 await mode('文件')
 await click(id)
 await dialog.locator('input[type=file]').setInputFiles(name===privateCT?name:join(directory,name))
 await clickText(id==='open'?'打开':'创建工程',dialog)
 await dialog.waitFor({state:'hidden',timeout:45000})
 await wait(550)
 await model.waitFor({timeout:25000})
 await wait(520)
 assert.match(await loc('.workspace-status').innerText(),/本机工程/)
 assert.ok(await loc('.review-submit-main').isDisabled())
 console.log(id,'local model loaded')
}
if(privateCT)await loadFile('dicom',privateCT)
if(!privateCT){
const board=async(family=false)=>{
 const count=await page.evaluate(async family=>{
  const [react,dom,actions,medical]=await Promise.all(['/node_modules/.vite/deps/react.js','/node_modules/.vite/deps/react-dom_client.js','/src/reconstruction/ReconstructionTools.tsx','/src/design-system/MedicalToolIcon.tsx'].map(s=>import(s)))
  const host=document.createElement('aside')
  host.id='icons'
  host.style.cssText='position:fixed;left:0;top:0;width:1180px;background:var(--cv-bg-color-container);color:var(--cv-text-color-primary);z-index:3000;padding:32px 40px'
  document.body.append(host)
  const h=react.default.createElement
  const d=actions.additions
  const items=family?[
    {label:'新建蒙版',icon:medical.NewMaskIcon},d.maskFilter,{label:'编辑蒙版',icon:medical.EditMaskIcon},
    {label:'3D 蒙版擦除',icon:medical.EraseMask3DIcon},{label:'分离蒙版',icon:medical.SeparateMaskIcon},
    {label:'拆分蒙版',icon:medical.MaskSplitIcon},{label:'蒙版阴影',icon:medical.MaskShadowIcon},
    {label:'蒙版体积与统计',icon:medical.VolumeStatisticsIcon},d.assist,d.ai,d.filter,{label:'四角信息显隐',icon:medical.CornerInfoIcon},
  ]:[d.orient,d.organize,d.crop,d.maskFilter,d.assist,d.ai,{label:'Mesh 编辑',icon:medical.MeshEditIcon},d.filter,
    {label:'新建蒙版',icon:medical.NewMaskIcon},{label:'阈值分割',icon:medical.ThresholdMaskIcon},{label:'区域生长',icon:medical.GrowRegionIcon},d.fill,
    {label:'3D 蒙版擦除',icon:medical.EraseMask3DIcon},{label:'多断层编辑',icon:medical.MultiSliceEditIcon},
    {label:'分离蒙版',icon:medical.SeparateMaskIcon},{label:'快速重建',icon:medical.QuickRebuildIcon}]
  const big={width:64,height:64}
  dom.default.createRoot(host).render(h('div',{},
    h('header',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',paddingBottom:22,borderBottom:'2px solid var(--cv-brand-color)'}},
     h('strong',{style:{fontSize:20}},'三维重建  ·  专业工具图标'),
     h('span',{style:{color:'var(--cv-text-color-secondary)'}},'CliniVol     /     20 px  ·  64 px')),
    h('section',{style:{display:'grid',gridTemplateColumns:'repeat(4,1fr)'}},items.map(({label,icon:Icon})=>h('article',{key:label,style:{padding:'26px 0 22px',textAlign:'center',borderBottom:'1px solid var(--td-border-level-1-color)'}},
     h('div',{style:{display:'flex',alignItems:'center',gap:24,justifyContent:'center',marginBottom:14}},h(Icon,{size:20}),h(Icon,{size:24,style:big})),label
    )))
  ))
  return items.length
 },family)
 await wait(340)
 const sizes=await loc('#icons article svg').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().width))
 assert.equal(sizes.length,count*2)
 assert.ok(sizes.every((width,i)=>width===(i%2?64:20)),JSON.stringify(sizes))
 await shot(family?'mask-icons':'icons','#icons')
 await loc('#icons').evaluate(el=>el.remove())
}
await board()
await board(true)
const segmentIcon=loc('.workspace-mode-button [data-medical-icon="mask-region"]')
assert.equal(await segmentIcon.locator('rect').count(),0)
assert.equal(await segmentIcon.locator('path').count(),3)
const maskOutlines=new Set()
const maskActions=new Set()
const categories=['文件','重建','视图','图像','分割']
assert.deepEqual(await loc('.workspace-mode-button').allTextContents(),categories)
const toolbar=loc('.reconstruction-tools')
const checkWidth=async()=>{
 const width=await toolbar.evaluate(el=>[el.clientWidth,el.scrollWidth,el.closest('.professional-toolbar').clientHeight])
 assert.ok(width[1]<=width[0]+1,'toolbar overflow '+width)
 assert.equal(width[2],57)
}
for(const [i,name] of categories.entries()){
 await mode(name);await checkWidth()
 assert.equal((await buttons()).length,[6,12,15,14,13][i])
 const masks=await toolbar.locator('.context-tool:visible').filter({hasText:'蒙版'}).evaluateAll(nodes=>nodes.map(n=>{
  const svg=n.querySelector('svg')
  const {width,height}=svg.getBoundingClientRect()
  return [svg.querySelector('path')?.getAttribute('d'),svg.innerHTML,width,height]
 }))
 for(const [outline,action,width,height] of masks){
  assert.ok(outline)
  maskOutlines.add(outline)
  assert.deepEqual([width,height],[20,20])
  maskActions.add(action)
 }
 await shot(['file','rebuild','views','image','segment'][i])
}
assert.equal(maskOutlines.size,1,'mask tools should share one contour')
assert.equal(maskActions.size,8,'mask commands should have eight distinct symbols')
const inspect=async(theme)=>{
 await mode('视图')
 const target=tool('link')
 const style=el=>el.evaluate(n=>{const s=getComputedStyle(n);return [s.color,s.backgroundColor,s.outlineWidth,s.opacity]})
 await page.mouse.move(200,320)
 const normal=await style(target)
 await target.hover()
 const hover=await style(target)
 await page.mouse.down()
 const pressed=await style(target)
 await page.mouse.up()
 await wait(140)
 const active=await style(target)
 await page.keyboard.press('Tab')
 const focus=await style(tool('reset'))
 const disabled=await style(loc('.reconstruction-tools .context-tool:disabled:visible').first())
 assert.notEqual(normal[1],hover[1]);assert.notEqual(pressed[1],hover[1]);assert.notEqual(active[1],normal[1])
 assert.notEqual(focus[2],'0px')
 assert.equal(disabled[3],'1')
 console.log(theme,'states',normal,hover,pressed,active,focus,disabled)
 await shot('states-'+theme,'.professional-toolbar')
 await click('link')
}
await inspect('light')
await loc('.header-icon').first().click()
await inspect('dark')
await loc('.header-icon').first().click()
await wait(800)
await page.setViewportSize({width:1280,height:800})
await mode('视图')
const more=loc('.toolbar-more:visible')
await more.click()
await checkWidth()
await loc('.reconstruction-more button:disabled').first().waitFor()
await shot('more-light')
assert.ok(await loc('.reconstruction-more button:disabled').count()>0)
await more.click()
await loc('.header-icon').first().click()
await page.setViewportSize({width:1024,height:768})
await mode('图像')
await checkWidth()
await more.click()
await loc('.reconstruction-more:visible [data-tool-id="projection"]').click()
await shot('more-dark')
await clickText('正交投影',loc('.reconstruction-more'))
await wait(450)
await loc('.header-icon').first().click()
await page.setViewportSize({width:1920,height:900})
await mode('视图')
await wait(500)
console.log('5 modes; more OK')
}else{
await page.setViewportSize({width:1920,height:900})
await mode('视图');await wait(450)
}
const cube=loc('.view-3 .cv-viewcube').first()
const pose=()=>cube.getAttribute('data-quaternion')
const original=await pose()
const options=async(id,name)=>{await click(id);await clickText(name,loc('body'));await wait(500)}
await options('viewpoint','前视图')
assert.notEqual(original,await pose())
console.log("camera front OK")
await click('navigation')
assert.equal(await loc('.view-3 .cv-viewcube:visible').count(),0)
await click('navigation')
await click('locate')
await wait(150)
console.log('empty target',await loc('.t-message').allTextContents())
await loc('[data-work-id]>button').first().click()
await click('locate')
await click('link')
const slice=loc('.view-0 .source-slice-canvas')
const hash=c=>c.evaluate(canvas=>{
 let text=canvas.toDataURL();let h=0
 for(const ch of text)h=(Math.imul(h,31)+ch.charCodeAt(0))|0
 return h
})
const slices=()=>loc('.source-slice-controls>span:first-child').allTextContents()
const point=async (el,x,y)=>{
 const box=await el.boundingBox()
 await page.mouse.click(box.x+x*box.width,box.y+y*box.height)
}
const initialSlices=await slices();console.log('before',initialSlices)
await point(slice,.64,.74)
await wait(420)
const linked=await slices()
console.log('linked',linked)
assert.notEqual(linked[1],initialSlices[1])
assert.notEqual(linked[2],initialSlices[2])
await shot('linked')
await click('reset');await wait(280)
assert.deepEqual(await slices(),initialSlices)
await click('link')
await mode('图像')
const raw=await hash(slice)
await click('filter'); await wait(400)
const preview=await hash(slice)
assert.notEqual(raw,preview)
await shot('filter')
await clickText('应用',loc('.source-filter-actions'))
await wait(320)
assert.equal(preview,await hash(slice))
await click('filter');await clickText('重置',loc('.source-filter-actions'));await wait(320)
assert.equal(raw,await hash(slice))
await options('projection','透视投影')
const persp=await hash(model)
await options('projection','正交投影')
const ortho=await hash(model)
assert.notEqual(persp,ortho)
await click('triangles')
await wait(320)
const wire=await hash(model)
assert.notEqual(wire,ortho)
await shot('wire')
await click('triangles');await wait(320)
assert.equal(ortho,await hash(model))
console.log({raw,preview,persp,ortho,wire})
async function verifyRecording(three=false){
 if(three)await loc('.view-3 .view-label button').click()
 await mode('图像')
await click('record')
await clickText('开始录制')
await loc('.reconstruction-recording').waitFor()
if(three){
 await wait(490)
 await click('triangles')
 await wait(430)
 await click('triangles')
 await wait(590)
 await mode('文件')
 await click('exit')
}else{
const axial=loc('.view-0 .source-canvas-area')
const box=await axial.boundingBox()
await wait(450)
await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
await page.mouse.down()
await page.mouse.move(box.x+box.width/2+95,box.y+box.height/2+28,{steps:14})
await page.mouse.up()
await wait(360)
await page.mouse.wheel(0,100)
await wait(490)
await clickText('停止录制')
}
const video=loc('video:visible')
await video.waitFor()
const result=await video.evaluate(async v=>{
 v.muted=true
 await v.play()
 const canvas=document.createElement('canvas');canvas.width=112;canvas.height=80
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 const frames=new Set()
 let samples=0
 return await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('playback timeout')),9000)
  const draw=()=>{
   if(v.ended)return
   ctx.drawImage(v,0,0,112,80)
   frames.add(canvas.toDataURL());samples++
   v.requestVideoFrameCallback(draw)
  }
  v.requestVideoFrameCallback(draw)
  v.onended=()=>{clearTimeout(timer);resolve({width:v.videoWidth,height:v.videoHeight,time:v.currentTime,unique:frames.size,samples})}
 })
})
assert.ok(result.unique>=2)
await shot(three?'video-3d':'video')
const downloaded=page.waitForEvent('download')
await clickText('下载录像')
const recording=await downloaded
const videoFile=recording.suggestedFilename()
const blob=await (await import('node:fs/promises')).readFile(await recording.path())
assert.ok(blob.length>1000)
console.log('recording',result,videoFile,blob.length)
if(evidence)writeFileSync(join(evidence,(three?'recording-3d.':'recording.')+videoFile.split('.').pop()),blob)
await loc('.t-dialog:visible .t-dialog__close').first().click()
await wait(430)

 if(three)await loc('.view-3 .view-label button').click()
}
await verifyRecording()
if(!privateCT)await verifyRecording(true)
if(!privateCT){
const tryMask=async(id,apply=false)=>{
 await mode(id==='fill'||id==='maskFilter'?'分割':'重建')
 await click(id)
 const work=loc('[data-mask-tool="'+id+'"]')
 const plane=work.locator('canvas')
 await plane.waitFor()
 await wait(480)
 if(id==='fill')await point(plane,.5,.5)
 if(id==='assist'){
  await point(plane,.25,.5)
  await clickText('背景 0',work)
  await point(plane,.045,.5)
 }
 await clickText('计算预览',work)
 await loc('.t-dialog:visible .t-dialog__footer .t-button--theme-primary:not(.t-is-disabled)').waitFor()
 console.log(id,await work.locator('[role=status]').allTextContents())
 await shot(id)
 await clickText(apply?'应用蒙版':'取消',loc('.t-dialog:visible'))
 await work.waitFor({state:'hidden'})
 await wait(520)
}
await tryMask('assist')
await tryMask('ai')
await tryMask('fill',true)
await model.waitFor()
await tryMask('maskFilter',true)
await model.waitFor()
async function deriveSeries(id){
 await mode('图像')
 await click(id)
 const work=loc('[data-series-tool="'+id+'"]')
 const plane=work.locator('canvas')
 await plane.waitFor()
 await plane.hover()
 const apply=dialog.getByText('生成新序列',{exact:true})
 assert.ok(await apply.evaluate(el=>el.closest('.t-button')?.classList.contains('t-is-disabled')))
 if(id==='orient'){
  await clickText('左右翻转（X 轴）',work)
  assert.match(await plane.evaluate(c=>c.style.transform),/-1/)
 }else if(id==='organize'){
  await work.locator('.cv-image-stride input').fill('2')
  await work.locator('.cv-image-stride input').press('Tab')
  await clickText('反转切片顺序',work)
  await plane.waitFor()
 }else{
  const box=await plane.boundingBox()
  await page.mouse.move(box.x+box.width*.08,box.y+box.height*.08)
  await page.mouse.down()
  await page.mouse.move(box.x+box.width*.91,box.y+box.height*.91,{steps:7})
  await page.mouse.up()
 }
 const dims=(await work.locator('.cv-image-output strong').innerText()).split(' × ').map(Number)
 await shot(id)
 await loc('.t-dialog:visible .t-dialog__footer .t-button--theme-primary:not(.t-is-disabled)').waitFor()
 const network=page.waitForResponse(r=>r.url().endsWith('/reconstruction-derive'),{timeout:20000})
 await apply.click()
 const response=await network
 assert.equal(response.status(),200)
 const {series}=await response.json()
 assert.deepEqual([series.x,series.y,series.z],dims)
 await work.waitFor({state:'hidden'})
 await wait(600)
 await model.waitFor({timeout:26000})
 assert.deepEqual((await loc('.source-slice-controls>span:first-child').allTextContents()).map(s=>Number(s.split('/')[1])),dims.reverse())
 console.log('new series',id,series.x,series.y,series.z)
}
await deriveSeries('crop')
await deriveSeries('orient')
await deriveSeries('organize')
await shot('derived')

}
await mode('图像')
await click('triangles')
await wait(350)
await mode('文件')
await click('save')
await page.waitForFunction(()=>document.body.innerText.includes('工程已保存'))
assert.match(await loc('.workspace-persistence-state').innerText(),/\d+:\d+/)
console.log('save',await loc('.workspace-persistence-state').innerText())
await click('saveAs')
await dialog.locator('input').first().fill('可恢复工程')
const download=page.waitForEvent('download')
await clickText('保存文件',dialog)
const cvp=await download
assert.equal(cvp.suggestedFilename(),'可恢复工程.cvp')
const copy=join(directory,'example.cvp')
await cvp.saveAs(copy)
await wait(480)
if(!privateCT){
 await loadFile('dicom','complete-series.zip')
 await loadFile('nifti','volume.nii.gz')
 await shot('nifti')
}
await loadFile('open','example.cvp')
await mode('图像')
assert.equal(await tool('triangles').getAttribute('aria-pressed'),'true')
await shot('restore')
// Verify the same guard used by Tab, account and order switches before closing.
if(!privateCT){
 await click('filter')
 await loc('.source-filter-fields').waitFor()
 await page.evaluate(()=>{
   const checks=[]
   window.dispatchEvent(new CustomEvent('clinivol-reconstruction-before-leave',{detail:{checks}}))
   window.guardResult=Promise.all(checks)
 })
 await clickText('继续编辑')
 assert.deepEqual(await page.evaluate(()=>window.guardResult),[false])
 await clickText('取消',loc('.source-filter-actions'))
 await wait(450)
 await page.route('**/api/admin/business/reconstruction-project-save',r=>r.fulfill({status:409,json:{error:'测试保存冲突'}}),{times:1})
 await page.keyboard.press('Control+s')
 await page.getByText('保存失败',{exact:true}).waitFor()
 await mode('文件')
 await click('exit')
 await clickText('保存并继续')
}else{
 await mode('文件')
 await click('exit')
}
await page.getByText('已退出工程').waitFor()
console.log('file flow OK')
assert.equal(errors.length,0)
} catch(error) {
 console.log('calls',calls.slice(-9))
 if(!privateCT)console.log('page',(await page.locator('body').innerText()).slice(-750))
 throw error
} finally{await browser.close()}
},{largeCT:!!privateCT})
