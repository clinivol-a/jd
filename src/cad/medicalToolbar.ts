import {medicalIconName} from './medicalIcons'
import {medicalGroups,medicalToolById,medicalSchemePrimary} from './medicalCatalog'
import type {CadToolbarGroup,CadToolbarEntry} from './cadToolCatalog'
export function medicalToolbarGroups(projectNameId?:string):CadToolbarGroup[]{
 const entry=(id:string,children?:string[]):CadToolbarEntry=>{const t=medicalToolById.get(id)!;return {id,name:t.name,icon:medicalIconName(projectNameId,id),primary:id,...(children?.length?{children}:{} )}}
 const primary=medicalSchemePrimary[projectNameId||'']||[],ids=new Set(primary.map(e=>e.id)),secondary=[...new Set(medicalGroups(projectNameId).flatMap(g=>g.tools))].filter(id=>!ids.has(id))
 return primary.length?[{id:'medical-specific',name:'A区项目专用工具',entries:[...primary.map(t=>({...entry(t.id),name:t.label})),...(secondary.length?[{id:'medical-secondary',name:'其他项目工具',icon:'更多工具',children:secondary}]:[])]}]:[]
}
// Stable order, width and semantics shared by every scheme; never derived from A.
export const medicalCommonToolbar=Object.freeze([
 {id:'undo',name:'撤销',icon:'撤销'}, {id:'redo',name:'重做',icon:'重做'},
 {id:'selection',name:'选区',icon:'选区'}, {id:'measure',name:'测量',icon:'测量'},
 {id:'view',name:'视图',icon:'视图'}, {id:'display',name:'显示',icon:'显示'},
 {id:'mesh-info',name:'网格信息',icon:'网格信息'},
])
