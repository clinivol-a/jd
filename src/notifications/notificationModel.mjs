export const notificationCategories=[{value:'all',label:'全部'},{value:'workflow',label:'业务动态'},{value:'review',label:'审核通知'}];
export function notificationCategory(title='',type=''){
 if(/审核|审批|review|approval/.test(title+' '+type))return 'review';
 return 'workflow';
}
export function notificationTone(title=''){
 if(/退回|失败|逾期|超过|停用/.test(title))return 'warning';
 if(/通过|完成|成功|已启用/.test(title))return 'success';
 if(/待审核|待审批|临近|等待/.test(title))return 'warning';
 return 'info';
}
export function sortedNotifications(items){return [...items].sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0)||a.id.localeCompare(b.id));}
export function filterNotifications(items,category='all',read='all'){return sortedNotifications(items).filter(n=>(category==='all'||n.category===category)&&(read==='all'||n.read===(read==='read')));}
