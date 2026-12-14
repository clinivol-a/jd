import {loadTsModule} from '../../helpers/loadTsModule.mjs'
import {deliveryCheck} from '../../../src/cad/cadDelivery.mjs'
export default async function(h,ctx){
 const d=ctx.d.p,p=ctx.e.p
 await ctx.suggest(ctx.d,d.locator('.cad-webgl-host canvas'),'请增加一处透气镂空后复核。')
 await d.getByRole('button',{name:'审核退回',exact:true}).click();await d.getByPlaceholder('请填写具体的修改意见').fill('请核对设计要求，增加一处透气镂空后提交复核。');await d.getByRole('button',{name:'确认退回',exact:true}).click();await d.locator('.t-dialog:visible').waitFor({state:'hidden'})
 await ctx.e.go('cad/'+ctx.cad.id);await p.locator('.cad-load-overlay').waitFor({state:'hidden'});await p.locator('.cad-webgl-host canvas').waitFor()
 const codec=await loadTsModule('src/cad/medicalMesh.ts'),mesh=codec.unpackMesh(ctx.body.mesh);let largest=-1,point,axis
 for(let i=0;i<mesh.indices.length;i+=3){const pts=mesh.indices.slice(i,i+3).map(id=>mesh.positions.slice(id*3,id*3+3)),u=pts[1].map((n,d)=>n-pts[0][d]),v=pts[2].map((n,d)=>n-pts[0][d]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],size=Math.hypot(...cross);if(size>largest){largest=size;point=pts[0].map((_,d)=>pts.reduce((sum,p)=>sum+p[d],0)/3);axis=cross.map(n=>n/size)}}
 await p.getByRole('button',{name:'透气镂空',exact:true}).click();await p.getByRole('group',{name:'预设图案'}).getByRole('button',{name:'矩形',exact:true}).click()
 for(const [name,value]of[['表面位置',point.join(',')],['轴向向量',axis.join(',')],['开口宽度',1],['开口长度',1],['贯穿深度',4],['旋转',0]])await ctx.fill(name,value)
 await p.getByRole('button',{name:'添加到列表',exact:true}).click()
 await p.getByRole('button',{name:'生成预览',exact:true}).click();await p.getByRole('button',{name:'确认生成',exact:true}).click({timeout:45000});await p.waitForTimeout(1250)
 ctx.designV02=await ctx.project();const body=ctx.designV02.objects.find(o=>o.id===ctx.body.id);ctx.processedStats=deliveryCheck(body)
 h.check('optional hollow changes the actual shell mesh and preserves one deliverable entity',ctx.processedStats.eligible&&body.mesh.data!==ctx.body.mesh.data&&ctx.designV02.objects.filter(o=>o.kind==='generated').length===1&&ctx.designV02.features.some(f=>f.tool==='medical:hollow'&&f.objectId===body.id))
 await p.getByRole('button',{name:/审核意见/}).first().click();await p.locator('.review-issue-select').first().click();await p.locator('.review-thread textarea').fill('已在原壳体完成透气镂空，保留 V01 原几何和原始意见。');await p.getByRole('button',{name:'发送回复',exact:true}).click();await p.getByRole('button',{name:'标记当前问题已修改',exact:true}).click()
 await p.locator('.review-comments-panel').getByRole('button',{name:'提交审核',exact:true}).click();await p.locator('.result-submission-content').waitFor();await p.getByRole('button',{name:'确认提交审核',exact:true}).click();await p.locator('.result-submission-content').waitFor({state:'hidden'})
 h.s.reload();ctx.c2=structuredClone(h.s.state.artifacts.filter(a=>a.taskId===ctx.cad.id).at(-1));h.check('V02 exports the processed mesh while V01 stays immutable',ctx.c2.version==='V02'&&ctx.c2.cad.objects.length===1&&ctx.c2.cad.objects[0].fileHash!==ctx.c1.cad.objects[0].fileHash&&JSON.stringify(h.s.state.artifacts.find(a=>a.id===ctx.c1.id).cad)===JSON.stringify(ctx.c1.cad))
 await ctx.d.go('doctor/review/'+ctx.c2.id+'/'+ctx.c2.version);await d.locator('.cad-load-overlay').waitFor({state:'hidden'});await d.locator('[data-node-kind=delivery] .cad-tree-select[aria-current=true]').waitFor()
 h.check('submitted tree contains the processed entity once, without duplicating its operation history',await d.locator('[data-node-kind=delivery]').count()===1&&await d.locator('.cad-delivery-version').innerText()==='V02')
 await ctx.shot(ctx.d,'cad-doctor-processed-v02');return {result:ctx.c2.id,objects:ctx.c2.cad.objects,initial:ctx.unprocessedStats,processed:ctx.processedStats}
}
