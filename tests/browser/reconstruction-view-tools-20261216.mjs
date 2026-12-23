import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
// Feed only in-memory synthetic data into the production React, Three.js and canvas renderers.
// Reset and projection comparisons use a single session so no fixed PNG encoding is assumed.
const bundle=await build({
 stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client'
import {AuthContext} from './src/auth/AuthContext'
import {SourceImagingViews} from './src/reconstruction/SourceImagingViews'
import {referencePlanes} from './src/reconstruction/benchScene'
import {Scene,Vector3} from 'three'
import 'tdesign-react/es/style/index.css'
import './src/index.css'

const root=createRoot(document.getElementById('app'))
const volume={x:36,y:24,z:12,windowCenter:80,windowWidth:160,orientation:[1,0,0,0,1,0],format:'DICOM',spacing:[1,1,2],values:Float32Array.from({length:36*24*12},(_,i)=>(i*61)%170)}
// Reflected and permuted voxel axes with an offset model origin.
const frameTest=new Scene()
const planes=referencePlanes({...volume,affine:[[0,-2,0,100],[1,0,0,60],[0,0,-3,90],[0,0,0,1]]},frameTest,new Vector3(2,4,6))
planes.update([3,5,7])
frameTest.updateMatrixWorld(true)
window.planeCentres=frameTest.children[0].children.map(node=>node.getWorldPosition(new Vector3()).toArray())
planes.dispose()
window.frameReleased=frameTest.children.length===0
const item={id:'a',name:'s',usable:true,volume}
const model={fileId:'stl1',key:'1'}
const generation={model}
const anno={annotations:[{id:'m',name:'Point',type:'point',points:[[.75,0,.5]],deliver:true}],selectedId:'m',focusRequest:0,onSelect:()=>{}}
const onViewChange=v=>window.view=v
window.dirty=0
window.send=(c,surface='model')=>{
 const source=surface==='model'?item:{...item,id:'b',volume:{...volume,remote:{orderId:'o',seriesId:'s',assetId:'a'},previewShape:[36,24,12]}}
 root.render(<AuthContext.Provider value={{user:{id:'test'}}}><SourceImagingViews command={c} editable taskId="t1" loading={false} retry={()=>{}} onDirty={()=>window.dirty++} tool="移动图像" toolRevision={0} onViewChange={onViewChange} item={source} generation={surface==='model'?generation:undefined} engineering={surface==='model'&&window.annotation!==false?anno:undefined} modelSelected={window.modelSelected!==false}/></AuthContext.Provider>)
}
window.send()
`},
 conditions:['style'],platform:'browser',bundle:true,format:'iife',write:false,outdir:'unused',jsx:'automatic',define:{'import.meta.env.DEV':'true','process.env.NODE_ENV':'"development"'},loader:{'.woff':'dataurl','.woff2':'dataurl','.ttf':'dataurl','.svg':'dataurl','.png':'dataurl'}
})
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
const errors=[]
try{
  const p=await browser.newPage({viewport:{width:1400,height:900},reducedMotion:'reduce'})
  p.on('pageerror',e=>{errors.push(e.message);console.log('pageerror',e.message)})
  p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,300))})
  p.setDefaultTimeout(4000)
  await p.route('**/*',async route=>{
   const u=new URL(route.request().url())
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<div id="app"></div>'})
   if(u.pathname.endsWith('/reconstruction-model'))return route.fulfill({json:{model:{positions:[-1,-1,-1,1,-1,-1,1,1,-1,-1,1,-1,-1,-1,1,1,-1,1,1,1,1,-1,1,1],indices:[0,1,2,0,2,3,4,5,6,4,6,7,0,4,5,0,1,5,1,5,6,1,2,6,2,6,7,2,3,7,0,4,7,0,3,7],kind:'stl',variant:0,resultKey:'1'}}})
   if(u.pathname.endsWith('/imaging-volume-preview'))return route.fulfill({body:Buffer.from(Float32Array.from({length:36*24*12},(_,i)=>i%135).buffer)})
   if(u.pathname.endsWith('/imaging-plane')){
    const axis=Number(u.searchParams.get('axis')),w=axis===2?24:36,h=axis===0?24:12
    return route.fulfill({body:Buffer.from(Float32Array.from({length:w*h},(_,i)=>i%135).buffer),headers:{'X-Image-Width':String(w),'X-Image-Height':String(h)}})
   }
   return route.abort()
  })
  await p.goto('http://view.test/')
  await p.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css')).text+' #app,.source-imaging-views{width:100vw;height:100vh;} .view-grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;} .medical-view {position:relative;} .business-model-viewer,.professional-result-view{position:absolute;inset:0;}'})
  await p.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text})
  const hash=async selector=>createHash('sha256').update(await p.locator(selector).evaluate(c=>c.toDataURL())).digest('hex').slice(0,12)
  const send=async(id,value,surface='model')=>{await p.evaluate(([id,value,s])=>window.send({id,value},s),[id,value,surface]);await p.waitForTimeout(190)}
  const state=()=>p.evaluate(()=>window.view)
  const model='.view-3 canvas',axial='.view-0 canvas'
  await p.locator('.cv-viewcube').waitFor()
  await p.waitForTimeout(300)
  assert.deepEqual((await state()).slices,[6,12,18])
  assert.deepEqual(await p.evaluate(()=>window.planeCentres),[[-79,-71,67.5],[-92,-81.5,67.5],[-79,-81.5,75]])
  assert(await p.evaluate(()=>window.frameReleased))
  const original=await hash(model)
  await send('triangles')
  const edges=await hash(model)
  assert.notEqual(original,edges)
  await send('triangles')
  assert.equal(await hash(model),original)
  await send('projection','orthographic')
  assert.equal((await state()).projection,'orthographic')
  assert.notEqual(await hash(model),original)
  await send('viewpoint','front')
  const front=await state()
  console.log('front',front.camera)
  assert(front.camera.position[1]<0&&Math.abs(front.camera.position[0])<1e-6)
  await send('locate')
  console.log('locate',(await state()).camera)
  assert.deepEqual((await state()).camera.target,[.75,0,.5])
  const beforeHide=await hash(model)
  await send('navigation')
  assert.equal(await p.locator('.cv-viewcube').count(),0)
  assert.equal(await hash(model),beforeHide)
  await send('navigation')
  assert.equal(await p.locator('.cv-viewcube').count(),1)
  assert.equal((await state()).linked,true)
  await send('link')
  assert.equal((await state()).linked,false)
  await send('link')
  const rect=await p.locator(axial).boundingBox()

  await p.mouse.click(rect.x+rect.width*.23,rect.y+rect.height*.34)
  await p.waitForTimeout(180)
  assert.deepEqual((await state()).slices,[6,8,8])
  assert.equal((await state()).crosshair,true)
  await send('crosshair')
  assert.equal((await state()).crosshair,false)
  await p.mouse.move(rect.x+rect.width*.23,rect.y+rect.height*.34)
  await p.mouse.down()
  await p.mouse.move(rect.x+rect.width*.33,rect.y+rect.height*.44,{steps:5})
  await p.mouse.up()
  await p.waitForTimeout(80)
  const moved=await state()
  console.log('moved',moved.pan)
  assert.deepEqual(moved.slices,[6,8,8])
  assert(moved.pan[0]>30&&moved.pan[1]>25)
  await send('link')
  await send('reset')
  assert.deepEqual((await state()).slices,[6,12,18])
  assert.deepEqual((await state()).pan,[0,0])
  const original2D=await hash(axial)
  await send('filter')
  await p.locator('.source-filter-fields').waitFor()
  const smoothed=await hash(axial)
  console.log({original,edges,original2D,smoothed})
  assert.notEqual(smoothed,original2D)
  await p.getByText('实时预览').click()
  assert.equal(await hash(axial),original2D)
  await p.getByText('实时预览').click()
  await p.getByText('5 × 5').click()
  await p.getByRole('button',{name:'应用',exact:true}).click()
  await p.waitForTimeout(200)
  assert.equal((await state()).filter.radius,2)
  assert.notEqual(await hash(axial),smoothed)
  await send('filter')
  await p.getByRole('button',{name:'重置',exact:true}).click()
  assert.equal(await hash(axial),original2D)
  await send('filter')
  await p.locator('.source-filter-fields .t-select').first().click()
  await p.getByText('中值去噪',{exact:true}).first().click()
  console.log('median',await hash(axial))
  assert.notEqual(await hash(axial),original2D)
  await p.getByRole('button',{name:'取消',exact:true}).click()
  assert.equal(await hash(axial),original2D)
  const dirtyBefore=await p.evaluate(()=>window.dirty)
  await send('restore',front)
  assert.equal(await p.evaluate(()=>window.dirty),dirtyBefore)
  assert.deepEqual((await state()).camera,front.camera)
  await p.evaluate(()=>{window.annotation=false;window.modelSelected=false})
  await send('locate')
  await p.getByText('请先选择模型、工程标注或定位意见。').waitFor()
  assert.deepEqual((await state()).camera,front.camera)
  await p.evaluate(()=>{window.modelSelected=true})
  await send('locate')
  assert.deepEqual((await state()).camera.target,[0,0,0])
  console.log('ok working')
  await p.evaluate(()=>window.send(undefined,'volume'))
  await p.locator('.source-volume-preview .cv-viewcube').waitFor()
  await p.waitForTimeout(300)
  assert.equal((await state()).linked,true)
  const coronal=await p.locator('.view-1 canvas').boundingBox()
  await p.mouse.click(coronal.x+coronal.width*.23,coronal.y+coronal.height*.1)
  await p.waitForTimeout(180)
  assert.deepEqual((await state()).slices,[10,12,8])
  const volumeHash=await hash(model)
  await send('projection','orthographic','volume')
  assert.notEqual(await hash(model),volumeHash)
  await send('viewpoint','top','volume')
  const top=(await state()).camera
  console.log('volume',top)
  assert(top.position[1]>0&&Math.abs(top.position[0])<1e-6)
  assert.deepEqual(errors,[])
  console.log('all reconstruction view checks passed')
}finally{await browser.close()}
