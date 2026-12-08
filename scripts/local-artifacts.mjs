import {existsSync,lstatSync,realpathSync,readdirSync,readFileSync,writeFileSync,mkdirSync,mkdtempSync,copyFileSync,rmSync,unlinkSync} from 'node:fs';
import {resolve,join,dirname,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';

export const DEFAULT_RUN_BYTES=200*1024**2;
const EVIDENCE_BYTES=20*1024**2,DAY=86400000;
const project=resolve(fileURLToPath(new URL('..',import.meta.url)));
const within=(p,base)=>p===base||(!relative(base,p).startsWith('..')&&!isAbsolute(relative(base,p)));
const alive=pid=>{try{process.kill(pid,0);return true}catch(e){return e.code==='EPERM'}};
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const writeJson=(p,value)=>{mkdirSync(dirname(p),{recursive:true,mode:0o700});writeFileSync(p,JSON.stringify(value,null,2),{mode:0o600})};

export function createArtifactManager({projectRoot=project}={}){
 const root=realpathSync(projectRoot),local=join(root,'.local'),runs=join(local,'qa-runs'),evidence=join(local,'qa-evidence'),leases=join(local,'qa-leases');
 const main=join(local,'review-r3/runtime'),pointer=join(local,'media-review-20261207/current-clone.json');
 const protectedData=[main,...['auth','admin','business-v31','unified-business','imaging-python','maintenance','backups'].map(p=>join(local,p))];
 const protectedRuntime=p=>protectedData.some(base=>within(p,base)||within(base,p))||relative(local,p).split('/').some(n=>['before','baseline','patch-work','backups'].includes(n));
 const marker='.cv-artifacts.json';
 function checked(path,base,allowBase=false){
  const p=resolve(path);
  if(!within(p,base)||(!allowBase&&p===base))throw Error('Path is outside the owned artifact directory');
  for(let v=p;within(v,root)&&v!==root;v=dirname(v))if(existsSync(v)&&lstatSync(v).isSymbolicLink())throw Error('Symlink paths are not allowed');
  return p;
 }
 function entries(path){
  if(lstatSync(path).isSymbolicLink())throw Error('Symlink artifacts are not allowed');
  if(!lstatSync(path).isDirectory())return [path];
  return readdirSync(path).flatMap(n=>entries(join(path,n)));
 }
 const bytes=path=>entries(path).reduce((n,p)=>n+lstatSync(p).size,0);
 function owned(path,base=runs){
  const p=checked(path,base),m=json(join(p,marker));
  if(m.schema!==1||m.projectRoot!==root||m.directory!==p||!m.id||!['run','evidence'].includes(m.kind))throw Error('Missing or foreign ownership marker');
  return m;
 }
 function sharedRuntime(){
  if(!existsSync(pointer))throw Error('Shared QA runtime is not configured; create minimal fixtures in a managed run');
  const p=checked(json(pointer).directory,local);
  if(protectedRuntime(p)||!existsSync(p)||!lstatSync(p).isDirectory())throw Error('Shared QA must exist and be separate from protected data');
  return p;
 }
 function acquireRuntimeLease(path=sharedRuntime()){
  const p=checked(path,local);
  if(protectedRuntime(p))throw Error('The requested runtime is protected');
  let managed=false;
  if(within(p,runs))for(let v=p;v!==runs;v=dirname(v))if(existsSync(join(v,marker))){const m=owned(v);managed=m.kind==='run'&&m.pid===process.pid&&m.status==='running';break}
  if(!managed&&p!==sharedRuntime())throw Error('Use the shared QA runtime or an owned managed run');
  checked(leases,local);mkdirSync(leases,{recursive:true,mode:0o700});
  const file=join(leases,createHash('sha256').update(p).digest('hex')+'.json'),token=randomUUID();
  if(existsSync(file)){const prior=json(file);if(alive(prior.pid))throw Error('QA runtime is already in use; run tests serially');unlinkSync(file)}
  writeFileSync(file,JSON.stringify({schema:1,directory:p,pid:process.pid,token,createdAt:new Date().toISOString()}),{flag:'wx',mode:0o600});
  const release=()=>{if(existsSync(file)&&json(file).token===token)unlinkSync(file);process.removeListener('exit',release)};
  process.once('exit',release);
  return {directory:p,release};
 }
 function createRun(task,{maxBytes=DEFAULT_RUN_BYTES,allowLargeFixture=false}={}){
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(task))throw Error('Use a short task slug');
  if(!Number.isSafeInteger(maxBytes)||maxBytes<=0||maxBytes>DEFAULT_RUN_BYTES&&!allowLargeFixture)throw Error('A larger fixture requires an explicit size budget');
  checked(runs,local);mkdirSync(runs,{recursive:true,mode:0o700});
  const directory=mkdtempSync(join(runs,task+'-')),id=randomUUID(),keep=new Set();
  const initial={schema:1,kind:'run',projectRoot:root,directory,id,task,pid:process.pid,status:'running',createdAt:new Date().toISOString(),maxBytes,allowLargeFixture};
  writeJson(join(directory,marker),initial);
  let finished=false;
  function assertCurrent(){if(finished||owned(directory).id!==id)throw Error('Artifact run is no longer owned by this operation')}
  const run={directory,
   keep(name){assertCurrent();checked(join(directory,name),directory);keep.add(name)},
   copyFrom(source,name){
    assertCurrent();const src=realpathSync(source),dest=checked(join(directory,name),directory);
    if(lstatSync(src).isDirectory()&&(within(src,main)||within(main,src)))throw Error('Recursive copying of the live runtime is forbidden');
    const files=entries(src),size=files.reduce((n,p)=>n+lstatSync(p).size,0);
    if(size+bytes(directory)>maxBytes)throw Error('Artifact copy exceeds the declared byte budget');
    if(existsSync(dest))throw Error('Artifact destination already exists');
    if(lstatSync(src).isDirectory())mkdirSync(dest,{recursive:true,mode:0o700});
    for(const file of files){const target=lstatSync(src).isDirectory()?join(dest,relative(src,file)):dest;mkdirSync(dirname(target),{recursive:true,mode:0o700});copyFileSync(file,target)}
    return dest;
   },
   finish({success=true}={}){
    assertCurrent();const selected=[...keep].map(n=>checked(join(directory,n),directory)).filter(existsSync);
    if(selected.some(p=>lstatSync(p).isDirectory()))throw Error('Keep individual evidence files, not whole runtime directories');
    const keptBytes=selected.reduce((n,p)=>n+bytes(p),0);
    if(keptBytes>EVIDENCE_BYTES)throw Error('Evidence exceeds 20 MiB; select a smaller set before cleanup');
    const total=bytes(directory),saved=selected.length?join(evidence,task,id):null;
    if(saved){checked(saved,evidence);for(const file of selected){const target=join(saved,relative(directory,file));mkdirSync(dirname(target),{recursive:true,mode:0o700});copyFileSync(file,target)}writeJson(join(saved,marker),{...initial,kind:'evidence',directory:saved,status:success?'completed':'failed',finishedAt:new Date().toISOString(),keptBytes})}
    writeJson(join(directory,marker),{...initial,status:success?'completed':'failed',finishedAt:new Date().toISOString()});
    owned(directory);rmSync(directory,{recursive:true});finished=true;
    return {removedBytes:total,evidenceDirectory:saved,budgetExceeded:total>maxBytes};
   }
  };
  return run;
 }
 async function withRun(task,fn,options){const run=createRun(task,options);let success=false;try{const result=await fn(run);success=true;return result}finally{run.finish({success})}}
 function listOwned(){
  const result=[];
  function collect(base,kind){
   if(!existsSync(base))return;
   for(const entry of readdirSync(base,{withFileTypes:true})){
    const p=join(base,entry.name);
    if(entry.isSymbolicLink()){result.push({directory:p,blocked:'symlink'});continue}
    if(!entry.isDirectory())continue;
    if(kind==='task'){collect(p,'evidence');continue}
    try{const m=owned(p,kind==='evidence'?evidence:runs);entries(p);result.push({...m,bytes:bytes(p),active:m.status==='running'&&alive(m.pid)})}catch(e){result.push({directory:p,blocked:e.message})}
   }
  }
  collect(runs,'run');collect(evidence,'task');return result;
 }
 function cleanup({apply=false,olderThanDays=7,now=Date.now()}={}){
  if(!Number.isFinite(olderThanDays)||olderThanDays<0)throw Error('Invalid retention period');
  const rows=listOwned().map(m=>({...m,eligible:!m.blocked&&!m.active&&now-Date.parse(m.finishedAt||m.createdAt)>=olderThanDays*DAY}));
  const deleted=[];
  if(apply)for(const m of rows.filter(r=>r.eligible)){const base=m.kind==='evidence'?evidence:runs;const current=owned(m.directory,base);if(current.id!==m.id||current.status==='running'&&alive(current.pid))throw Error('Artifact ownership changed during cleanup');entries(m.directory);rmSync(m.directory,{recursive:true});deleted.push(m.directory)}
  return {dryRun:!apply,retentionDays:olderThanDays,rows,deleted};
 }
 return {root,runs,evidence,main,sharedRuntime,acquireRuntimeLease,createRun,withRun,cleanup,estimateBytes:bytes,audit:()=>({root,protectedLiveRuntime:main,sharedRuntime:existsSync(pointer)?sharedRuntime():null,runs:listOwned()})};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [command='audit',...args]=process.argv.slice(2),manager=createArtifactManager();
 if(!['audit','cleanup'].includes(command))throw Error('Use audit or cleanup [--apply] [--older-than-days N]');
 const index=args.indexOf('--older-than-days'),days=index<0?7:Number(args[index+1]);
 console.log(JSON.stringify(command==='audit'?manager.audit():manager.cleanup({apply:args.includes('--apply'),olderThanDays:days}),null,2));
}
