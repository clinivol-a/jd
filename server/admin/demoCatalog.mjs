import {randomBytes} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fixtureAttachments} from '../../src/sales/orderFixtures.mjs';

export const demoSource='isolated-review-r3';
const companies=[
 ['digital','科立沃数智医疗技术有限公司','已启用'],
 ['east','科立沃华东医疗工程有限公司','已启用'],
 ['south','科立沃华南技术服务有限公司','已启用'],
 ['research','科立沃医疗工程研究有限公司','已启用'],
 ['central','科立沃华中医疗科技有限公司','已启用'],
 ['software','科立沃医疗软件技术有限公司','已停用'],
 ['southwest','科立沃西南技术服务有限公司','已启用'],
];
const specs=[
 ['sales-east','江映舟','sales','east','已启用'],
 ['sales-south','宋知夏','sales','south','已启用'],
 ['sales-central','程叙白','sales','central','已启用'],
 ['sales-west','温予宁','sales','southwest','已启用'],
 ['sales-digital','陆清原','sales','digital','已启用'],
 ['sales-manager','季承安','sales','east','已启用','manager'],
 ['sales-director','周砚秋','sales','digital','已启用','director'],
 ['engineer','何知行','designer','research','已启用'],
 ['engineer-east','孟书衡','designer','east','已启用'],
 ['disabled','许景澄','sales','software','已停用'],
 ['archived','陶予川','sales','south','已离职'],
];
const accountId=key=>'DEMO-R3-'+key;
const companyId=key=>'DEMO-R3-ORG-'+key;
const stamp=(day,hour=9)=>`2026-11-${String(day).padStart(2,'0')}T${String(hour).padStart(2,'0')}:00:00+08:00`;
const companyRecord=(key,name,status)=>({id:companyId(key),name,kind:'内部组织',status,allowRegistration:status==='已启用',version:1,source:demoSource,updatedAt:stamp(20)});

// Additive fixtures are opt-in local demo data. Existing IDs, names and user edits always win.
export function supplementDemoCatalog(service){
 const auth=service.authService;
 if(auth?.mode!=='local'||!auth.demoMode||process.env.NODE_ENV==='production'||auth.publicOrigin||service.state.source!=='isolated-admin')return;
 const org=auth.organizationDirectory;org.reload();
 let organizationsChanged=false,accountsChanged=false;
 for(const spec of companies){
  const record=companyRecord(...spec);
  if(org.state.items.some(o=>o.id===record.id||o.name===record.name))continue;
  org.state.items.push(record);organizationsChanged=true;
 }
 if(organizationsChanged)org.persist();
 const newScopes={},credentials={};
 let index=0;
 for(const [key,name,position,company,status,businessRole] of specs){
  const id=accountId(key),phone='19900007'+String(++index).padStart(3,'0');
  if(auth.accounts.some(a=>a.id===id)||service.state.people.some(p=>p.id===id))continue;
  if(auth.accounts.some(a=>a.phone===phone)||!org.find(companyId(company)))continue;
  const rolePermissions=position==='sales'?['sales:landing']:['projects:own','reconstruction','cad'];
  const active=status==='已启用';
  const account={id,name,phone,role:position,requestedRole:position,positionId:position,accessRoles:[],status:active?'approved':'disabled',permissions:status==='已离职'?[]:rolePermissions,positionPermissions:status==='已离职'?[]:rolePermissions,organizationId:companyId(company),organizationNameSnapshot:org.find(companyId(company)).name,department:org.find(companyId(company)).name,source:demoSource,authorizationVersion:1,...(status==='已离职'?{archivedAt:stamp(28)}:{})};
  const password=randomBytes(18).toString('base64url')+'8a';auth.setPassword(account,password);
  auth.accounts.push(account);accountsChanged=true;credentials[id]={phone,password};
  const hospitalIds=position==='sales'&&active?['H-A','H-B']:[];
  if(hospitalIds.length)newScopes[id]=hospitalIds;
  service.state.people.push({id,name,role:position,positionId:position,organizationId:account.organizationId,accessRoles:[],status,permissions:[...account.permissions],positionPermissions:[...account.permissions],scope:[],regions:[],stages:position==='designer'?[0,1]:[],version:1,source:demoSource,...(account.archivedAt?{archivedAt:account.archivedAt}:{})});
  if(businessRole){
   account.salesTeam={role:businessRole,memberIds:[accountId('sales-east'),accountId('sales-south')],hospitalIds:['H-A','H-B'],permissions:businessRole==='director'?['orders','doctors','regional','crossRegion']:['orders','doctors','regional']};
   service.state.people.at(-1).salesTeam=structuredClone(account.salesTeam);
  }
 }
 // Repair only an untouched supplemental suspension fixture from this revision.
 const suspended=auth.accounts.find(a=>a.id===accountId('disabled')&&a.source===demoSource&&a.status==='disabled'&&a.authorizationVersion===1&&a.permissions.length===0);
 const suspendedMember=service.state.people.find(p=>p.id===suspended?.id&&p.source===demoSource&&p.version===1);
 if(suspended&&suspendedMember&&!service.state.events.some(e=>e.objectId===suspended.id&&e.source!==demoSource)){
  for(const row of [suspended,suspendedMember]){row.permissions=['sales:landing'];row.positionPermissions=['sales:landing'];}
  accountsChanged=true;
 }
 // Unverified directory-only doctor presets are no longer generated.
 if(Object.keys(newScopes).length)service.institutions.transaction(()=>{
  for(const [id,scope] of Object.entries(newScopes))if(!Object.hasOwn(service.institutions.state.salesScopes,id))service.institutions.state.salesScopes[id]=scope;
 });
 if(accountsChanged)auth.persist();
 if(auth.directory&&Object.keys(credentials).length){
  const path=join(auth.directory,'review-r3-credentials.json');
  const previous=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{};
  writeFileSync(path,JSON.stringify({...previous,...credentials},null,2),{mode:0o600});
 }
 supplementTeamBusiness(service);
 addAuditScenarios(service);
}

