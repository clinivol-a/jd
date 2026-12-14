export default async function(h,ctx){
 const p=ctx.d.p
 await ctx.d.go('doctor/review/'+ctx.r1.id+'/'+ctx.r1.version);await p.reload();await p.locator('.professional-result-view canvas').waitFor({timeout:20000})
 h.check('historical reconstruction V01 keeps its exact submission group and version',await p.locator('.series-delivery-heading').innerText().then(t=>t.includes('提交成果')&&t.includes('V01')&&!t.includes('最终成果')))
 const oldFile=await ctx.d.call('result-preview?resultId='+ctx.r1.id+'&version='+ctx.r1.version);h.check('old reconstruction file does not follow a later working model',oldFile.file.id===ctx.r1.fileId&&oldFile.file.sha256===ctx.r1.fileHash)
 await ctx.d.go('doctor/review/'+ctx.r2.id+'/'+ctx.r2.version);await p.reload();await p.locator('.professional-result-view canvas').waitFor({timeout:20000});await p.locator('.series-delivery-heading').getByText('最终成果',{exact:true}).waitFor();await ctx.shot(ctx.d,'reconstruction-final-v02')
 const old=JSON.parse(ctx.fs.readFileSync('.local/media-review-20261207/handoff-checkpoint.json'));ctx.original=old;h.s.reload();const referenceName=h.s.state.artifacts.find(a=>a.id===old.resultId).cad.project.objects.find(o=>o.kind==='reference').name
 await ctx.d.go('doctor/review/'+old.resultId+'/'+old.resultVersion);await p.reload();await p.locator('.cad-load-overlay').waitFor({state:'hidden'});await p.locator('[data-node-kind=delivery]').last().waitFor()
 h.check('other order retains both submitted objects in its manifest order',JSON.stringify(await p.locator('[data-node-kind=delivery]').evaluateAll(rows=>rows.map(row=>row.dataset.objectId)))===JSON.stringify(old.objects.map(o=>o.objectId)))
 h.check('multi-object review shows all delivery models and hides its reference',await p.getByRole('button',{name:'隐藏联调主体',exact:true}).count()===1&&await p.getByRole('button',{name:'隐藏导向套',exact:true}).count()===1&&await p.getByRole('button',{name:'显示'+referenceName,exact:true}).count()===1)
 const trigger=p.locator('.cad-task-actions .review-opinion-trigger'),panel=p.locator('.cad-body>.review-comments-panel')
 h.check('CAD opens with opinions closed',await trigger.getAttribute('aria-expanded')==='false'&&await panel.count()===0)
 await trigger.click();await panel.getByRole('button',{name:'关闭审核意见'}).click()
 h.check('closing the review popup leaves the CAD toolbar available',await trigger.getAttribute('aria-expanded')==='false'&&await panel.count()===0)
 await ctx.shot(ctx.d,'cad-two-deliveries-default');return {order:ctx.order().businessNo,checks:h.checks.length,errors:h.errors}
}
