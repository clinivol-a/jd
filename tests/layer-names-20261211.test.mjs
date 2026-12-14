import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
const load=async path=>{const r=await build({entryPoints:[path],bundle:true,write:false,format:'cjs',platform:'node',packages:'external'}),m={exports:{}};new Function('require','module','exports',r.outputFiles[0].text)(createRequire(import.meta.url),m,m.exports);return m.exports};
const {writeLayerName,readLayerNames,layerNamesKey}=await load('src/professional/layerNames.ts');
const {accountStorage}=await load('src/auth/workspaceStorage.ts');
const tree=await load('src/cad/cadTree.ts');
const storage=()=>{const values=new Map();return {get length(){return values.size},key:i=>[...values.keys()][i]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)}};
test('tree aliases persist by account and task without changing formal identity or file metadata',()=>{
 const raw=storage(),a=accountStorage(raw,'engineer-a'),b=accountStorage(raw,'doctor-b'),scope='reconstruction:task-a';
 const model={id:'result-id',version:'V02',fileId:'file-id',fileHash:'unchanged-sha',name:'骨组织重建.stl'},before=JSON.stringify(model);
 writeLayerName(a,scope,'result:'+model.id+':'+model.version,'  颌骨重建  ');
 assert.equal(readLayerNames(a,scope)['result:result-id:V02'],'颌骨重建');
 assert.deepEqual(readLayerNames(b,scope),{});assert.deepEqual(readLayerNames(a,'reconstruction:task-b'),{});
 assert.equal(readLayerNames(a,scope)['result:result-id:V03'],undefined);assert.equal(JSON.stringify(model),before);
 writeLayerName(a,scope,'result:result-id:V02',null);assert.deepEqual(readLayerNames(a,scope),{});
});
test('empty or oversized names reject; corrupt presentation metadata falls back safely',()=>{
 const raw=storage();for(const value of['   ','x'.repeat(81)])assert.throws(()=>writeLayerName(raw,'task','layer',value),/名称/);
 raw.setItem(layerNamesKey('task'),'{bad');assert.deepEqual(readLayerNames(raw,'task'),{});
 raw.setItem(layerNamesKey('task'),JSON.stringify({a:12,b:'',c:'Valid'}));assert.deepEqual(readLayerNames(raw,'task'),{c:'Valid'});
 writeLayerName(raw,'task','a','新名称');assert.deepEqual(readLayerNames(raw,'task'),{c:'Valid',a:'新名称'});
});
test('feature rename changes only display metadata and keeps recipe, history and stable IDs',()=>{
 const feature={id:'feature-id',tool:'medical:hollow',objectId:'body',name:'镂空',parameters:{depth:5}},owner={id:'body',medical:{steps:[{tool:'hollow',values:{depth:5}}]}},project={objects:[owner],features:[feature]},before=JSON.stringify(project);
 assert.equal(tree.featureDisplayName(project,feature),'透气孔');assert.equal(tree.featureDisplayName(project,{...feature,displayName:'透气开口'}),'透气开口');
 assert.equal(JSON.stringify(project),before);assert.equal(tree.uniqueCadObjectName({objects:[{name:'支具壳体'}]},'支具壳体'),'支具壳体');
});

const commands=await load('src/cad/cadCommands.ts');
test('new construction layers retain plain names and unique internal IDs',()=>{
 const project={objects:[],sketches:[],features:[]};const a=commands.prepareCadCommand(project,'平面',commands.initialCommandParams),b=commands.prepareCadCommand(a.project,'平面',commands.initialCommandParams);
 assert.equal(a.error,undefined);assert.equal(b.error,undefined);assert.deepEqual(b.project.objects.map(object=>object.name),['平面','平面']);assert.notEqual(b.project.objects[0].id,b.project.objects[1].id);
});
