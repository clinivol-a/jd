import {accessRoles,isAdministrator,positionId,NO_POSITION} from '../../src/auth/memberAccess.mjs';
import {designPermissionIds,designPermissions,designStages,designPermissionLabel} from '../../src/auth/designPermissions.mjs';
import {validateSalesTeam} from './salesTeam.mjs';
import {coversRegion,regionCode} from '../../src/admin/regions.mjs';
import {leaderPermissionIds,managementPermissionIds,memberPolicyIssues,actualManagementPermissions,managementPermissionChange} from '../../src/admin/memberPolicy.mjs';
const positionPermissions={designer:['projects:own','reconstruction','cad'],sales:['sales:landing'],doctor:[]};
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};

export function managementActor(service,account,action){
 const p=service.state.people.find(p=>p.id===account.id),person={...p,...account,regions:p?.regions??account.regions};
 const roles=accessRoles(account.accessRoles===undefined&&p?{...account,accessRoles:accessRoles(p)}:account);
 const leader=roles.includes('leader')&&(!roles.includes('administrator')||['review-order','assign-task'].includes(action));
 // Preserve explicit legacy management scope; modern roles never expand a caller's supplied scope.
 const legacy=account.accessRoles===undefined&&p?.accessRoles===undefined&&['super_admin','admin','leader'].includes(account.role);
 const role=legacy?account.role:leader?'leader':roles.includes('administrator')?'super_admin':account.role;
 const regionalIds=role==='leader'?service.institutions.snapshot().hospitals.filter(h=>coversRegion(person.regions,h.regionCode||h.region)).map(h=>h.id):[];
 const strictRegions=role==='leader'&&person.rolePolicyVersion===1;
 const hospitalIds=strictRegions?(account.hospitalIds===undefined?regionalIds:regionalIds.filter(id=>account.hospitalIds.includes(id))):account.hospitalIds!==undefined?account.hospitalIds:role==='leader'?[...new Set([...(person.scope||[]),...regionalIds])]:undefined;
 return {...account,role,hospitalIds};
}

