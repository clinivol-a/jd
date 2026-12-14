import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
/** Explicit per-preview switch; local authentication alone never enables simulation. */
export function localSimulationConfigured(auth,directory){
 if(process.env.NODE_ENV==='production'||auth?.mode!=='local'||!auth.demoMode)return false;
 if(process.env.CV_BUSINESS_SIMULATION==='1')return true;
 try{return !!directory&&JSON.parse(readFileSync(join(directory,'../professional-integration.json'),'utf8')).simulationSubmissions===true}catch{return false}
}
export const simulationEnabled=service=>process.env.NODE_ENV!=='production'&&service.simulationMode?.()===true;
export function createSimulationFile(service,actor,task,requestId){
 if((service.state.files||[]).some(f=>f.orderId===task.orderId&&f.purpose==='order'))throw Object.assign(Error('真实影像订单不能使用模拟成果。'),{status:403});
 if(!simulationEnabled(service))throw Object.assign(Error('当前环境不允许模拟成果提交。'),{status:403});
 const sequence=service.state.artifacts.filter(a=>a.taskId===task.id).length+1,size=20+task.stage*3+sequence;
 const triangles=[[[0,0,0],[size,0,0],[0,20,0]],[[0,0,0],[0,20,0],[0,0,20]],[[0,0,0],[0,0,20],[size,0,0]],[[size,0,0],[0,0,20],[0,20,0]]];
 const bytes=Buffer.from('solid business_simulation_'+requestId+'\n'+triangles.map(face=>'facet normal 0 0 0\nouter loop\n'+face.map(v=>'vertex '+v.join(' ')).join('\n')+'\nendloop\nendfacet').join('\n')+'\nendsolid business_simulation_'+requestId+'\n');
 const row={id:randomUUID(),name:['三维重建','CAD设计','有限元分析','3D打印'][task.stage]+'模拟成果-V'+String(sequence).padStart(2,'0')+'.stl',type:'model/stl',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),ownerId:actor.id,orderId:task.orderId,taskId:task.id,purpose:'result',uploadedAt:new Date(service.now()).toISOString(),simulated:true,submissionKind:'simulation',simulation:{environment:'business-integration',generator:'workflow-placeholder-v1',requestId,stage:task.stage,sequence}};
 const path=service.directory&&join(service.directory,'files',row.id+'.bin');
 try{if(path){mkdirSync(join(service.directory,'files'),{recursive:true,mode:0o700});writeFileSync(path,bytes,{mode:0o600,flag:'wx'})}else{service.fileBytes??=new Map();service.fileBytes.set(row.id,bytes)}}catch(e){if(path&&existsSync(path))unlinkSync(path);throw e}
 (service.state.files||=[]).push(row);return row;
}
export function discardSimulationFile(service,row){if(!row)return;const path=service.directory&&join(service.directory,'files',row.id+'.bin');if(path&&existsSync(path))unlinkSync(path);else service.fileBytes?.delete(row.id)}
