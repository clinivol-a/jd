import {isBusinessLeader} from '../../../src/auth/memberAccess.mjs';
import {leaderActor} from '../../../server/leader/service.mjs';

// Only the existing synthetic presentation directory is used; do not copy local users.
export function ensurePresentationLeader(admin,password){
 const auth=admin.authService,person=admin.state.people.find(p=>['ADM-L01','ADM-L02'].includes(p.id)&&p.status==='已启用'&&p.regions?.length);
 if(!person||person.status!=='已启用'||!person.regions?.length)throw Error('Presentation leader directory is incomplete.');
 let account=auth.accounts.find(a=>a.id===person.id);
 if(!account){
  const phone=person.id==='ADM-L01'?'13800000004':'19900008102';
  if(auth.accounts.some(a=>a.phone===phone))throw Error('Presentation leader phone conflicts.');
  const organizationId=person.organizationId||'demo-clinivol';
  account={id:person.id,name:person.name,phone,role:'member',requestedRole:'none',positionId:null,accessRoles:['leader'],permissions:[...person.permissions],positionPermissions:[],organizationId,organizationNameSnapshot:auth.organizationDirectory.find(organizationId)?.name||'',status:'approved',authorizationVersion:1,avatar:'/account-auth/avatars/portrait-07.jpg',source:'isolated-presentation-v38-20261210'};
  auth.setPassword(account,password);auth.accounts.push(account);auth.persist();
 }
 leaderActor(admin,account);return account;
}
export function presentationAccounts(auth){
 const accounts=auth.accounts,phones=['13800000001','13800000002','13800000003'];
 const primary=phones.map(phone=>accounts.find(a=>a.phone===phone&&a.status==='approved')).filter(Boolean);
 // Existing approved doctors retain their verified identity, phone, credentials and cases.
 const leader=accounts.find(a=>a.phone==='13800000004'&&a.status==='approved'&&isBusinessLeader(a))||accounts.find(a=>a.status==='approved'&&isBusinessLeader(a));
 const doctor=accounts.find(a=>a.phone==='13800000005'&&a.role==='doctor'&&a.status==='approved')||accounts.find(a=>a.role==='doctor'&&a.status==='approved'&&a.doctorRecordId);
 return [...primary,...leader?[leader]:[],...doctor?[doctor]:[]];
}
