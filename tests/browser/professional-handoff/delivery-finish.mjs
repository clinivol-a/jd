import {createHash} from 'node:crypto'
import {deliveryWorldMesh,deliveryStl} from '../../../src/cad/cadDelivery.mjs'
import {storedFile} from '../../../server/unified/files.mjs'
export default async function(h,ctx){
 await ctx.f.go('project/'+ctx.order().projectId);await ctx.f.p.reload();await ctx.f.p.getByRole('button',{name:'继续设计',exact:true}).click();await ctx.f.p.locator('.finite-element-model canvas').waitFor({timeout:30000})
 ctx.feaInput=await ctx.f.call('task-input-preview?taskId='+ctx.fea.id)
 h.check('FEA automatically receives the same approved V02 file and actual object',ctx.feaInput.artifact.id===ctx.c2.id&&ctx.feaInput.artifact.version==='V02'&&ctx.feaInput.models.length===1&&ctx.feaInput.models[0].fileHash===ctx.c2.cad.objects[0].fileHash)
 for(const artifact of[ctx.c1,ctx.c2])for(const row of artifact.cad.objects){const object=artifact.cad.project.objects.find(o=>o.id===row.objectId),bytes=deliveryStl([deliveryWorldMesh(object,artifact.cad.origin)]),hash=createHash('sha256').update(bytes).digest('hex');h.check(artifact.version+' archived STL equals its exact confirmed engineering mesh',hash===row.fileHash&&hash===createHash('sha256').update(storedFile(h.s,row.fileId).bytes).digest('hex'))}
 await ctx.shot(ctx.f,'fea-approved-cad-v02');await ctx.d.go('doctor/review/'+ctx.r1.id+'/'+ctx.r1.version);await ctx.d.p.locator('.professional-result-view canvas').waitFor()
 h.check('historical reconstruction V01 remains a submission, not the later final version',await ctx.d.p.locator('.series-delivery-heading').innerText().then(text=>text.includes('提交成果')&&text.includes('V01')&&!text.includes('最终成果')))
 await ctx.d.go('doctor/review/'+ctx.r2.id+'/'+ctx.r2.version);await ctx.d.p.locator('.professional-result-view canvas').waitFor();await ctx.d.p.locator('.series-delivery-heading').getByText('最终成果',{exact:true}).waitFor();await ctx.shot(ctx.d,'reconstruction-final-v02')
 const old=JSON.parse(ctx.fs.readFileSync('.local/media-review-20261207/handoff-checkpoint.json'));ctx.original=old;const referenceName=h.s.state.artifacts.find(a=>a.id===old.resultId).cad.project.objects.find(o=>o.kind==='reference').name;await ctx.d.go('doctor/review/'+old.resultId+'/'+old.resultVersion);await ctx.d.p.locator('.cad-load-overlay').waitFor({state:'hidden'});await ctx.d.p.locator('[data-node-kind=delivery]').last().waitFor()
 h.check('the other order retains both submitted objects in manifest order',JSON.stringify(await ctx.d.p.locator('[data-node-kind=delivery]').evaluateAll(rows=>rows.map(row=>row.dataset.objectId)))===JSON.stringify(old.objects.map(o=>o.objectId)))
 h.check('multi-object review shows every delivery and hides the reference by default',await ctx.d.p.getByRole('button',{name:'隐藏联调主体',exact:true}).count()===1&&await ctx.d.p.getByRole('button',{name:'隐藏导向套',exact:true}).count()===1&&await ctx.d.p.getByRole('button',{name:'显示'+referenceName,exact:true}).count()===1)
 await ctx.shot(ctx.d,'cad-two-deliveries-default');return{order:ctx.order().businessNo,newCad:ctx.c2.id,oldCad:old.resultId,checks:h.checks.length,errors:h.errors}
}
