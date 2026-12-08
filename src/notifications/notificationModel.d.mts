export type NotificationCategory='workflow'|'review';
export type NotificationReadFilter='all'|'unread'|'read';
export type NotificationItem={id:string;title:string;description?:string;reference?:string;actor?:string;at:string;category:NotificationCategory;tone:'success'|'warning'|'info'|'neutral';read:boolean;actionable?:boolean};
export const notificationCategories:{value:'all'|NotificationCategory;label:string}[];
export function notificationCategory(title?:string,type?:string):NotificationCategory;
export function notificationTone(title?:string):NotificationItem['tone'];
export function sortedNotifications<T extends NotificationItem>(items:T[]):T[];
export function filterNotifications<T extends NotificationItem>(items:T[],category?:'all'|NotificationCategory,read?:NotificationReadFilter):T[];
