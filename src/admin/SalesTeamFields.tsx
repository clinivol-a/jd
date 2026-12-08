import {Form,Select,Switch} from 'tdesign-react';
import {managedSalesHospitalIds} from './salesTeamScope.mjs';
import {teamPermissionLabels} from '../sales/teamAccess.mjs';
import type {SalesTeamAccess,TeamPermission} from '../sales/teamAccess.mjs';
import type {AdminState,Person} from './model';

export const regularSales:SalesTeamAccess={role:'seller',memberIds:[],hospitalIds:[],permissions:[]};

export function SalesTeamFields({value,onChange,data,person,disabled}:{value:SalesTeamAccess;onChange:(v:SalesTeamAccess)=>void;data:AdminState;person:Person;disabled:boolean}){
 const sales=data.people.filter(p=>p.id!==person.id&&p.positionId==='sales'&&p.status==='已启用'&&p.accountVersion&&p.permissions.includes('sales:landing'));
 return <>
  {value.role!=='seller'&&<>
   <Form.FormItem label="管理销售" requiredMark><><Select aria-label="管理销售" multiple filterable disabled={disabled} value={value.memberIds} options={sales.map(p=>({label:sales.filter(other=>other.name===p.name).length>1?`${p.name} · ${p.organization} · ${p.id.slice(-6)}`:p.name,value:p.id}))} onChange={v=>{
    const memberIds=v as string[];
    onChange({...value,memberIds,hospitalIds:managedSalesHospitalIds(memberIds,data.salesAssignments,data.hospitals)});
   }}/></></Form.FormItem>
   <Form.FormItem label="销售团队权限"><><div className="admin-team-permissions">{Object.entries(teamPermissionLabels).map(([id,label])=><div className="admin-permission-row" key={id}><span>{label}</span><Switch aria-label={label} disabled={disabled} value={value.permissions.includes(id as TeamPermission)} onChange={enabled=>onChange({...value,permissions:enabled?[...value.permissions,id as TeamPermission]:value.permissions.filter(p=>p!==id)})}/></div>)}</div></></Form.FormItem>
  </>}
 </>;
}
