import test from 'node:test';
import assert from 'node:assert/strict';
import {AuthService} from '../server/auth/service.mjs';
import {AdminService} from '../server/admin/service.mjs';
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs';

const account=(extra={})=>({id:'legacy',name:'测试成员',phone:'13800000009',role:'designer',status:'approved',permissions:['projects:own'],department:'旧部门示例',organizationNameSnapshot:'过期组织名称',...extra});
test('profile organization follows the current directory name rather than a saved department or name',()=>{
 const auth=new AuthService({mode:'local'}),a=account({organizationId:'demo-clinivol'}),before=structuredClone(a);
 assert.equal(auth.publicAccount(a).organizationName,'科立沃');
 auth.organizationDirectory.state.items.find(o=>o.id===a.organizationId).name='已维护的公司名称';
 assert.equal(auth.publicAccount(a).organizationName,'已维护的公司名称');assert.deepEqual(a,before);
});
test('unlinked and missing organizations remain empty instead of inventing an organization',()=>{
 const auth=new AuthService({mode:'local'});
 for(const a of [account(),account({organizationId:'missing-id'}),account({hospitalId:'missing-hospital'})])assert.equal(auth.publicAccount(a).organizationName,'-');
});
test('doctor profile follows its linked hospital and preserves account permissions and source records',()=>{
 const auth=new AuthService({mode:'local'}),a=account({role:'doctor',hospitalId:'h1'}),before=structuredClone(a),hospitals=[{id:'h1',name:'当前医院名称'}];
 auth.organizationDirectory.hospitalProvider=()=>hospitals;auth.organizationDirectory.medicalIdentityProvider=account=>account.id===a.id?{name:hospitals[0].name}:undefined;
 assert.equal(auth.publicAccount(a).organizationName,'当前医院名称');hospitals[0].name='更新后的医院名称';
 assert.equal(auth.publicAccount(a).organizationName,'更新后的医院名称');assert.deepEqual(a,before);
});
test('legacy profiles use existing member organization links without rewriting accounts, sessions or audit history',()=>{
 const auth=new AuthService({mode:'local',demoMode:true});auth.accounts=[account({id:'chen-yu'}),account({id:'super-admin',role:'super_admin'})];
 const admin=new AdminService({authService:auth}),before=structuredClone({accounts:auth.accounts,audit:auth.audit,devices:[...auth.devices]});
 assert.equal(auth.publicAccount(auth.accounts[0]).organizationName,'科立沃');assert.equal(auth.publicAccount(auth.accounts[1]).organizationName,'科立沃');
 const p=admin.state.people.find(p=>p.id==='chen-yu'),org=auth.organizationDirectory.state.items.find(o=>o.kind==='外部机构');
 p.organizationId=org.id;assert.equal(auth.publicAccount(auth.accounts[0]).organizationName,org.name);
 assert.deepEqual({accounts:auth.accounts,audit:auth.audit,devices:[...auth.devices]},before);
});
test('new local seed accounts bind to a directory organization instead of fictional departments',()=>{
 const auth=new AuthService({mode:'local',demoMode:true});auth.seedLocal();seedSuperAdmin(auth,{enabled:true});
 for(const a of auth.accounts){assert.equal(a.organizationId,'demo-clinivol');assert.equal(auth.publicAccount(a).organizationName,auth.organizationDirectory.find(a.organizationId).name);}
});
