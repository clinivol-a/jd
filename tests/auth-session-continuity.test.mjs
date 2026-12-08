import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,statSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AuthService} from '../server/auth/service.mjs';
import {createAuthServer} from '../server/auth/http.mjs';

function setup(t){
 const directory=mkdtempSync(join(tmpdir(),'cv-sessions-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 let now=Date.parse('2026-12-01T00:00:00Z');
 const options={directory,mode:'local',demoMode:true,testConsole:true,riskEnforced:false,now:()=>now,smsProvider:async()=>{}};
 const s=new AuthService(options);s.seedLocal();
 for(const [id,name,phone] of [['one','甲','13800000021'],['two','乙','13800000022']]){const a={id,name,phone,role:'sales',status:'approved',permissions:['sales:landing']};s.setPassword(a,'SessionPrivate2026');s.accounts.push(a)}
 s.persist();
 return {s,directory,options,advance:ms=>now+=ms,restart:()=>new AuthService(options),login:(service,device,id='one',source)=>service.login(device,service.accounts.find(a=>a.id===id),source)};
}

test('restart retains the exact verified accounts, active selection, lock and original expiry without persisting cookie secrets',t=>{
 const {s,directory,restart,login}=setup(t),token='private-browser-cookie',d=s.device(token);
 login(s,d,'one');login(s,d,'two','scan');s.switch(d,'one');s.lock(d);
 const expiry=d.sessions.one,stored=readFileSync(join(directory,'device-sessions.json'),'utf8');
 for(const secret of [token,'SessionPrivate2026',s.accounts.find(a=>a.id==='one').passwordHash])assert(!stored.includes(secret));
 assert.equal(statSync(join(directory,'device-sessions.json')).mode&0o777,0o600);
 const next=restart(),restored=next.device(token),session=next.session(restored);
 assert.equal(session.user.id,'one');assert.equal(session.locked,true);assert.deepEqual(session.accounts.map(a=>a.id).sort(),['one','two']);
 assert.equal(restored.sessions.one,expiry);assert.equal(restored.sessionSources.two,'scan');
 assert.throws(()=>next.require(restored),e=>e.status===423);
 assert.equal(next.session(next.device('another-browser')).user,null);
});

test('logout stays logged out after restart and leaves the other verified account intact',t=>{
 const {s,restart,login}=setup(t),d=s.device('browser');login(s,d,'two');login(s,d,'one');s.logout(d);
 const next=restart(),restored=next.device('browser');assert.equal(next.session(restored).user,null);assert(!restored.sessions.one);assert(restored.sessions.two);
});

test('polling and restart never extend the original eight-hour session deadline',t=>{
 const {s,restart,login,advance}=setup(t),d=s.device('browser');login(s,d);const expiry=d.sessions.one;
 advance(7*3600000);s.session(d);const next=restart(),nd=next.device('browser');assert.equal(next.session(nd).user.id,'one');assert.equal(nd.sessions.one,expiry);
 advance(3600000+1);assert.equal(restart().session(restart().device('browser')).user,null);
});

test('password change revokes sessions across restarts while current permission changes are read from the account',t=>{
 const {s,restart,login}=setup(t),d=s.device('browser');login(s,d);s.accounts.find(a=>a.id==='one').permissions=[];s.persist();
 const next=restart(),nd=next.device('browser');assert.deepEqual(next.session(nd).user.permissions,[]);
 next.setAccountPassword(nd,{current:'SessionPrivate2026',password:'ChangedPrivate2026'});
 assert.equal(restart().session(restart().device('browser')).user,null);
});

test('disabled accounts, revoked account roles and an offline credential change cannot restore access',t=>{
 for(const mutate of [a=>a.status='disabled',a=>a.role=null,a=>a.passwordHash='changed-offline']){
  const {s,directory,restart,login}=setup(t),d=s.device('browser');login(s,d);
  const accounts=JSON.parse(readFileSync(join(directory,'accounts.json'),'utf8'));mutate(accounts.find(a=>a.id==='one'));writeFileSync(join(directory,'accounts.json'),JSON.stringify(accounts));
  const next=restart();assert.equal(next.session(next.device('browser')).user,null);
 }
});

test('one-time verification state is not restored and malformed snapshots fail closed',t=>{
 const {s,directory,restart,login}=setup(t),d=s.device('browser');login(s,d);
 s.codes.set('code',{value:'654321'});s.proofs.set('proof',{token:'one-time-proof'});s.scans.set('scan',{token:'scan-token'});d.registrationContext={proof:'registration-ticket'};s.persistSessions();
 const raw=readFileSync(join(directory,'device-sessions.json'),'utf8');for(const secret of ['654321','one-time-proof','scan-token','registration-ticket'])assert(!raw.includes(secret));
 const next=restart();for(const key of ['codes','proofs','scans'])assert.equal(next[key].size,0);assert(!next.device('browser').registrationContext);
 writeFileSync(join(directory,'device-sessions.json'),'{broken');const broken=restart();assert.equal(broken.session(broken.device('browser')).user,null);
});

test('public or disabled adapters do not restore local private sessions',t=>{
 const {s,directory,options,login}=setup(t);login(s,s.device('browser'));assert(existsSync(join(directory,'device-sessions.json')));
 for(const extra of [{publicOrigin:'https://public.invalid'},{mode:'disabled'}]){const next=new AuthService({...options,...extra});assert.equal(next.session(next.device('browser')).user,null)}
});

test('the same HttpOnly cookie works after an actual HTTP service replacement; lock and logout still apply',async t=>{
 const {s,options,restart}=setup(t),origin='http://127.0.0.1:5278';let server,cookie='';
 async function start(service){server=createAuthServer(service,{origin});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return `http://127.0.0.1:${server.address().port}/api/auth/`}
 async function stop(){await new Promise(resolve=>server.close(resolve))}
 async function call(base,action,body){const r=await fetch(base+action,{method:body?'POST':'GET',headers:{cookie,...(body?{Origin:origin,'X-CliniVol-Request':'1','Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return r;}
 let base=await start(s);t.after(async()=>{if(server.listening)await stop()});
 const response=await call(base,'login/password',{phone:'13800000021',password:'SessionPrivate2026',accepted:true});assert.equal(response.status,200);assert.match(response.headers.get('set-cookie'),/HttpOnly/);
 await call(base,'lock',{});await stop();base=await start(restart());
 let session=await call(base,'session').then(r=>r.json());assert.equal(session.user.id,'one');assert.equal(session.locked,true);
 assert.equal((await call(base,'profile',{name:'改名'})).status,423);
 await call(base,'unlock',{password:'1'});await call(base,'logout',{});await stop();base=await start(new AuthService(options));
 session=await call(base,'session').then(r=>r.json());assert.equal(session.user,null);
});
