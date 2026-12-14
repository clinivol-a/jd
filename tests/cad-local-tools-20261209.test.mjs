import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);async function load(file){const r=await build({entryPoints:[file],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',jsx:'automatic'}),m={exports:{}};new Function('require','module','exports',r.outputFiles[0].text)(require,m,m.exports);return m.exports}
const local=await load('src/cad/cadLocalModel.ts'),measurement=await load('src/cad/CadMeasurements.ts');
const ascii='solid qa\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 3 0 0\nvertex 0 4 0\nendloop\nendfacet\nendsolid qa';
test('manual model import parses real ASCII and binary STL, stable source hash, and rejects invalid/oversized inputs',async()=>{
 const file={name:'triangle.stl',size:ascii.length,arrayBuffer:async()=>new TextEncoder().encode(ascii).buffer},a=await local.readCadLocalModel(file),b=await local.readCadLocalModel(file);assert.equal(a.hash,b.hash);assert.equal(a.model.positions.length,9);assert.deepEqual(a.model.indices,[0,1,2]);
 const bytes=new ArrayBuffer(134),v=new DataView(bytes);v.setUint32(80,1,true);[0,0,0,3,0,0,0,4,0].forEach((n,i)=>v.setFloat32(96+i*4,n,true));const binary=await local.readCadLocalModel({name:'binary.STL',size:134,arrayBuffer:async()=>bytes});assert.deepEqual(binary.model.positions,a.model.positions);
 for(const f of [{...file,name:'wrong.obj'},{...file,size:0},{...file,size:81*1024**2},{...file,arrayBuffer:async()=>new TextEncoder().encode('invalid').buffer}])await assert.rejects(()=>local.readCadLocalModel(f));
});
test('local model engineering and view storage cannot overwrite formal project/snapshots; task scheme remains shared',()=>{
 const map=new Map(),base={get length(){return map.size},key:i=>[...map.keys()][i]||null,getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},s=local.cadLocalStorage(base,'qa-hash');
 for(const key of ['clinivol-cad-project-task','clinivol-cad-snapshots-task','clinivol-cad-view-task']){base.setItem(key,'formal');s.setItem(key,'local');assert.equal(base.getItem(key),'formal');assert.equal(s.getItem(key),'local')}
 s.setItem('clinivol-cad-tool-scheme-task','PN-bone-plate');assert.equal(base.getItem('clinivol-cad-tool-scheme-task'),'PN-bone-plate');assert.throws(()=>s.clear());
});
test('distance and angle use actual point coordinates with degenerate and incomplete measurements handled',()=>{
 assert.equal(measurement.cadMeasureValue('distance',[[0,0,0],[3,4,0]]),5);assert.equal(measurement.cadMeasureValue('angle',[[1,0,0],[0,0,0],[0,1,0]]),90);assert.equal(measurement.cadMeasureValue('angle',[[0,0,0],[0,0,0],[0,1,0]]),null);assert.equal(measurement.cadMeasureValue('distance',[[0,0,0]]),null);
});
test('medical line-only icon paths have no repeated identical straight segments',async()=>{
 const {default:Icon}=await load('src/cad/CadIcon.tsx'),catalog=await load('src/cad/medicalCatalog.ts'),{renderToStaticMarkup}=await import('react-dom/server');
 const names=[...new Set([...catalog.medicalTools.map(t=>t.icon),'载入模型','立方体','选区','显示','距离','角度','参考几何'])];
 for(const name of names){const svg=renderToStaticMarkup(Icon({name})),segments=new Set();for(const [,d] of svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)){
  if(/[cqsat]/i.test(d))continue;const tokens=d.match(/[A-Za-z]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/g)||[];let i=0,command='',x=0,y=0,sx=0,sy=0;
  const line=(nx,ny)=>{const ends=[[x,y],[nx,ny]].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),key=JSON.stringify(ends);if(x!==nx||y!==ny){assert(!segments.has(key),name+' duplicates '+key);segments.add(key)}x=nx;y=ny};
  while(i<tokens.length){if(/^[A-Za-z]$/.test(tokens[i]))command=tokens[i++];const relative=command===command.toLowerCase(),upper=command.toUpperCase();if(upper==='Z'){line(sx,sy);command='';continue}if(upper==='M'||upper==='L'){const nx=Number(tokens[i++])+(relative?x:0),ny=Number(tokens[i++])+(relative?y:0);if(upper==='M'){x=sx=nx;y=sy=ny;command=relative?'l':'L'}else line(nx,ny)}else if(upper==='H')line(Number(tokens[i++])+(relative?x:0),y);else if(upper==='V')line(x,Number(tokens[i++])+(relative?y:0));else throw Error('Unsupported icon command '+command)}
 }
 }
});
