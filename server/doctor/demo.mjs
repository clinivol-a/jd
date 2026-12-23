import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {uploadBusinessFile} from '../unified/files.mjs';
import {assignReviewer,reviewResult} from '../unified/professionalReview.mjs';
import {configureDoctorAccess,configureCaseGrant} from './service.mjs';
import {leaderActor,leaderCommand} from '../leader/service.mjs';
import {fixtureBytes} from '../../src/sales/orderFixtures.mjs';

export const doctorDemoSource='isolated-doctor-v38-20261202';
export const doctorDemoId='DOCTOR-DEMO-05';
/** Explicitly invoked local synthetic preparation; never runs on ordinary startup. */
export async function prepareDoctorDemo(admin,{identityOnly=false,fixtureDirectory,modelPath=resolve('public/assets/cad/HumanSkull_Jaw.stl')}={}){
 const auth=admin.authService,shared=admin.shared;
 if(auth?.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.NODE_ENV==='production'||process.env.VERCEL)throw Error('Doctor examples require an isolated local demo environment.');
 shared.reload();if(shared.state.doctorDemoPreparation?.revision===doctorDemoSource)return {alreadyPrepared:true,accountId:doctorDemoId};
 const operator=auth.accounts.find(a=>a.id==='super-admin'&&a.status==='approved'),sales=auth.accounts.find(a=>a.phone==='13800000002'&&a.role==='sales'&&a.status==='approved')||auth.accounts.find(a=>a.id==='DEMO-R3-sales-east'&&a.status==='approved');
 if(!operator||!sales)throw Error('Use a prepared local four-role directory.');
 const directory=admin.institutions.salesSnapshot(sales),hospital=directory.hospitals.find(h=>h.status==='已启用'&&h.departments.length&&auth.accounts.some(a=>a.id===h.leaderId))||directory.hospitals[0];
 if(!hospital)throw Error('No authorized hospital for local doctor examples.');
 let account=auth.accounts.find(a=>a.id===doctorDemoId);
 if(auth.accounts.some(a=>a.phone==='13800000005'&&a.id!==doctorDemoId)||account&&account.source!==doctorDemoSource)throw Error('Doctor demo identity conflicts with an existing account.');
 if(!account){account={id:doctorDemoId,name:'林知远',phone:'13800000005',role:'doctor',requestedRole:'doctor',positionId:'doctor',accessRoles:[],permissions:['professional:review'],positionPermissions:['professional:review'],reviewStages:[0,1,2,3],status:'approved',hospitalId:hospital.id,department:hospital.name,organizationNameSnapshot:hospital.name,avatar:'/account-auth/avatars/portrait-03.jpg',email:'',employeeId:'',source:doctorDemoSource};const password=randomBytes(18).toString('base64url')+'8a';auth.setPassword(account,password);auth.accounts.push(account);auth.persist();if(auth.directory)writeFileSync(join(auth.directory,'doctor-demo-credentials.json'),JSON.stringify({accountId:account.id,phone:account.phone,password,source:doctorDemoSource}),{mode:0o600});}
 if(!admin.state.people.some(p=>p.id===account.id)){admin.state.people.push({id:account.id,name:account.name,role:'医生',positionId:'doctor',accessRoles:[],permissions:[...account.permissions],reviewStages:[0,1,2,3],scope:[],stages:[],status:'已启用',version:1,source:doctorDemoSource});admin.persist();}
 const doctorId='DOCTOR-DEMO-RECORD-05';
 if(!admin.institutions.snapshot().doctors.some(d=>d.id===doctorId)){
  const materials=['identity','practice'].map(category=>admin.institutions.upload(sales,{file:{name:'合成演示-'+category+'.txt',type:'text/plain',category,content:Buffer.from('本地合成医生身份资料，仅验证平台交互，不含真实证件。').toString('base64')}}));
  const d=admin.institutions.saveDoctor(sales,{doctor:{id:doctorId,name:account.name,phone:account.phone,hospitalId:hospital.id,department:hospital.departments[0],title:'主任医师',certificate:'SYNTHETIC-DOCTOR-05',materials},submit:true});
  admin.institutions.command(operator,{action:'doctor-review',id:d.id,version:d.version,result:'approved',basis:'明确隔离的合成演示档案，仅供交互验收。',reason:'核对合成示例材料，不代表真实资质核验。'});
 }
 const binding=shared.state.doctorBindings?.find(b=>b.accountId===account.id&&b.doctorId===doctorId);
 if(!binding)configureDoctorAccess(admin,operator,{accountId:account.id,doctorId,reason:'用户指定的 13800000005 本机合成医生演示身份，按稳定ID关联。'});
 if(identityOnly)return {accountId:account.id,doctorId};
 const device=auth.device('doctor-demo-preparation-'+randomBytes(12).toString('hex'));auth.login(device,account,'controlled-local-synthetic-preparation');
 const authentication={authenticationEventId:auth.audit.at(-1).id,sessionReference:'synthetic-preparation:'+device.id};
 const sourceDir=fixtureDirectory||join(shared.directory,'doctor-demo-source');mkdirSync(sourceDir,{recursive:true,mode:0o700});
 if(!existsSync(join(sourceDir,'complete-series.zip'))){const made=spawnSync(process.env.CV_IMAGING_PYTHON||resolve('.local/imaging-python/bin/python3'),['server/doctor/demo-imaging.py',sourceDir],{encoding:'utf8'});if(made.status!==0)throw Error(made.stderr||'Synthetic imaging preparation failed.');}
 const imaging=readFileSync(join(sourceDir,'complete-series.zip')),model=readFileSync(modelPath);
 const base=new Date(shared.now()),date=days=>new Date(base.getTime()+days*86400000).toISOString().slice(0,10),created=[];
 const specs=[{name:'颌面骨性结构评估',patient:'陈思远',kind:'pending-reconstruction',stages:['三维重建','CAD设计']},{name:'下颌骨修复设计',patient:'许嘉宁',kind:'pending-cad',stages:['三维重建','CAD设计','有限元分析','3D打印']},{name:'颅骨缺损修复规划',patient:'周承安',kind:'approved',stages:['三维重建','CAD设计']},{name:'颌面联合修复设计',patient:'陈思远',kind:'returned-resubmitted',stages:['三维重建','CAD设计']},{name:'术前模型查看',patient:'沈嘉宁',kind:'no-result',stages:['三维重建','CAD设计']},{name:'颌面结构随访资料',patient:'林予安',kind:'completed',stages:['三维重建','CAD设计']}];
 for(const [index,spec] of specs.entries()){
  const id='DOCTOR-DEMO-ORDER-'+String(index+1).padStart(2,'0');shared.reload();
  const existing=shared.state.orders.find(o=>o.id===id);
  if(existing){if(existing.demoScenario!==doctorDemoSource||!existing.doctorDemoCaseComplete)throw Error('合成病例初始化曾中断，已保留原记录，请先核对 '+id);created.push(id);continue;}
  const all=admin.institutions.snapshot(),consult=index===2?all.doctors.find(d=>d.hospitalId!==hospital.id&&d.status==='审核通过'&&all.hospitals.some(h=>h.id===d.hospitalId&&h.status==='已启用'&&auth.accounts.some(a=>a.id===h.leaderId))&&auth.accounts.some(a=>a.id===d.salesId&&a.role==='sales'&&a.status==='approved'&&all.salesScopes[a.id]?.includes(d.hospitalId))):null;
  const h=consult?all.hospitals.find(h=>h.id===consult.hospitalId):hospital,d=consult||all.doctors.find(d=>d.id===doctorId),caseSales=consult?auth.accounts.find(a=>a.id===consult.salesId):sales;
  const materials=[uploadBusinessFile(shared,caseSales,{orderId:id,file:{name:'合成CT序列.zip',content:imaging.toString('base64')}})];
  if(index!==4)materials.push(uploadBusinessFile(shared,caseSales,{orderId:id,file:{name:'合成病例资料.pdf',content:Buffer.from(fixtureBytes(1)).toString('base64')}}));
  shared.save(caseSales,{order:{id,name:spec.name,doctorId:d.id,hospitalId:h.id,department:d.department,quantity:1,patientName:spec.patient,patientSex:index%2?'女':'男',patientIdentityRef:'synthetic-doctor-patient-'+(index===3?'0':index),requirements:'核对颌面结构与缺损区域，按当前成果版本审核设计边界。合成病例仅用于本地交互演示。',requestedDueDate:date(24),plannedStages:spec.stages,materials}},{submit:true,legacyProjectName:true});
  shared.transaction(()=>{shared.state.orders.find(o=>o.id===id).demoScenario=doctorDemoSource;});
  if(h.id!==hospital.id)configureCaseGrant(admin,operator,{accountId:account.id,doctorId,orderId:id,reason:'合成跨医院会诊病例的单笔明确授权，不扩大至整院患者。'});
  const until=Date.now()+30000;while(shared.imaging.view(id).status!=='completed'&&Date.now()<until)await new Promise(r=>setTimeout(r,50));
  if(shared.imaging.view(id).status!=='completed')throw Error('Synthetic case indexing did not finish.');
  const leadAccount=auth.accounts.find(a=>a.id===h.leaderId),lead=leaderActor(admin,leadAccount),order=()=>shared.state.orders.find(o=>o.id===id),tasks=()=>shared.state.tasks.filter(t=>t.orderId===id).sort((a,b)=>a.stage-b.stage);
  leaderCommand(admin,leadAccount,{action:'review-order',id,version:order().version,result:'approved',confirmedDeliveryDate:date(22)});
  const engineers=shared.directoryProvider().engineers;
  shared.manage(lead,{action:'assign-order',id,version:order().version,assignments:tasks().map(t=>({id:t.id,version:t.version,assignee:engineers.find(e=>e.stages.includes(t.stage)&&e.status==='已启用'&&auth.accounts.some(a=>a.id===e.id&&a.role==='designer'&&a.status==='approved'))?.id||'',plannedDate:date(5+t.stage*4)}))});
  const submit=(stage)=>{const task=tasks().find(t=>t.stage===stage),engineer=auth.accounts.find(a=>a.id===task.assignee);shared.taskCommand(engineer,{id:task.id,action:'start',version:task.version});const file=uploadBusinessFile(shared,engineer,{taskId:task.id,file:{name:'合成-'+['三维重建','CAD','有限元','打印'][stage]+'成果.stl',content:revisionModel(model,shared.state.artifacts.filter(a=>a.taskId===task.id).length).toString('base64')}});shared.taskCommand(engineer,{id:task.id,action:'submit',version:tasks().find(t=>t.id===task.id).version,artifact:{id:'DOCTOR-DEMO-ARTIFACT-'+randomBytes(8).toString('hex'),version:'server',fileId:file.id}},{requireFile:true});let a=shared.state.artifacts.filter(a=>a.taskId===task.id).at(-1);if(a.reviewerId!==account.id){assignReviewer(shared,operator,{id:a.id,resultVersion:a.version,version:a.revision||1,reviewerId:account.id,reason:'指定合成示例医生审核当前成果版本。'});a=shared.state.artifacts.find(row=>row.id===a.id&&row.version===a.version);}return a;};
  const decide=(a,result,reason)=>reviewResult(shared,account,{id:a.id,resultVersion:a.version,version:a.revision,result,reason},authentication);
  if(spec.kind==='pending-reconstruction')submit(0);
  if(spec.kind==='pending-cad'){decide(submit(0),'approved','已核对合成上游成果版本。');submit(1);}
  if(spec.kind==='approved')decide(submit(0),'approved','合成示例：当前版本边界已核对。');
  if(spec.kind==='returned-resubmitted'){decide(submit(0),'returned','请复核左侧缺损边界连续性，并补充定位区域说明。');submit(0);}
  if(spec.kind==='completed')for(const stage of [0,1])decide(submit(stage),'approved','合成示例：本次提交版本已核对。');
  shared.transaction(()=>{shared.state.orders.find(o=>o.id===id).doctorDemoCaseComplete=true;});created.push(id);
 }
 shared.transaction(()=>{shared.state.doctorDemoPreparation={revision:doctorDemoSource,accountId:account.id,doctorId,orderIds:created,at:new Date(shared.now()).toISOString(),synthetic:true};});
 // The preparation login is not a user session and must not be offered in account switching.
 delete device.sessions[account.id];device.activeId=null;auth.persistSessions();
 return {accountId:account.id,phone:account.phone,doctorId,orders:created,synthetic:true};
}

// A synthetic revision has different archived geometry and hash; the earlier version stays immutable.
function revisionModel(model,revision){
 if(!revision)return model;
 if(model.length>=84&&84+model.readUInt32LE(80)*50===model.length){const changed=Buffer.from(model),count=model.readUInt32LE(80);for(let i=0;i<count;i++)for(let v=0;v<3;v++){const at=84+i*50+12+v*12;changed.writeFloatLE(model.readFloatLE(at)*(1+revision*.005),at);}return changed;}
 return Buffer.from(model.toString('utf8').replace(/(\bvertex\s+)([-+\deE.]+)/g,(_,prefix,x)=>prefix+String(Number(x)*(1+revision*.005))));
}
