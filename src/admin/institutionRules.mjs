import {isBusinessLeader,isAdministrator,positionId} from '../auth/memberAccess.mjs';
export const anhuiCities=['合肥','蚌埠','淮南','淮北','芜湖','安庆','滁州','阜阳','宿州','六安','亳州','池州','宣城','马鞍山','铜陵','黄山'];
import {coversRegion} from './regions.mjs';
export {coversRegion} from './regions.mjs';
export function eligibleHospitalLeaders(people,hospital={}){
 return people.filter(p=>isBusinessLeader(p)&&p.status==='已启用'&&['orders:read','orders:review','tasks:assign'].every(permission=>p.permissions?.includes(permission))&&(Array.isArray(p.regions)?coversRegion(p.regions,hospital.regionCode||hospital.region):hospital.id&&(p.scope?.includes(hospital.id)||p.id===hospital.leaderId)));
}
// Hospital defaults follow regions. An administrator may appoint another qualified
// leader for an exceptional order without changing that leader's regional mandate.
export function eligibleOrderLeaders(people){
 return people.filter(p=>p.orderLeadershipEligible!==false&&isBusinessLeader(p)&&!isAdministrator(p)&&p.status==='已启用'&&['orders:read','orders:review','tasks:assign'].every(permission=>p.permissions?.includes(permission))&&(!Array.isArray(p.regions)||p.regions.length>0));
}
export const eligibleHospitalSales=people=>people.filter(p=>positionId(p)==='sales'&&p.status==='已启用');
export function hospitalMatches(hospital,{name='',region='',status=''}={}){
 return hospital.name.toLowerCase().includes(name.trim().toLowerCase())&&(!region||coversRegion([region],hospital.regionCode||hospital.region))&&(!status||hospital.status===status);
}
export const fixedColumn=(index,count)=>index===count-1?'right':index<3?'left':undefined;
export function memberMatches(member,{name='',role='',organizationId='',status=''}={}){
 return member.name.toLowerCase().includes(name.trim().toLowerCase())&&(!role||member.role===role)&&(!organizationId||(member.organizationId===organizationId||member.organizationIds?.includes(organizationId)))&&(!status||member.status===status);
}
export function roleMatches(role,{name='',status=''}={}){
 return role.name.toLowerCase().includes(name.trim().toLowerCase())&&(!status||role.status===status);
}
