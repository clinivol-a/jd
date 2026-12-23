import {tableWorkbook} from './assetExport.mjs';
import {orderMatches} from '../../src/admin/orderRules.mjs';
import {orderTimeFields} from '../../src/business/orderTimes.mjs';
const stages=['三维重建','CAD设计','有限元分析','3D打印'];
export const shanghaiDay=(value,timeZone='Asia/Shanghai')=>{if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return value;const d=new Date(value);if(!Number.isFinite(+d))return '-';return new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(d)};
export function exportOrderSelection(data,filters={},{timeZone='Asia/Shanghai',now=Date.now()}={}){
 const localDay=value=>shanghaiDay(value,timeZone);
 const keys=['query','status','hospitalId','department','stage','leaderId','range','view'];
 if(!filters||Array.isArray(filters)||typeof filters!=='object'||Object.keys(filters).some(k=>!keys.includes(k))||Object.entries(filters).some(([k,v])=>k==='range'?(!Array.isArray(v)||v.length>2||v.some(d=>typeof d!=='string'||d!==''&&!/^\d{4}-\d{2}-\d{2}$/.test(d))):typeof v!=='string'||v.length>200)||filters.stage&&!/^[0-3]$/.test(filters.stage)||filters.view&&!['all','risk','unassigned'].includes(filters.view))throw Object.assign(new Error('导出筛选条件无效。'),{status:400});
 return data.orders.filter(o=>orderMatches(o,filters,localDay)&&(!filters.view||filters.view==='all'||filters.view==='unassigned'&&data.tasks.some(t=>t.orderId===o.id&&(t.assignmentPending??(!t.assignee&&!t.upstreamId&&t.status==='未开始'&&o.status==='处理中')))||filters.view==='risk'&&o.status==='处理中'&&o.confirmedDeliveryDate&&o.confirmedDeliveryDate<localDay(now)));
}
const masked=name=>name?Array.from(name)[0]+'*'.repeat(Math.max(1,Array.from(name).length-1)):'-';
export function orderWorkbook(orders,data,{at,filters,actor,timeZone='Asia/Shanghai'}){
 const person=id=>data.people.find(p=>p.id===id)?.name||'-',hospital=id=>data.hospitals.find(h=>h.id===id)?.name||'-';
 const scope=`导出时间：${new Date(at).toLocaleString('sv-SE',{timeZone})}（${timeZone}）；操作者：${actor.name}；筛选：${JSON.stringify(filters)}；订单 ${orders.length} 笔；患者姓名已脱敏`;
 return tableWorkbook([{title:'订单报表',headers:['订单编号','项目名称','医院','科室','医生','患者姓名','设计阶段','订单状态','负责组长','负责销售','创建时间','期望完成时间','订单预计交付时间'],widths:[24,28,38,22,18,18,42,16,18,18,24,22,24],dateColumns:[10],dateOnlyColumns:[11,12],rows:orders.map(o=>[o.businessNo||'-',o.projectNameSnapshot||o.name,hospital(o.hospitalId),o.department,data.doctors.find(d=>d.id===o.doctorId)?.name||'-',masked(o.patientName),o.requestedStages.map(i=>stages[i]).join('、'),o.status,person(o.leaderId),person(o.salesId||o.ownerSalesId),...orderTimeFields(o).map(([,v])=>v)])}],{scope,timeZone});
}
export function exportOrders(admin,actor,input){
 let selected=[];try{
  admin.authorize(actor,'orders:read');admin.authorize(actor,'assets:export-metadata');if(actor.role!=='super_admin')throw Object.assign(new Error('仅超级管理员可导出订单报表。'),{status:403});
  const timeZone=input.timeZone||'Asia/Shanghai';try{new Intl.DateTimeFormat('en',{timeZone}).format()}catch{throw Object.assign(new Error('导出时区无效。'),{status:400})}const snapshot=admin.snapshot(actor),filters=input.filters||{};selected=exportOrderSelection(snapshot,filters,{timeZone,now:admin.now()});if(!selected.length)throw Object.assign(new Error('当前筛选范围没有可导出的订单。'),{status:400});
  const file=orderWorkbook(selected,snapshot,{at:admin.now(),filters,actor,timeZone});admin.event(actor,'订单报表已导出','订单管理','order-report',null,{orderIds:selected.map(o=>o.id),count:selected.length,filters,timeZone,format:'xlsx',result:'成功'},'按当前筛选导出订单报表');admin.persist();return {ok:true,file,mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',filename:'clinivol-orders.xlsx'};
 }catch(e){admin.event(actor,'订单报表导出失败','订单管理','order-report',null,{count:0,result:'失败',error:e.message},'订单报表导出失败');admin.persist();throw e;}
}
