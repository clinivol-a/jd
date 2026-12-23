// Only the documented synthetic identities can be suggested on the local login page.
// Accounts created by other users and incomplete registrations stay private.
const examples=[
  ['chen-yu','13800000001','designer','陈屿','重建演示',undefined],
  ['li-ming','13800000002','sales','李明','销售','isolated-handoff-r31'],
  ['ADM-L01','13800000004','member','赵启明','组长受理','isolated-leader-v38'],
  ['DOCTOR-DEMO-05','13800000005','doctor','林知远','医生演示','isolated-doctor-v38-20261202'],
  ['ADM-E02','19900008109','designer','沈言','有限元 / 打印','isolated-workflow-20261201'],
  ['super-admin','13800000003','super_admin','周景明','管理员',undefined],
  ['DEMO-R3-sales-east','19900007001','sales','江映舟','销售建单','isolated-review-r3'],
  ['LEADER-E-CAD','19900008103','designer','林墨舟','重建 / CAD','isolated-leader-v38'],
  [null,'19900007881','doctor','郭予衡','医生审核','doctor-directory-approval'],
  ['LEADER-E-FEA','19900008104','designer','宋予珩','有限元','isolated-leader-v38'],
  ['LEADER-E-PRINT','19900008105','designer','顾砚之','3D 打印','isolated-leader-v38'],
  ['DEMO-R3-sales-central','19900007003','sales','程叙白','销售练习','isolated-review-r3']
]

export function demoAccounts(service) {
  if(service.mode!=='local'||!service.testConsole||!service.demoMode||service.publicOrigin||
    process.env.NODE_ENV==='production'||process.env.VERCEL)return []
  return examples.flatMap(([id,phone,role,name,label,source])=>{
    const match=service.accounts.find(a=>a.phone===phone&&a.name===name&&a.source===source&&a.role===role&&
      (id?a.id===id:a.id.startsWith('DOCTOR-'))&&a.status==='approved')
    if(!match||role==='member'&&!match.accessRoles?.includes('leader'))return []
    return [{phone,name,label}]
  })
}

// Seed only missing synthetic identities, once per integrated desktop demo.
// Never reset an existing login, grant a real user access or alter assigned work.
export async function prepareHandoff(admin){
  const auth=admin.authService
  if(!auth?.testConsole||auth.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.VERCEL||
    process.env.NODE_ENV==='production'||process.env.ADMIN_AUTH_IMPORT_DIR||admin.shared.state.catalogMode==='linked-only')return
  const source='isolated-handoff-r31'
  const directory=admin.institutions.snapshot()
  const hospital=directory.hospitals.find(h=>h.id==='H-A'&&h.leaderId==='ADM-L01'&&h.status==='已启用')
  if(!hospital)return
  let seller=auth.accounts.find(a=>a.id==='li-ming'||a.phone==='13800000002')
  if(!seller){
    const existing=admin.state.people.find(p=>p.id==='li-ming')
    if(existing&&(existing.name!=='李明'||existing.status!=='已启用'))return
    seller={id:'li-ming',name:'李明',phone:'13800000002',role:'sales',positionId:'sales',requestedRole:'sales',
      permissions:['sales:landing'],positionPermissions:['sales:landing'],accessRoles:[],status:'approved',
      organizationId:'demo-clinivol',source}
    auth.accounts.push(seller)
    auth.persist()
    admin.institutions.transaction(()=>{
      admin.institutions.state.salesScopes[seller.id]??=[hospital.id]
    })
  }
  if(seller.source!==source||seller.status!=='approved'||auth.accounts.some(a=>a.phone==='13800000005'||a.id==='DOCTOR-DEMO-05')||
      directory.doctors.some(d=>d.id==='DOCTOR-DEMO-RECORD-05'||d.phone==='13800000005'))return
  const {prepareDoctorDemo}=await import('../doctor/demo.mjs')
  await prepareDoctorDemo(admin,{identityOnly:true})
}

const generated=new Map()
export async function demoCT(series){
  if(!['AB','C'].includes(series))throw new Error('仅支持本机合成 CT 样例。')
  if(!generated.has(series))generated.set(series,generate(series).catch(error=>{generated.delete(series);throw error}))
  return generated.get(series)
}
async function generate(series){
  const {execFile}=await import('node:child_process')
  const {promisify}=await import('node:util')
  const {fileURLToPath}=await import('node:url')
  const {imagingPython}=await import('../imaging/python.mjs')
  const script=fileURLToPath(new URL('demoCT.py',import.meta.url))
  const {stdout}=await promisify(execFile)(imagingPython(),[script,series],{encoding:'buffer',timeout:30000,windowsHide:true})
  return {archive:stdout.toString('base64')}
}
