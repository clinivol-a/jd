import test from 'node:test';
import assert from 'node:assert/strict';
import {AuthService} from '../server/auth/service.mjs';
import {createAuthServer} from '../server/auth/http.mjs';

test('only the explicitly flagged local doctor can be selected; existing verified accounts and session expiry remain intact',async t=>{
 const origin='http://127.0.0.1:5260',key='isolated-test-console-key',auth=new AuthService({mode:'local',demoMode:true,testConsole:true});auth.seedLocal();
 const doctor={id:'DOCTOR-DEMO-05',name:'林知远',avatar:'/test-physician-photo.png',phone:'13800000005',role:'doctor',requestedRole:'doctor',status:'approved',source:'isolated-doctor-v38-20261202',permissions:['professional:review']};auth.setPassword(doctor,'DoctorDemoTestOnly8');auth.accounts.push(doctor);
 const original=auth.accounts.find(a=>a.id==='chen-yu');auth.setPassword(original,'OriginalTestOnly8');
 const server=createAuthServer(auth,{origin,devConsoleKey:key,devConsoleOrigins:[origin]});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;let cookie='';
 const call=async(action,body={},extra={})=>{const r=await fetch(base+'/api/auth/'+action,{method:'POST',headers:{Origin:origin,'X-CliniVol-Request':'1',cookie,'Content-Type':'application/json',...extra},body:JSON.stringify(body)});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,body:await r.json()};};
 const signedIn=await call('login/password',{phone:original.phone,password:'OriginalTestOnly8',accepted:true});assert.equal(signedIn.status,200);
 assert.deepEqual(signedIn.body.capabilities.doctorDemoProfile,{id:doctor.id,name:doctor.name,avatar:doctor.avatar});
 assert.equal(signedIn.body.accounts.some(a=>a.id===doctor.id),false);
 const before=[...auth.devices.values()].find(d=>d.activeId===original.id),expiry=before.sessions[original.id],credential=before.credentials?.[original.id];
 assert.equal((await call('dev/select-doctor')).status,404);
 assert.equal((await call('dev/select-doctor',{}, {'X-CliniVol-Dev-Console':'wrong'})).status,404);
 const selected=await call('dev/select-doctor',{accountId:'super-admin',role:'super_admin'},{'X-CliniVol-Dev-Console':key});assert.equal(selected.status,200);assert.equal(selected.body.user.id,doctor.id);assert.equal(selected.body.user.role,'doctor');assert(selected.body.accounts.some(a=>a.id===original.id));
 assert.equal(before.sessions[original.id],expiry);assert.equal(before.credentials?.[original.id],credential);
 assert.equal((await call('switch',{accountId:original.id})).body.user.id,original.id);
 doctor.status='disabled';assert.equal((await call('dev/select-doctor',{}, {'X-CliniVol-Dev-Console':key})).status,404);doctor.status='approved';
 doctor.source='untrusted';assert.equal((await call('dev/select-doctor',{}, {'X-CliniVol-Dev-Console':key})).status,404);doctor.source='isolated-doctor-v38-20261202';
 auth.demoMode=false;assert.equal((await call('dev/select-doctor',{}, {'X-CliniVol-Dev-Console':key})).status,404);
});

test('doctor shortcut display metadata follows the saved profile without granting a session or disclosing credentials',()=>{
 const auth=new AuthService({mode:'local',demoMode:true,testConsole:true});auth.seedLocal();
 const doctor={id:'DOCTOR-DEMO-05',name:'林知远',avatar:'/original-photo.png',phone:'13800000005',role:'doctor',status:'approved',source:'isolated-doctor-v38-20261202',permissions:['professional:review']};auth.setPassword(doctor,'DoctorDemoTestOnly8');auth.accounts.push(doctor);
 const device=auth.device('signed-in-designer');auth.login(device,auth.accounts.find(a=>a.id==='chen-yu'));
 const sessions={...device.sessions},auditLength=auth.audit.length;
 assert.deepEqual(auth.session(device).capabilities.doctorDemoProfile,{id:doctor.id,name:'林知远',avatar:'/original-photo.png'});
 doctor.avatar='data:image/png;base64,dXBsb2FkZWQ=';doctor.name='更新的医生姓名';
 assert.deepEqual(auth.session(device).capabilities.doctorDemoProfile,{id:doctor.id,name:doctor.name,avatar:doctor.avatar});
 delete doctor.avatar;
 assert.equal(auth.session(device).capabilities.doctorDemoProfile.avatar,'');
 assert.deepEqual(device.sessions,sessions);assert.equal(auth.audit.length,auditLength);
 assert.equal(auth.session(device).accounts.some(a=>a.id===doctor.id),false);
 assert.equal(auth.session(auth.device('anonymous')).capabilities.doctorDemoProfile,undefined);
 for(const status of ['disabled','pending','rejected']){doctor.status=status;assert.equal(auth.session(device).capabilities.doctorDemoProfile,undefined)}doctor.status='approved';
 doctor.source='untrusted';assert.equal(auth.session(device).capabilities.doctorDemoProfile,undefined);doctor.source='isolated-doctor-v38-20261202';
 for(const field of ['demoMode','testConsole']){auth[field]=false;assert.equal(auth.session(device).capabilities.doctorDemoProfile,undefined);auth[field]=true}
 for(const options of [{mode:'disabled'},{publicOrigin:'https://public.invalid'}]){
  const closed=new AuthService({mode:'local',demoMode:true,testConsole:true,...options});closed.accounts=auth.accounts;
  const d=closed.device('closed-adapter');d.activeId='chen-yu';d.sessions['chen-yu']=Date.now()+60000;
  assert.equal(closed.session(d).capabilities.doctorDemoProfile,undefined);
 }
});
