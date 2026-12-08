import {storedFile,stlModel} from '../unified/files.mjs';
import {renderShareModel} from './linkedPreview.mjs';

const cache=new Map();
/** Read the exact archived, reviewed STL and create a read-only display derivative. */
export function archivedSharePreview(catalog,directory,artifact){
 if(!catalog||!directory||!/^[a-f0-9-]{36}$/i.test(artifact.fileId||''))return null;
 const saved=storedFile({state:catalog,directory},artifact.fileId);
 if(saved.row.purpose!=='result'||saved.row.orderId!==artifact.orderId||saved.row.taskId!==artifact.taskId||saved.row.sha256!==artifact.fileHash||saved.type!=='model/stl')return null;
 const key=JSON.stringify([artifact.id,artifact.version,artifact.fileId,artifact.fileHash]);
 if(cache.has(key))return cache.get(key);
 const source=stlModel(saved.bytes),positions=[],indices=[],vertices=new Map();
 for(let i=0;i<source.indices.length;i+=3){
  const triangle=[];
  for(let j=0;j<3;j++){
   const at=source.indices[i+j]*3,p=source.positions.slice(at,at+3).map(n=>Math.round(n*1.5)/1.5),vertexKey=p.join(',');
   let id=vertices.get(vertexKey);
   if(id===undefined){id=positions.length/3;vertices.set(vertexKey,id);positions.push(...p);}
   triangle.push(id);
  }
  if(new Set(triangle).size===3)indices.push(...triangle);
 }
 if(!indices.length)return null;
 const model={positions,indices,kind:'stl',variant:0,resultKey:artifact.fileHash};
 const result={model,image:renderShareModel(model)};
 if(cache.size>=8)cache.delete(cache.keys().next().value);
 cache.set(key,result);return result;
}