function addAuditScenarios(service){
 // Refresh display text only for untouched generated scene labels; stable IDs and source stay internal.
 for(const event of service.state.events){
  if(event.source!==demoSource||!event.id.startsWith('R3-AUDIT-'))continue;
  for(const field of ['objectName','auditScenarioOrder'])if(typeof event[field]==='string')event[field]=event[field].replace(/CV-2026-演示0([123])/g,(_,n)=>'CV-2026-900'+n);
 }
 const identities=[
  ['super-admin','管理员','super_admin','demo-clinivol',[
   ['组织资料已更新','organizations:manage','组织管理','DEMO-R3-ORG-east'],
   ['成员岗位、角色与范围已更新','people:manage','成员管理',accountId('sales-manager')],
   ['医生档案审核通过','doctors:review','医生档案审核','ADM-D03'],
   ['账号注册审核退回','accounts:approve','账号注册审核','review-account-3'],
   ['资产信息已导出','assets:export-metadata','导出资产信息','metadata'],
  ]],
  ['ADM-L01','赵启明','leader','demo-clinivol',[
   ['订单审核受理','orders:review','订单管理','DEMO-R3-ORDER-1'],
   ['专业任务已分配','tasks:assign','任务分配','DEMO-R3-TASK-1'],
   ['订单审核退回','orders:review','订单管理','DEMO-R3-ORDER-2'],
  ]],
  [accountId('sales-east'),'江映舟','sales',companyId('east'),[
   ['订单已提交审核','sales:landing','订单管理','DEMO-R3-ORDER-1'],
   ['医生档案已提交审核','sales:landing','医生档案审核','DEMO-R3-DOCTOR-1'],
  ]],
  [accountId('sales-manager'),'季承安','sales',companyId('east'),[
   ['团队订单已查看','sales:landing','订单管理','DEMO-R3-ORDER-1'],
   ['区域销售汇总已查看','sales:landing','订单管理','DEMO-R3-TEAM'],
  ]],
  [accountId('sales-director'),'周砚秋','sales',companyId('digital'),[
   ['团队医生已查看','sales:landing','医生档案审核','DEMO-R3-DOCTOR-1'],
   ['销售汇总已查看','sales:landing','订单管理','DEMO-R3-TEAM'],
  ]],
  [accountId('engineer'),'何知行','designer',companyId('research'),[
   ['专业任务已开始','projects:own','订单管理','DEMO-R3-TASK-1'],
   ['三维重建成果已提交审核','projects:own','专业成果查看','DEMO-R3-ARTIFACT-1'],
  ]],
  [accountId('archived'),'陶予川','sales',companyId('south'),[
   ['订单已提交审核','sales:landing','订单管理','DEMO-R3-ORDER-3'],
  ]],
 ];
 const objects={'DEMO-R3-ORDER-1':'CV-2026-9001','DEMO-R3-ORDER-2':'CV-2026-9002','DEMO-R3-ORDER-3':'CV-2026-9003','DEMO-R3-TASK-1':'CV-2026-9001 · 三维重建','DEMO-R3-ARTIFACT-1':'CV-2026-9001 · 三维重建成果','DEMO-R3-TEAM':'授权销售团队'};
 for(const [id,name,role,organizationId,operations] of identities){
  const person=service.authService.accounts.find(a=>a.id===id)||service.state.people.find(p=>p.id===id);
  if(id!=='super-admin'&&(!person||id.startsWith('DEMO-R3-')&&person.source!==demoSource))continue;
  const count=id==='super-admin'?36:8;
  for(let index=0;index<count;index++){
   const eventId=`R3-AUDIT-${id}-${index}`;
   if(service.state.events.some(e=>e.id===eventId))continue;
   const login=index%3===0;
   const operation=operations[Math.floor(index*2/3)%operations.length];
   const [title,permission,category,objectId]=login?['账号登录',null,'登录',id]:operation;
   const firstDay=role==='designer'?26:role==='leader'?22:20;
   const perDay=id==='super-admin'?5:2;
   const day=firstDay+Math.floor(index/perDay),hour=8+(index%perDay)*2;
   const label=objects[objectId];
   service.state.events.push({id:eventId,title,category,objectId,objectName:label,actorId:id,actor:name,actorRole:role,organizationId,actorNameSnapshot:person?.name||name,at:stamp(day,hour),result:'成功',reason:'',source:demoSource,requiredPermission:permission,
    ...(objectId.startsWith('DEMO-R3-ORDER')||objectId==='DEMO-R3-TASK-1'||objectId==='DEMO-R3-ARTIFACT-1'?{auditScenarioOrder:objectId.endsWith('2')?'CV-2026-9002':objectId.endsWith('3')?'CV-2026-9003':'CV-2026-9001'}:{})});
  }
 }
}


