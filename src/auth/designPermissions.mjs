import {positionId} from './memberAccess.mjs';

// One catalog for member configuration, assignment and professional task access.
export const designPermissionCatalog=[
 {id:'reconstruction',name:'三维重建',stage:0},
 {id:'cad',name:'CAD设计',stage:1},
 {id:'fea',name:'有限元分析',stage:2},
 {id:'print3d',name:'3D打印',stage:3},
];
export const designPermissionIds=designPermissionCatalog.map(p=>p.id);
export function designPermissions(...records){
 const configured=records.find(p=>Array.isArray(p?.designPermissions));
 if(configured)return designPermissionIds.filter(id=>configured.designPermissions.includes(id));
 // Legacy stage grants and permission keys are both explicit evidence. Do not reset either.
 return designPermissionCatalog.filter(p=>records.some(r=>r?.permissions?.includes(p.id)||r?.positionPermissions?.includes(p.id)||r?.stages?.includes(p.stage))).map(p=>p.id);
}
export const designStages=(...records)=>designPermissionCatalog.filter(p=>designPermissions(...records).includes(p.id)).map(p=>p.stage);
export const designPermissionLabel=(...records)=>designPermissionCatalog.filter(p=>designPermissions(...records).includes(p.id)).map(p=>p.name).join('、')||'-';
export function canDesignStage(person,stage,hospitalId){
 const permission=designPermissionCatalog.find(p=>p.stage===stage);
 return !!person&&(!positionId(person)||positionId(person)==='designer')&&['已启用','approved'].includes(person.status)&&(!Array.isArray(person.permissions)||person.permissions.includes('projects:own'))&&!!permission&&designPermissions(person).includes(permission.id)&&(!hospitalId||!person.scope?.length||person.scope.includes(hospitalId));
}
