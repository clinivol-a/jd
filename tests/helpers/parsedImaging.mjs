import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
let fixtures;
/** Isolated legacy workflow fixtures now require a real parsed acquisition too.
 * This runs the same Python indexer synchronously for tests of other role rules;
 * asynchronous upload/parse state transitions are verified by imaging-pipeline.
 */
export function prepareParsedImaging(service,orderId){
 const shared=service.shared||service,python=shared.imaging.python;
 if(!fixtures){fixtures=mkdtempSync(join(tmpdir(),'cv-role-imaging-'));const r=spawnSync(python,['tests/helpers/imaging-fixtures.py',fixtures,'8'],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);process.once('exit',()=>rmSync(fixtures,{recursive:true,force:true}));}
 const bytes=readFileSync(join(fixtures,'complete-series.zip')),fileId=randomUUID(),sha256=createHash('sha256').update(bytes).digest('hex');
 shared.transaction(()=>{const order=shared.state.orders.find(o=>o.id===orderId);assert(order);const file={id:fileId,name:'complete-series.zip',size:bytes.length,type:'application/zip',sha256,ownerId:order.ownerSalesId,orderId,purpose:'order',category:'imaging',linked:true};mkdirSync(join(shared.directory,'files'),{recursive:true});writeFileSync(join(shared.directory,'files',fileId+'.bin'),bytes);(shared.state.files||=[]).push(file);order.materials=[...order.materials.filter(f=>f.category!=='imaging'&&!/\.(dcm|dicom|nii|gz|zip)$/i.test(f.name)),{...file,storage:'shared-order',uploadedBy:file.ownerId,status:'success'}];});
 const sources=shared.imaging.sources(orderId),id=shared.imaging.fingerprint(orderId,sources),parent=shared.imaging.orderDirectory(orderId),directory=join(parent,id);mkdirSync(directory,{recursive:true});const request=join(directory,'request.json');writeFileSync(request,JSON.stringify({orderId,attachments:sources}));const parsed=spawnSync(python,['server/imaging/worker.py','index',request],{encoding:'utf8'});assert.equal(parsed.status,0,parsed.stderr||readFileSync(join(directory,'result.json'),'utf8'));const result=JSON.parse(readFileSync(join(directory,'result.json')));assert(result.ok&&result.usable,result.error);const manifest={...result,id,orderId,status:'completed',attachments:sources.map(({path,...file})=>file),completedAt:new Date().toISOString()};writeFileSync(join(directory,'manifest.json'),JSON.stringify(manifest));writeFileSync(join(parent,'current.json'),JSON.stringify(manifest));return manifest;
}
