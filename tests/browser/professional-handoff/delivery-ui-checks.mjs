export default async function(h,ctx){
 const p=ctx.d.p,layout=[]
 for(const theme of['light','dark'])for(const width of[1366,1440,1920]){
  await p.setViewportSize({width,height:width===1366?768:1000});await p.evaluate(theme=>{document.documentElement.dataset.theme=theme;document.documentElement.setAttribute('theme-mode',theme)},theme)
  const trigger=p.locator('.cad-task-actions .review-opinion-trigger'),popup=p.locator('.cad-body>.review-comments-panel')
  if(await popup.count())await trigger.click()
  const bounds=await p.locator('.cad-viewport').boundingBox(),body=await p.locator('.cad-body').boundingBox()
  await trigger.click();await popup.waitFor()
  const panel=await popup.boundingBox(),after=await p.locator('.cad-viewport').boundingBox(),overflow=await p.locator('.cad-tree-panel').evaluate(el=>el.scrollWidth-el.clientWidth)
  h.check(theme+' '+width+' review popup floats inside CAD without resizing the viewport',bounds.x===after.x&&bounds.width===after.width&&panel.y>body.y&&panel.x+panel.width<body.x+body.width&&panel.y+panel.height<body.y+body.height&&overflow<=1)
  layout.push({theme,width,canvasRight:bounds.x+bounds.width,reviewLeft:panel.x})
  await trigger.click();await popup.waitFor({state:'hidden'})
 }
 await p.setViewportSize({width:1440,height:1000});await p.evaluate(()=>{document.documentElement.dataset.theme='light';document.documentElement.setAttribute('theme-mode','light')});await ctx.shot(ctx.d,'cad-two-deliveries-default')
 const e=ctx.e.p,project=structuredClone(ctx.designV02);project.objects.push({...project.objects.find(o=>o.kind==='generated'),id:'invalid-model',name:'待检查壳体',mesh:undefined,medical:undefined})
 await e.evaluate(async project=>(await import('/tests/fixtures/cad-submission-dialog.tsx?delivery-review-20261211')).mount(project),project);const dialog=e.locator('.t-dialog:visible').filter({hasText:'待检查壳体'});await dialog.waitFor()
 const items=dialog.locator('.result-submission-item');h.check('invalid design entities remain visible with their actual reason',await items.count()===2&&await items.last().innerText().then(t=>t.includes('待检查壳体')&&t.includes('未生成有效实体网格')))
 h.check('only the valid shell is selected and the invalid checkbox stays disabled',await items.first().getByRole('checkbox').isChecked()&&await items.last().getByRole('checkbox').isDisabled())
 await dialog.getByRole('button',{name:'检查网格',exact:true}).click();h.check('the diagnostic action targets the invalid entity',await e.locator('#cad-submission-fixture').getAttribute('data-inspected-id')==='invalid-model')
 await ctx.shot(ctx.e,'cad-invalid-reason');await dialog.getByRole('button',{name:'取消',exact:true}).click()
 ctx.layoutEvidence=layout;return {checks:h.checks.length,errors:h.errors}
}
