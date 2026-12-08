import {isAdministrator} from '../../src/auth/memberAccess.mjs';
import {eligibleHospitalLeaders} from '../../src/admin/institutionRules.mjs';
const revision='local-order-responsibility-20261201';

// A one-time correction of existing local prototype data, explicitly requested by
// the user. Past actors and reviews remain unchanged; closed orders are historical.
export function correctLocalOrderResponsibility(service){
 const auth=service.authService;
 if(auth?.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.NODE_ENV==='production'||process.env.VERCEL)return;
 const shared=service.shared;shared.reload();
 if(shared.state.migrations?.some(m=>m.revision===revision))return;
 const directory=service.institutions.snapshot(),plans=[];
 for(const order of shared.state.orders){
  if(order.source!=='isolated-shared'||!['待审核','审核退回','处理中'].includes(order.status))continue;
  const owner=auth.accounts.find(a=>a.id===order.leaderId)||directory.people.find(p=>p.id===order.leaderId);
  if(!isAdministrator(owner))continue;
  const hospital=directory.hospitals.find(h=>h.id===order.hospitalId),candidates=eligibleHospitalLeaders(directory.people,hospital);
  const target=candidates.find(p=>p.id===hospital?.leaderId)||(candidates.length===1?candidates[0]:null);
  if(!target)throw Error('请先为待处理订单的医院配置有效业务组长。');
  plans.push({id:order.id,version:order.version,previousLeaderId:order.leaderId,leaderId:target.id});
 }
 shared.transaction(()=>{
  if(shared.state.migrations?.some(m=>m.revision===revision))return;
  for(const plan of plans){
   const order=shared.state.orders.find(o=>o.id===plan.id);
   if(order.version!==plan.version||order.leaderId!==plan.previousLeaderId)throw Error('订单责任数据已更新，请重试。');
   order.leaderId=plan.leaderId;order.version++;
  }
  (shared.state.migrations||=[]).push({revision,source:'user-confirmed-local-fixture',at:new Date(service.now()).toISOString(),changes:plans});
 });
}
