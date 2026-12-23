// Only the two designated synthetic CT archives are accepted. All HTTP calls
// use real role sessions and the isolated service created by withCtOrder.
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {unzipSync,zipSync} from 'fflate'
import {combineDicomInstances,decodeDicom} from '../../src/reconstruction/sourceImaging.mjs'
import {withCtOrder,generate,submit,checkFormal} from '../browser/reconstruction-ct-20261214.mjs'

const names=['CliniVol-合成CT-分包1-序列AB.zip','CliniVol-合成CT-分包2-序列C.zip']
const due=n=>new Date(Date.now()+86400000*n).toISOString().slice(0,10)
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const byStage=['engineer','cad','fea','other']
const query=(name,params)=>name+'?'+new URLSearchParams(params)

function inspectA(bytes){
  const slices=Object.values(unzipSync(bytes,{filter:f=>/^CT-A\/.*\.dcm$/i.test(f.name)})).map(s=>decodeDicom(s))
  const {x,y,z,values,spacing,position,orientation}=combineDicomInstances(slices)
  const lo=[x,y,z],hi=[0,0,0],counts=Array(z).fill(0)
  values.forEach((v,i)=>{
    if(v<=0)return
    const p=[i%x,Math.floor(i/x)%y,Math.floor(i/(x*y))]
    counts[p[2]]++
    p.forEach((n,j)=>{lo[j]=Math.min(lo[j],n);hi[j]=Math.max(hi[j],n)})
  })
  const sizeMm=lo.map((n,j)=>Number(((hi[j]-n+1)*spacing[j]).toFixed(5)))
  assert.deepEqual(sizeMm,[96,32,8])
  const center=position.map((n,j)=>n+(hi[j]+lo[j])*spacing[j]/2)
  return {sha256:hash(bytes),size:bytes.length,dicomCount:z,dimensions:[x,y,z],spacing,orientation,position,counts,
    solidVoxels:counts.reduce((a,b)=>a+b,0),sizeMm,center,expectedLabel:'基础重建模型',projectName:'中心孔拉伸试件'}
}

async function prepare(client,shared,files,beforeStart){
  const {roles,doctor,call}=client
  const project=(await call('sales','project-names')).items.find(p=>p.name==='中心孔拉伸试件')
    ||(await call('admin','project-name-command',{action:'create',name:'中心孔拉伸试件'})).item
  async function create(other){
    const orderId='SO-'+randomUUID().slice(0,8),materials=[]
    for(const [i,bytes] of files.entries()){
      const sha256=hash(bytes)
      const u=await call('sales','uploads/init',{ownerId:roles.sales,orderId,name:files.length===1?'三序列合并验证.zip':names[i],size:bytes.length,sha256,category:'imaging'})
      for(let j=0;j*u.chunkSize<bytes.length;j++)
        await call('sales','uploads/'+u.id+'/chunks/'+j,bytes.subarray(j*u.chunkSize,(j+1)*u.chunkSize))
      const f=await call('sales','uploads/'+u.id+'/complete',{})
      assert.equal(f.sha256,sha256)
      materials.push(f)
    }
    if(other)materials.push(await call('sales','order-upload',{orderId,file:{name:'试件复核要求.txt',content:Buffer.from('请核对中心孔及轮廓。').toString('base64')}}))
    const submitted=await call('sales','submit',{order:{
      id:orderId,name:project.name,projectNameId:project.id,hospitalId:doctor.hospitalId,doctorId:doctor.id,
      department:doctor.department,quantity:1,patientName:'合成试件',patientSex:'女',patientIdentityRef:'qa-'+randomUUID(),
      requirements:'请核对合成 CT 试件模型的贯穿孔、工况、静力结果及打印方案。',requestedDueDate:due(12),
      plannedStages:['三维重建','CAD设计','有限元分析','3D打印'],materials
    }})
    assert.equal(submitted.id,orderId)
    let index
    for(let n=0;n<150;n++){
      index=await call('sales',query('imaging',{orderId}))
      if(['completed','failed'].includes(index.status))break
      await delay(300)
    }
    assert.equal(index.status,'completed',index.error)
    assert.deepEqual([index.attachments.length,index.series.length,index.instanceCount],[files.length,3,45])
    return {orderId,index,submitted}
  }
  const {orderId,index,submitted}=await create(true)
  const {orderId:noOtherId}=await create(false)
  const [A,B,C]=[...index.series].sort((a,b)=>a.name.localeCompare(b.name))
  assert.deepEqual([A.name,B.name,C.name],['A - Original Hole','B - Large Hole','C - Small Hole'])
  const rows=key=>{shared.reload();return structuredClone(shared.state[key].filter(r=>r.orderId===orderId))}
  const tasks=()=>rows('tasks').sort((a,b)=>a.stage-b.stage),results=()=>rows('artifacts')
  const leader=()=>call('leader','leader')
  const order=async()=> (await leader()).orders.find(o=>o.id===orderId)
  const snapshot=await leader()
  assert.equal(snapshot.orders.find(o=>o.id===orderId).materials.length,files.length+1)
  assert.equal(snapshot.orders.find(o=>o.id===noOtherId).materials.length,files.length)
  for(const s of [A,B,C]){
    const plane=await call('leader',query('imaging-plane',{orderId,assetId:index.id,seriesId:s.id,axis:0,index:7}))
    assert.equal(plane.length,s.x*s.y*4)
  }
  const selection={action:'review-order',id:orderId,version:submitted.version,result:'approved',confirmedDeliveryDate:due(10),imagingAssetId:index.id}
  await call('leader','leader-command',{...selection,selectedSeriesIds:[]},422)
  await call('leader','leader-command',{...selection,selectedSeriesIds:[A.id,C.id]})
  const approved=await order()
  assert.deepEqual(approved.imagingSelection.seriesIds,[A.id,C.id])
  const assign=async(...stages)=>call('leader','leader-command',{
    action:'assign-order',id:orderId,version:(await order()).version,assignments:stages.map(stage=>{
      const task=tasks()[stage]
      return {id:task.id,version:task.version,assignee:roles[byStage[stage]]}
    })
  })
  await assign(0,1)
  const [recon,cad,fea,print]=tasks()
  assert.deepEqual(tasks().map(t=>t.assignee||null),[roles.engineer,roles.cad,null,null])
  assert(tasks().every(t=>t.status==='未开始'&&!t.plannedDate))
  const start=(stage,expected=200)=>{
    const t=tasks()[stage]
    return call(byStage[stage],'task',{id:t.id,version:t.version,action:'start'},expected)
  }
  const review=(a,result,reason=result==='returned'?'请复核中心孔位置，补充标注。':'已核对正式成果。')=>
    call('doctor','review-result',{id:a.id,resultVersion:a.version,version:a.revision,result,reason})
  const inputFor=s=>({taskId:recon.id,assetId:index.id,seriesId:s.id})
  const statusFor=s=>()=>call('engineer',query('reconstruction-status',{taskId:recon.id,seriesId:s.id}))
  const pending=async()=> (await leader()).tasks.filter(t=>t.orderId===orderId&&t.assignmentPending).map(t=>t.id)
  const unlocks=async()=> (await call('cad','designer')).events.filter(e=>e.type==='task-unlocked'&&e.taskId===cad.id)
  await call('engineer','designer')
  assert.equal(tasks()[0].status,'未开始')
  await call('engineer','reconstruction-generate',inputFor(A),409)
  await start(1,409)
  if(beforeStart)await beforeStart({...client,orderId,noOtherId,recon,cad,tasks,index,A,B,C})
  else await start(0)
  assert.equal(tasks()[0].status,'进行中')
  const visible=await call('engineer',query('imaging',{orderId,taskId:recon.id}))
  assert.deepEqual(new Set(visible.series.map(s=>s.id)),new Set([A.id,C.id]))
  assert.notEqual(visible.defaultSeriesId,B.id)
  await call('engineer','reconstruction-generate',inputFor(B),409)
  return {orderId,noOtherId,businessNo:approved.businessNo,recon:tasks()[0],cad,fea,print,tasks,results,start,review,assign,
    pending,unlocks,series:A,input:inputFor(A),status:statusFor(A),second:{input:inputFor(C),series:C,status:statusFor(C)}}
}

