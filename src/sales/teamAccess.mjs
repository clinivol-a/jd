export const salesBusinessRoles={seller:'普通销售',manager:'销售经理',director:'销售总监'};
export const teamPermissionLabels={
 orders:'查看团队订单',
 doctors:'查看团队医生',
 regional:'查看区域销售汇总',
 crossRegion:'查看跨区域销售汇总',
};
export const teamPermissions=role=>role==='director'?Object.keys(teamPermissionLabels):role==='manager'?['orders','doctors','regional']:[];
