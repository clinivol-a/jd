import {managedSalesHospitalIds} from './salesTeamScope.mjs';
import {useState} from 'react';
import type {ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Alert,Button,Cascader,Dialog,Form,Input,MessagePlugin,Select,Switch,Textarea} from 'tdesign-react';
import {regularSales,SalesTeamFields} from './SalesTeamFields';
import {salesBusinessRoles,teamPermissions} from '../sales/teamAccess.mjs';
import type {SalesBusinessRole} from '../sales/teamAccess.mjs';
import {adminRequest} from './model';
import type {AdminState,Person} from './model';
import {NO_POSITION,accessRoles} from '../auth/memberAccess.mjs';
import {regionCode,regionOptions,regionText} from './regions.mjs';
import {actualManagementPermissions,managementPermissionChange,managementPermissionNames,leaderPermissionIds,memberPermissionCatalog,memberPolicyIssues,memberRole,memberRoleOptions,rolePermissions} from './memberPolicy.mjs';
import type {MemberRole,DisplayRole} from './memberPolicy.mjs';

import {designPermissions,designPermissionCatalog,designPermissionIds,designPermissionLabel} from '../auth/designPermissions.mjs';
import type {DesignPermission} from '../auth/designPermissions.mjs';

const managementNames={employee:'普通员工',leader:'业务组长',administrator:'管理员'};
const roleName=(position:string,role:MemberRole,businessRole:SalesBusinessRole)=>position==='sales'?salesBusinessRoles[businessRole]:position==='doctor'?'-':managementNames[role];

