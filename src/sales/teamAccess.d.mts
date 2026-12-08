export type SalesBusinessRole='seller'|'manager'|'director';
export type TeamPermission='orders'|'doctors'|'regional'|'crossRegion';
export type SalesTeamAccess={role:SalesBusinessRole;memberIds:string[];hospitalIds:string[];permissions:TeamPermission[]};
export const salesBusinessRoles:Record<SalesBusinessRole,string>;
export const teamPermissionLabels:Record<TeamPermission,string>;
export function teamPermissions(role:SalesBusinessRole):TeamPermission[];
