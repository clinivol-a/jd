import {writeFileSync} from 'node:fs'
const {start}=await import(process.env.CLINIVOL_QA_HARNESS||new URL('../../.local/media-review-20261207/harness.mjs',import.meta.url).href)
const h=await start(),out='docs/cad-r6-five-followup-20261210',proof={};let p,outcome='failed'
try {
 const c=await h.client('chen-yu');p=c.p
 await c.go('cad/QA-MEDICAL-CAD-20261209-arm-cad');await p.locator('.cad-webgl-host canvas').waitFor()
 if(await p.getByRole('button',{name:'展开模型树',exact:true}).isVisible())await p.getByRole('button',{name:'展开模型树',exact:true}).click()
 await p.getByLabel('载入STL模型',{exact:true}).setInputFiles(process.env.CLINIVOL_ARM_STL||'.local/qa-fixtures/手臂.stl');await p.locator('.cad-load-overlay').waitFor({state:'hidden'})
 const menu=async(name,text)=>{await p.getByRole('button',{name,exact:true}).click();await p.locator('.t-dropdown__item:visible').filter({hasText:text}).last().click();await p.waitForTimeout(180)}
 const theme=async t=>p.evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.setAttribute('theme-mode',t)},t)
 const shot=async name=>{const v=p.viewportSize();await p.mouse.move(v.width/2,v.height-12);await p.waitForTimeout(250);await p.screenshot({path:out+'/'+name+'.png',animations:'disabled'})}
 const state=async()=>p.evaluate(()=>{const key=Object.keys(localStorage).find(k=>k.includes('local-model-')&&k.includes('clinivol-cad-project-QA-MEDICAL-CAD-20261209-arm-cad'));return key?JSON.parse(localStorage.getItem(key)):null})
 const saved=async()=>{await p.waitForTimeout(1200);return state()}
 const region=()=>p.locator('.cad-tree-object-features>.cad-tree-history').first()
 const closePanel=async()=>{if(await p.locator('.cad-command-panel').isVisible())await p.locator('.cad-command-panel>header button').click()}
 const fill=async(label,value)=>{const input=p.locator('[data-cad-param="'+label+'"] input').first();await input.click();await p.waitForTimeout(80);await input.press('ControlOrMeta+A');await input.pressSequentially(String(value),{delay:20});await input.press('Tab')}
 const compute=async()=>{await p.getByRole('button',{name:'生成预览',exact:true}).click();await p.getByRole('button',{name:'确认生成',exact:true}).waitFor({timeout:45000});await p.getByRole('button',{name:'确认生成',exact:true}).click();await saved()}
 // Check actual icon centers after the Tooltip trigger nesting, in both themes and all supported widths.
 proof.nav=[]
 for(const t of ['light','dark'])for(const width of[1366,1440,1920]){
  await theme(t);await p.setViewportSize({width,height:width===1366?768:1000})
  const rows=await p.locator('.cad-view-tools button').evaluateAll(els=>els.map(el=>{const a=el.getBoundingClientRect(),b=el.querySelector('svg').getBoundingClientRect();return{label:el.getAttribute('aria-label'),button:a.toJSON(),icon:b.toJSON(),dx:b.x+b.width/2-a.x-a.width/2,dy:b.y+b.height/2-a.y-a.height/2}}))
  proof.nav.push({theme:t,width,rows});h.check(t+' '+width+' all4 icons are centered in equal32px buttons',rows.length===4&&rows.every(r=>r.button.width===32&&r.button.height===32&&Math.abs(r.dx)<.1&&Math.abs(r.dy)<.1))
 }
 await theme('light');await p.setViewportSize({width:1440,height:1000});await shot('navigation-centered')
 await menu('视图',/^等轴测$/);await menu('视图','适配全部可见模型')
 for(let i=0;i<2;i++){
  await menu('选区',/^涂选$/);const b=await p.locator('.cad-webgl-host canvas').boundingBox();await p.mouse.move(b.x+b.width*(.49+i*.006),b.y+b.height*.5);await p.mouse.down();await p.mouse.move(b.x+b.width*(.55+i*.006),b.y+b.height*.54,{steps:8});await p.mouse.up();await p.getByRole('button',{name:'保存选区',exact:true}).click();await p.locator('.cad-command-panel').waitFor({state:'hidden'})
 }
 const before=await saved();proof.regionBefore=before.regions.map(r=>({id:r.id,name:r.name,faces:r.faces.length,sourceId:r.sourceId,sourceVersion:r.sourceVersion}))
 await region().dblclick();const input=p.getByRole('textbox',{name:'选区名称',exact:true});await input.waitFor()
 h.check('double click starts inline rename without any switch dialog',await input.inputValue()===before.regions[0].name&&await p.locator('.t-dialog:visible').count()===0)
 await shot('region-rename-light');await input.fill('  前臂掌侧  ');await input.press('Enter');await input.waitFor({state:'hidden'})
 const after=await saved(),expected=structuredClone(before);expected.regions[0].name='前臂掌侧'
 const engineering=x=>JSON.stringify({objects:x.objects,sketches:x.sketches,features:x.features,regions:x.regions,taskId:x.taskId,upstreamModelId:x.upstreamModelId,upstreamVersion:x.upstreamVersion})
 h.check('rename persists only trimmed region name; geometry, IDs and versions remain identical',engineering(after)===engineering(expected))
 h.check('single-click region editing remains available after renaming',await p.locator('.cad-command-panel').isVisible())
 await shot('region-renamed');await closePanel()
 await region().dblclick();await input.fill('取消的名称');await input.press('Escape');await input.waitFor({state:'hidden'});await p.waitForFunction(()=>document.activeElement?.classList.contains('cad-tree-history'));h.check('Escape cancels name and returns keyboard focus to row',await region().innerText().then(t=>t.includes('前臂掌侧'))&&await region().evaluate(el=>document.activeElement===el))
 await region().dblclick();await input.fill('   ');await input.press('Enter');await input.waitFor({state:'hidden'});h.check('empty name keeps original label and displays feedback',await region().innerText().then(t=>t.includes('前臂掌侧'))&&await p.getByText('请输入选区名称',{exact:true}).isVisible())
 await closePanel();await region().focus();await p.keyboard.press('F2');await input.waitFor();await theme('dark');await input.fill('掌侧支撑');await shot('region-rename-dark');await p.locator('.cad-status').click();await input.waitFor({state:'hidden'});await saved();h.check('F2 and blur commit support keyboard and pointer rename',await region().innerText().then(t=>t.includes('掌侧支撑')))
 await closePanel();await p.getByRole('button',{name:'撤销',exact:true}).click();h.check('rename participates in original engineering undo',await region().innerText().then(t=>t.includes('前臂掌侧')));await p.getByRole('button',{name:'重做',exact:true}).click();h.check('redo restores renamed label',await region().innerText().then(t=>t.includes('掌侧支撑')))
 await saved();await c.go('');await c.go('cad/QA-MEDICAL-CAD-20261209-arm-cad');await p.locator('.cad-webgl-host canvas').waitFor();await p.locator('.cad-load-overlay').waitFor({state:'hidden'});h.check('task roundtrip restores model and renamed region',await region().innerText().then(t=>t.includes('掌侧支撑'))&&await p.locator('.cad-tree-select').filter({hasText:'手臂.stl'}).isVisible())
 await theme('light');await region().click();await p.getByRole('button',{name:'支具成型',exact:true}).click();await fill('厚度',2);await fill('法向偏移',0);await compute();await p.getByRole('button',{name:'边缘修整',exact:true}).click();await fill('边缘修整量',.1);await compute()
 const groups=await p.locator('.cad-tree-group-title').evaluateAll(els=>els.map(el=>({name:el.textContent,svg:el.querySelector('svg:nth-child(2)')?.outerHTML||el.querySelectorAll('svg')[1]?.outerHTML})))
 proof.groups=groups;h.check('design group uses officialTD Layers through1.5px adapter; reference cube stays',groups.find(g=>g.name==='设计模型')?.svg.includes('t-icon-layers')&&!groups.find(g=>g.name==='参考模型')?.svg.includes('t-icon-layers'))
 await shot('distinct-model-icons')
 proof.history=[]
 for(const t of['light','dark']){
  await theme(t);await p.getByRole('button',{name:/建模历史/}).click();const dialog=p.locator('.t-dialog:visible');await dialog.locator('.cad-history-record').first().waitFor();await p.waitForTimeout(400);await dialog.locator('.cad-history-record').first().hover()
  const m=await dialog.evaluate(el=>{const list=el.querySelector('.cad-history-list'),body=el.querySelector('.t-dialog__body'),rows=[...list.querySelectorAll('.cad-history-record')].map(row=>{const a=row.getBoundingClientRect(),name=row.querySelector('span').getBoundingClientRect(),time=row.querySelector('time').getBoundingClientRect(),s=getComputedStyle(row);return{left:name.left-a.left,right:a.right-time.right,top:name.top-a.top,bottom:a.bottom-name.bottom,padding:s.padding,bg:s.backgroundColor}});return{list:{scrollWidth:list.scrollWidth,clientWidth:list.clientWidth,scrollHeight:list.scrollHeight,clientHeight:list.clientHeight},body:{scrollWidth:body.scrollWidth,clientWidth:body.clientWidth},rows}})
  proof.history.push({theme:t,...m});h.check(t+' two history records have no horizontal or vertical overflow',m.list.scrollWidth<=m.list.clientWidth&&m.list.scrollHeight<=m.list.clientHeight&&m.body.scrollWidth<=m.body.clientWidth);h.check(t+' history hover has12px horizontal and8px vertical text insets',m.rows.every(r=>r.left>=12&&r.right>=12&&r.top>=8&&r.bottom>=8));await p.screenshot({path:out+'/history-hover-'+t+'.png',animations:'disabled'});await dialog.locator('.t-dialog__close').click()
 }
 await theme('light');await p.getByRole('button',{name:'视图',exact:true}).click();const item=p.locator('.t-dropdown__item:visible').filter({hasText:/^框选放大$/});h.check('view menu uses precise box-enlarge copy',await item.count()===1&&await p.locator('.t-dropdown__item:visible').filter({hasText:'框选缩放'}).count()===0);await p.screenshot({path:out+'/box-enlarge-menu.png',animations:'disabled'});await item.click();const overlay=p.getByRole('region',{name:'框选放大区域',exact:true}),b=await overlay.boundingBox(),ppm=()=>p.locator('.cad-scale').getAttribute('data-pixels-per-mm');const start=Number(await ppm());await p.mouse.move(b.x+b.width*.25,b.y+b.height*.25);await p.mouse.down();await p.mouse.move(b.x+b.width*.65,b.y+b.height*.65,{steps:8});await p.mouse.up();await overlay.waitFor({state:'hidden'});await p.waitForTimeout(250);const end=Number(await ppm());proof.boxEnlarge={start,end};h.check('box-enlarge action still actually magnifies viewport',end>start)
 h.check('source read-only lock and both saved regions remain',await p.getByRole('button',{name:'解锁手臂.stl',exact:true}).isDisabled()&&await p.locator('.cad-tree-object-features>.cad-tree-history').count()===2)
 h.check('no uncaught browser errors',h.errors.length===0);outcome='passed'
}catch(e){if(p){await p.screenshot({path:out+'/failure.png'});writeFileSync(out+'/failure.txt',await p.locator('body').innerText())}throw e}finally{writeFileSync(out+'/browser-evidence.json',JSON.stringify({outcome,checks:h.checks,errors:h.errors,proof},null,2));await h.stop('cad-r6-five-followup',{outcome})}
