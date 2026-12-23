import assert from 'node:assert/strict'
const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true})
try{
 const p=await browser.newPage({viewport:{width:1260,height:900}})
 p.on('pageerror',e=>console.error(e.message))
 p.setDefaultTimeout(5000)
 await p.route('**/src/main.tsx*',r=>r.fulfill({contentType:'application/javascript',body:''}))
 await p.goto(process.env.CLINIVOL_QA_ORIGIN||'http://127.0.0.1:5278/')
 await p.evaluate(async()=>{
  const [react,dom,{AuthContext},{SeriesPanel},{default:FeaTree},{default:PrintTree},{default:Heading},{default:CadIcon}]=
   await Promise.all(['/node_modules/.vite/deps/react.js','/node_modules/.vite/deps/react-dom_client.js','/src/auth/AuthContext.tsx','/src/review/SeriesPanel.tsx','/src/fea/FeaTree.tsx','/src/print/PrintTree.tsx','/src/professional/ProfessionalTreeHeading.tsx','/src/cad/CadIcon.tsx'].map(s=>import(s)))
  for(const sheet of ['/node_modules/tdesign-react/es/style/index.css','/src/index.css','/src/design-system/tokens.css','/src/design-system/components.css','/src/cad/cad.css','/src/fea/fea.css'])await import(sheet)
  const {createElement:h,useState}=react.default
  const noop=()=>{}
  const plan={id:'plan',name:'测试方案',add:[],block:[]}
  const section=(id,child)=>h('div',{id,style:{width:280}},child)
  const callback=()=>document.body.dataset.called='yes'
  function CadGroup(){
   const [open,set]=useState(true)
   return h('div',{className:'cad-tree-scroll'},h('section',{className:'cad-tree-group'},
    h(Heading,{className:'cad-tree-group-title',open,label:'参考模型',icon:h(CadIcon,{name:'参考模型',size:20}),onClick:()=>set(!open)}),open&&h('div',{className:'cad-tree-row'},'模型')))
  }
  dom.default.createRoot(document.getElementById('root')).render(h(AuthContext.Provider,{value:{user:{id:'fixture'}}},
   h('div',{style:{display:'flex'}},
    section('series',h(SeriesPanel,{task:{id:'test',patientName:'试件',series:['a','b'].map(id=>({id,studyId:'1',modality:'CT',name:'试件 '+id,slices:15}))},activeSeriesId:'a',source:{},onCollapse:noop})),
    section('cad',h(CadGroup)),
    section('fea',h(FeaTree,{project:{objects:[{objectId:'1',name:'模型'}],config:{name:'分析',loads:[],supports:[]}},nav:{},checks:[],hidden:[],onNew:callback,close:noop})),
    section('print',h(PrintTree,{e:{p:{models:[]},execution:{},items:[],s:{},props:{},plan,config:{plans:[plan]},planAction:callback},close:noop})))))
 })
 for(const [id,children] of [['series','.series-option'],['cad','.cad-tree-row'],['fea','.fea-tree-row'],['print','.fea-tree-row']]){
  const area=p.locator('#'+id)
  const row=area.locator('.professional-tree-heading').first()
  const button=row.locator('.professional-tree-toggle')
  await button.hover()
  const measurements=await row.evaluate(r=>{
   const origin=r.closest('.cad-tree-scroll,.series-panel').getBoundingClientRect().left
   const [arrow,icon,text]=r.firstElementChild.children
   const midpoint=el=>el.getBoundingClientRect().left+el.getBoundingClientRect().width/2-origin
   return [midpoint(arrow),midpoint(icon),text.getBoundingClientRect().left-origin,r.getBoundingClientRect().height,getComputedStyle(text).fontWeight]
  })
  console.log(id,measurements)
  assert.deepEqual(measurements,[22,46,60,34,'500'])
  if(id==='series'){
   const weights=await area.locator('.professional-tree-toggle > span:last-child, .series-option > span').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fontWeight))
   assert.deepEqual(weights,['500','400','400','400','400'])
  }
  assert.notEqual(await row.evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)')
  const child=area.locator(children)
  const count=await child.count()
  await button.click()
  assert.equal(await button.getAttribute('aria-expanded'),'false')
  assert(await child.count()<count)
  await button.press('Enter')
  assert.equal(await child.count(),count)
  if(id==='fea'||id==='print'){
   const names=area.locator('.fea-tree-heading .cad-tree-group-title strong')
   assert.equal(await names.count(),3)
   const action=area.getByRole('button',{name:id==='fea'?'新建分析':'新建方案'})
   await p.evaluate(()=>delete document.body.dataset.called)
   await action.hover()
   assert.equal(await action.evaluate(e=>getComputedStyle(e.closest('.fea-tree-heading')).backgroundColor),'rgba(0, 0, 0, 0)')
   await action.click()
   assert.equal(await p.locator('body').getAttribute('data-called'),'yes')
   assert.equal(await child.count(),count)
   if(id==='print'){
    await area.getByRole('button',{name:'搜索',exact:true}).click()
    await area.getByPlaceholder('搜索模型').fill('测试方案')
    const match=area.locator('.cad-tree-group-title').filter({hasText:'打印方案'})
    assert(await match.isDisabled())
    assert.equal(await match.getAttribute('aria-expanded'),'true')
   }
  }
 }
}finally{await browser.close()}
