export default async function(h,ctx){const p=ctx.d.p;
 ctx.suggest=async(c,canvas,text)=>{const p=c.p;await p.getByRole('button',{name:'添加建议',exact:true}).click();const box=await canvas.boundingBox();for(const[x,y]of[[.5,.5],[.5,.65],[.45,.45],[.6,.4],[.4,.7],[.65,.6],[.35,.5]]){await p.mouse.click(box.x+box.width*x,box.y+box.height*y);await p.waitForTimeout(150);if(await p.getByPlaceholder('请描述需要修改的内容').isVisible().catch(()=>false))break}await p.getByPlaceholder('请描述需要修改的内容').fill(text);await p.getByRole('button',{name:'发送建议',exact:true}).click();await p.getByPlaceholder('请描述需要修改的内容').waitFor({state:'hidden'})};
 await p.locator('.professional-result-view canvas').waitFor({timeout:20000});
 const trigger=p.locator('.professional-toolbar .review-opinion-trigger');
 const panel=p.locator('.review-comments-panel');
 const view=p.locator('.workspace-body > .view-area');
 const before=await view.boundingBox();
 h.check('reconstruction review starts with opinions closed',await trigger.getAttribute('aria-expanded')==='false'&&!await panel.count()&&!await p.locator('[aria-label="展开审核意见"]').count());
 await trigger.click();
 await panel.waitFor({state:'visible'});
 const floating=await panel.evaluate(el=>{
   const rect=el.getBoundingClientRect(),body=el.parentElement.getBoundingClientRect();
   return rect.top>body.top&&rect.right<body.right&&rect.bottom<body.bottom;
 });
 const after=await view.boundingBox();
 h.check('opinions float without resizing the reconstruction viewport',floating&&before&&after&&before.x===after.x&&before.width===after.width);
 await p.getByRole('button',{name:'关闭审核意见',exact:true}).click();
 await trigger.click();
 await panel.waitFor({state:'visible'});
 await trigger.click();
 await panel.waitFor({state:'hidden'});
 await ctx.suggest(ctx.d,p.locator('.professional-result-view canvas'),'请调整骨组织阈值后重新生成，核对该处边界。');
 await p.getByRole('button',{name:'审核退回',exact:true}).click();await p.getByPlaceholder('请填写具体的修改意见').fill('请按定位建议调整基础阈值，重新生成后提交。');await p.getByRole('button',{name:'确认退回',exact:true}).click();await p.locator('.t-dialog:visible').waitFor({state:'hidden'});h.check('doctor returns real reconstruction V01 through existing UI',ctx.tasks()[0].status==='审核退回');await ctx.e.go('workspace/'+ctx.recon.id);await ctx.e.p.getByRole('button',{name:/审核意见/}).first().click();return {opinions:await ctx.e.p.locator('.review-issue-item').count(),buttons:await ctx.e.p.locator('.review-comments-panel button').allTextContents()};
}
