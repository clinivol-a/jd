import test from 'node:test';
import assert from 'node:assert/strict';
import {AuthService} from '../server/auth/service.mjs';
import {createAuthServer} from '../server/auth/http.mjs';

test('only the explicitly flagged local doctor can be selected; existing verified accounts and session expiry remain intact',async t=>{
 const origin='http://127.0.0.1:5260',key='isolated-test-console-key',auth=new AuthService({mode:'local',demoMode:true,testConsole:true});auth.seedLocal();
 const doctor={id:'DOCTOR-DEMO-05',name:'林知远',phone:'13800000005',role:'doctor',requestedRole:'doctor',status:'approved',source:'isolated-doctor-v38-20261202',permissions:['professional:review']};auth.setPassword(doctor,'DoctorDemoTestOnly8');auth.accounts.push(doctor);
 const original=auth.accounts.find(a=>a.id==='chen-yu');auth.setPassword(original,'OriginalTestOnly8');
 const server=createAuthServer(auth,{origin,devConsoleKey:key,devConsoleOrigins:[origin]});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;let cookie='';
 const call=async(action,body={},extra={})=>{const r=await fetch(base+'/api/auth/'+action,{method:'POST',headers:{Origin:origin,'X-CliniVol-Request':'1',cookie,'Content-Type':'application/json',...extra},body:JSON.stringify(body)});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,body:await r.json()};};
 assert.equal((await call('login/password',{phone:original.phone,password:'OriginalTestOnly8',accepted:true})).status,200);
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
