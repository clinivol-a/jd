import {orderTimeFields} from '../business/orderTimes.mjs';
import type {ReactNode} from 'react';
import {Tag} from 'tdesign-react';
import type {Column} from '../admin/AdminTable';
import {StageLabel,StageTypeIcon} from '../projects/ProjectPages';
import {formatDateTime,formatDate} from '../dateTime';
import {doctorStages,type DoctorCase} from './model';

export const doctorStamp=(value?:string)=>value?formatDateTime(value):'-';
export const doctorReviewTag=(status:string)=>status?<Tag variant="light" theme={status==='审核通过'?'success':status==='审核退回'?'danger':status==='待审核'?'warning':'default'}>{status}</Tag>:'-';
export const doctorOrderTag=(status:string)=><Tag variant="light" className={status==='处理中'?'status-in-progress':undefined} theme={status==='已完成'?'success':status==='审核退回'?'danger':status==='待审核'?'warning':'default'}>{status}</Tag>;
export function DoctorStages({stages,labels=false}:{stages:string[];labels?:boolean}){
 return <div className={`project-stage-tags${labels?'':' doctor-order-stages'}`}>{doctorStages.filter(s=>stages.some(v=>v.replaceAll(' ','')===s.replaceAll(' ',''))).map(s=>labels?<StageLabel key={s} stage={s}/>:<StageTypeIcon key={s} stage={s}/>)}</div>;
}
// Tables and detail cards share order field names, order and values across doctor routes.
export function doctorOrderFields(order:DoctorCase,stages=order.plannedStages,labels=false,reviewStatus?:string):[string,ReactNode][]{
 const fields:[string,ReactNode][]=[['订单编号',order.businessNo],['项目名称',order.name],['医院',order.hospital],['科室',order.department],['患者',order.patientName],['设计阶段',<DoctorStages stages={stages} labels={labels}/>],['订单状态',doctorOrderTag(order.status)],...orderTimeFields(order,doctorStamp,formatDate)];
 if(reviewStatus!==undefined)fields.splice(7,0,['审核状态',doctorReviewTag(reviewStatus)]);
 return fields;
}
export function doctorOrderColumns<T>(orderOf:(row:T)=>DoctorCase|undefined,stagesOf?:(row:T)=>string[],reviewColumn?:Column<T>):Column<T>[] {
 const labels=['订单编号','项目名称','医院','科室','患者','设计阶段','订单状态','创建时间','期望完成时间','订单预计交付时间'];
 const keys=['number','name','hospital','department','patient','stage','status','created','requestedDueDate','due'];
 const widths=[160,160,168,112,84,160,88,158,158,156];
 const columns:Column<T>[]=labels.map((label,i)=>({key:keys[i],label,width:widths[i],render:row=>{const order=orderOf(row);return order?doctorOrderFields(order,stagesOf?.(row))[i][1]:'-';}}));
 if(reviewColumn)columns.splice(7,0,reviewColumn);
 return columns;
}
