import {readFileSync,existsSync} from 'node:fs';import {join} from 'node:path';import {createHash} from 'node:crypto';
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
export function memberIdentityLink(service,actor,{legacyId,accountId,reason}){
 service.authorize(actor,'people:manage');const auth=service.authService;
 if(auth.mode!=='local'||!auth.demoMode||legacyId!=='li-ming')fail('仅允许核对已知的本地历史身份映射。',403);
 const archivedEvent=auth.audit.find(e=>e.type==='test-legacy-sales-archived'&&e.accountId===legacyId);
 if(!accountId){
  if(!archivedEvent||auth.accounts.some(a=>a.id===legacyId))fail('缺少原账号已归档的证据。',409);
  if(!String(reason||'').trim())fail('请填写身份核对依据。');
  const existing=(service.state.memberIdentityLinks||[]).find(m=>m.legacyId===legacyId);if(existing)return {ok:true};
  const row={legacyId,accountId:null,status:'archived-login',proofEventId:archivedEvent.id,at:new Date(service.now()).toISOString(),actorId:actor.id,reason:reason.trim()};(service.state.memberIdentityLinks||=[]).push(row);service.event(actor,'历史账号目录投影已归档','机构与成员',legacyId,{legacyId},{legacyId,status:row.status,proofEventId:row.proofEventId},row.reason);service.persist();return {ok:true};
 }
 const path=auth.directory&&join(auth.directory,'accounts-before-sales-registration.json');if(!path||!existsSync(path))fail('缺少原账号存档，不能按姓名合并。',409);
 const archived=JSON.parse(readFileSync(path)).find(a=>a.id===legacyId),account=auth.accounts.find(a=>a.id===accountId),person=service.state.people.find(p=>p.id===legacyId);
 if(!archived||!account||!person||archived.phone!==account.phone||archived.role!==account.role||account.status!=='approved'||!auth.audit.some(e=>e.type==='test-legacy-sales-archived'&&e.accountId===legacyId))fail('手机号、岗位或账号沿革不一致，不能建立映射。',409);
 if(!String(reason||'').trim())fail('请填写身份核对依据。');const existing=(service.state.memberIdentityLinks||[]).find(m=>m.legacyId===legacyId);if(existing){if(existing.accountId===accountId)return {ok:true};fail('已存在其他身份映射。',409)}
 const row={legacyId,accountId,proof:'archived-account-phone-and-role',proofHash:createHash('sha256').update(readFileSync(path)).digest('hex'),at:new Date(service.now()).toISOString(),actorId:actor.id,reason:reason.trim()};(service.state.memberIdentityLinks||=[]).push(row);service.event(actor,'历史成员身份映射已核验','机构与成员',accountId,{legacyId},{legacyId,accountId},reason.trim());service.persist();return {ok:true};
}