export function saveMemberAccess(service,actor,{id,version,accountVersion,positionId:nextPosition,accessRoles:roles,regions,regionConfigurationVersion,managementPermissions:requestedPermissions,designPermissions:requestedDesign,printExecution,salesTeam,uiRole,preserveComposite=false,confirmRoleNormalization=false,confirmAuthorization=false,authorizationReason=''}){
 service.authorize(actor,'people:manage');
 if(!isAdministrator(actor))fail('成员岗位与角色须由具备授权权限的管理员维护。',403);
 const auth=service.authService,p=service.state.people.find(p=>p.id===id),a=auth.accounts.find(a=>a.id===id);
 if(!p&&!a)fail('成员不存在。',404);
 if(p&&p.version!==version||a&&(a.authorizationVersion||1)!==accountVersion)fail('成员资料已更新，请刷新后重试。',409);
 if(a&&a.status!=='approved')fail('请先完成账号注册审核。',409);
 if(p&&p.status!=='已启用')fail('请先启用该成员。',409);
 const priorRoles=accessRoles(a||p);
 const unchangedComposite=preserveComposite&&priorRoles.length>1&&Array.isArray(roles)&&JSON.stringify([...roles].sort())===JSON.stringify([...priorRoles].sort());
 if(!Array.isArray(roles)||roles.length>(unchangedComposite?2:1)||new Set(roles).size!==roles.length||roles.some(r=>!['leader','administrator'].includes(r)))fail('请选择一个有效角色。');
 const orgId=a?.organizationId||p?.organizationId||(['ADM-L01','ADM-L02','ADM-M01','super-admin','chen-yu','ADM-E02','li-ming'].includes(id)?'demo-clinivol':undefined);
 if(roles.length&&auth.organizationDirectory.find(orgId)?.kind!=='内部组织')fail('管理角色仅可授予已核准的内部成员。',403);
 const selected=nextPosition&&nextPosition!==NO_POSITION?auth.roleDirectory.selected(nextPosition):null;
 if(positionId(a||p)==='doctor'||selected?.id==='doctor')fail('医生不能通过内部成员配置修改身份或专业审核授权，请使用医生身份及专业授权入口。',403);
 if(selected?.id==='doctor'&&roles.length)fail('医生不能配置内部管理角色。',403);
 if(regions!==undefined&&(!Array.isArray(regions)||regions.some(r=>!regionCode(r))||new Set(regions.map(regionCode)).size!==regions.length))fail('请选择有效且不重复的负责区域。');
 if(regions?.length&&!roles.includes('leader'))fail('负责区域须分配给业务组长。');
 if(regions!==undefined&&regionConfigurationVersion!==(service.state.regionConfigurationVersion||1))fail('区域配置已更新，请刷新后重试。',409);
 const explicit=requestedPermissions!==undefined,currentPerson={...p,...a,regions:p?.regions||[]};
 if(!explicit)fail('请提交完整的角色、区域及管理权限配置。');
 if(!Array.isArray(requestedPermissions)||new Set(requestedPermissions).size!==requestedPermissions.length||requestedPermissions.some(id=>!managementPermissionIds.includes(id)))fail('请选择有效且不重复的管理权限。');
 const currentDesign=designPermissions(a,p),nextDesign=selected?.id==='designer'?(requestedDesign===undefined?currentDesign:requestedDesign):[];
 if(requestedDesign!==undefined&&(!Array.isArray(requestedDesign)||new Set(requestedDesign).size!==requestedDesign.length||requestedDesign.some(id=>!designPermissionIds.includes(id))||selected?.id!=='designer'&&requestedDesign.length))fail('请选择有效且不重复的专业设计权限。');
 const orderedDesign=designPermissionIds.filter(id=>nextDesign.includes(id)),removedDesign=currentDesign.filter(id=>!orderedDesign.includes(id)),designChanged=currentDesign.join('|')!==orderedDesign.join('|');
 const wasOperator=currentPerson.printExecution===true;
 if(printExecution!==undefined&&typeof printExecution!=='boolean')fail('请确认打印执行权限。',422);
 if(printExecution&&!orderedDesign.includes('print3d'))fail('打印执行权限须同时具备 3D 打印设计权限。',422);
 const operator=orderedDesign.includes('print3d')&&(printExecution??wasOperator),operatorChanged=wasOperator!==operator;
 if(removedDesign.length){
  service.shared.reload();const tasks=[...service.state.tasks,...service.shared.state.tasks],orders=[...service.state.orders,...service.shared.state.orders];
  const blocked=tasks.filter(t=>t.assignee===id&&!['已完成','已取消'].includes(t.status)&&orders.find(o=>o.id===t.orderId)?.status!=='已取消'&&removedDesign.some(permission=>designStages({designPermissions:[permission]}).includes(t.stage)));
  if(blocked.length)fail(`该成员仍有未完成的${designPermissionLabel({designPermissions:removedDesign.filter(permission=>blocked.some(t=>designStages({designPermissions:[permission]}).includes(t.stage)))})}任务，请先处理任务交接后再取消权限。`,409);
 }
 const delta=managementPermissionChange(currentPerson,requestedPermissions||[]),sameRoles=JSON.stringify([...priorRoles].sort())===JSON.stringify([...roles].sort());
 const unchangedManagementGrant=sameRoles&&!delta.added.length&&!delta.removed.length,unchangedGrant=unchangedManagementGrant&&!designChanged&&!operatorChanged;
 const sameLegacy=unchangedGrant&&(selected?.id||null)===positionId(a||p);
 if((operatorChanged||designChanged||delta.added.length||delta.removed.length||!sameRoles||(regions!==undefined&&[...regions].map(regionCode).sort().join('|')!==(p?.regions||[]).map(regionCode).sort().join('|')))&&(!confirmAuthorization||!String(authorizationReason).trim()))fail('请单独确认新增、撤销的授权并填写调整原因。',422);
 if(!explicit)fail('请提交完整的角色、区域及管理权限配置。');
 if(explicit){
  if(!Array.isArray(requestedPermissions)||new Set(requestedPermissions).size!==requestedPermissions.length||requestedPermissions.some(id=>!managementPermissionIds.includes(id)))fail('请选择有效且不重复的管理权限。');
  if(!roles.length&&requestedPermissions.length)fail('普通员工不能配置管理权限。',403);
  if(roles.includes('leader')&&!roles.includes('administrator')){
   if(!regions?.length)fail('请至少选择一个负责区域。');
   if(requestedPermissions.some(id=>!leaderPermissionIds.includes(id)))fail('业务组长不能授予系统管理权限。',403);
   if(!requestedPermissions.includes('orders:read'))fail('业务组长必须保留订单管理权限。');
   if(requestedPermissions.includes('shares:manage')&&!requestedPermissions.includes('assets:read'))fail('成果分享管理须同时具有专业成果查看权限。');
  }
  if(roles.includes('administrator')&&!unchangedManagementGrant&&(requestedPermissions.length!==managementPermissionIds.length||managementPermissionIds.some(id=>!requestedPermissions.includes(id))))fail('新增管理员授权须确认完整管理权限；历史限定授权可原样保留。');
  if(memberPolicyIssues(currentPerson).length&&!sameLegacy&&!confirmRoleNormalization)fail('请核对当前授权与待保存配置。',409);
  if(!sameLegacy&&service.state.approvals.some(row=>row.subjectId===id&&row.type==='权限变更'&&row.status==='待审批'))fail('该成员存在待审核的权限申请，请先完成原申请审核。',409);
 }
 if(uiRole!==undefined){
  const allowed=selected?.id==='sales'?['seller','manager','director']:selected?.id==='doctor'?['employee']:['employee','leader','administrator'];
  if(!allowed.includes(uiRole))fail('角色与当前岗位不兼容。');
  if(selected?.id!=='sales'&&uiRole!==(roles.includes('administrator')?'administrator':roles.includes('leader')?'leader':'employee'))fail('角色与管理授权不一致。');
  if(selected?.id==='sales'&&uiRole!==(salesTeam?.role||'seller'))fail('销售角色与团队授权不一致。');
 }
 const nextSalesTeam=validateSalesTeam(service,id,selected?.id,auth.organizationDirectory.find(orgId),salesTeam??(selected?.id==='sales'?(a||p).salesTeam:undefined));
 if(a&&selected&&!['designer','sales'].includes(selected.id)&&positionId(a)!==selected.id)fail('该岗位工作台尚未接入，不能变更现有登录账号的岗位。',409);
 if(isAdministrator(a||p)&&!roles.includes('administrator')){
  const others=auth.accounts.filter(x=>x.id!==id&&x.status==='approved'&&isAdministrator(x)&&x.permissions.includes('people:manage'));
  if(!others.length)fail('不能撤销最后一个有效管理员的角色。',409);
 }
 const beforeState=structuredClone(service.state),beforeAccounts=structuredClone(auth.accounts);
 try{
  let row=p;if(!row){row={id,name:a.name,role:a.role,organizationId:orgId,status:'已启用',permissions:[...a.permissions],scope:[],stages:[],version:1};service.state.people.push(row)}
  const before=structuredClone(row),oldPosition=positionId(a||row);
  const base=(a||row).positionPermissions||((a||row).permissions||[]).filter(permission=>!managementPermissionIds.includes(permission));
  const positionBase=selected?.id==='designer'?[...new Set(['projects:own',...(selected.id!==oldPosition?[]:base.filter(id=>!designPermissionIds.includes(id))),...orderedDesign])]:!selected?[]:selected.id!==oldPosition?[...(positionPermissions[selected.id]||[])]:base;
  const permissions=[...new Set([...positionBase,...requestedPermissions])];
  if(selected?.id==='designer'||oldPosition==='designer'){row.designPermissions=[...orderedDesign];row.stages=designStages(row)}
  if(operatorChanged||operator){row.printExecution=operator;if(a)a.printExecution=operator}
  row.salesTeam=nextSalesTeam;row.positionId=selected?.id||null;row.accessRoles=[...roles];row.positionPermissions=[...positionBase];row.permissions=permissions;row.organizationId=orgId;row.version++;
  if(explicit&&!memberPolicyIssues({...row,regions:regions||row.regions}).length)row.rolePolicyVersion=1;
  if(!selected)row.role='member';else row.role=({designer:'工程师',sales:'销售',doctor:'医生'})[selected.id]||selected.id;
  if(a){if(selected?.id==='designer'||oldPosition==='designer'){a.designPermissions=[...orderedDesign];a.stages=designStages(a)}a.salesTeam=nextSalesTeam;a.positionId=row.positionId;a.accessRoles=[...roles];a.positionPermissions=[...positionBase];a.permissions=[...permissions];if(row.rolePolicyVersion===1)a.rolePolicyVersion=1;a.authorizationVersion=(a.authorizationVersion||1)+1;if(a.role!=='super_admin'||!roles.includes('administrator'))a.role=selected?.id||'member';auth.persist()}
  if(regions!==undefined){const previous=before.regions||[];row.regions=[...regions];if(JSON.stringify(previous)!==JSON.stringify(regions))service.state.regionConfigurationVersion=(service.state.regionConfigurationVersion||1)+1;}
  service.event(actor,'成员岗位、角色与范围已更新','机构与成员',id,before,row,authorizationReason||'');service.persist();return {ok:true};
 }catch(e){service.state=beforeState;auth.accounts=beforeAccounts;auth.persist();service.persist();throw e}
}
