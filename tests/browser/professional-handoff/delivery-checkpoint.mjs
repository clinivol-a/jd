import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
export default async function(h,ctx){
 h.s.reload()
 const artifact=a=>{const current=h.s.state.artifacts.find(row=>row.id===a.id);return{id:current.id,version:current.version,taskId:current.taskId,orderId:current.orderId,reviewStatus:current.reviewStatus,locked:!!current.locked,fileId:current.fileId,fileHash:current.fileHash,objects:current.cad?.objects}}
 const source=h.s.state.files.find(f=>f.id===ctx.order().materials[0].id),original=JSON.parse(ctx.fs.readFileSync('.local/media-review-20261207/handoff-checkpoint.json'))
 h.check('previous order files and object identities stay unchanged',h.s.state.artifacts.find(a=>a.id===original.resultId).fileHash===original.fileHash&&JSON.stringify(h.s.state.artifacts.find(a=>a.id===original.resultId).cad.objects)===JSON.stringify(original.objects))
 const proof={date:'2026-12-11',source:{name:source.name,bytes:source.size,sha256:source.sha256},order:{id:ctx.orderId,businessNo:ctx.order().businessNo},tasks:ctx.tasks().map(({id,stage,status,inputArtifact})=>({id,stage,status,inputArtifact})),reconstruction:[artifact(ctx.r1),artifact(ctx.r2)],cad:[artifact(ctx.c1),artifact(ctx.c2)],actualShell:{objectId:ctx.body.id,kind:ctx.body.kind,initial:ctx.unprocessedStats,afterHollow:ctx.processedStats},fea:{source:ctx.feaInput.source,artifact:{id:ctx.feaInput.artifact.id,version:ctx.feaInput.artifact.version,fileHash:ctx.feaInput.artifact.fileHash},models:ctx.feaInput.models.map(({model,...row})=>({...row,triangles:model.indices.length/3}))},otherOrder:{id:original.orderId,resultId:original.resultId,version:original.resultVersion,objects:original.objects},checks:h.checks,errors:h.errors}
 if(h.errors.length)throw Error('Uncaught browser errors')
 writeFileSync(join(ctx.out,'business-evidence.json'),JSON.stringify(proof,null,2));ctx.run.keep('business-evidence.json')
 const mesh=ctx.meshEvidence;Object.assign(mesh,{objectId:'CT-shell-reproduction',kind:'generated',actualWorkflowShellId:ctx.body.id,currentWorkflowSourceFileId:ctx.r2.fileId});writeFileSync(join(ctx.out,'mesh-evidence.json'),JSON.stringify(mesh,null,2))
 const result=ctx.run.finish({success:true}),checkpoint={date:'2026-12-11',directory:h.directory,evidenceDirectory:result.evidenceDirectory,orderId:ctx.orderId,reconId:ctx.recon.id,cadId:ctx.cad.id,feaId:ctx.fea.id,doctorAccountId:ctx.doctorId,reconstruction:proof.reconstruction,cad:proof.cad,otherOrder:proof.otherOrder}
 writeFileSync('.local/media-review-20261207/delivery-review-checkpoint.json',JSON.stringify(checkpoint),{mode:0o600})
 h.requests.splice(0,h.requests.length,...h.requests.map(r=>({accountId:r.accountId,path:r.path,body:{id:r.body?.id,taskId:r.body?.taskId,action:r.body?.action,resultId:r.body?.resultId}})))
 return {evidenceDirectory:result.evidenceDirectory,checks:h.checks.length,errors:h.errors}
}
