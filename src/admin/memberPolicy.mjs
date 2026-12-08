import {accessRoles,hasManagementPermission} from '../auth/memberAccess.mjs';

// A single management role never substitutes for a professional position or qualification.
export const memberPermissionCatalog=[
 {id:'orders:read',name:'订单管理',description:'查看授权范围内的订单列表、订单详情和任务进度，不包含订单审核或任务分配。'},
 {id:'orders:review',name:'订单审核',description:'由当前负责组长审核受理或退回待审核订单。'},
 {id:'tasks:assign',name:'任务分配',description:'由当前负责组长为已受理订单中尚未开始的专业任务分配或调整负责人、任务预计交付时间。'},
 {id:'accounts:approve',name:'账号注册审核'},
 {id:'doctors:review',name:'医生档案审核'},
 {id:'permissions:grant',name:'权限申请审核'},
 {id:'organizations:manage',name:'组织管理'},
 {id:'hospitals:manage',name:'医院管理'},
 {id:'roles:manage',name:'岗位管理'},
 {id:'people:manage',name:'成员管理'},
 {id:'assets:read',name:'专业成果查看'},
 {id:'shares:manage',name:'成果分享管理'},
 {id:'assets:export-metadata',name:'导出资产信息'},
 {id:'audit:read',name:'审计日志'}
];
export const managementPermissionNames=Object.fromEntries(memberPermissionCatalog.map(p=>[p.id,p.name]));
export const managementPermissionIds=memberPermissionCatalog.map(p=>p.id);
export const leaderPermissionIds=['orders:read','orders:review','tasks:assign','assets:read','shares:manage'];
export const leaderDefaultPermissions=['orders:read','orders:review','tasks:assign','assets:read'];
export const memberRoleFilterOptions=[{value:'employee',label:'普通员工'},{value:'leader',label:'业务组长'},{value:'administrator',label:'管理员'},{value:'seller',label:'普通销售'},{value:'manager',label:'销售经理'},{value:'director',label:'销售总监'}];
export const actualManagementPermissions=person=>managementPermissionIds.filter(id=>hasManagementPermission(person,id));
export function managementPermissionChange(person,next){const current=actualManagementPermissions(person);return {added:next.filter(id=>!current.includes(id)),removed:current.filter(id=>!next.includes(id))};}
export function memberScopeLabel(person,hospitalName=id=>id){
 if(person.positionId==='doctor')return person.medicalIdentity?.hospitalNames?.join('、')||'医院身份待核验';
 if(person.managementScopeGlobal)return '全部管理范围';
 return [...(person.regions||[]),...[...new Set([...(person.scope||[]),...(person.salesTeam?.hospitalIds||[])])].map(hospitalName)].join('、')||(person.positionId==='designer'?'-':person.permissions?.includes('projects:own')?'本人任务':'-');
}
export function memberRole(person){const roles=accessRoles(person);return roles.includes('administrator')?'administrator':roles.includes('leader')?'leader':'employee'}
export function rolePermissions(role,current){
 if(role==='administrator')return [...managementPermissionIds];
 if(role==='employee')return [];
 const selected=[...new Set(['orders:read',...(current===undefined?leaderDefaultPermissions:current).filter(p=>leaderPermissionIds.includes(p))])];
 if(selected.includes('shares:manage')&&!selected.includes('assets:read'))selected.push('assets:read');
 return selected;
}
export function memberPolicyIssues(person){
 const role=memberRole(person),actual=managementPermissionIds.filter(id=>hasManagementPermission(person,id)),expected=rolePermissions(role,actual),issues=[];
 if(accessRoles(person).length>1)issues.push('现有记录包含多个管理角色');
 if(actual.length!==expected.length||actual.some(p=>!expected.includes(p)))issues.push(role==='administrator'?'当前保留历史限定授权；如需完整管理员权限，请单独确认新增授权。':'当前授权与所选角色不同，请核对具体权限。');
 if(role==='leader'&&!person.regions?.length)issues.push('尚未配置负责区域');
 if(role==='leader'&&actual.includes('shares:manage')&&!actual.includes('assets:read'))issues.push('成果分享管理缺少专业成果查看权限');
 return issues;
}

// The displayed role follows the career position. Persisted sales grants stay independent.
export function memberDisplayRole(person){
 if(person.positionId==='sales')return person.salesTeam?.role||'seller';
 if(person.positionId==='doctor')return 'doctor';
 return memberRole(person);
}
export function memberRoleOptions(position,{internal=false,canManage=false}={}){
 if(position==='sales')return [{value:'seller',label:'普通销售'},{value:'manager',label:'销售经理'},{value:'director',label:'销售总监'}];
 if(position==='doctor')return [];
 return [{value:'employee',label:'普通员工'},...(internal?[{value:'leader',label:'业务组长'},...(canManage?[{value:'administrator',label:'管理员'}]:[])]:[])];
}
export function memberRoleLabel(person){
 const role=memberDisplayRole(person);
 const label={seller:'普通销售',manager:'销售经理',director:'销售总监',employee:'普通员工',leader:'业务组长',administrator:'管理员'}[role]||'-';
 return label;
}
