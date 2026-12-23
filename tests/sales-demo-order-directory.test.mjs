import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {createArtifactManager} from '../scripts/local-artifacts.mjs'
import {AdminService} from '../server/admin/service.mjs'
import {seedSuperAdmin} from '../server/admin/seedAccount.mjs'
import {AuthService} from '../server/auth/service.mjs'
import {UnifiedBusinessService} from '../server/unified/service.mjs'

const sales=['central','west','digital','manager','director']
const owner=key=>'DEMO-R3-sales-'+key
const doctor=key=>'DEMO-R3-DOCTOR-'+key
const account=(admin,id)=>admin.authService.accounts.find(a=>a.id===id)
const options=(admin,key)=>admin.institutions.salesSnapshot(account(admin,owner(key))).orderDoctors

function launch(directory){
  const auth=new AuthService({directory:join(directory,'auth'),mode:'local',demoMode:true,testConsole:true})
  auth.seedLocal()
  seedSuperAdmin(auth,{enabled:true})
  const admin=new AdminService({directory:join(directory,'admin'),authService:auth,leaderExamples:true})
  admin.shared.imaging.close()
  return admin
}

// Start with the original catalog of sales accounts and no extra doctors.
function previousCatalog(directory){
  const shared=new UnifiedBusinessService({directory:join(directory,'unified-business')})
  shared.transaction(()=>{shared.state.catalogMode='linked-only'})
  shared.imaging.close()
  const admin=launch(directory)
  for(const key of sales)assert.deepEqual(options(admin,key),[])
  admin.shared.transaction(()=>{delete admin.shared.state.catalogMode})
  return admin
}

const fixture=(name,fn)=>test(name,()=>createArtifactManager().withRun('sales-directory',({directory})=>fn(directory)))

fixture('fresh demo sales get separate approved doctors without synthetic orders or extra hospital permissions',directory=>{
  const admin=launch(directory)
  for(const key of sales){
    const actor=account(admin,owner(key))
    const {hospitals,orderDoctors}=admin.institutions.salesSnapshot(actor)
    assert.deepEqual(hospitals.map(h=>h.id),['H-A','H-B'])
    assert.deepEqual(orderDoctors.map(d=>d.id),[doctor(key)])
    const [row]=orderDoctors
    assert.equal(row.status,'审核通过')
    assert.equal(row.orderSelectable,true)
    assert(hospitals.find(h=>h.id===row.hospitalId)?.departments.includes(row.department))
    assert.deepEqual(admin.shared.salesSnapshot(actor).orders,[])
  }
  const noScope=admin.institutions.salesSnapshot(account(admin,'review-account-2'))
  assert.deepEqual(noScope.orderDoctors,[])
  assert.deepEqual(noScope.hospitals,[])
  assert.equal(admin.doctorAccountIssues.size,0)
})

fixture('a local catalog without doctors is repaired once and later edits survive restart',directory=>{
  const old=previousCatalog(directory)
  old.institutions.transaction(()=>{old.institutions.state.salesScopes[owner('central')]=['H-B']})
  const admin=launch(directory)
  assert.equal(options(admin,'central')[0].hospitalId,'H-B')
  for(const key of sales)assert.deepEqual(options(admin,key).map(d=>d.id),[doctor(key)])
  admin.institutions.transaction(()=>{
    const row=admin.institutions.state.doctors.find(d=>d.id===doctor('manager'))
    Object.assign(row,{name:'已编辑的演示医生',version:2,status:'审核退回'})
  })
  const again=launch(directory)
  assert.deepEqual(again.institutions.state.doctors,admin.institutions.state.doctors)
  assert.deepEqual(again.institutions.state.events,admin.institutions.state.events)
  assert.deepEqual(again.shared.state.doctorBindings,admin.shared.state.doctorBindings)
  assert.deepEqual(options(again,'manager'),[])
})

fixture('scope revocation, disabled accounts, disabled hospitals and phone conflicts block supplementation',directory=>{
  const old=previousCatalog(directory)
  old.institutions.transaction(()=>{
    const {salesScopes,hospitals}=old.institutions.state
    salesScopes[owner('central')]=[]
    salesScopes[owner('west')]=['H-B']
    hospitals.find(h=>h.id==='H-B').status='已停用'
  })
  account(old,owner('manager')).status='disabled'
  account(old,owner('director')).permissions=[]
  account(old,owner('digital')).phone='19900007885'
  old.authService.persist()
  const admin=launch(directory)
  const ids=admin.institutions.state.doctors.map(d=>d.id)
  for(const key of sales)assert(!ids.includes(doctor(key)))
  assert.deepEqual(admin.institutions.state.salesScopes,old.institutions.state.salesScopes)
})
