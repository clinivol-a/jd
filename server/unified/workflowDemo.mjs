import {isAdministrator} from '../../src/auth/memberAccess.mjs';
import {eligibleHospitalLeaders} from '../../src/admin/institutionRules.mjs';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
/** Prepare the existing engineer login and archived responsibility without adding a reviewer identity. */
export function supplementWorkflowReviewer(service){
 const auth=service.authService;
 if(auth?.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.NODE_ENV==='production'||process.env.VERCEL)return;
 alignClosedDemoResponsibility(service);
 const engineer=service.state.people.find(p=>p.id==='ADM-E02'&&p.status==='已启用');
 if(engineer&&!auth.accounts.some(a=>a.id===engineer.id||a.phone==='19900008109')){const secret=randomBytes(18).toString('base64url')+'8a',account={id:engineer.id,name:engineer.name,phone:'19900008109',role:'designer',requestedRole:'designer',positionId:'designer',accessRoles:[],permissions:[...engineer.permissions,...engineer.stages.map(i=>['reconstruction','cad','fea','print3d'][i])],status:'approved',organizationId:engineer.organizationId||'demo-clinivol',stages:[...engineer.stages],source:'isolated-workflow-20261201'};auth.setPassword(account,secret);auth.accounts.push(account);auth.persist();if(auth.directory)writeFileSync(join(auth.directory,'workflow-engineer-credentials.json'),JSON.stringify({phone:account.phone,password:secret}),{mode:0o600});}
 // A reviewer must come from a verified doctor identity; do not create an unbound account.

}

// Current responsibility is separate from the original acceptance/review actor.
// Restrict this repair to the three archived, known local preparation records.
function alignClosedDemoResponsibility(service){
 const revision='workflow-closed-demo-responsibility-20261201',shared=service.shared;shared.reload();
 if(shared.state.migrations?.some(m=>m.revision===revision))return;
 const directory=service.institutions.snapshot(),plans=[];
 for(const id of ['DEMO-LINK-20261123-12','DEMO-LINK-20261123-13','DEMO-LINK-20261123-14']){
  const o=shared.state.orders.find(o=>o.id===id&&o.demoScenario==='linked-business-20261123-v1'&&o.status==='已完成');
  if(!o||!isAdministrator(service.authService.accounts.find(a=>a.id===o.leaderId)))continue;
  const hospital=directory.hospitals.find(h=>h.id===o.hospitalId),target=eligibleHospitalLeaders(directory.people,hospital).find(p=>p.id===hospital?.leaderId);
  if(!target)throw Error('请为准备订单配置有效业务组长。');
  plans.push({id:o.id,version:o.version,previousLeaderId:o.leaderId,leaderId:target.id});
 }
 shared.transaction(()=>{for(const plan of plans){const o=shared.state.orders.find(o=>o.id===plan.id);if(o.version!==plan.version||o.leaderId!==plan.previousLeaderId)throw Error('准备订单责任数据已更新，请重试。');o.leaderId=plan.leaderId;o.version++;}(shared.state.migrations||=[]).push({revision,source:'user-requested-cross-role-local-preparation',at:new Date(service.now()).toISOString(),changes:plans});});
}