// These sales examples start with no orders. Add a private test doctor only
// when the existing assignments cannot supply one. Never grant hospital access.
function additionalOrderDoctors(service){
 if(service.shared.state.catalogMode==='linked-only'||process.env.VERCEL)return [];
 const {doctors,events,hospitals,salesScopes}=service.institutions.state;
 const rows=[];
 for(const [key,name,phone] of [
  ['central','顾云舒','19900007883'],['west','林若川','19900007884'],
  ['digital','章雨桐','19900007885'],['manager','吕景明','19900007886'],
  ['director','宋南星','19900007887'],
 ]){
  const owner=accountId('sales-'+key),id='DEMO-R3-DOCTOR-'+key;
  const account=service.authService.accounts.find(a=>a.id===owner&&a.source===demoSource);
  if(account?.role!=='sales'||account.status!=='approved'||!account.permissions?.includes('sales:landing')||
     !service.state.people.some(p=>p.id===owner&&p.source===demoSource&&p.status==='已启用'&&p.positionId==='sales'))continue;
  if(doctors.some(d=>d.id===id||d.phone===phone)||events.some(e=>e.objectId===id)||
     service.authService.accounts.some(a=>a.phone===phone)||service.shared.state.doctorBindings?.some(b=>b.doctorId===id))continue;
  if(doctors.some(d=>service.institutions.canSelectDoctor(account,d,hospitals.find(h=>h.id===d.hospitalId),d.department)))continue;
  const hospitalId=['H-A','H-B'].find(hid=>salesScopes[owner]?.includes(hid)&&
    hospitals.some(h=>h.id===hid&&h.status==='已启用'&&h.departmentRecords.some(d=>d.status==='已启用')));
  if(hospitalId)rows.push([key,name,hospitalId,phone]);
 }
 return rows;
}

