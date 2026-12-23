import {isAdministrator} from '../../src/auth/memberAccess.mjs';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const terminalOrder=new Set(['已完成','已交付','已关闭','已取消','已作废']);
const openTask=task=>!['已完成','已取消','已关闭','已作废'].includes(task.status);

export function changeEmployment(service,actor,{action,id,version,accountVersion,reason}){
 service.authorize(actor,'people:manage');
 if(!isAdministrator(actor)||!service.authService)fail('离职和重新入职须由管理员处理。',403);
 if(typeof reason!=='string'||!reason.trim()||reason.length>1000)fail('请填写操作原因。');
 reason=reason.trim();
 const auth=service.authService,account=auth.accounts.find(a=>a.id===id);
 let person=service.state.people.find(p=>p.id===id);
 if(!person&&!account)fail('成员不存在。',404);
 if(person&&person.version!==version||account&&(account.authorizationVersion||1)!==accountVersion)fail('成员资料已更新，请刷新后重试。',409);
 const before=person?structuredClone(person):{id,name:account.name,role:account.role,positionId:account.positionId,organizationId:account.organizationId,permissions:account.permissions,scope:account.hospitalIds||[],status:'已启用'};
 if(action==='member-rehire'){
  if(person?.status!=='已离职'||!account||account.status!=='disabled'||!account.archivedAt)fail('此成员无法发起重新入职核验。',409);
  const oldState=structuredClone(service.state),oldAccounts=structuredClone(auth.accounts);
  try{
   account.status='rejected';account.reviewVersion=(account.reviewVersion||1)+1;account.authorizationVersion=(account.authorizationVersion||1)+1;account.rehireRequestedAt=service.now();
   account.reviewNote='请验证当前手机号，确认本次入职的岗位与所属组织后重新提交。';
   person.rehirePending=true;person.version++;
   auth.persist();service.event(actor,'成员重新入职核验已发起','机构与成员',id,before,person,reason);service.persist();
   return {ok:true};
  }catch(error){service.state=oldState;auth.accounts=oldAccounts;auth.persist();service.persist();throw error}
 }
 if(person?.status==='已离职'||account&&account.status!=='approved'&&account.status!=='disabled')fail('成员当前状态不能离职归档。',409);
 if(isAdministrator(account||person)&&!auth.accounts.some(a=>a.id!==id&&a.status==='approved'&&isAdministrator(a)&&a.permissions.includes('people:manage')))fail('请先配置另一位有效管理员。',409);

 service.shared.reload();
 const orders=[...new Map([...service.state.orders,...service.shared.state.orders].map(o=>[o.id,o])).values()];
 const activeOrders=orders.filter(o=>o.status!=='草稿'&&!terminalOrder.has(o.status)&&(o.salesId===id||o.ownerSalesId===id||o.leaderId===id));
 const tasks=[...new Map([...service.state.tasks,...service.shared.state.tasks].map(t=>[t.id,t])).values()];
 const activeTasks=tasks.filter(t=>openTask(t)&&t.assignee===id);
 if(activeOrders.length||activeTasks.length)fail(`请先交接 ${activeOrders.length} 笔订单和 ${activeTasks.length} 项未完成专业任务。`,409);
 const directory=service.institutions.snapshot();
 if(directory.hospitals.some(h=>h.status==='已启用'&&h.leaderId===id))fail('请先变更所负责医院的业务组长。',409);
 if(service.state.approvals.some(a=>a.subjectId===id&&a.status==='待审批'&&a.type==='权限变更'))fail('请先处理该成员待审核的管理权限变更。',409);

 const oldState=structuredClone(service.state),oldAccounts=structuredClone(auth.accounts);
 const revoked={printExecution:false,permissions:[],positionPermissions:[],accessRoles:[],regions:[],hospitalIds:[],salesTeam:null};
 try{
  person??={...before,stages:[],version:0};
  if(!service.state.people.some(p=>p.id===id))service.state.people.push(person);
  const at=new Date(service.now()).toISOString();
  Object.assign(person,revoked,{status:'已离职',scope:[],archivedAt:at,version:person.version+1});
  if(account){
   Object.assign(account,revoked,{status:'disabled',archivedAt:at,authorizationVersion:(account.authorizationVersion||1)+1});
  }
  for(const other of service.state.people)if(other.salesTeam?.memberIds.includes(id)){
   other.salesTeam={...other.salesTeam,memberIds:other.salesTeam.memberIds.filter(memberId=>memberId!==id)};other.version++;
  }
  for(const other of auth.accounts)if(other.salesTeam?.memberIds.includes(id)){
   other.salesTeam={...other.salesTeam,memberIds:other.salesTeam.memberIds.filter(memberId=>memberId!==id)};other.authorizationVersion=(other.authorizationVersion||1)+1;
  }
  auth.persist();
  service.state.regionConfigurationVersion=(service.state.regionConfigurationVersion||1)+1;
  service.event(actor,'成员已离职归档','机构与成员',id,before,person,reason);
  service.persist();
  service.institutions.transaction(()=>{delete service.institutions.state.salesScopes[id]});
 }catch(error){service.state=oldState;auth.accounts=oldAccounts;auth.persist();service.persist();throw error}
 for(const device of auth.devices.values()){
  delete device.sessions[id];delete device.locked[id];
  if(device.sessionSources)delete device.sessionSources[id];
  if(device.activeId===id)device.activeId=null;
  if(device.candidateId===id)device.candidateId=null;
  if(device.demoBinding?.targetId===id)delete device.demoBinding;
 }
 for(const [key,proof] of auth.proofs)if(proof.phone===account?.phone)auth.proofs.delete(key);
 return {ok:true};
}

export function changeMemberStatus(service,actor,{id,version,accountVersion,reason}){
 service.authorize(actor,'people:manage');
 if(!isAdministrator(actor))fail('成员启停须由管理员处理。',403);
 const auth=service.authService,a=auth?.accounts.find(a=>a.id===id),p=service.state.people.find(p=>p.id===id);
 if(!a)return false;
 if(p?.status==='已离职'||a.archivedAt)fail('离职成员需通过重新入职核验。',409);
 if(!p||p.version!==version||(a.authorizationVersion||1)!==accountVersion)fail('成员资料已更新，请刷新后重试。',409);
 if(!['approved','disabled'].includes(a.status))fail('请先完成账号审核。',409);
 if(typeof reason!=='string'||!reason.trim())fail('请填写操作原因。');
 const enabling=a.status==='disabled';
 if(!enabling&&isAdministrator(a)&&!auth.accounts.some(other=>other.id!==id&&other.status==='approved'&&isAdministrator(other)&&other.permissions.includes('people:manage')))fail('不能停用最后一个有效管理员。',409);
 const previousState=structuredClone(service.state),previousAccounts=structuredClone(auth.accounts);
 try{
  const before=structuredClone(p);
  a.status=enabling?'approved':'disabled';a.authorizationVersion=(a.authorizationVersion||1)+1;
  p.status=enabling?'已启用':'已停用';p.version++;
  auth.persist();service.event(actor,enabling?'成员已启用':'成员已停用','成员管理',id,before,p,reason.trim());service.persist();
 }catch(e){service.state=previousState;auth.accounts=previousAccounts;auth.persist();service.persist();throw e}
 for(const device of auth.devices.values()){delete device.sessions[id];if(device.activeId===id)device.activeId=null}
 return {ok:true};
}