export function MemberAccessForm({person:p,data,canManage,onSaved,renderFields,statusControl,footerTarget,onEmployment,canGrantReview=false}:{person:Person;data:AdminState;canManage:boolean;canGrantReview?:boolean;onSaved:()=>Promise<void>;renderFields:(items:[string,ReactNode][])=>ReactNode;statusControl:ReactNode;footerTarget:HTMLElement|null;onEmployment:(action:string)=>void}){
 const archived=p.status==='已离职',initialRole=memberRole(p),issues=memberPolicyIssues(p);
 const initialFormRole=p.positionId==='doctor'?'employee':initialRole;
 const [job,setJob]=useState(p.positionId||NO_POSITION),[role,setRole]=useState<MemberRole>(initialFormRole);
 const [salesTeam,setSalesTeam]=useState(p.salesTeam||regularSales);
 const [regions,setRegions]=useState((p.regions||[]).map(r=>regionCode(r)||r));
 const [professional,setProfessional]=useState<DesignPermission[]>(()=>designPermissions(p));
 const currentDesign=designPermissions(p),nextDesign=job==='designer'?professional:[],professionalAdded=nextDesign.filter(id=>!currentDesign.includes(id)),professionalRemoved=currentDesign.filter(id=>!nextDesign.includes(id));
 const [executionEnabled,setExecutionEnabled]=useState(p.printExecution===true);
 const canGrantExecution=nextDesign.includes('print3d');
 const printExecution=canGrantExecution&&executionEnabled;
 const executionChanged=printExecution!==(p.printExecution===true);
 const [permissions,setPermissions]=useState(()=>actualManagementPermissions(p));
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState(false);
 const [authorizationReason,setAuthorizationReason]=useState('');
 const [reviewStages,setReviewStages]=useState(p.permissions.includes('professional:review')?p.reviewStages||[]:[]);
 const reviewEnabled=reviewStages.length>0;
 const delta=managementPermissionChange(p,permissions),authorizationChanged=executionChanged||professionalAdded.length>0||professionalRemoved.length>0||delta.added.length>0||delta.removed.length>0||role!==initialFormRole||([...regions].sort().join('|')!==(p.regions||[]).map(r=>regionCode(r)||r).sort().join('|'));
 const normalizing=role==='administrator'&&delta.added.length>0;
 const internal=data.organizations.find(o=>o.id===p.organizationId)?.kind==='内部组织';
 const editable=canManage&&!busy&&p.status==='已启用';
 const options=memberRoleOptions(job,{internal,canManage});
 const displayed=job==='sales'?salesTeam.role:job==='doctor'?'doctor':role;
 const composite=accessRoles(p).length>1;
 const [preserveComposite,setPreserveComposite]=useState(composite&&initialFormRole!=='employee');
 const managementRoles=preserveComposite?accessRoles(p):role==='employee'?[]:[role];
 const showPermissions=job!=='doctor'&&(job!=='sales'||salesTeam.role==='seller');
 const selectManagement=(next:MemberRole)=>{
  setRole(next);setPreserveComposite(false);
  setPermissions(rolePermissions(next));
  setRegions(next==='leader'?(p.regions||[]).map(r=>regionCode(r)||r):[]);
  setError('');
 };
 const selectDisplay=(value:DisplayRole)=>{
  if(job==='sales'){
   const next=value as SalesBusinessRole;
   setSalesTeam(next==='seller'?regularSales:{...salesTeam,role:next,permissions:teamPermissions(next)});
  }else selectManagement(value as MemberRole);
  setError('');
 };
 const changeJob=(next:string)=>{
  setJob(next);
  if(next!=='designer')setExecutionEnabled(false);
  if(next!=='sales')setSalesTeam(regularSales);
  if(next==='doctor'||next==='sales')selectManagement('employee');
  setError('');
 };
 const togglePermission=(id:string,enabled:boolean)=>setPermissions(current=>{
  const next=enabled?[...new Set([...current,id])]:current.filter(p=>p!==id);
  if(id==='shares:manage'&&enabled&&!next.includes('assets:read'))next.push('assets:read');
  return id==='assets:read'&&!enabled?next.filter(p=>p!=='shares:manage'):next;
 });
 const scopeText=(position:string,management:MemberRole,business=regularSales,areas:string[]=[],proposed=false)=>{
  const parts=position==='sales'&&business.role!=='seller'?[business.memberIds.map(id=>data.people.find(p=>p.id===id)?.name||'-').join('、'),managedSalesHospitalIds(business.memberIds,data.salesAssignments,data.hospitals).map(id=>data.hospitals.find(h=>h.id===id)?.name||'-').join('、')]:[];
  if(management==='administrator')parts.push(p.managementScopeGlobal||proposed&&(normalizing||management!==initialRole)?'全部管理范围':(p.scope||[]).map(id=>data.hospitals.find(h=>h.id===id)?.name||'-').join('、'));
  if(management==='leader')parts.push(areas.map(regionText).join('、'));
  if(position==='designer'&&management==='employee')return (p.scope||[]).map(id=>data.hospitals.find(h=>h.id===id)?.name||'-').join('、')||'-';
  return parts.filter(Boolean).join('；')||(p.scope||[]).map(id=>data.hospitals.find(h=>h.id===id)?.name||'-').join('、')||'-';
 };
 const save=async()=>{
  if(busy)return;
  setBusy(true);setError('');
  try{
   if(job==='doctor'){await adminRequest('command',{action:'doctor-review-grant',id:p.id,version:p.version,accountVersion:p.accountVersion,enabled:reviewEnabled,reviewStages,reason:authorizationReason});await onSaved();setConfirm(false);void MessagePlugin.success('医生审核授权已保存');return;}
   await adminRequest('command',{action:'member-access-save',id:p.id,version:p.version,accountVersion:p.accountVersion,positionId:job,accessRoles:managementRoles,uiRole:displayed,preserveComposite,regions:role==='leader'?regions:[],managementPermissions:permissions,designPermissions:job==='designer'?professional:undefined,printExecution,salesTeam:job==='sales'?{role:salesTeam.role,memberIds:salesTeam.memberIds,permissions:salesTeam.permissions}:undefined,regionConfigurationVersion:data.regionConfiguration.version,confirmRoleNormalization:issues.length>0,confirmAuthorization:authorizationChanged,authorizationReason});
   await onSaved();setConfirm(false);void MessagePlugin.success('成员配置已保存');
  }catch(e){setError((e as Error).message)}
  finally{setBusy(false)}
 };
 const requestSave=()=>{
  setError('');
  if(job==='doctor'){if(!canGrantReview){setError('无专业审核授权维护权限。');return}if(reviewEnabled&&(!p.medicalIdentity?.canEnable||!reviewStages.length)){setError(p.medicalIdentity?.restriction||'请选择允许审核的专业阶段。');return}setConfirm(true);return;}
  if(professionalRemoved.some(id=>data.tasks.some(t=>t.assignee===p.id&&!['已完成','已取消'].includes(t.status)&&data.orders.find(o=>o.id===t.orderId)?.status!=='已取消'&&designPermissionCatalog.find(permission=>permission.id===id)?.stage===t.stage))){setError('该成员仍有对应专业的未完成任务，请先处理任务交接后再取消权限。');return}
  if(job==='sales'&&salesTeam.role!=='seller'&&!salesTeam.memberIds.length){setError('请选择管理销售。');return}
  if(role==='leader'&&!regions.length){setError('请至少选择一个负责区域。');return}
  setConfirm(true);
 };
 const permissionRows=memberPermissionCatalog;
 return <><div className="admin-review-sections admin-member-sections">
  {error&&!confirm&&<Alert className="member-access-error" theme="error" message={error}/>}
  <section><h3>基本资料</h3>{renderFields([['姓名',p.name],['所属组织',p.organization],[archived?'当前状态':'人员启用状态',archived?(p.rehirePending?'已离职 · 重新入职核验中':'已离职'):statusControl]])}</section>
  <section><h3>岗位与角色</h3><Form labelAlign="top">
   <Form.FormItem label="岗位"><><Select aria-label="成员岗位" value={job} disabled={!editable||p.positionId==='doctor'} options={[{label:'无专业岗位',value:NO_POSITION},...data.applicationRoles.filter(r=>r.id!=='none'&&(r.status==='已启用'||r.id===p.positionId)).map(r=>({label:r.name,value:r.id,disabled:r.status!=='已启用'}))]} onChange={v=>changeJob(String(v))}/></></Form.FormItem>
   {job!=='doctor'&&<Form.FormItem label="角色"><><Select aria-label="成员角色" value={displayed} disabled={!editable||job==='doctor'||!internal} options={options} onChange={v=>selectDisplay(v as DisplayRole)}/></></Form.FormItem>}
   {job==='designer'&&<Form.FormItem label="专业设计权限"><><Select aria-label="专业设计权限" multiple filterable clearable value={professional} disabled={!editable} options={designPermissionCatalog.map(({id,name})=>({label:name,value:id}))} onChange={values=>{
    const selected=designPermissionIds.filter(id=>(values as string[]).includes(id));
    setProfessional(selected);
    if(!selected.includes('print3d'))setExecutionEnabled(false);
    setError('');
   }}/></></Form.FormItem>}
   {job==='sales'&&salesTeam.role!=='seller'&&<SalesTeamFields value={salesTeam} onChange={setSalesTeam} data={data} person={p} disabled={!editable||!internal}/>}
  </Form>
  </section>

  {job==='doctor'&&<section><h3>专业审核授权</h3>{designPermissionCatalog.map(({name,stage})=><div className="admin-permission-row" key={stage}><span>{name}</span><Switch aria-label={name} aria-checked={reviewStages.includes(stage)} value={reviewStages.includes(stage)} disabled={!editable||!canGrantReview||!reviewStages.includes(stage)&&!p.medicalIdentity?.canEnable} onChange={enabled=>{setReviewStages(current=>enabled?[...current.filter(value=>value!==stage),stage].sort((a,b)=>a-b):current.filter(value=>value!==stage));setError('')}}/></div>)}</section>}
  {job!=='doctor'&&role==='leader'&&<section><h3>管理范围</h3><Form labelAlign="top"><Form.FormItem label="负责区域"><><Cascader aria-label="成员负责区域" multiple checkStrictly filterable clearable value={regions} disabled={!editable||!internal} options={regionOptions} placeholder="选择负责区域" onChange={v=>setRegions(v as string[])}/></></Form.FormItem></Form></section>}
  {showPermissions&&<section><h3>功能权限</h3>
   {job==='designer'&&<div className="admin-permission-row">
    <span>打印执行</span>
    <Switch aria-label="打印执行" aria-checked={printExecution} value={printExecution} disabled={!editable||!canGrantExecution}
     onChange={enabled=>{setExecutionEnabled(!!enabled);setError('')}}/>
   </div>}

   {permissionRows.map(permission=><div className="admin-permission-row" key={permission.id}><span>{permission.name}</span><Switch aria-label={permission.name} aria-checked={permissions.includes(permission.id)} value={permissions.includes(permission.id)} disabled={!editable||!internal||role!=='leader'||!leaderPermissionIds.includes(permission.id)||permission.id==='orders:read'} onChange={enabled=>togglePermission(permission.id,enabled)}/></div>)}
  </section>}
  {footerTarget&&createPortal(<div className="admin-member-footer">
   {canManage&&(archived?p.canRehire:true)&&<Button theme={archived?'default':'danger'} variant="outline" disabled={busy} onClick={()=>onEmployment(archived?'member-rehire':'member-archive')}>{archived?'发起重新入职核验':'离职归档'}</Button>}
   {!archived&&<Button theme="primary" loading={busy} disabled={!editable} onClick={requestSave}>保存</Button>}
  </div>,footerTarget)}
 </div>
 <Dialog className="member-authorization-dialog" placement="center" width={640} visible={confirm} header={job==='doctor'?'确认医生审核授权':authorizationChanged?'确认调整成员授权':'确认成员配置'} confirmBtn={{content:'确认保存',loading:busy,disabled:busy||((job==='doctor'||authorizationChanged)&&!authorizationReason.trim())}} cancelBtn="取消" onConfirm={()=>void save()} onClose={()=>{if(!busy)setConfirm(false)}}>
  <div className="member-authorization-content">
   {error&&confirm&&<Alert className="member-access-error" theme="error" message={error}/>}
   {job==='doctor'?renderFields([['医生',p.name],['所属医院',p.organization],['专业成果审核',`${p.permissions.includes('professional:review')?'已开启':'已关闭'} → ${reviewEnabled?'开启':'关闭'}`],['审核阶段',reviewStages.map(i=>designPermissionCatalog.find(permission=>permission.stage===i)?.name||'-').join('、')||'-']]):<>
    <div className="member-authorization-identity">{renderFields([['成员',p.name]])}</div>
    {renderFields([
     ['原岗位与角色',`${p.role} · ${roleName(p.positionId||NO_POSITION,initialRole,p.salesTeam?.role||'seller')}${p.positionId==='sales'&&accessRoles(p).length?' · '+accessRoles(p).map(r=>managementNames[r]).join('、'):''}`],
     ['调整后岗位与角色',`${data.applicationRoles.find(r=>r.id===job)?.name||'无专业岗位'} · ${roleName(job,role,salesTeam.role)}`],
     ['原授权范围',scopeText(p.positionId||NO_POSITION,initialRole,p.salesTeam||regularSales,p.regions||[])],
     ['调整后授权范围',scopeText(job,role,salesTeam,regions,true)],
    ])}
   </>}
   {(p.positionId==='designer'||job==='designer')&&renderFields([['原专业设计权限',designPermissionLabel(p)],['调整后专业设计权限',designPermissionLabel({designPermissions:nextDesign})]])}
   {job!=='doctor'&&authorizationChanged&&renderFields([
    ['新增权限',[...(executionChanged&&printExecution?['打印执行']:[]),...delta.added.map(id=>managementPermissionNames[id]),...designPermissionCatalog.filter(p=>professionalAdded.includes(p.id)).map(p=>p.name)].join('、')||'无'],
    ['撤销权限',[...(executionChanged&&!printExecution?['打印执行']:[]),...delta.removed.map(id=>managementPermissionNames[id]),...designPermissionCatalog.filter(p=>professionalRemoved.includes(p.id)).map(p=>p.name)].join('、')||'无'],
   ])}
   {(job==='doctor'||authorizationChanged)&&<Form labelAlign="top"><Form.FormItem label="授权调整原因" requiredMark><Textarea aria-label="授权调整原因" value={authorizationReason} onChange={setAuthorizationReason} placeholder="填写本次授权调整的原因"/></Form.FormItem></Form>}
  </div>
 </Dialog></>;
}
