// accountId is the target of an authentication event, not necessarily its executor.
const selfEvents=new Set([
 'doctor-account-activated','login','login-blocked','login-failed','logout','registration','registration-resubmitted',
 'password-changed','password-reset','profile-updated','scan-confirmed',
 'wechat-bound','wechat-unbound','demo-wechat-bound','demo-wechat-unbound',
]);
const systemEvents=new Set([
 'admin-local-seeded','demo-organization-repaired','test-registration-review',
 'test-auth-reset','test-sales-scenario-reset','test-legacy-sales-archived',
]);
export function authAuditActorId(event){
 return event.reviewerId||event.actorId||(selfEvents.has(event.type)?event.accountId:undefined);
}
export function auditPersonName(...values){
 return values.find(value=>typeof value==='string'&&value.trim()&&!['-','—','–','身份未记录','系统'].includes(value.trim()))?.trim();
}
export const isSystemAuthEvent=event=>(systemEvents.has(event.type)||event.systemGenerated===true&&['doctor-account-provisioned','doctor-account-linked'].includes(event.type))&&!event.reviewerId&&!event.actorId;
