import {existsSync,mkdirSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
const presets=[{id:'DEMO-R3-doctor',source:'isolated-review-r3'},{id:'WORKFLOW-REVIEWER-01',source:'isolated-workflow-20261201'}];
const references=(value,id)=>value===id||!!value&&typeof value==='object'&&Object.values(value).some(item=>references(item,id));
/** User-requested removal of two known, unverified local presets. Never matches by name. */
export function removeUnverifiedPresetMembers(service){
 const auth=service.authService;if(auth?.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.NODE_ENV==='production')return {removed:[],blocked:[]};
 service.shared.reload();const removed=[],blocked=[],rows=[];
 for(const spec of presets){
  const account=auth.accounts.find(a=>a.id===spec.id),person=service.state.people.find(p=>p.id===spec.id);if(!account&&!person)continue;
  if([account,person].filter(Boolean).some(row=>row.source!==spec.source)){blocked.push(spec.id);continue}
  const shared=service.shared.state,admin=service.state,directory=service.institutions.state;
  const business=[shared.orders,shared.tasks,shared.projects,shared.artifacts,shared.doctorBindings,shared.files,admin.orders,admin.tasks,admin.assets,admin.approvals,admin.shares,directory.doctors,directory.hospitals];
  if(business.some(value=>references(value,spec.id))){blocked.push(spec.id);continue}
  rows.push({id:spec.id,source:spec.source,account,person});
 }
 if(!rows.length)return {removed,blocked};
 const before=structuredClone(service.state),accounts=structuredClone(auth.accounts),devices=structuredClone(auth.devices),at=new Date(service.now()).toISOString();
 const maintenance=service.directory&&join(service.directory,'../maintenance'),backup=maintenance&&join(maintenance,'removed-unverified-members-20261207.json');
 if(maintenance){mkdirSync(maintenance,{recursive:true,mode:0o700});if(!existsSync(backup))writeFileSync(backup,JSON.stringify({at,reason:'user-requested-removal-of-unverified-presets',rows},null,2),{mode:0o600,flag:'wx'})}
 const credentialsPath=auth.directory&&join(auth.directory,'reviewer-credentials.json');let credentials;
 if(credentialsPath&&existsSync(credentialsPath)){const bytes=readFileSync(credentialsPath);try{if(JSON.parse(bytes).phone===rows.find(row=>row.id==='WORKFLOW-REVIEWER-01')?.account?.phone)credentials=bytes}catch{}}
 try{
  for(const row of rows){
   auth.accounts=auth.accounts.filter(a=>a.id!==row.id);service.state.people=service.state.people.filter(p=>p.id!==row.id);
   for(const device of auth.devices.values()){delete device.sessions?.[row.id];delete device.locked?.[row.id];delete device.sessionSources?.[row.id];if(device.activeId===row.id)device.activeId=null;if(device.candidateId===row.id)device.candidateId=null}
   (service.state.removedPreconfiguredMembers||=[]).push({id:row.id,name:row.person?.name||row.account?.name,source:row.source,removedAt:at,reason:'用户要求移除未关联有效医院身份的预置成员'});
   service.event({id:'system',name:'系统',role:'system'},'未核验预置成员已移除','机构与成员',row.id,{id:row.id,name:row.person?.name||row.account?.name,source:row.source},null,'根据用户要求移除未关联有效医院身份的预置成员。',{type:'unverified-preset-removed'});removed.push(row.id);
  }
  auth.persist();service.persist();
  if(credentials&&maintenance){const archived=join(maintenance,'removed-reviewer-credentials-20261207.json');if(!existsSync(archived))writeFileSync(archived,credentials,{mode:0o600,flag:'wx'});unlinkSync(credentialsPath)}
  return {removed,blocked};
 }catch(error){service.state=before;auth.accounts=accounts;auth.devices=devices;auth.persist();service.persist();if(credentials&&credentialsPath&&!existsSync(credentialsPath))writeFileSync(credentialsPath,credentials,{mode:0o600});throw error}
}
