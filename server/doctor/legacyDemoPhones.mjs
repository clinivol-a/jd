/** Repair only the existing isolated fixtures; stable doctor IDs and qualification history survive. */
export function repairLegacyDoctorDemoPhones(admin){
 if(admin.state.source!=='isolated-admin'||admin.authService?.mode!=='local'||!admin.authService.demoMode)return;
 const directory=admin.institutions.snapshot(),valid=phone=>/^1[3-9]\d{9}$/.test(phone||''),legacy=admin.state.doctors.filter(d=>/^ADM-D0[1-6]$/.test(d.id));
 const used=new Set([...directory.doctors,...admin.state.doctors,...admin.authService.accounts].map(d=>d.phone).filter(valid));
 const allocate=index=>{let phone;do{phone='1390000'+String(9100+index++);}while(used.has(phone));used.add(phone);return phone;};
 const changes=[];
 for(const doctor of legacy){
  const canonical=directory.doctors.find(d=>d.id===doctor.id),bound=admin.shared.state.doctorBindings?.find(b=>b.doctorId===doctor.id&&b.status==='verified');
  if(bound){const account=admin.authService.accounts.find(a=>a.id===bound.accountId);if(valid(account?.phone)&&doctor.phone!==account.phone)changes.push({id:doctor.id,phone:account.phone});continue;}
  const collision=directory.doctors.some(d=>d.id!==doctor.id&&d.phone===doctor.phone)||admin.authService.accounts.some(a=>a.phone===doctor.phone&&a.doctorRecordId!==doctor.id);
  if(!valid(doctor.phone)||collision)changes.push({id:doctor.id,phone:valid(canonical?.phone)?canonical.phone:allocate(Number(doctor.id.slice(-2)))});
 }
 const duplicate=directory.doctors.find(d=>d.id==='D-QA-DIRECTORY-20261124');
 if(duplicate&&(!valid(duplicate.phone)||directory.doctors.some(d=>d.id!==duplicate.id&&d.phone===duplicate.phone))&&!admin.shared.state.doctorBindings?.some(b=>b.doctorId===duplicate.id&&b.status==='verified'))changes.push({id:duplicate.id,phone:allocate(9)});
 if(!changes.length)return;
 const actor={id:'system',name:'系统',role:'system'},copy=structuredClone;
 admin.institutions.transaction(()=>{
  for(const change of changes){
   const row=admin.institutions.state.doctors.find(d=>d.id===change.id),old=admin.state.doctors.find(d=>d.id===change.id),before=copy(row||old);
   if(row){row.phone=change.phone;row.version=(row.version||1)+1;}
   admin.institutions.event(actor,'医生联系电话已更新',change.id,before,{...before,phone:change.phone},'更新联系电话');
  }
 });
 for(const change of changes){const old=admin.state.doctors.find(d=>d.id===change.id);if(old)old.phone=change.phone;}
 admin.persist();
}

/** Preserve the original legacy directory and files while exposing its stable IDs to doctor access. */
export function doctorAccountDirectory(admin){
 const directory=admin.institutions.snapshot(),legacy=admin.state.doctors.filter(d=>/^ADM-D0[1-6]$/.test(d.id)&&!directory.doctors.some(row=>row.id===d.id));
 const catalog=admin.projectNames?.snapshot();
 return {...directory,...(catalog?{projectNames:catalog.items,feaMaterials:catalog.feaMaterials.filter(row=>row.status==='已启用').map(row=>row.name)}:{}),reviewIdentities:(admin.authService?.accounts||[]).map(a=>({id:a.id,name:a.name,role:a.role,positionId:a.positionId,avatar:a.avatar})),doctors:[...directory.doctors,...structuredClone(legacy)]};
}