export async function withMultiOrder(callback,{testDesigner=false,installPrinter,beforeStart,beforeSubmit,bench,combined=false}={}){
  const dir=process.env.CLINIVOL_CT_PACKAGES
  assert(dir,'请将 CLINIVOL_CT_PACKAGES 指向指定分包所在目录。')
  const files=names.map(n=>readFileSync(join(dir,n)))
  return withCtOrder(async x=>{
    const {call,tasks,results,start,review,unlocks,pending}=x
    if(bench)return bench(x)
    const a=await generate(x),c=await generate({...x,...x.second})
    assert.notEqual(a.key,c.key)
    assert.notEqual(a.reconstruction.mask.sha256,c.reconstruction.mask.sha256)
    assert.equal((await x.status()).model.fileId,a.fileId)
    const taskId=x.recon.id
    const view={mode:'view',activeSeries:x.input.assetId+':'+x.series.id}
    await call('engineer','reconstruction-project-save',{taskId,view})
    const document=await call('engineer','reconstruction-project-export',{taskId,view,name:'多序列试件'})
    const copy=await call('engineer','reconstruction-project-open',{parentTaskId:taskId,document})
    const restored=await call('engineer','reconstruction-project-resume',{parentTaskId:taskId,id:copy.id})
    assert.deepEqual(restored.view,view)
    const recovered=await call('engineer',query('reconstruction-status',{taskId:copy.id}))
    assert.deepEqual(new Set(recovered.models.map(m=>m.key)),new Set([a.key,c.key]))
    await beforeSubmit?.(x)
    const v1=await submit(x,a)
    assert.equal(v1.version,'V01')
    const preview=await checkFormal(call,'doctor',v1)
    await review(v1,'returned')
    assert.equal(tasks()[0].status,'审核退回')
    assert.equal(tasks()[1].assignee,x.roles.cad)
    assert.equal(tasks()[1].inputArtifact,undefined)
    assert.deepEqual(await pending(),[])
    assert.equal((await unlocks()).length,0)
    await start(1,409)
    await start(0)
    const {model:updated}=await call('engineer','reconstruction-annotations',{
      taskId,fileId:a.fileId,annotationRevision:a.annotationRevision,annotations:[{id:randomUUID(),name:'已复核试件表面',
        type:'point',points:[preview.positions.slice(0,3)],deliver:false}]
    })
    const v2=await submit(x,updated)
    assert.equal(v2.version,'V02')
    const seen=await checkFormal(call,'doctor',v2)
    await review(v2,'approved')
    const approved=results().at(-1)
    assert.equal(approved.locked,true)
    assert.equal(tasks()[1].status,'未开始')
    assert.equal(tasks()[1].inputArtifact.id,approved.id)
    assert.deepEqual(await pending(),[])
    assert.equal((await unlocks()).length,1)
    const model=await checkFormal(call,'cad',approved)
    assert.deepEqual(model,seen)
    return callback({...x,approved,model})
  },{includePrint:true,reviewPrint:true,separateCad:true,testDesigner,installPrinter,source:inspectA(files[0]),
    customCreate:(client,shared)=>prepare(client,shared,combined?[Buffer.from(zipSync(Object.assign({},...files.map(b=>unzipSync(b)))))]:files,beforeStart)})
}