function supplementTeamBusiness(service){
 const auth=service.authService;
 const directory=service.shared.directoryProvider();
 const specs=[['east','郭予衡','H-A','19900007881','颌骨修复数字模型'],['south','梁知序','H-B','19900007882','术前骨性结构模型']].filter(([, ,id])=>directory.hospitals.some(h=>h.id===id));
 if(!specs.length)return;
 service.institutions.transaction(()=>{
  for(const [key,name,hospitalId,phone] of [...specs,...additionalOrderDoctors(service)]){
   const id='DEMO-R3-DOCTOR-'+key,owner=accountId('sales-'+key);
   const account=auth.accounts.find(a=>a.id===owner&&a.source===demoSource);
   const hospital=service.institutions.state.hospitals.find(h=>h.id===hospitalId&&h.status==='已启用');
   if(!account||!hospital||service.institutions.state.doctors.some(d=>d.id===id))continue;
   const department=hospital.departmentRecords.find(d=>d.status==='已启用');
   if(!department)continue;
   service.institutions.state.doctors.push({id,name,hospitalId,departmentId:department.id,department:department.name,title:'主治医师',phone,status:'审核通过',source:'销售建档',fixtureSource:demoSource,salesId:owner,createdBy:owner,submittedBy:account.name,materials:[],version:1});
   for(const [event,title,actorId,actorName,hour] of [
    ['created','医生档案已创建',owner,account.name,7],
    ['submitted','医生档案已提交审核',owner,account.name,8],
    ['approved','医生档案审核通过','super-admin','管理员',9],
   ])service.institutions.state.events.push({id:'R3-DOCTOR-'+key+'-'+event,title,objectId:id,actorId,actor:actorName,actorRole:actorId==='super-admin'?'super_admin':'sales',at:stamp(18,hour),source:demoSource,category:'医生档案审核',result:'成功',reason:''});
  }
 });
 service.shared.transaction(()=>{
  for(const [key,,hospitalId,,name] of specs){
   const id='DEMO-R3-BUSINESS-'+key,owner=accountId('sales-'+key),doctorId='DEMO-R3-DOCTOR-'+key;
   if(service.shared.state.orders.some(o=>o.id===id))continue;
   const doctor=service.institutions.state.doctors.find(d=>d.id===doctorId&&d.fixtureSource===demoSource);
   const hospital=service.institutions.state.hospitals.find(h=>h.id===hospitalId);
   if(!doctor||!hospital)continue;
   let sequence=service.shared.state.sequences[2026]||0,businessNo;
   const reserved=service.shared.directoryProvider().reservedBusinessNumbers||[];
   do{businessNo='CV-2026-'+String(++sequence).padStart(4,'0')}while(service.shared.state.orders.some(o=>o.businessNo===businessNo)||reserved.includes(businessNo));
   service.shared.state.sequences[2026]=sequence;
   service.shared.state.orders.push({id,name,businessNo,ownerSalesId:owner,createdBy:owner,doctorId,hospitalId,departmentId:doctor.departmentId,department:doctor.department,quantity:1,service:'三维重建',plannedStages:['三维重建'],patientName:key==='east'?'程若宁':'林知澄',patientSex:'男',patientIdentityRef:'isolated-r3-'+key,clinicalRequirements:'完成术前骨性结构三维重建，标注修复区域。',materials:fixtureAttachments(owner,id,stamp(20,10)).map(f=>({...f,uploadedByName:auth.accounts.find(a=>a.id===owner).name,synthetic:true,fixtureSource:demoSource})),status:'待审核',leaderId:hospital.leaderId,created:stamp(20,10),updated:stamp(20,10),submittedAt:stamp(20,10),requestedDueDate:'2026-12-20',version:1,source:'isolated-shared',fixtureSource:demoSource});
   service.shared.state.events.push({id:'R3-BUSINESS-'+key+'-submitted',title:'订单已提交审核',type:'order-submit',orderId:id,objectId:id,businessNo,actorId:owner,actor:auth.accounts.find(a=>a.id===owner).name,role:'sales',at:stamp(20,10),source:demoSource,result:'成功'});
  }
 });
}
