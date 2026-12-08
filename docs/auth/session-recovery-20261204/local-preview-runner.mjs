import {spawn} from 'node:child_process';
import {join,resolve} from 'node:path';
const root=process.cwd(),directory=resolve('.local/review-r3/runtime');
const api=spawn(process.execPath,['--watch','--watch-preserve-output',join(root,'.local/review-r3/backend.mjs')],{cwd:root,env:{...process.env,CV_PREVIEW_DATA_DIRECTORY:directory,CV_PREVIEW_API_PORT:'5279',CV_PREVIEW_ORIGIN:'http://127.0.0.1:5278'},stdio:'inherit'});
const vite=spawn(process.execPath,[join(root,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1'],{cwd:root,env:{...process.env,CV_DEV_PORT:'5278',CV_AUTH_ORIGIN:'http://127.0.0.1:5279',CV_ADMIN_LOCAL:'1',CV_ADMIN_DATA_DIRECTORY:directory},stdio:'inherit'});
let closing=false;const close=signal=>{if(closing)return;closing=true;api.kill(signal);vite.kill(signal);Promise.all([api,vite].map(child=>child.exitCode===null?new Promise(resolve=>child.once('exit',resolve)):Promise.resolve())).then(()=>process.exit(0))};
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>close(signal));
for(const child of [api,vite])child.once('error',()=>close('SIGTERM'));
