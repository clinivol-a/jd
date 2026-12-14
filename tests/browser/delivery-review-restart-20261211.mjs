import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {start} from '../../.local/media-review-20261207/harness.mjs'
import {createArtifactManager} from '../../scripts/local-artifacts.mjs'
const saved=JSON.parse(readFileSync('.local/media-review-20261207/delivery-review-checkpoint.json')),run=createArtifactManager().createRun('delivery-review-restart-20261211')
let h,success=false
try{
 h=await start();const e=await h.client('chen-yu'),d=await h.client(saved.doctorAccountId),f=await h.client('LEADER-E-FEA'),cad=saved.cad[1],reconstruction=saved.reconstruction[1]
 const input=await f.call('task-input-preview?taskId='+saved.feaId)
 h.check('new service and login restore the exact approved CAD V02 input and independent STL',input.artifact.id===cad.id&&input.artifact.fileHash===cad.fileHash&&input.models[0].fileHash===cad.objects[0].fileHash)
 h.s.reload();h.check('both original review versions remain pinned after restart',[...saved.reconstruction,...saved.cad].every(expected=>h.s.state.artifacts.some(a=>a.id===expected.id&&a.version===expected.version&&a.fileId===expected.fileId&&a.fileHash===expected.fileHash)))
 await d.go('doctor/review/'+cad.id+'/'+cad.version);await d.p.locator('[data-node-kind=delivery] .cad-tree-select[aria-current=true]').waitFor();await d.p.reload();await d.p.locator('[data-node-kind=delivery] .cad-tree-select[aria-current=true]').waitFor()
 h.check('refresh and fresh login select the formal CAD leaf without highlighting its design duplicate',await d.p.locator('[data-node-kind=delivery] [aria-current=true]').count()===1&&await d.p.locator('[data-node-kind=object] .cad-tree-select[aria-current=true]').count()===0)
 h.check('locked CAD keeps its final label and prevents new doctor suggestions',await d.p.getByText('最终成果',{exact:true}).isVisible()&&await d.p.getByRole('button',{name:'添加建议',exact:true}).isDisabled())
 await d.p.screenshot({path:join(run.directory,'cad-final-restored.png'),animations:'disabled'});run.keep('cad-final-restored.png')
 await e.go('cad/'+saved.cadId);await e.p.locator('[data-node-kind=delivery]').waitFor();await e.p.locator('.cad-load-overlay').waitFor({state:'hidden'});h.check('engineer restores the frozen processed object and final V02 manifest',await e.p.locator('[data-node-kind=delivery]').count()===1&&await e.p.locator('.cad-delivery-version').innerText()==='V02'&&await e.p.getByRole('button',{name:'导板基体',exact:true}).isDisabled())
 await d.go('doctor/review/'+reconstruction.id+'/'+reconstruction.version);await d.p.reload();await d.p.locator('.professional-result-view canvas').waitFor({timeout:20000})
 h.check('reconstruction restores the final official STL and selected result row',await d.p.locator('.series-delivery-heading').innerText().then(t=>t.includes('最终成果')&&t.includes('V02'))&&await d.p.locator('.series-delivery-selected button[aria-current=true]').isVisible())
 await d.p.screenshot({path:join(run.directory,'reconstruction-final-restored.png'),animations:'disabled'});run.keep('reconstruction-final-restored.png')
 const feedback=await d.call('review-collaboration?resultId='+cad.id+'&version='+cad.version)
 h.check('old CAD spatial opinion and real reply keep their original V01 identity',feedback.comments.length===1&&feedback.comments[0].resultId===saved.cad[0].id&&feedback.comments[0].resultVersion==='V01')
 assert.equal(h.errors.length,0,JSON.stringify(h.errors));writeFileSync(join(run.directory,'restart-evidence.json'),JSON.stringify({date:'2026-12-11',checks:h.checks,errors:h.errors,source:input.source,objects:input.cad.objects},null,2));run.keep('restart-evidence.json');success=true
}finally{if(h)await h.stop('delivery-review-restart-20261211',{success});console.log(JSON.stringify(run.finish({success})))}
