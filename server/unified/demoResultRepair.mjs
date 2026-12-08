import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,mkdirSync,renameSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {fixtureBytes} from '../../src/sales/orderFixtures.mjs';
import {activateDownstreamTasks} from './taskActivation.mjs';

const revision='verified-demo-result-files-20261204';
const scenarios=new Set(['linked-business-20261123-v1','isolated-leader-v38','isolated-order-materials-v38-r4']);
const digest=b=>createHash('sha256').update(b).digest('hex');
// A closed synthetic octahedron: owned test geometry, never a patient reconstruction or computed analysis.
const vertices=[[0,0,18],[0,0,-18],[24,0,0],[0,15,0],[-24,0,0],[0,-15,0]],faces=[[0,2,3],[0,3,4],[0,4,5],[0,5,2],[1,3,2],[1,4,3],[1,5,4],[1,2,5]];
const model=Buffer.from('solid synthetic_workflow_fixture\n'+faces.map(f=>'facet normal 0 0 0\nouter loop\n'+f.map(i=>'vertex '+vertices[i].join(' ')).join('\n')+'\nendloop\nendfacet').join('\n')+'\nendsolid synthetic_workflow_fixture\n');
const stages=['三维重建','CAD设计','有限元分析','3D打印'];

/** Explicit local-demo maintenance only. Existing files, versions, decisions and audit actors are immutable. */
export function repairDemoResultFiles({directory,apply=false,expectedStateHash,now=Date.now}={}){
 if(process.env.NODE_ENV==='production'||process.env.VERCEL||process.env.AUTH_PUBLIC_ORIGIN)throw Error('仅限本机隔离演示修复。');
 const file=join(directory,'state.json'),raw=readFileSync(file),original=JSON.parse(raw),state=structuredClone(original),changes=[],pending=[];
 if(state.source!=='isolated-shared')throw Error('仅可修复隔离共享演示库。');
 if(expectedStateHash&&digest(raw)!==expectedStateHash)throw Error('运行数据已更新，请重新审计后修复。');
 for(const a of state.artifacts){
  const o=state.orders.find(o=>o.id===a.orderId),t=state.tasks.find(t=>t.id===a.taskId);
  if(a.fileId){const f=state.files?.find(f=>f.id===a.fileId),p=join(directory,'files',a.fileId+'.bin');if(!f||!existsSync(p)||digest(readFileSync(p))!==f.sha256||a.fileHash!==f.sha256)throw Error('已有成果文件异常，禁止用测试模型替换：'+a.id);continue;}
  if(!o||!t||!scenarios.has(o.demoScenario)||a.source!=='isolated-shared'||a.fileHash||a.projectId!==t.projectId||t.orderId!==o.id)throw Error('缺失文件的成果未能确认是原始演示夹具：'+a.id);
  const decisions=state.events.filter(e=>e.taskId===t.id&&e.resultId===a.id&&e.resultVersion===a.version&&['review-pass','review-return'].includes(e.type));
  if(a.reviewStatus!=='待审核'&&!decisions.some(e=>e.type===(a.reviewStatus==='审核通过'?'review-pass':'review-return')))throw Error('历史决定没有精确审核证据，禁止补造：'+a.id);
  if(a.reviewStatus==='审核通过'&&(!a.locked||t.approvedModel?.id!==a.id||t.approvedModel?.version!==a.version))throw Error('正式锁定引用不匹配：'+a.id);
  const bytes=t.stage===2?Buffer.from(fixtureBytes(1)):model,format=t.stage===2?'PDF':'STL',name='合成测试-'+stages[t.stage]+'-'+a.version+'.'+format.toLowerCase(),id='DEMO-RESULT-FILE-'+digest(a.id+':'+a.version).slice(0,24),sha256=digest(bytes);
  const row={id,name,type:format==='PDF'?'application/pdf':'model/stl',size:bytes.length,sha256,ownerId:a.submittedBy||t.assignee,orderId:o.id,taskId:t.id,purpose:'result',uploadedAt:new Date(now()).toISOString(),synthetic:true,source:revision};
  const before=structuredClone(a);Object.assign(a,{fileId:id,fileHash:sha256,name,format,synthetic:true,fileRepairRevision:revision});(state.files||=[]).push(row);pending.push({id,bytes});changes.push({orderId:o.id,businessNo:o.businessNo,taskId:t.id,resultId:a.id,version:a.version,before,after:structuredClone(a),preservedDecisionIds:decisions.map(e=>e.id)});
 }
 const activated=[];for(const t of state.tasks.filter(t=>t.status==='已完成'))activated.push(...activateDownstreamTasks(state,t,t.approvedModel?.approvedAt||new Date(now()).toISOString()));
 if(changes.length||activated.length)(state.migrations||=[]).push({revision,at:new Date(now()).toISOString(),source:'explicit-local-demo-final-review',description:'仅补齐已核实演示成果文件；不代表真实医学计算、人工审核或打印。',changes,activated});
 // Historical actor/time/reason/version records, order identities and account state are never rewritten.
 if(JSON.stringify(state.events)!==JSON.stringify(original.events)||JSON.stringify(state.orders)!==JSON.stringify(original.orders)||JSON.stringify(state.projects)!==JSON.stringify(original.projects))throw Error('修复意外改变业务身份或审核历史。');
 if(apply&&(changes.length||activated.length)){
  let lock;const created=[];
  try{lock=openSync(join(directory,'write.lock'),'wx',0o600);if(digest(readFileSync(file))!==digest(raw))throw Error('修复前数据出现并发变化。');mkdirSync(join(directory,'files'),{recursive:true,mode:0o700});
   for(const f of pending){const p=join(directory,'files',f.id+'.bin');if(existsSync(p)){if(digest(readFileSync(p))!==digest(f.bytes))throw Error('演示修复文件ID冲突。');}else{writeFileSync(p,f.bytes,{mode:0o600,flag:'wx'});created.push(p);}}
   const tmp=file+'.repair.tmp';writeFileSync(tmp,JSON.stringify(state),{mode:0o600});renameSync(tmp,file);
  }catch(e){for(const p of created)unlinkSync(p);throw e;}finally{if(lock!==undefined){closeSync(lock);unlinkSync(join(directory,'write.lock'));}}
 }
 return {revision,applied:apply,sourceStateHash:digest(raw),resultStateHash:digest(JSON.stringify(state)),repaired:changes.map(({before,after,...r})=>({...r,fileId:after.fileId,fileHash:after.fileHash,format:after.format})),activated,unchangedReviewEvents:true};
}
