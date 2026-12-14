import {deliveryCheck} from '../../../src/cad/cadDelivery.mjs'
export default async function(h,ctx){
 const p=ctx.e.p
 ctx.fill=async(label,value)=>{const input=p.locator('[data-cad-param="'+label+'"] input,[data-cad-param="'+label+'"] textarea').first();await input.click();await p.waitForTimeout(70);await input.press('ControlOrMeta+A');await input.pressSequentially(String(value),{delay:10});await input.press('Tab')}
 ctx.project=async()=>p.evaluate(id=>{const key=Object.keys(localStorage).find(key=>!key.includes('local-model-')&&key.endsWith('clinivol-cad-project-'+id));return key?JSON.parse(localStorage.getItem(key)):null},ctx.cad.id)
 await p.locator('.cad-tool-scheme .t-select').click();await p.locator('.t-select-option:visible').filter({hasText:'体外支具'}).click()
 await p.getByRole('button',{name:'选区',exact:true}).click();await p.locator('.t-dropdown__item:visible').filter({hasText:/^涂选$/}).click()
 const box=await p.locator('.cad-webgl-host canvas').boundingBox()
 for(const [x,y]of[[.52,.56],[.5,.5],[.58,.62]]){await p.mouse.move(box.x+box.width*x,box.y+box.height*y);await p.mouse.down();await p.mouse.move(box.x+box.width*(x+.025),box.y+box.height*(y+.025),{steps:8});await p.mouse.up();if(await p.getByRole('button',{name:'保存选区',exact:true}).isEnabled())break}
 await p.getByRole('button',{name:'保存选区',exact:true}).click();await p.getByRole('button',{name:'支具成型',exact:true}).click()
 await ctx.fill('名称','支具壳体');await ctx.fill('厚度',2);await ctx.fill('法向偏移',0);await p.getByRole('button',{name:'生成预览',exact:true}).click();await p.getByRole('button',{name:'确认生成',exact:true}).click({timeout:45000});await p.waitForTimeout(1250)
 ctx.designV01=await ctx.project();ctx.body=ctx.designV01.objects.find(o=>o.kind==='generated');ctx.unprocessedStats=deliveryCheck(ctx.body)
 h.check('real CT shell is eligible before any hollow, hole or label feature',ctx.unprocessedStats.eligible&&!ctx.designV01.features.some(f=>['medical:hollow','medical:label','medical:guide-hole'].includes(f.tool)))
 await p.getByRole('button',{name:'提交审核',exact:true}).click();await p.locator('.result-submission-content').waitFor()
 h.check('confirmed shell is listed and selected by default',await p.locator('.result-submission-objects input[type=checkbox]').isChecked());await ctx.shot(ctx.e,'cad-shell-without-hollow-confirm')
 await p.getByRole('button',{name:'确认提交审核',exact:true}).click();await p.locator('.result-submission-content').waitFor({state:'hidden'})
 h.s.reload();ctx.c1=structuredClone(h.s.state.artifacts.filter(a=>a.taskId===ctx.cad.id).at(-1));await ctx.d.go('doctor/review/'+ctx.c1.id+'/'+ctx.c1.version)
 await ctx.d.p.locator('.cad-webgl-host canvas').waitFor();await ctx.d.p.locator('.cad-load-overlay').waitFor({state:'hidden'})
 h.check('doctor defaults to one delivered leaf and no editable-tree duplicate highlight',await ctx.d.p.locator('[data-node-kind=delivery] .cad-tree-select[aria-current=true]').count()===1&&await ctx.d.p.locator('[data-node-kind=object] .cad-tree-select[aria-current=true]').count()===0)
 h.check('delivery version is in the heading with no separate status subtitle',await ctx.d.p.locator('.cad-delivery-version').innerText()==='V01'&&await ctx.d.p.locator('.cad-delivery-status').count()===0)
 await ctx.shot(ctx.d,'cad-doctor-delivery-default-v01');return {objectId:ctx.body.id,metrics:ctx.unprocessedStats.metrics,resultId:ctx.c1.id}
}
