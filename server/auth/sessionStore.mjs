import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {join} from 'node:path';

const lifetime=8*3600000;
const credentialStamp=account=>createHash('sha256').update(JSON.stringify([account.id,account.passwordHash||'',account.salt||''])).digest('hex');
const enabled=service=>service.mode==='local'&&service.directory&&!service.publicOrigin&&process.env.NODE_ENV!=='production'&&!process.env.VERCEL;

// Only verified sessions are retained. Cookie secrets, OTPs, proofs, registration
// tickets and scan confirmations remain ephemeral and are never serialized here.
export function sessionSnapshot(service){
 const now=service.now(),devices=[];
 for(const device of service.devices.values()){
  if(!/^[a-f0-9]{64}$/.test(device.id))continue;
  const sessions={},locked={},sessionSources={},credentials={};
  for(const [id,expires] of Object.entries(device.sessions||{})){
   const account=service.accounts.find(a=>a.id===id);
   if(!account||account.status!=='approved'||!account.role||typeof expires!=='number'||!Number.isFinite(expires)||expires<=now||expires>now+lifetime)continue;
   sessions[id]=expires;locked[id]=device.locked?.[id]===true;
   sessionSources[id]=device.sessionSources?.[id]==='scan'?'scan':'credentials';
   credentials[id]=credentialStamp(account);
  }
  if(Object.keys(sessions).length)devices.push({id:device.id,activeId:Object.hasOwn(sessions,device.activeId)?device.activeId:null,sessions,locked,sessionSources,credentials});
 }
 return {schema:1,devices};
}

export function createLocalSessionStore(service){
 if(!enabled(service))return null;
 const file=join(service.directory,'device-sessions.json');let lastWritten;
 return {
  restore(){
   if(!existsSync(file))return;
   let data;try{data=JSON.parse(readFileSync(file,'utf8'))}catch{return}
   if(data?.schema!==1||!Array.isArray(data.devices))return;
   lastWritten=JSON.stringify(data);
   const now=service.now();
   for(const saved of data.devices){
    if(!saved||!/^[a-f0-9]{64}$/.test(saved.id)||!saved.sessions||typeof saved.sessions!=='object')continue;
    const device={id:saved.id,activeId:null,candidateId:null,sessions:{},locked:{},sessionSources:{}};
    for(const [id,expires] of Object.entries(saved.sessions)){
     const account=service.accounts.find(a=>a.id===id);
     if(!account||account.status!=='approved'||!account.role||typeof expires!=='number'||!Number.isFinite(expires)||expires<=now||expires>now+lifetime||saved.credentials?.[id]!==credentialStamp(account)||typeof saved.locked?.[id]!=='boolean')continue;
     device.sessions[id]=expires;device.locked[id]=saved.locked[id];device.sessionSources[id]=saved.sessionSources?.[id]==='scan'?'scan':'credentials';
    }
    if(!Object.keys(device.sessions).length)continue;
    if(Object.hasOwn(device.sessions,saved.activeId))device.activeId=saved.activeId;
    service.devices.set(device.id,device);
   }
  },
  save(){
   if(!enabled(service))return;
   const data=JSON.stringify(sessionSnapshot(service));if(data===lastWritten)return;
   const temp=file+'.'+randomUUID()+'.tmp';
   writeFileSync(temp,data,{mode:0o600,flag:'wx'});renameSync(temp,file);lastWritten=data;
  },
 };
}
