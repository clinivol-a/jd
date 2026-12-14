import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {UnifiedBusinessService} from '../server/unified/service.mjs';
import {initialProjectNames} from '../server/unified/projectNames.mjs';
const require=createRequire(import.meta.url);
async function load(path){const r=await build({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',packages:'external'});const m={exports:{}};new Function('require','module','exports',r.outputFiles[0].text)(require,m,m.exports);return m.exports}
const catalog=await load('src/cad/medicalCatalog.ts'),context=await load('src/cad/medicalContext.ts'),selection=await load('src/cad/medicalSelection.ts'),project=await load('src/cad/cadProject.ts'),toolbar=await load('src/cad/medicalToolbar.ts'),fit=await load('src/cad/cadToolCatalog.ts');
test('all seven stable project IDs resolve distinct menus; names, filenames and old free text never classify a project',()=>{
 assert.deepEqual(catalog.medicalProjectMenus.map(p=>[p.id,p.name]),initialProjectNames.map(p=>[p.id,p.name]));
 for(const p of catalog.medicalProjectMenus){assert.equal(p.groups.length,4);for(const g of p.groups)for(const id of g.tools)assert(catalog.medicalToolById.has(id),id);assert.equal(catalog.medicalMenu(p.id),p)}
 for(const id of ['',undefined,'体外支具','PN-unknown']){assert.equal(catalog.medicalMenu(id),undefined);assert(catalog.medicalGroups(id).every(g=>g.tools.every(id=>['view','measure','mesh-info','brush','lasso','contour','clear-region'].includes(id))))}
 assert(catalog.medicalMenu('PN-surgical-guide').groups.some(g=>g.tools.includes('guide-hole')));assert(!catalog.medicalMenu('PN-external-brace').groups.some(g=>g.tools.includes('guide-hole')));
 assert.notEqual(catalog.medicalToolById.get('guide-hole'),catalog.medicalToolById.get('hollow'));assert.equal(catalog.medicalToolById.get('mirror-reference').capability,'connected');
 for(const t of catalog.medicalTools){assert(t.id&&t.icon&&t.command&&t.target&&t.description);assert(Array.isArray(t.parameters));if(t.capability==='pending')assert(t.command.startsWith('medical:'))}
});
test('fixed B is independent of all seven A menus with no duplicated common tools',()=>{
 assert.deepEqual(toolbar.medicalCommonToolbar.map(t=>t.id),['undo','redo','selection','measure','view','display','mesh-info']);assert(Object.isFrozen(toolbar.medicalCommonToolbar));
 for(const p of catalog.medicalProjectMenus){assert.equal(catalog.medicalSchemePrimary[p.id].length,5);assert(catalog.medicalGroups(p.id).flatMap(g=>g.tools).every(id=>!catalog.medicalCommonIds.includes(id)));assert.equal(toolbar.medicalToolbarGroups(p.id)[0].entries.filter(e=>e.primary).length,5)}
});
test('medical overflow contains exactly the configured tools with no industrial catalogue or third menu level',()=>{
 for(const p of catalog.medicalProjectMenus)for(const width of [140,320,650,1100]){
  const groups=toolbar.medicalToolbarGroups(p.id),result=fit.fitCadToolbar(width,groups),ids=g=>g.flatMap(g=>g.entries.flatMap(e=>e.children||[e.primary]));
  const before=ids(groups),after=[...ids(result.groups),...result.hidden.flatMap(e=>e.children||[e.primary])];assert.deepEqual([...after].sort(),[...before].sort());assert(before.every(id=>catalog.medicalToolById.has(id)));
 }
});
const ref={id:'approved-upstream',version:'V02',taskId:'recon-1',projectId:'project-1',orderId:'order-1'};
const task={id:'cad-1',sharedBusiness:true,orderId:'order-1',projectId:'project-1',upstreamTaskId:'recon-1',upstreamApproved:true,inputArtifact:ref,approvedModel:{id:'own-cad-result',version:'V05'}};
test('source loading uses the pinned upstream reference, never the CAD task own approved result or a title guess',()=>{
 assert.deepEqual(context.medicalSource(task),{reference:ref});assert.deepEqual(context.medicalSource({...task,inputArtifact:undefined,upstreamArtifact:ref}),{reference:ref});
 for(const key of ['orderId','projectId','taskId'])assert(context.medicalSource({...task,inputArtifact:{...ref,[key]:'other'}}).error);
 for(const other of [{upstreamApproved:false},{inputArtifact:undefined},{inputArtifact:{...ref,simulated:true}},{sharedBusiness:false}])assert(context.medicalSource({...task,...other}).error);
});
test('surface selection performs additive/subtractive set operations and validates polygon interiors and crossing contours',()=>{
 assert.deepEqual(selection.selectionFaceIds([1,2],[2,3,3,-1,NaN]),[1,2,3]);assert.deepEqual(selection.selectionFaceIds([1,2,3],[2],true),[1,3]);
 const square=[[0,0],[10,0],[10,10],[0,10]];assert(selection.insidePolygon([5,5],square));assert(!selection.insidePolygon([12,5],square));assert(!selection.polygonCrosses(square));assert(selection.polygonCrosses([[0,0],[10,10],[0,10],[10,0]]));
});
test('fresh projects contain only locked source geometry; legacy objects and storage remain intact; regions participate in real save/history content',()=>{
 const p=project.initialCadProject('cad-1','up','V01');assert.equal(p.objects.length,1);assert.equal(p.objects[0].kind,'reference');assert(p.objects[0].locked);assert(!p.objects.some(o=>['plate','guide','screws'].includes(o.kind)));
 const store=new Map(),storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},saved=project.saveCadProject(p,storage);assert(saved.savedAt);const prior=storage.getItem('clinivol-cad-project-cad-1');
 assert.equal(project.cadStorageIssue('cad-1','up','V01',storage),'');assert(project.cadStorageIssue('cad-1','up','V02',storage));assert.equal(storage.getItem('clinivol-cad-project-cad-1'),prior);
 const region={id:'r',name:'选区1',sourceId:'up',sourceVersion:'V01',faces:[0],points:[],closed:false};assert.notEqual(project.cadProjectContent(p),project.cadProjectContent({...p,regions:[region]}));
 const legacy={...p,objects:[...p.objects,{...p.objects[0],id:'plate',name:'既有设计',kind:'plate',locked:false}]};storage.setItem('clinivol-cad-project-cad-1',JSON.stringify(legacy));assert.deepEqual(project.readCadProject('cad-1','up','V01',storage),legacy);
 storage.setItem('clinivol-cad-project-cad-1','{broken');assert(project.cadStorageIssue('cad-1','up','V01',storage));assert.equal(storage.getItem('clinivol-cad-project-cad-1'),'{broken');
 assert.throws(()=>project.saveCadProject(p,{getItem:()=>null,setItem:()=>{throw Error('quota')}}),/quota/);
});
test('tool admission and pending operation metadata distinguish source selection, locked results and absent geometry services',()=>{
 const args={ready:true,readOnly:false,source:true,design:true,region:true,draft:true};assert.equal(catalog.medicalToolReason(catalog.medicalToolById.get('brush'),args),'');
 for(const a of [{ready:false},{source:false},{readOnly:true}])assert(catalog.medicalToolReason(catalog.medicalToolById.get('brush'),{...args,...a}));assert(catalog.medicalToolReason(catalog.medicalToolById.get('clear-region'),{...args,region:false,draft:false}));
 assert.equal(catalog.medicalToolReason(catalog.medicalToolById.get('measure'),{...args,readOnly:true}),'');
});
test('designer projection passes true order classification and separately bound source, even after catalogue rename or disable',()=>{
 const s=new UnifiedBusinessService(),actor={id:'engineer',name:'工程师',role:'designer',status:'approved',permissions:['projects:own']};
 s.state.orders.push({id:'order-1',projectId:'project-1',name:'保留的项目快照',projectNameId:'PN-bone-plate',projectNameSnapshot:'保留的项目快照',patientIdentityRef:'qa',materials:[]});s.state.projects.push({id:'project-1',orderId:'order-1',createdAt:'2026-12-09'});
 s.state.tasks.push({id:'recon-1',stage:0,projectId:'project-1',orderId:'order-1',assignee:'other',status:'已完成',approvedModel:{id:ref.id,version:ref.version}},{id:'cad-1',stage:1,projectId:'project-1',orderId:'order-1',assignee:actor.id,status:'进行中',upstreamId:'recon-1',inputArtifact:ref});
 s.state.artifacts.push({...ref,stage:0,locked:true,lockedAt:'2026-12-09T00:00:00Z',reviewStatus:'审核通过'});
 const t=s.designerSnapshot(actor).tasks[0];assert.equal(t.projectNameId,'PN-bone-plate');assert.equal(t.projectNameSnapshot,'保留的项目快照');assert.deepEqual(t.upstreamArtifact,ref);assert.deepEqual(context.medicalSource(t),{reference:ref});assert.equal(catalog.medicalMenu(t.projectNameId).id,'PN-bone-plate');
});

test('target admission rejects reference, hidden/locked/datum objects and invalid contours, while preserving legitimate pending parameter previews',()=>{
 const empty={faces:[],points:[],closed:false,error:''},ref={kind:'reference',visible:true,locked:true},design={kind:'plate',visible:true,locked:false,medical:{patch:{}}};
 const check=(id,object,selection=empty)=>catalog.medicalToolReason(catalog.medicalToolById.get(id),catalog.medicalToolContext(true,false,object,selection));
 for(const id of ['label','hollow','thickness']){for(const object of [undefined,ref,{...design,locked:true},{...design,visible:false},{...design,kind:'datum'},{...design,kind:'curve'}])assert(check(id,object));assert.equal(check(id,design),'')}
 assert.equal(check('fit-body',ref,empty),'');assert(check('thickness',{...design,medical:undefined}));
 for(const selection of [{...empty,points:[[0,0,0]]},{...empty,faces:[0],points:[[0,0,0]]},{...empty,faces:[0],error:'invalid'}])assert(check('fit-body',ref,selection));
 assert.equal(check('fit-body',ref,{...empty,faces:[0]}),'');assert.equal(check('fit-body',ref,{...empty,faces:[0],points:[[0,0,0],[1,0,0],[0,1,0]],closed:true}),'');
 assert(check('marker',design));assert.equal(check('marker',ref),'');assert.equal(check('clear-region',ref,{...empty,points:[[0,0,0]]}),'');
});
