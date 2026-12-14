type ProfessionalTask={id:string;orderId?:string;orderNo:string;businessNo?:string}
export const professionalOrderKey=(task:ProfessionalTask)=>task.orderId||task.orderNo||task.id
export const professionalOrderLabel=(task:ProfessionalTask)=>task.businessNo||task.orderNo
export function conflictingProfessionalTabs(tabs:string[],tasks:ProfessionalTask[],target:ProfessionalTask){return tabs.filter(id=>{const task=tasks.find(item=>item.id===id);return task&&professionalOrderKey(task)!==professionalOrderKey(target)})}
/** Cold restoration keeps one order and all its stages; saved engineering is untouched. */
export function restoreProfessionalTabs(tabs:string[],tasks:ProfessionalTask[],activeId?:string){
 const active=tasks.find(task=>task.id===activeId),anchor=active||tasks.find(task=>tabs.includes(task.id))
 if(!anchor)return []
 const allowed=tabs.filter(id=>tasks.some(task=>task.id===id&&professionalOrderKey(task)===professionalOrderKey(anchor)))
 return active&&!allowed.includes(active.id)?[...allowed,active.id]:allowed
}
