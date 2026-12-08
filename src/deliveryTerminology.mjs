// Presentation only. Stored audit titles, identities, dates and opinions stay intact.
const taskDateTitle='任务预计交付时间已调整';
const assignmentDateTitle='任务负责人和任务预计交付时间已调整';
const legacyTitles={
 '计划完成时间已调整':taskDateTitle,
 '预计交付时间已调整':taskDateTitle,
 '任务负责人和计划完成时间已调整':assignmentDateTitle,
 '任务负责人和预计交付时间已调整':assignmentDateTitle,
 '预计交付时间已确认':'订单预计交付时间已确认',
};
export function deliveryEventTitle(title,type){
 if(type==='plan-adjusted')return taskDateTitle;
 if(type==='assignment-and-plan-adjusted')return assignmentDateTitle;
 const text=String(title??'');return legacyTitles[text]||text;
}
