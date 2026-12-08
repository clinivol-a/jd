export type DesignPermission='reconstruction'|'cad'|'fea'|'print3d';
export const designPermissionCatalog:{id:DesignPermission;name:string;stage:number}[];
export const designPermissionIds:DesignPermission[];
export function designPermissions(...records:any[]):DesignPermission[];
export function designStages(...records:any[]):number[];
export function designPermissionLabel(...records:any[]):string;
export function canDesignStage(person:any,stage:number,hospitalId?:string):boolean;
