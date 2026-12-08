import {AuthService} from '../../server/auth/service.mjs';
import {createAuthServer} from '../../server/auth/http.mjs';
import {AdminService} from '../../server/admin/service.mjs';
import {adminHandler} from '../../server/admin/http.mjs';
import {resolve,join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
const root=process.cwd(),directory=resolve(process.env.CV_PREVIEW_DATA_DIRECTORY||'.local/review-r3/runtime'),port=Number(process.env.CV_PREVIEW_API_PORT||5279),origin=process.env.CV_PREVIEW_ORIGIN||'http://127.0.0.1:5278';
const key=readFileSync(join(root,'.local/auth/dev-console-key'),'utf8').trim();
const auth=new AuthService({directory:join(directory,'auth'),mode:'local',demoMode:true,testConsole:true,smsProvider:async(phone,code,purpose)=>writeFileSync(join(directory,'auth/sms-outbox.json'),JSON.stringify({phone,code,purpose,at:Date.now()}),{mode:0o600})});
const admin=new AdminService({directory:join(directory,'admin'),authService:auth,leaderExamples:true});
const server=createAuthServer(auth,{origin,devConsoleKey:key,devConsoleOrigins:[origin],adminHandler:adminHandler(auth,admin,{origin})});
server.listen(port,'127.0.0.1');
let closing=false;const close=()=>{if(closing)return;closing=true;auth.persistSessions();server.closeAllConnections();server.close(()=>{admin.shared.imaging?.close();process.exit(0)})};
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,close);

// Backend-only reload verified on 2026-12-04.

// Backend-only reload verified on 2026-12-04.

// Backend-only reload verified on 2026-12-04.
