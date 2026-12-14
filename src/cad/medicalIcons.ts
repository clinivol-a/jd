import {medicalProjectMenus,medicalSchemePrimary,medicalToolById} from './medicalCatalog'
// Same handler can make different products; icon semantics follow the active product.
const specific:Record<string,Record<string,string>>={
 'PN-external-brace':{'fit-body':'支具成型'},
 'PN-surgical-guide':{'fit-body':'导板基体','guide-fixation':'固定连接'},
 'PN-craniofacial-repair':{'repair-body':'修补体成型','fixation-hole':'修补固定孔'},
 'PN-bone-plate':{'bone-fit':'骨面贴合','hole-axis':'孔轴调整'},
 'PN-scoliosis-correction':{zone:'矫形区域','fit-body':'矫形壳体'},
 'PN-orthodontics':{'fit-body':'矫治器成型',attachment:'牙科附件'},
 'PN-orthotic-insole':{'local-adjust':'鞋垫局部调整'},
}
const corrected:Record<string,string>={'bone-fit':'骨面贴合','hole-axis':'孔轴调整',attachment:'牙科附件','guide-fixation':'固定连接'}
export function medicalIconName(scheme:string|undefined,tool:string){
 const definition=medicalToolById.get(tool)
 if(!definition)throw Error('CAD工具未登记：'+tool)
 return specific[scheme||'']?.[tool]||corrected[tool]||definition.icon
}
export const medicalIconAudit=medicalProjectMenus.flatMap(menu=>[...new Set(menu.groups.flatMap(g=>g.tools))].map(id=>{
 const tool=medicalToolById.get(id)!,primary=medicalSchemePrimary[menu.id]?.find(e=>e.id===id)
 return {scheme:menu.id,schemeName:menu.name,toolId:id,name:primary?.label||tool.name,icon:medicalIconName(menu.id,id),semantic:primary?.label||tool.name,shared:!(specific[menu.id]?.[id]||corrected[id]),reason:specific[menu.id]?.[id]?'随项目专用对象区分外形':corrected[id]?'同一工具共用明确的操作语义':'跨项目为同一操作，复用同一图形',primary:!!primary}
}))
