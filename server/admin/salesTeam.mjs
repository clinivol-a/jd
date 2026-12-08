import {managedSalesHospitalIds} from '../../src/admin/salesTeamScope.mjs';
import {positionId} from '../../src/auth/memberAccess.mjs';
import {salesBusinessRoles,teamPermissionLabels} from '../../src/sales/teamAccess.mjs';
import {regionText} from '../../src/admin/regions.mjs';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const uniqueList=(value,label)=>{
 if(!Array.isArray(value)||value.length>200||value.some(id=>typeof id!=='string')||new Set(value).size!==value.length)fail('请选择有效且不重复的'+label+'。');
 return value;
};

export function validateSalesTeam(service,id,position,organization,grant){
 if(position!=='sales'){
  if(grant)fail('仅销售岗位可以配置销售团队授权。');
  return null;
 }
 if(!grant)return {role:'seller',memberIds:[],hospitalIds:[],permissions:[]};
 const {role}=grant;
 if(!Object.hasOwn(salesBusinessRoles,role))fail('销售业务角色无效。');
 const memberIds=uniqueList(grant.memberIds,'管理销售'),permissions=uniqueList(grant.permissions,'团队权限');
 if(permissions.some(p=>!Object.hasOwn(teamPermissionLabels,p)))fail('团队权限无效。');
 if(role==='seller'){
  if(memberIds.length||grant.hospitalIds?.length||permissions.length)fail('普通销售只使用本人业务权限。');
  return {role,memberIds,hospitalIds:[],permissions};
 }
 if(organization?.kind!=='内部组织'||organization.status!=='已启用')fail('销售管理角色须关联已启用的公司组织。');
 const directory=service.institutions.snapshot();
 if(!memberIds.length)fail('请至少选择一名管理销售。');
 if(memberIds.some(sid=>sid===id||!service.authService.accounts.some(a=>a.id===sid&&a.status==='approved'&&positionId(a)==='sales'&&a.permissions.includes('sales:landing'))))fail('请选择其他已启用的销售成员。');
 const hospitalIds=managedSalesHospitalIds(memberIds,directory.salesScopes,directory.hospitals);
 return {role,memberIds,hospitalIds,permissions};
}

export function effectiveSalesTeam(service,grant,directory=service.institutions.snapshot()){
 if(!grant)return grant;
 const active=new Set((service.authService?.accounts||[]).filter(a=>a.status==='approved'&&positionId(a)==='sales'&&a.permissions.includes('sales:landing')).map(a=>a.id));
 return {...grant,hospitalIds:grant.role==='seller'?[]:managedSalesHospitalIds(grant.memberIds.filter(id=>active.has(id)),directory.salesScopes,directory.hospitals)};
}

export function salesTeamSnapshot(service,actor){
 const grant=effectiveSalesTeam(service,actor.salesTeam);
 if(actor.role!=='sales'||actor.status!=='approved'||!actor.permissions.includes('sales:landing')||!['manager','director'].includes(grant?.role))fail('无销售团队访问权限。',403);
 const organization=service.authService.organizationDirectory.find(actor.organizationId);
 if(organization?.kind!=='内部组织'||organization.status!=='已启用')fail('当前公司组织不可用。',403);
 service.shared.reload();
 const directory=service.institutions.snapshot();
 const members=new Map(service.authService.accounts.filter(a=>grant.memberIds.includes(a.id)&&a.status==='approved'&&positionId(a)==='sales'&&a.permissions.includes('sales:landing')).map(a=>[a.id,a.name]));
 const hospitals=new Map(directory.hospitals.filter(h=>grant.hospitalIds.includes(h.id)&&h.status==='已启用').map(h=>[h.id,h]));
 const permitted=(salesId,hid)=>members.has(salesId)&&hospitals.has(hid)&&directory.salesScopes[salesId]?.includes(hid);
 const orders=service.shared.state.orders.filter(o=>o.businessNo&&o.status!=='草稿'&&permitted(o.ownerSalesId,o.hospitalId));
 const doctors=directory.doctors.filter(d=>d.status!=='草稿'&&permitted(d.salesId,d.hospitalId));
 const summary=grant.permissions.includes('regional')||grant.permissions.includes('crossRegion')?[...hospitals.values()].filter(h=>[...members.keys()].some(id=>permitted(id,h.id))).map(h=>({
  id:h.id,region:regionText(h.regionCode||h.region),hospital:h.name,
  orders:orders.filter(o=>o.hospitalId===h.id).length,doctors:doctors.filter(d=>d.hospitalId===h.id).length,
 })):[];
 return {
  role:grant.role,summary,
  totals:grant.permissions.includes('crossRegion')?{orders:orders.length,doctors:doctors.length}:null,
  orders:grant.permissions.includes('orders')?orders.map(o=>({id:o.id,number:o.businessNo,name:o.name,hospital:hospitals.get(o.hospitalId).name,sales:members.get(o.ownerSalesId),status:o.status})):[],
  doctors:grant.permissions.includes('doctors')?doctors.map(d=>({id:d.id,name:d.name,hospital:hospitals.get(d.hospitalId).name,sales:members.get(d.salesId),status:d.status})):[],
  permissions:[...grant.permissions],
 };
}
