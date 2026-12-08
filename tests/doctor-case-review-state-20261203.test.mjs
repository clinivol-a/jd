import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
const compiled=await build({entryPoints:['src/doctor/model.ts'],bundle:true,write:false,platform:'node',format:'esm'}),model=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
test('old order status selection is cleared while genuine result review statuses remain',()=>{assert.equal(model.normalizeDoctorCaseFilter({...model.defaultDoctorFilter(),status:'处理中'}).status,'all');assert.equal(model.normalizeDoctorCaseFilter({...model.defaultDoctorFilter(),status:'审核通过'}).status,'审核通过')});
test('latest readable artifact utility uses the later submission at the same time',()=>{const a={id:'old',orderId:'o',taskId:'t',version:'V01',revision:2,submittedAt:'2026-12-02T01:00:00Z'},b={...a,id:'new',version:'V02',revision:1};assert.equal(model.currentDoctorArtifacts([a,b],'o')[0].id,'new')});

test('demo approval copy is readable without rewriting audit history or other actual opinions',()=>{
 const original={id:'event-1',orderId:'DOCTOR-DEMO-ORDER-06',type:'review-pass',reason:'合成示例：本次提交版本已核对。'},saved=structuredClone(original);
 assert.equal(model.doctorReviewNote(original),'已核对设计成果，同意通过。');assert.deepEqual(original,saved);
 for(const event of [{...original,reason:'请保留导板开口方向。'},{...original,orderId:'real-order'},{...original,type:'review-return'}])assert.equal(model.doctorReviewNote(event),event.reason);
});
