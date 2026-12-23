import assert from 'node:assert/strict'
import {withMultiOrder} from '../helpers/ct1221.mjs'

const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const eyeSelector='.bench-row button[aria-label^="隐藏"], .bench-row button[aria-label^="显示"]'
const canvasSelector='[data-working-model] canvas:not(.bench-ruler)'
const savePath='/reconstruction-project-save'

// Reference the original elements so a remount at exactly the same coordinates also fails.
function startSampling(target,{eyeSelector,canvasSelector}){
  const get=s=>document.querySelector(s)
  const nodes={
    toolbar:get('.professional-toolbar'),save:get('.workspace-persistence-state'),submit:get('.review-submit-main'),
    row:get('.bench-row'),eye:get(eyeSelector),viewer:get('.business-model-viewer'),canvas:get(canvasSelector),
    ruler:get('.bench-ruler'),cube:get('.business-model-viewer .cv-viewcube')
  }
  for(const el of document.querySelectorAll('.reconstruction-tool-slot[data-hidden=false] button'))
    nodes[el.textContent||'更多']=el
  const rect=el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    return [x,y,width,height].join(',')
  }
  const style=el=>{
    const css=getComputedStyle(el)
    return [css.color,css.backgroundColor,css.opacity,css.visibility].join('/')
  }
  const initial=Object.entries(nodes).map(([name,el])=>[name,el,rect(el),style(el)])
  const pose=()=>[Number(nodes.ruler.dataset.mmPerPixel),...nodes.cube.dataset.quaternion.split(',').map(Number)]
  const before=pose()
  if(!before.every(Number.isFinite))throw Error('未读到三维视角和标尺')
  let frame=0,raf,disabledFrames=0
  const issues=new Set(),saveStates=new Set()
  function sample(){
    frame++
    for(const [name,el,position,colors] of initial){
      if(!el.isConnected)issues.add(name+' 节点重建')
      else if(rect(el)!==position)issues.add(name+' 位移 '+position+' → '+rect(el))
      else if(el!==target&&style(el)!==colors)issues.add(name+' 颜色或透明度变化')
    }
    if(pose().some((n,i)=>Math.abs(n-before[i])>1e-5))issues.add('相机角度或缩放变化')
    saveStates.add(nodes.save.textContent.replace(/\d+:\d+/g,'HH:mm').trim())
    if(nodes.submit.disabled||nodes.submit.getAttribute('aria-disabled')==='true')disabledFrames++
    raf=requestAnimationFrame(sample)
  }
  window.stopSampling=()=>{
    cancelAnimationFrame(raf)
    return {frame,disabledFrames,saveStates:[...saveStates],issues:[...issues]}
  }
  sample()
}

