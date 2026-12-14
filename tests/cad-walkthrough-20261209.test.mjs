import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);async function load(file){const r=await build({entryPoints:[file],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',jsx:'automatic'}),m={exports:{}};new Function('require','module','exports',r.outputFiles[0].text)(require,m,m.exports);return m.exports}
const ctx=await load('src/cad/medicalContext.ts'),project=await load('src/cad/cadProject.ts'),loading=await load('src/cad/cadLoading.ts');
const ref={id:'source',version:'V02',taskId:'upstream',projectId:'project',orderId:'order'},task={id:'cad',sharedBusiness:true,upstreamApproved:true,upstreamTaskId:'upstream',orderId:'order',projectId:'project',inputArtifact:ref,upstreamArtifact:ref};
test('source admission distinguishes business prerequisites and compares exact formal version',()=>{
 assert.equal(ctx.medicalSource(task).error,undefined);
 for(const [delta,code]of [[{upstreamApproved:false},'waiting-upstream'],[{inputArtifact:undefined,upstreamArtifact:undefined},'missing-source'],[{inputArtifact:{...ref,simulated:true}},'no-geometry'],[{inputArtifact:{...ref,orderId:'other'}},'source-mismatch'],[{upstreamArtifact:{...ref,version:'V03'}},'source-mismatch']]){const result=ctx.medicalSource({...task,...delta});assert.equal(result.issue.code,code);assert.equal(result.issue.retryable,false)}
});
const memory=()=>{const m=new Map();return {m,getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)}};
test('compatibility protects original project and snapshots, including nested malformed content',()=>{
 for(const mutation of [p=>({...p,upstreamVersion:'V01'}),p=>({...p,upstreamModelId:'old'}),p=>({...p,objects:[null]}),p=>({...p,sketches:[null]}),p=>({...p,regions:[{}]})]){
 const s=memory(),p=project.initialCadProject('cad','source','V02'),stored=JSON.stringify(mutation(p));s.setItem('clinivol-cad-project-cad',stored);s.setItem('clinivol-cad-snapshots-cad','historical bytes');
 assert.notEqual(project.cadProjectCompatibility('cad','source','V02',s).status,'normal');assert.equal(project.readCadProject('cad','source','V02',s).savedAt,null);assert.throws(()=>project.saveCadProject(p,s));assert.equal(s.getItem('clinivol-cad-project-cad'),stored);assert.equal(s.getItem('clinivol-cad-snapshots-cad'),'historical bytes');
 }
 const s=memory();s.setItem('clinivol-cad-project-cad','{broken');assert.equal(project.cadProjectCompatibility('cad','source','V02',s).status,'invalid-format');assert.equal(s.getItem('clinivol-cad-project-cad'),'{broken');
});
test('successful writes have actual timestamps; quota failures preserve last save',()=>{
 const s=memory(),p=project.initialCadProject('cad','source','V02'),saved=project.saveCadProject(p,s),bytes=s.getItem('clinivol-cad-project-cad');assert(Number.isFinite(Date.parse(saved.savedAt)));
 s.setItem=()=>{throw new DOMException('full','QuotaExceededError')};assert.throws(()=>project.saveCadProject({...saved,objects:[{...saved.objects[0],name:'changed'}]},s),{name:'QuotaExceededError'});assert.equal(s.getItem('clinivol-cad-project-cad'),bytes)
});
test('preview validates server artifact, file geometry, API status, and retry classification',async()=>{
 const oldFetch=globalThis.fetch,signal=new AbortController().signal,model={positions:[0,0,0,3,0,0,0,4,0],indices:[0,1,2],kind:'stl',variant:0,resultKey:'real'};
 try{
 for(const [status,data,code]of [[200,{artifact:{...ref,locked:true,reviewStatus:'审核通过'},model},null],[200,{artifact:{...ref,locked:false,reviewStatus:'待审核'},model},'source-mismatch'],[200,{artifact:{...ref,version:'V01'},model},'source-mismatch'],[200,{artifact:{...ref,locked:true,reviewStatus:'审核通过'}},'no-geometry'],[200,{artifact:{...ref,locked:true,reviewStatus:'审核通过'},model:{...model,indices:[999,1,2]}},'model-read'],[404,{error:'归档文件暂不可用。'},'missing-source'],[409,{error:'校验失败'},'source-mismatch'],[422,{error:'无有效三角面'},'no-geometry'],[500,{error:'service unavailable'},'network']]){
 globalThis.fetch=async()=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
 if(code)await assert.rejects(()=>loading.readCadPreview(ref,signal),e=>e.issue.code===code&&e.issue.retryable===['model-read','network'].includes(code));else assert.deepEqual(await loading.readCadPreview(ref,signal),model)
 }
 globalThis.fetch=async()=>{throw Error('network down')};await assert.rejects(()=>loading.readCadPreview(ref,signal),e=>e.issue.code==='network');assert.equal(loading.cadSceneIssue(Error('WebGL context initialization failed')).retryable,false)
 }finally{globalThis.fetch=oldFetch}
});
