import assert from 'node:assert/strict'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {createArtifactManager} from '../../scripts/local-artifacts.mjs'
import {start} from '../../.local/media-review-20261207/harness.mjs'

const manager=createArtifactManager(),run=manager.createRun('cad-property-dialog-20261211')
const h=await start();let success=false
try{
 const {p,go}=await h.client('chen-yu');await go('cad/QA-MEDICAL-CAD-20261209-arm-cad')
 await p.locator('.cad-webgl-host canvas').waitFor()
 const stl='solid qa\nfacet normal 0 0 1\nouter loop\nvertex -20 -20 0\nvertex 20 -20 0\nvertex 20 20 0\nendloop\nendfacet\nfacet normal 0 0 1\nouter loop\nvertex -20 -20 0\nvertex 20 20 0\nvertex -20 20 0\nendloop\nendfacet\nendsolid qa'
 await p.getByLabel('载入STL模型',{exact:true}).setInputFiles({name:'界面验证平面.stl',mimeType:'application/octet-stream',buffer:Buffer.from(stl)})
 await p.locator('.cad-load-overlay').waitFor({state:'hidden'})
 const fill=async(label,value)=>{const input=p.locator('[data-cad-param="'+label+'"] input,[data-cad-param="'+label+'"] textarea').first();await input.click();await p.waitForTimeout(70);await input.press('ControlOrMeta+A');await input.pressSequentially(String(value),{delay:10});await input.press('Tab')}
 const apply=async()=>{await p.getByRole('button',{name:'生成预览',exact:true}).click();await p.getByRole('button',{name:'确认生成',exact:true}).click({timeout:45000});await p.waitForTimeout(1300)}
 await p.getByRole('button',{name:'支具成型',exact:true}).click();await fill('厚度',2);await fill('法向偏移',0)
 // Exercise recovery on this browser's isolated synthetic STL only.
 await p.evaluate(()=>{
   const original=Storage.prototype.setItem
   Storage.prototype.setItem=function(key,value){
     if(key.includes('clinivol-cad-project-') && key.includes('local-model-')){
       Storage.prototype.setItem=original
       throw new DOMException('QA storage quota','QuotaExceededError')
     }
     return original.call(this,key,value)
   }
 })
 await apply()
 const saveAlert=p.locator('.cad-save-notice')
 await saveAlert.waitFor({timeout:8000})
 h.check('save error appears below the CAD toolbar, above the canvas and outside the tools',await saveAlert.evaluate(el=>{
   const rect=el.getBoundingClientRect()
   return rect.top>=document.querySelector('.cad-toolbar').getBoundingClientRect().bottom-1&&rect.bottom<=document.querySelector('.cad-body').getBoundingClientRect().top+1
 }))
 await p.getByRole('button',{name:'重试保存',exact:true}).click()
 await saveAlert.waitFor({state:'hidden'})
 h.check('retry clears the save alert without removing the shell',await p.getByText('支具壳体',{exact:true}).first().isVisible())
 await p.getByRole('button',{name:'透气镂空',exact:true}).click();await p.getByRole('button',{name:'心形',exact:true}).click()
 for(const [label,value]of[['表面位置','0.015066974936877755,5.195714840746704,2'],['轴向向量','0,0,1'],['开口宽度',8],['开口长度',8],['贯穿深度',4],['旋转',0]])await fill(label,value)
 await p.getByRole('button',{name:'添加到列表',exact:true}).click()
 await apply()
 const project=await p.evaluate(()=>{const key=Object.keys(localStorage).find(k=>k.includes('local-model-')&&k.includes('clinivol-cad-project-QA-MEDICAL-CAD-20261209-arm-cad'));return JSON.parse(localStorage.getItem(key))})
 assert(project.objects.some(o=>o.medical?.steps?.some(s=>s.tool==='hollow')))
 await p.locator('.cad-tree-history').filter({hasText:'透气镂空'}).click()
 await p.locator('.cad-tree-history').filter({hasText:/^透气孔$/}).click()
 const fields=p.locator('.cad-property-values');await fields.waitFor()
 h.check('owner stays a model name and outline shows the preset summary',await fields.innerText().then(t=>t.includes('所属对象')&&t.includes('支具壳体')&&t.includes('心形 · 64 点')&&!t.includes('0.015066974936877755')))
 const layout=[]
 const shot=async name=>{await p.mouse.move(750,740);await p.waitForTimeout(180);await p.screenshot({path:join(run.directory,name+'.png'),animations:'disabled'});run.keep(name+'.png')}
 for(const theme of['light','dark'])for(const width of[1366,1440,1920]){
  await p.setViewportSize({width,height:width===1366?768:1000});await p.evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.setAttribute('theme-mode',theme)},theme)
  const result=await fields.evaluate(el=>({overflow:el.scrollWidth-el.clientWidth,height:el.getBoundingClientRect().height,rows:[...el.querySelectorAll(':scope>div')].map(row=>({label:row.querySelector('dt').getBoundingClientRect().top,value:row.querySelector('dd').getBoundingClientRect().top,text:row.querySelector('dd').textContent}))}))
  h.check(theme+' '+width+' property columns fit and align at the top',result.overflow<=1&&result.height<420&&result.rows.every(row=>Math.abs(row.label-row.value)<1))
  layout.push({theme,width,...result});if(width===1440)await shot('properties-'+theme)
 }
 await p.setViewportSize({width:1440,height:1000});await p.evaluate(()=>{document.documentElement.dataset.theme='light';document.documentElement.setAttribute('theme-mode','light')})
 await p.evaluate(async project=>{const f=await import('/tests/fixtures/cad-submission-dialog.tsx');f.mount(project)},project)
 const dialog=p.locator('.t-dialog:visible');await dialog.waitFor();await p.waitForTimeout(350)
 h.check('submission uses one header with its explanation before the model choices',await dialog.locator('h3').count()===0&&await dialog.locator('.result-submission-content').evaluate(el=>el.firstElementChild.tagName==='P'&&el.firstElementChild.textContent==='所选模型将生成正式审核版本并提交医生审核。'))
 const bounds=await dialog.boundingBox();console.log('Dialog bounds '+JSON.stringify(bounds));h.check('native TDesign dialog stays compact and centered',Math.abs(bounds.width-480)<1&&Math.abs(bounds.x+bounds.width/2-720)<1&&bounds.height<400)
 await shot('submission-light')
 const check=dialog.locator('label.t-checkbox').first(),confirm=dialog.locator('.t-dialog__confirm')
 await check.click();h.check('empty selection disables submission',(await confirm.getAttribute('class')).includes('t-is-disabled'));await check.click();h.check('selection re-enables submission',!(await confirm.getAttribute('class')).includes('t-is-disabled'))
 await p.route('**/api/admin/business/cad-submit',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'界面验证：提交失败后可重试'})}))
 await confirm.click();await dialog.getByText('界面验证：提交失败后可重试',{exact:true}).waitFor();h.check('failure feedback and retry remain available',await confirm.isEnabled())
 h.check('submission errors precede the introduction and scrollable checklist',await dialog.locator('.result-submission-content > .t-alert:first-child').isVisible())
 await dialog.getByRole('button',{name:'取消',exact:true}).click();await dialog.waitFor({state:'hidden'})
 const longProject=structuredClone(project),body=longProject.objects.find(o=>o.kind==='generated');body.name='长名称模型_'+('CliniVol_model_'.repeat(8))
 await p.evaluate(async project=>{const f=await import('/tests/fixtures/cad-submission-dialog.tsx');f.mount(project)},longProject)
 await p.setViewportSize({width:1366,height:768});await p.locator('.t-dialog:visible').waitFor()
 const overflow=await p.locator('.result-submission-objects').evaluate(el=>el.scrollWidth-el.clientWidth)
 h.check('long model names remain within the dialog body',overflow<=1)
 await shot('submission-long-name');await p.locator('.t-dialog:visible').getByRole('button',{name:'取消',exact:true}).click()
 assert.equal(h.errors.length,0,JSON.stringify(h.errors));writeFileSync(join(run.directory,'proof.json'),JSON.stringify({date:'2026-12-11',checks:h.checks,layout,errors:h.errors},null,2));run.keep('proof.json');success=true
}finally{await h.stop('cad-property-dialog-20261211',{success});const result=run.finish({success});console.log(JSON.stringify(result))}