const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
try {
 await withMultiOrder(()=>{},{bench:async x=>{
  const {p,go}=await x.browserClient(browser,'engineer',{viewport:{width:1920,height:960}})
  const errors=[]
  p.setDefaultTimeout(10000)
  p.on('pageerror',e=>errors.push(e.message))
  const l=s=>p.locator(s),button=(name,root=p)=>root.getByRole('button',{name,exact:true}).first()
  const mode=name=>button(name,l('.workspace-mode-group')).click()
  const tab=name=>p.getByRole('tab',{name,exact:true}).click()
  const eye=l(eyeSelector).first(),canvas=l(canvasSelector).first()
  const idle=()=>p.waitForFunction(()=>document.querySelector('.workspace-persistence-state:not([aria-busy=true])')?.textContent.includes('已保存')
    && document.querySelector('.review-submit-main:enabled:not([aria-disabled=true])'))
  async function probe(label,target){
    await idle()
    await target.hover()
    await p.waitForTimeout(240)
    await target.evaluate(startSampling,{eyeSelector,canvasSelector})
    await target.click()
    // Observe the entire 650 ms debounce as well as the actual response and repaint.
    await p.waitForTimeout(1050)
    await idle()
    await p.waitForTimeout(150)
    const {frame,disabledFrames,saveStates,issues}=await p.evaluate(()=>window.stopSampling())
    console.log(label,{frame,disabledFrames,saveStates,issues})
    assert(frame>2)
    assert.deepEqual(issues,[],label)
    assert.equal(saveStates.length,1,label+' 快速保存闪烁')
  }

  await go('workspace/'+x.recon.id)
  await l('.view-0 .source-slice-canvas').waitFor()
  await mode('重建')
  await button('快速重建').click()
  await canvas.waitFor()
  await l('.bench[aria-label="对象管理"] .professional-panel-head').getByText('对象管理',{exact:true}).waitFor()
  assert.deepEqual(await l('.bench-tabs [role=tab]').allTextContents(),['蒙版','模型','测量'])
  await l('.view-3 .cv-viewcube').waitFor()
  for(const height of [1014,768,960]){
    await p.setViewportSize({width:1920,height})
    const [view,cube,tools]=await Promise.all(['.view-3','.view-3 .cv-viewcube','.view-3 .bench-tools'].map(s=>l(s).boundingBox()))
    const bottom=view.y+view.height-cube.y-cube.height
    const right=view.x+view.width-cube.x-cube.width
    assert(Math.abs(bottom-26)<1&&Math.abs(cube.width-105.6)<1)
    if(height===768)assert(Math.abs(right-52)<1&&cube.x+cube.width<tools.x)
    else assert(Math.abs(right-6)<1&&cube.y>tools.y+tools.height)
  }
  await mode('图像')
  await button('测量距离').click()
  await l('.bench-hint').filter({hasText:'请在模型表面选点'}).waitFor()
  const box=await canvas.boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2
  for(const dx of [-.12,.12]){
    await p.mouse.click(cx+box.width*dx,cy)
    await p.waitForTimeout(240)
  }
  const annotation=l('.business-model-viewer [data-annotation-id]')
  await annotation.waitFor()
  await l('.bench-layer-name').getByText('距离测量').waitFor()
  await mode('视图')
  // Use a non-default camera so an inadvertent reset cannot pass.
  await p.mouse.move(cx,cy)
  await p.mouse.down({button:'right'})
  await p.mouse.move(cx+34,cy+16,{steps:5})
  await p.mouse.up({button:'right'})
  await p.mouse.wheel(0,-150)
  await p.waitForTimeout(1250)
  await tab('测量')
  await probe('隐藏测量',eye)
  assert.equal(await annotation.count(),0)
  await probe('显示测量',eye)
  await annotation.waitFor()

  async function toggleLayer(name,key,show){
    await tab(name)
    const row=(await x.status())[key][0]
    assert.equal(row.style.visible!==false,!show)
    const response=p.waitForResponse(r=>r.url().endsWith('/reconstruction-mask')&&r.request().postDataJSON().mode==='style')
    await probe((show?'显示':'隐藏')+name,eye)
    assert((await response).ok())
    assert.equal((await x.status())[key][0].style.visible,show)
    assert((await eye.getAttribute('aria-label')).startsWith(show?'隐藏':'显示'))
  }
  // Simulate a short style write followed by the project debounce. Each write
  // individually completes well inside the slow-save threshold.
  // Keep the route registered through fallback so the isolated API still handles the request.
  const delayStyle=async route=>{
    if(route.request().postDataJSON().mode==='style')await p.waitForTimeout(520)
    await route.fallback()
  }
  await p.route('**/reconstruction-mask',delayStyle)
  await toggleLayer('模型','models',false)
  await p.unroute('**/reconstruction-mask',delayStyle)
  await toggleLayer('蒙版','masks',true)
  await p.reload()
  await canvas.waitFor()
  await tab('模型')
  await l('.bench-row button[aria-label^=显示]').first().waitFor()
  await tab('蒙版')
  await l('.bench-row button[aria-label^=隐藏]').first().waitFor()
  await mode('视图')
  await p.waitForTimeout(1100)
  await toggleLayer('模型','models',true)
  await toggleLayer('蒙版','masks',false)
  await tab('测量')
  await annotation.waitFor()
  assert.equal((await x.status()).models[0].annotations[0].type,'distance')

  for(const name of ['参考平面','四角信息显隐']){
    const action=button(name),pressed=await action.getAttribute('aria-pressed')
    const saved=p.waitForResponse(r=>r.url().endsWith(savePath))
    await probe(name,action)
    assert.notEqual(await action.getAttribute('aria-pressed'),pressed)
    const response=await saved
    assert(response.ok()&&(await response.json()).savedAt)
  }
  assert.equal(await l('.view-info').count(),0)
  // Hold the first write so the remaining toggles really overlap. Fall back to
  // withMultiOrder's isolated API route, never to the local production database.
  await tab('蒙版')
  const writes=[]
  const {promise:releaseWrite,resolve:release}=Promise.withResolvers()
  await p.route('**/reconstruction-mask',async route=>{
    const data=route.request().postDataJSON()
    if(data.mode==='style'){
      writes.push(data.style.visible)
      if(writes.length===1)await releaseWrite
    }
    await route.fallback()
  })
  try{
    for(const visible of [true,false,true]){
      await eye.click()
      assert((await eye.getAttribute('aria-label')).startsWith(visible?'隐藏':'显示'))
    }
    await l('.workspace-persistence-state[aria-busy=true]').filter({hasText:'保存中'}).waitFor()
    assert.deepEqual(writes,[true])
    assert.equal((await x.status()).masks[0].style.visible,false)
  }finally{release()}
  await idle()
  assert.deepEqual(writes,[true,false,true])
  assert.equal((await x.status()).masks[0].style.visible,true)
  assert((await eye.getAttribute('aria-label')).startsWith('隐藏'))
  assert.deepEqual(errors,[])
  console.log('reconstruction stability passed')
 }})
}finally{await browser.close()}
