// Preview-only, read-only data for the admitted reporting browser.
const demoPhones=new Set(['13800000001','13800000002','13800000003']);
export function presentationConsoleState(auth,state,device){
 const now=auth.now(),prefix=device.id+':';
 const codes=[...auth.codes].filter(([key])=>key.startsWith(prefix)).map(([key,pending])=>{
  const [phone,purpose]=key.slice(prefix.length).split(':'),usable=pending.expires>now&&pending.attempts<5;
  return {phone,purpose,sentAt:pending.sentAt,expiresAt:pending.expires,code:usable?state.demoCodes?.[key]||null:null,status:usable?'valid':pending.expires<=now?'expired':'consumed'};
 }).sort((a,b)=>b.sentAt-a.sentAt).slice(0,10);
 return {readOnly:true,now,forceChallenge:false,codes,scans:[],salesScenario:{phone:'13800000002',name:'李明'},accounts:auth.accounts.filter(a=>demoPhones.has(a.phone)).map(a=>({id:a.id,name:a.name,phone:a.phone,role:a.role,requestedRole:a.requestedRole,status:a.status,wechatBound:!!(a.wechatId||a.demoWechatId),hasPassword:!!a.passwordHash}))};
}
