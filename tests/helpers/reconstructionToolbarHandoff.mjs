import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {adminHandler} from '../../server/admin/http.mjs'

// A short-lived loopback server uses the same business and imaging handlers as
// the application. Only identity and the task launcher are supplied by the test.
export async function checkHandoff(shared,actor,task,result){
 const origin='http://127.0.0.1:5278'
 const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
 const auth={mode:'local',demoMode:true,device:id=>({id}),require:()=>actor,audit:[]}
 const server=createServer(adminHandler(auth,{shared},{origin}))
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
 try{
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const api='http://127.0.0.1:'+server.address().port
  const page=await browser.newPage({viewport:{width:1760,height:960}})
  page.setDefaultTimeout(16000)
  const errors=[],reads=[]
  page.on('pageerror',e=>errors.push(e.stack?.split("\n").slice(0,3)))
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  await page.route(origin+'/api/**',async r=>{
   const url=new URL(r.request().url())
   const headers={...r.request().headers(),origin,cookie:'cv_auth_device=isolated','x-clinivol-request':'1'}
   try{
    const response=await r.fetch({url:api+url.pathname+url.search,headers})
    if(url.pathname.endsWith('/result-preview'))reads.push([url.searchParams.get('resultId'),url.searchParams.get('version'),response.status()])
    await r.fulfill({response})
   }catch{await r.abort().catch(()=>{})}
  })
  await page.route('**/src/main.tsx*',r=>r.fulfill({contentType:'application/javascript',body:'window.started=true'}))
  await page.goto(origin,{waitUntil:'domcontentloaded'})
  await page.evaluate(async({actor,task,result})=>{
   const [react,dom,auth,app,cad]=await Promise.all(['/node_modules/.vite/deps/react.js','/node_modules/.vite/deps/react-dom_client.js','/src/auth/AuthContext.tsx','/src/App.tsx','/src/cad/CadWorkspace.tsx'].map(s=>import(s)))
   await Promise.all(['/node_modules/tdesign-react/es/style/index.css','/src/index.css','/src/design-system/tokens.css','/src/design-system/components.css','/src/design-system/stageCards.css'].map(s=>import(s)))
   const {createElement:h,useState}=react.default
   const root=dom.default.createRoot(document.getElementById('root'))
   const noop=()=>{}
   const user={...actor,department:'测试',employeeId:'TEST',avatar:'',phone:'',email:''}
   const params={task,comments:[],reviewFocus:null,onReviewFocusConsumed:noop,onBack:noop,onSubmit:noop,onSubmitSalesperson:noop,renderReviewPanel:()=>null}
   function Professional(){
    const [mode,onModeChange]=useState('view')
    return actor.role==='doctor'?h(app.Workspace,{...params,mode,onModeChange,dirty:false,reviewPresentation:{result,comments:[],onSelect:noop},activeSeriesId:'',onSeriesChange:noop,onDirty:noop,onSave:noop}):h(cad.default,params)
   }
   root.render(h(auth.AuthContext.Provider,{value:{user,session:{accounts:[user],capabilities:{},user}}},h('div',{className:'designer-app'},h('div',{className:'content-stage'},h(Professional)))))
  },{actor,task,result})
  const loc=s=>page.locator(s)
  try{
   if(actor.role==='doctor'){
    await loc('.workspace-mode-button').first().waitFor({timeout:4500})
    assert.deepEqual(await loc('.workspace-mode-button').allTextContents(),['视图','图像'])
    await loc('.business-model-viewer canvas:visible').first().waitFor()
    assert.equal(await loc('.review-submit-main').count(),0)
    console.log('doctor result canvas ready, toolbar restricted')
   }else{
    await loc('.cad-viewport canvas:visible').first().waitFor()
    const group=loc('.cad-annotations-group')
    await group.waitFor()
    if(await group.getAttribute('aria-expanded')==='false')await group.click()
    const row=loc('[data-node-kind="upstream-annotation"]')
    assert.equal(await row.count(),1)
    assert.equal(await row.getAttribute('data-result-version'),result.version)
    assert.match(await row.innerText(),/分割后模型/)
    console.log('CAD workspace loaded locked surface and matching annotation')
   }
   assert.ok(reads.some(([id,v,status])=>id===result.id&&v===result.version&&status===200))
   assert.deepEqual(errors,[])
  }catch(error){
   console.log('handoff diagnostics',actor.role,reads.map(r=>r[2]),errors,await loc('.cad-load-overlay').first().getAttribute('data-load-code',{timeout:200}).catch(()=>null))
   throw error
  }
 }finally{
  await browser.close()
  server.closeAllConnections()
  if(server.listening)await new Promise(resolve=>server.close(resolve))
 }
}
