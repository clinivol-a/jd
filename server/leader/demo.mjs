import {alignInitialAssignmentExamples} from './assignmentExamples.mjs';
import {prepareLeaderImagingExamples} from './imagingExamples.mjs';
import {completeLeaderOrderExamples} from './orderExamples.mjs';
import {correctLocalOrderResponsibility} from './responsibilityExamples.mjs';
import {randomBytes} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {coversRegion} from '../../src/admin/regions.mjs';
import {leaderActor} from './service.mjs';
import {fixtureAttachments} from '../../src/sales/orderFixtures.mjs';
const source='isolated-leader-v38';
const stages=['三维重建','CAD设计','有限元分析','3D打印'];
// Explicit local opt-in only. No resets, renumbering, account substitution or production clinical decisions.
export function supplementLeaderExamples(service){
 const auth=service.authService;
 if(auth?.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.NODE_ENV==='production'||process.env.VERCEL)return;
 const credentials={},existingCredentials=auth.directory&&join(auth.directory,'leader-credentials.json');
 const add=(id,name,phone,role,permissions,extra={})=>{
  if(auth.accounts.some(a=>a.id===id||a.phone===phone))return auth.accounts.find(a=>a.id===id);
  const person=service.state.people.find(p=>p.id===id),organizationId=person?.organizationId||'demo-clinivol',org=auth.organizationDirectory.find(organizationId);
  if(!org||org.status!=='已启用')return;
  const a={id,name,phone,role,requestedRole:role==='member'?'none':role,positionId:role==='member'?null:role,permissions:[...permissions],positionPermissions:role==='member'?[]:[...permissions],accessRoles:role==='member'?['leader']:[],status:'approved',organizationId,organizationNameSnapshot:org.name,department:org.name,authorizationVersion:1,source,...extra};
  const password=randomBytes(18).toString('base64url')+'8a';auth.setPassword(a,password);auth.accounts.push(a);credentials[id]={phone,password};
  if(!person)service.state.people.push({id,name,role,positionId:a.positionId,accessRoles:a.accessRoles,organizationId,status:'已启用',permissions:[...permissions],positionPermissions:a.positionPermissions,scope:[],regions:[],stages:extra.stages||[],version:1,source});
  return a;
 };
 for(const [id,name,phone] of [['ADM-L01','赵启明','13800000004'],['ADM-L02','许文清','19900008102']]){
  const p=service.state.people.find(p=>p.id===id);
  if(p?.status==='已启用'&&p.regions?.length){
   const profile=id==='ADM-L01'?{avatar:'/account-auth/avatars/portrait-07.jpg'}:{};
   const account=add(id,name,phone,'member',p.permissions,profile);
   // Fill the original empty fixture only; keep any avatar the user later chooses.
   if(account?.source===source&&!account.avatar&&profile.avatar)account.avatar=profile.avatar;
  }
 }
 for(const [suffix,name,phone,ability] of [['CAD','林墨舟','19900008103',[0,1]],['FEA','宋予珩','19900008104',[2]],['PRINT','顾砚之','19900008105',[3]]])add('LEADER-E-'+suffix,name,phone,'designer',['projects:own',...ability.map(i=>['reconstruction','cad','fea','print3d'][i])],{stages:ability});
 auth.persist();service.persist();
 if(existingCredentials&&Object.keys(credentials).length)writeFileSync(existingCredentials,JSON.stringify({...existsSync(existingCredentials)?JSON.parse(readFileSync(existingCredentials,'utf8')):{},...credentials},null,2),{mode:0o600});
 // Both regional leaders receive independent, actually owned orders.
 const xu=auth.accounts.find(a=>a.id==='ADM-L02'),xuPerson=service.state.people.find(p=>p.id===xu?.id);
 const xuHospital=service.institutions.snapshot().hospitals.find(h=>h.leaderId===xu?.id&&h.status==='已启用'&&h.departments.length&&coversRegion(xuPerson?.regions,h.regionCode||h.region));
 if(xuHospital){
  const xuSales=add('LEADER-SALES-NORTH','陆知远','19900008106','sales',['sales:landing']);
  if(xuSales)service.institutions.transaction(()=>{
   if(!Object.hasOwn(service.institutions.state.salesScopes,xuSales.id))service.institutions.state.salesScopes[xuSales.id]=[xuHospital.id];
   if(!service.institutions.state.doctors.some(d=>d.id==='LEADER-DOCTOR-NORTH'))service.institutions.state.doctors.push({id:'LEADER-DOCTOR-NORTH',name:'何景川',phone:'19900008107',hospitalId:xuHospital.id,department:xuHospital.departments[0],departmentId:xuHospital.departmentRecords.find(d=>d.name===xuHospital.departments[0])?.id,salesId:xuSales.id,status:'审核通过',version:1,materials:[],businessAccess:'hospital',source});
  });
 }
 auth.persist();service.persist();
 if(existingCredentials&&Object.keys(credentials).length)writeFileSync(existingCredentials,JSON.stringify({...existsSync(existingCredentials)?JSON.parse(readFileSync(existingCredentials,'utf8')):{},...credentials},null,2),{mode:0o600});
 for(const [sellerId,doctorId,prefix] of [['DEMO-R3-sales-east','DEMO-R3-DOCTOR-east',''],['LEADER-SALES-NORTH','LEADER-DOCTOR-NORTH','north-']]){
 const seller=auth.accounts.find(a=>a.id===sellerId&&a.status==='approved'),doctor=service.institutions.snapshot().doctors.find(d=>d.id===doctorId&&d.status==='审核通过');
 if(!seller||!doctor)continue;
 const hospital=service.institutions.snapshot().hospitals.find(h=>h.id===doctor.hospitalId),leader=auth.accounts.find(a=>a.id===hospital?.leaderId);
 if(!leader)continue;
 let actor;try{actor=leaderActor(service,leader)}catch{continue;}
 const now=new Date(service.now()),day=delta=>{const d=new Date(now);d.setDate(d.getDate()+delta);return d.toISOString().slice(0,10)};
 const specs=[...Array.from({length:9},(_,i)=>['pending-'+(i+1),['颌面结构评估','术前骨性结构模型','下颌骨定位导板','颅面缺损修复规划'][i%4],'pending',i%2?2:1]),['returned','颌面结构修复规划','returned',2],['unassigned','个体化定位导板','accepted',2],['four-stages','颅骨缺损数字修复','partial',4],['risk','术前骨性结构评估','risk',2],['reviewing','颌面三维结构模型','reviewing',1],['result-returned','骨缺损边界与定位复核','review-returned',2]];
 for(const [key,name,state,count] of specs){
  const id='LEADER-V38-'+prefix+key;service.shared.reload();if(service.shared.state.orders.some(o=>o.id===id))continue;
  const priorClock=service.shared.now;let tick=0;if(['risk','review-returned'].includes(state))service.shared.now=()=>service.now()-(state==='risk'?4*86400000:300000)+(++tick)*1000;
  try{
  let order=service.shared.save(seller,{order:{id,name,hospitalId:hospital.id,doctorId:doctor.id,department:doctor.department,quantity:1,patientName:['苏予宁','林清禾','周承安'][specs.findIndex(s=>s[0]===key)%3],patientSex:'女',patientIdentityRef:'protected-leader-'+key,requirements:'区分健侧、患侧及骨缺损区域，完成术前三维结构评估。',clinicalRequirements:'区分健侧、患侧及骨缺损区域，完成术前三维结构评估。',requestedDueDate:day(21),plannedStages:stages.slice(0,count),materials:fixtureAttachments(seller.id,id,new Date(service.shared.now()).toISOString()).map(file=>({...file,uploadedByName:seller.name,storageOwner:seller.id,synthetic:true,fixtureSource:source}))}},{submit:true,fixtureSeed:true});
  if(state==='returned')service.shared.manage(actor,{action:'review-order',id,version:order.version,result:'returned',reason:'请补充影像检查日期及需重建的解剖范围。'});
  if(!['pending','returned'].includes(state)){
   const due=state==='risk'?day(-2):day(14);
   service.shared.manage(actor,{action:'review-order',id,version:order.version,result:'approved',confirmedDeliveryDate:due},{fixtureSeed:true});
   const tasks=service.shared.state.tasks.filter(t=>t.orderId===id).sort((a,b)=>a.stage-b.stage);
   if(['partial','risk','reviewing','review-returned'].includes(state))service.shared.manage(actor,{action:'assign-order',id,version:service.shared.state.orders.find(o=>o.id===id).version,assignments:tasks.map(t=>({id:t.id,version:t.version,assignee:t.stage<2?'LEADER-E-CAD':t.stage===2?'LEADER-E-FEA':'LEADER-E-PRINT',plannedDate:due}))});
   if(['risk','reviewing','review-returned'].includes(state)){
    let t=service.shared.state.tasks.find(t=>t.id===tasks[0].id);const engineer=auth.accounts.find(a=>a.id==='LEADER-E-CAD');
    service.shared.taskCommand(engineer,{id:t.id,version:t.version,action:'start'});
    if(['reviewing','review-returned'].includes(state)){t=service.shared.state.tasks.find(row=>row.id===tasks[0].id);service.shared.taskCommand(engineer,{id:t.id,version:t.version,action:'submit',artifact:{id:'LEADER-RESULT-'+prefix+key,version:'V01'}});}
   }
  }
  if(state==='review-returned')service.shared.transaction(()=>{
   const t=service.shared.state.tasks.find(t=>t.orderId===id&&t.stage===0),a=service.shared.state.artifacts.find(a=>a.taskId===t.id&&a.version==='V01'),o=service.shared.state.orders.find(o=>o.id===id);
   // A new explicitly synthetic local fixture only; never edits any existing clinical history.
   const at=new Date(service.shared.now()).toISOString(),note='请复核左侧骨缺损边界连续性，并补充定位区域标注。';
   Object.assign(a,{reviewStatus:'审核退回',reviewedAt:at,reviewerId:doctor.id,reviewerName:doctor.name,synthetic:true,demoScenario:source,auditOrigin:'isolated-scenario'});
   t.status='审核退回';t.version++;t.updatedAt=at;t.review.push({time:at,actor:doctor.name,status:'审核退回',note,version:a.version,submissionId:a.id,reviewerIdentity:{id:doctor.id,name:doctor.name,role:'doctor'},synthetic:true,demoScenario:source});
   service.shared.event({id:doctor.id,name:doctor.name,role:'doctor'},o,'专业成果审核退回','review-return',{taskId:t.id,resultId:a.id,resultVersion:a.version,submissionId:a.id,version:a.version,reason:note,at,synthetic:true,demoScenario:source,auditOrigin:'isolated-scenario'});
  });
  service.shared.transaction(()=>{for(const collection of ['orders','projects','tasks','events','artifacts'])for(const row of service.shared.state[collection].filter(r=>r.id===id||r.orderId===id))Object.assign(row,{demoScenario:source,synthetic:true,auditOrigin:'isolated-scenario'});});
  }finally{service.shared.now=priorClock;}
 }
 }
 alignInitialAssignmentExamples(service);
 correctLocalOrderResponsibility(service);
 completeLeaderOrderExamples(service);
 prepareLeaderImagingExamples(service);
}
