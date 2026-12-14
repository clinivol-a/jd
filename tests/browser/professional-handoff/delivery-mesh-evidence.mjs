import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import Module from 'manifold-3d'
import {loadTsModule} from '../../helpers/loadTsModule.mjs'
import {storedFile,stlModel} from '../../../server/unified/files.mjs'
import {deliveryCheck,deliveryWorldMesh,deliveryStl} from '../../../src/cad/cadDelivery.mjs'
export default async function(h,ctx){
 const geo=await loadTsModule('src/cad/medicalGeometry.ts'),codec=await loadTsModule('src/cad/medicalMesh.ts'),kernel=await Module();kernel.setup()
 const file=storedFile(h.s,ctx.r2?.fileId||'fd7423bf-a43f-435d-b29a-29e18381b789'),source=geo.weldMesh(stlModel(file.bytes)),faces=Array.from({length:100},(_,i)=>1000+i)
 const shell=geo.executeMedicalGeometry({tool:'fit-body',values:{thickness:2,offset:0},source,faces,regionPoints:[]},kernel),base=codec.unpackMesh(shell.mesh),object=mesh=>({id:'CT-shell-reproduction',name:'支具壳体',kind:'generated',mesh,position:[0,0,0]})
 const legacy=object(codec.packMesh(geo.shell(codec.unpackMesh(shell.medical.patch),2,0).mesh)),a=object(shell.mesh),prior=deliveryCheck(legacy),current=deliveryCheck(a)
 assert(!prior.eligible&&prior.metrics.nonManifoldEdges>0,'the same CT patch reproduces the old raw-shell defect');assert(current.eligible,'canonical initial shell must be eligible without hollowing')
 let largest=-1,point,axis
 for(let i=0;i<base.indices.length;i+=3){const pts=base.indices.slice(i,i+3).map(id=>base.positions.slice(id*3,id*3+3)),u=pts[1].map((n,d)=>n-pts[0][d]),v=pts[2].map((n,d)=>n-pts[0][d]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],size=Math.hypot(...cross);if(size>largest){largest=size;point=pts[0].map((_,d)=>pts.reduce((sum,p)=>sum+p[d],0)/3);axis=cross.map(n=>n/size)}}
 const cut=geo.executeMedicalGeometry({tool:'hollow',values:{position:point.join(','),axis:axis.join(','),width:1,length:1,depth:4,rotation:0},source,target:base,medical:shell.medical,faces:[],regionPoints:[]},kernel),b=object(cut.mesh),after=deliveryCheck(b),sha=o=>createHash('sha256').update(deliveryStl([deliveryWorldMesh(o)])).digest('hex')
 assert(after.eligible);assert(after.metrics.volume<current.metrics.volume);assert.notEqual(sha(a),sha(b))
 const evidence={source:{fileId:file.row.id,sha256:file.row.sha256,triangles:source.indices.length/3},patchFaces:{first:1000,count:100},legacyInitial:{...prior,stlHash:sha(legacy)},fixedInitial:{...current,stlHash:sha(a),features:[]},afterOptionalHollow:{...after,stlHash:sha(b)},reason:'初始壳体验证使用内核整理结果，但旧实现保存原始网格；现保存通过内核校验的实际网格。'}
 writeFileSync(join(ctx.out,'mesh-evidence.json'),JSON.stringify(evidence,null,2));ctx.run.keep('mesh-evidence.json');ctx.meshEvidence=evidence;h.check('real CT shell is directly deliverable without optional hollowing; actual cut changes final geometry and STL hash',true);return evidence
}
