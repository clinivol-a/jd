import {mkdirSync,writeFileSync} from 'node:fs'
import * as T from 'three'
const {start}=await import(process.env.CLINIVOL_QA_HARNESS||new URL('../../.local/media-review-20261207/harness.mjs',import.meta.url).href)
const h=await start(),out='docs/cad-workflow-20261211',proof={};mkdirSync(out,{recursive:true});let p,outcome='failed'
try{
 const c=await h.client('chen-yu');p=c.p;await c.go('cad/QA-MEDICAL-CAD-20261209-arm-cad')
 const g=new T.BoxGeometry(40,40,40).toNonIndexed(),positions=g.getAttribute('position'),normal=g.getAttribute('normal');let stl='solid qa\n'
 for(let i=0;i<positions.count;i+=3){stl+=`facet normal ${normal.getX(i)} ${normal.getY(i)} ${normal.getZ(i)}\nouter loop\n`;for(let j=0;j<3;j++)stl+=`vertex ${positions.getX(i+j)} ${positions.getY(i+j)} ${positions.getZ(i+j)}\n`;stl+='endloop\nendfacet\n'}stl+='endsolid qa';g.dispose()
 await p.getByLabel('载入STL模型',{exact:true}).setInputFiles({name:'QA-cube.stl',mimeType:'model/stl',buffer:Buffer.from(stl)});await p.locator('.cad-load-overlay').waitFor({state:'hidden'});await p.locator('.cad-webgl-host canvas').waitFor();await p.waitForTimeout(250)
 const state=()=>p.evaluate(()=>{const key=Object.keys(localStorage).find(k=>k.includes('local-model-')&&k.includes('clinivol-cad-project-QA-MEDICAL-CAD-20261209-arm-cad'));return key?JSON.parse(localStorage.getItem(key)):null})
 const saved=async()=>{await p.waitForTimeout(1250);return state()}
 const fill=async(label,value)=>{const input=p.locator('[data-cad-param="'+label+'"] input,[data-cad-param="'+label+'"] textarea').first();await input.click();await p.waitForTimeout(70);await input.press('ControlOrMeta+A');await input.pressSequentially(String(value),{delay:10});await input.press('Tab')}
 const menu=async(name,text)=>{await p.getByRole('button',{name,exact:true}).click();await p.locator('.t-dropdown__item:visible').filter({hasText:text}).last().click();await p.waitForTimeout(180)}
 const compute=async()=>{await p.getByRole('button',{name:'生成预览',exact:true}).click();await p.getByRole('button',{name:'确认生成',exact:true}).waitFor({timeout:45000});await p.getByRole('button',{name:'确认生成',exact:true}).click();return saved()}
 const shot=async name=>{await p.mouse.move(700,980);await p.waitForTimeout(180);await p.screenshot({path:out+'/'+name+'.png'})}
 const select=async name=>p.locator('.cad-tree-row').filter({hasText:name}).locator('.cad-tree-select').click()
 for(let i=1;i<=2;i++){if(i>1)await select('QA-cube.stl');await p.getByRole('button',{name:'支具成型',exact:true}).click();await fill('名称','壳体'+i);await fill('厚度',2);await compute()}
 let current=await state();proof.wholeSource={objects:current.objects.length,triangles:current.objects[1].mesh.indices/3};h.check('reference without a region generates separate real design bodies',current.objects.length===3&&current.objects[0].locked)
 const a=current.objects[1],b=current.objects[2],aBefore=a.mesh.data,bBefore=b.mesh.data
 await menu('更多工具',/^图案标签$/);await fill('长度',4);await fill('宽度',4);await fill('浮雕高度',1);await fill('表面位置','0,0,21.15');await fill('轴向向量','0,0,1')
 await select('壳体1');await p.getByRole('button',{name:'放弃并切换',exact:true}).click();await p.waitForTimeout(200)
 h.check('tree target switch keeps tool and updates read-only object summary',await p.locator('.cad-tool-context').innerText().then(s=>s.includes('当前操作对象')&&s.includes('壳体1'))&&await p.locator('.cad-pattern-input').isVisible())
 await fill('名称','目标标记');await fill('长度',4);await fill('宽度',4);await fill('浮雕高度',1)
 // Pick only the selected body even though both bodies overlap.
 await p.locator('[data-cad-param="表面位置"]').getByRole('button').click();const r=await p.locator('.cad-webgl-host canvas').boundingBox();await p.mouse.click(r.x+r.width*.6,r.y+r.height*.5);await p.locator('[data-cad-param="表面位置"]').getByRole('button').click();await compute();current=await state()
 h.check('actual geometry commit uses switched object ID only',current.objects.find(o=>o.id===a.id).mesh.data!==aBefore&&current.objects.find(o=>o.id===b.id).mesh.data===bBefore)
 // Force a real browser storage failure and then exercise the existing recovery.
 const previous=current.savedAt
 await p.evaluate(()=>{window.qaOriginalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key.includes('clinivol-cad-project'))throw new DOMException('QA storage quota','QuotaExceededError');return window.qaOriginalSetItem.call(this,key,value)}})
 const nameInput=p.locator('.cad-inspector .cad-field[aria-label="名称"] input');await nameInput.fill('壳体1修订');await p.locator('.workspace-persistence-saving').waitFor();h.check('real engineering edit displays saving state',await p.getByRole('status').filter({hasText:'保存中'}).count()>0);await p.locator('.workspace-persistence-failed').waitFor();h.check('quota failure is visible and does not invent a successful timestamp',(await state()).savedAt===previous&&await p.locator('.cad-save-notice').isVisible());await shot('save-failed')
 await p.evaluate(()=>{Storage.prototype.setItem=window.qaOriginalSetItem;delete window.qaOriginalSetItem});await p.getByRole('button',{name:'重试保存',exact:true}).click();await p.locator('.workspace-persistence-saved').waitFor();current=await state();h.check('retry persists engineering and updates actual success time',current.savedAt!==previous&&current.objects.find(o=>o.id===a.id).name==='壳体1修订');proof.savedAt=current.savedAt
 // All supported raster formats reach the real worker, rather than only a filename picker.
 proof.uploads=[]
 for(const mime of ['image/png','image/jpeg','image/webp']){
  const ext=mime.split('/')[1],bytes=await p.evaluate(mime=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,64,64);x.fillStyle='black';x.fillRect(16,16,32,32);return c.toDataURL(mime).split(',')[1]},mime)
  await menu('更多工具',/^图案标签$/);await p.getByLabel('自定义图案',{exact:true}).setInputFiles({name:'material.'+ext,mimeType:mime,buffer:Buffer.from(bytes,'base64')});await p.getByText('material.'+ext,{exact:true}).waitFor();await fill('长度',3);await fill('宽度',3);await fill('浮雕高度',.5)
  await p.locator('[data-cad-param="表面位置"]').getByRole('button').click();const r=await p.locator('.cad-webgl-host canvas').boundingBox();await p.mouse.click(r.x+r.width*.6,r.y+r.height*.5);await p.locator('[data-cad-param="表面位置"]').getByRole('button').click()
  await p.evaluate(()=>{window.qaPostMessage=Worker.prototype.postMessage;Worker.prototype.postMessage=function(...args){setTimeout(()=>window.qaPostMessage.apply(this,args),500)}})
  await p.getByRole('button',{name:'生成预览',exact:true}).click();await p.locator('.cad-tool-footer .t-is-loading').waitFor();h.check(ext+' calculation blocks repeated submission and parameter edits',await p.getByRole('button',{name:'生成预览',exact:true}).isDisabled()&&await p.locator('[data-cad-param="长度"] input').isDisabled())
  await p.getByRole('button',{name:'确认生成',exact:true}).waitFor({timeout:45000});await p.evaluate(()=>{Worker.prototype.postMessage=window.qaPostMessage;delete window.qaPostMessage});await p.getByRole('button',{name:'确认生成',exact:true}).click();current=await saved();const v=current.objects.find(o=>o.id===a.id).medical.steps.at(-1).values
  h.check(ext+' image extraction generates and saves actual geometry',v.pattern.startsWith('mask:64:64:')&&v._patternSource==='upload'&&v._patternName==='material.'+ext);proof.uploads.push({ext,patternId:v._patternId,contour:v.pattern.slice(0,11),source:v._patternName})
 }
 await p.getByRole('button',{name:'隐藏QA-cube.stl',exact:true}).click();await p.getByRole('button',{name:'隐藏壳体2',exact:true}).click();await menu('视图','适配全部可见模型');await shot('imported-patterns-detail')
 await p.locator('.cad-tool-scheme .t-select').click();await p.locator('.t-select-option:visible').filter({hasText:'手术导板'}).click();await p.getByRole('button',{name:'导向孔',exact:true}).click();proof.footer=[]
 for(const theme of ['light','dark'])for(const width of [1366,1440,1920]){
  await p.evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.setAttribute('theme-mode',t)},theme);await p.setViewportSize({width,height:width===1366?768:1000});await p.waitForTimeout(80)
  const m=await p.locator('.cad-command-panel').evaluate(el=>{const b=el.getBoundingClientRect(),f=el.querySelector('footer').getBoundingClientRect(),v=el.closest('.cad-viewport').getBoundingClientRect();return{bottom:f.bottom,max:v.bottom,left:b.left,right:b.right,footer:f.height,primary:el.querySelector('footer .t-button--theme-primary')!==null}});proof.footer.push({theme,width,...m});h.check(theme+' '+width+' parameter footer remains fixed, visible and Primary',m.bottom<=m.max&&m.primary)
  if(width===1440)await shot('guide-parameters-'+theme)
 }
 await p.locator('.cad-command-panel>header button').click();await p.evaluate(()=>{document.documentElement.dataset.theme='light';document.documentElement.setAttribute('theme-mode','light')});await p.setViewportSize({width:1440,height:1000});current=await state()
 // Validate the live shared component across midnight, without changing saved data.
 const late=await p.evaluate(()=>{const d=new Date();d.setHours(23,59,55,0);return d.toISOString()});await p.clock.install({time:new Date(late)});await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
 const today=await p.locator('.workspace-persistence-state').innerText();h.check('same-day success displays local HH:mm',/^\d{2}:\d{2} 已保存$/.test(today));await p.clock.runFor(6100)
 const next=await p.locator('.workspace-persistence-state').innerText();h.check('an open workspace changes to dated save label across midnight',/^\d{2}-\d{2} \d{2}:\d{2} 已保存$/.test(next));h.check('midnight display refresh never changes savedAt',(await state()).savedAt===current.savedAt);proof.time={timezone:await p.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone),today,next};await shot('saved-after-midnight')
 h.check('local source remains ineligible for formal review submission',await p.getByRole('button',{name:'提交审核',exact:true}).isDisabled());h.check('no uncaught errors in save and target checks',h.errors.length===0);outcome='passed'
}catch(e){if(p){await p.screenshot({path:out+'/save-target-failure.png'});writeFileSync(out+'/save-target-failure.txt',await p.locator('body').innerText())}throw e}finally{writeFileSync(out+'/save-target-evidence.json',JSON.stringify({outcome,checks:h.checks,errors:h.errors,proof},null,2));await h.stop('cad-save-target-20261211',{outcome})}
