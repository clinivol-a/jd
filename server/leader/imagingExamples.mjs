import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {fixtureBytes} from '../../src/sales/orderFixtures.mjs';
import {publicFile} from '../unified/files.mjs';

const source='isolated-leader-v38';
/** Complete the spatial header of the existing eight-voxel format fixture. */
export function leaderImagingFixture(){
 const bytes=Buffer.from(fixtureBytes(0)),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let i=0;i<4;i++)view.setFloat32(76+i*4,1,true);
 view.setInt16(254,1,true);
 for(let i=0;i<3;i++)view.setFloat32(280+i*16+i*4,1,true);
 return bytes;
}

/** Repair only untouched, pending leader demo records; preserve original sources and decisions. */
export function prepareLeaderImagingExamples(admin){
 const auth=admin.authService,shared=admin.shared;
 if(auth?.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.NODE_ENV==='production'||process.env.VERCEL||!shared?.directory||!shared.imaging)return [];
 shared.reload();
 const eligible=o=>o.status==='待审核'&&o.source==='isolated-shared'&&o.synthetic===true&&o.auditOrigin==='isolated-scenario'&&o.demoScenario===source&&/^LEADER-V38-(north-)?pending-\d+$/.test(o.id)&&!o.projectId&&!o.imagingAssetId&&!shared.state.tasks.some(t=>t.orderId===o.id);
 const legacy=(f,o)=>f.storage==='demo-fixture'&&f.id===o.id+':fixture-file:0'&&f.name==='影像资料.nii'&&f.size===360;
 const ids=shared.state.orders.filter(o=>eligible(o)&&o.materials?.some(f=>legacy(f,o))).map(o=>o.id),created=[],repaired=[];
 const bytes=leaderImagingFixture(),sha256=createHash('sha256').update(bytes).digest('hex');
 if(ids.length){
  try{shared.transaction(()=>{
   for(const id of ids){
    const order=shared.state.orders.find(o=>o.id===id);if(!order||!eligible(order))continue;
    const before=structuredClone(order.materials),at=new Date(admin.now()).toISOString();let changed=false;
    order.materials=order.materials.map(f=>{
     if(!legacy(f,order))return f;
     const row={id:randomUUID(),name:f.name,type:'application/octet-stream',size:bytes.length,sha256,ownerId:order.ownerSalesId,uploadedByName:f.uploadedByName||auth.accounts?.find(a=>a.id===order.ownerSalesId)?.name,orderId:order.id,taskId:null,purpose:'order',category:'imaging',uploadedAt:f.uploadedAt||at,derivedAt:at,linked:true,synthetic:true,fixtureSource:source,spatialHeaderRepair:true,originalAttachmentId:f.id};
     const directory=join(shared.directory,'files');mkdirSync(directory,{recursive:true,mode:0o700});const path=join(directory,row.id+'.bin');writeFileSync(path,bytes,{flag:'wx',mode:0o600});created.push(path);(shared.state.files||=[]).push(row);changed=true;
     return {...publicFile(row),category:'imaging',synthetic:true,fixtureSource:source,spatialHeaderRepair:true};
    });
    if(changed){order.version++;order.updated=at;shared.event({id:'system:leader-imaging',name:'系统',role:'system'},order,'医学影像资料已更新','order-imaging-spatial-fixed',{reason:'补齐原 NIfTI 附件缺失的空间信息。',before:{materials:before},after:{materials:structuredClone(order.materials)},demoScenario:source});repaired.push(id);}
   }
  });}catch(error){for(const path of created)try{unlinkSync(path)}catch{}throw error;}
 }
 for(const order of shared.state.orders.filter(o=>eligible(o)&&o.materials?.some(f=>f.spatialHeaderRepair)))if(['queued','processing'].includes(shared.imaging.summary(order).status))shared.imaging.schedule(order.id);
 return repaired;
}
