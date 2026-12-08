const stageNames=['三维重建','CAD设计','有限元分析','3D打印'];
/** Trusted catalog projection; sharing never creates an approval or changes an artifact. */
export function linkedShareOrder(service,user,id){
 const c=service.sharedCatalog?.(user);if(c?.source!=='isolated-shared'||c.catalogMode!=='linked-only')return null;
 const o=c.orders.find(o=>o.id===id&&o.ownerSalesId===user.id);if(!o||!['处理中','已完成'].includes(o.status))return null;
 const project=c.projects.find(p=>p.id===o.projectId&&p.orderId===o.id);if(!project)return null;
 const legacy=process.env.NODE_ENV!=='production'&&service.demoShareCodes&&user.demoBusiness&&o.demoScenario==='linked-business-20261123-v1';
 const artifacts=c.tasks.filter(t=>t.orderId===o.id&&t.projectId===project.id&&project.taskIds.includes(t.id)&&t.status==='已完成').flatMap(t=>c.artifacts.filter(a=>a.id===t.approvedModel?.id&&a.version===t.approvedModel?.version&&a.orderId===o.id&&a.taskId===t.id&&a.projectId===project.id&&a.reviewStatus==='审核通过'&&a.reviewedAt).flatMap(a=>{
  const archived=a.fileId&&a.fileHash&&a.locked===true&&a.lockedAt&&service.fileResultPreview;
  const demo=legacy&&t.workspace?.assetId==='shared-jaw-demonstration'&&t.demoScenario===o.demoScenario&&a.synthetic===true;
  if(!archived&&!demo)return [];
  return [{id:a.id,orderId:o.id,projectId:project.id,taskId:t.id,stage:stageNames[t.stage],version:a.version,name:t.approvedModel.name||stageNames[t.stage]+'成果',status:'审核通过',reviewStatus:'approved',publishStatus:'published',kind:archived?'model':'image',...(archived?{fileId:a.fileId,fileHash:a.fileHash}:{}),dataOrigin:archived?'shared-archived-result':'isolated-linked-share'}];
 }));
 if(!artifacts.length)return null;
 const doctor=c.doctors?.find(d=>d.id===o.doctorId);
 const authorizedViewers=[...(doctor?.status==='审核通过'&&/^1[3-9]\d{9}$/.test(doctor.phone||'')?[{id:doctor.id,name:doctor.name,role:'医生',phone:doctor.phone}]:[]),...(/^1[3-9]\d{9}$/.test(o.patientPhone||'')?[{id:o.caseId||o.id+':patient',name:o.patientName,role:'患者',phone:o.patientPhone}]:[])];
 return {id:o.id,businessNo:o.businessNo,owner:user.id,projectId:project.id,status:o.status,surgery:o.name,hospital:c.hospitals?.find(h=>h.id===o.hospitalId)?.name||'',patientName:o.patientName,expectedRecipient:doctor?{id:doctor.id,name:doctor.name}:null,published:true,imageApproved:true,allowedPhones:[...new Set([...authorizedViewers.map(v=>v.phone),...(legacy?['13900000001']:[])])],authorizedViewers,artifacts,dataOrigin:'isolated-linked-share'};
}
