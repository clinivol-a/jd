import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {visibleIndex} from '../server/imaging/workingSeries.mjs'
import {storedFile} from '../server/unified/files.mjs'
import {withToolbarFixture} from './helpers/reconstructionToolbarFixture.mjs'

test('按确认的序列而非压缩包筛选，历史订单沿用原索引，过期引用不能回退至全部影像',()=>{
  const order={id:'order'}
  const task={id:'task',orderId:order.id,stage:0,assignee:'owner'}
  const service={state:{orders:[order],tasks:[task],files:[]}}
  const actor={id:'owner',role:'designer'}
  const series=['A','B','C'].map(id=>({id,usable:true,attachmentIds:[id==='C'?'second':'first']}))
  const index={orderId:order.id,id:'asset',status:'completed',series,defaultSeriesId:'B',attachments:[{id:'first'},{id:'second'}]}
  const visible=()=>visibleIndex(service,actor,task.id,index)
  assert.equal(visible(),index)
  order.imagingSelection={orderId:order.id,assetId:index.id,seriesIds:['A','C'],series:[series[0],series[2]]}
  assert.deepEqual(visible().series.map(s=>s.id),['A','C'])
  assert.equal(visible().defaultSeriesId,'A')
  assert.equal(visibleIndex(service,actor,undefined,index).series.length,2)
  assert.equal(visibleIndex(service,{role:'leader'},undefined,index).series.length,3)
  order.imagingSelection.assetId='superseded'
  assert.throws(visible,/组长确认/)
})

// Width in voxels through the centre of the middle plane, using the actual
// packed reconstruction mask, not the input label or a pre-made mesh.
function opening({data,mask:{shape:[x,y,z]}}){
  const bytes=Buffer.from(data,'base64')
  const offset=(Math.floor(z/2)*y+Math.floor(y/2))*x
  const set=i=>bytes[(offset+i)>>3]&(1<<((offset+i)%8))
  let right=Math.floor(x/2),left=right-1
  while(right<x&&!set(right))right++
  while(left>=0&&!set(left))left--
  assert.ok(right<x&&left>=0)
  return right-left-1
}

const directory=process.env.CLINIVOL_CT_PACKAGES
test('指定分包 A/C 真实重建、蒙版、标注、工程恢复与单成果提交',{skip:directory?false:'需提供 CLINIVOL_CT_PACKAGES 目录'},async t=>{
  const sourceFiles=['CliniVol-合成CT-分包1-序列AB.zip','CliniVol-合成CT-分包2-序列C.zip'].map(n=>join(directory,n))
  await withToolbarFixture(async({shared,task:{id:taskId,orderId},apiOrigin,headers,designer})=>{
    const request=async(path,body,status=200)=>{
      const r=await fetch(apiOrigin+'/api/admin/business/'+path,{headers:{...headers,'Content-Type':'application/json'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})})
      if(r.status!==status)assert.fail(path+' '+r.status+' '+await r.text())
      return r.json()
    }
    const raw=shared.imaging.view(orderId)
    const {id:assetId}=raw
    const [A,B,C]=[...raw.series].sort((a,b)=>a.name.localeCompare(b.name))
    assert.deepEqual([raw.attachments.length,raw.series.length,raw.instanceCount],[2,3,45])
    assert.deepEqual([A.name,B.name,C.name],['A - Original Hole','B - Large Hole','C - Small Hole'])
    shared.transaction(()=>{
      const {orders,tasks,projects}=shared.state
      const order=orders[0]
      order.imagingSelection=shared.imaging.confirmSelection(order,{id:'leader'},{imagingAssetId:assetId,selectedSeriesIds:[A.id,C.id]})
      order.imagingAssetId=assetId
      Object.assign(tasks[0],{status:'未开始',imagingAssetId:assetId})
      projects[0].taskIds.push('next')
      tasks.push({id:'next',stage:1,status:'未开始',orderId,projectId:order.projectId,upstreamId:taskId,version:1,review:[]})
    })
    const input=s=>({taskId,seriesId:s.id,assetId})
    const snapshot=(order=orderId,id=taskId)=>request('imaging?'+new URLSearchParams({orderId:order,taskId:id}))
    const status=(s,id=taskId)=>request('reconstruction-status?'+new URLSearchParams({taskId:id,seriesId:s.id}))
    const initial=await snapshot()
    assert.deepEqual(new Set(initial.series.map(s=>s.id)),new Set([A.id,C.id]))
    assert.equal(initial.instanceCount,30)
    assert.notEqual(initial.defaultSeriesId,B.id)
    await request('reconstruction-generate',input(A),409)
    assert.equal(shared.designerSnapshot(designer).tasks[0].status,'未开始')
    await request('task',{id:taskId,version:1,action:'start'})
    assert.equal(shared.designerSnapshot(designer).tasks[0].status,'进行中')
    await request('reconstruction-generate',input(B),409)
    await request('reconstruction-mask',{...input(B),mode:'read'},409)
    await request('reconstruction-derive',{...input(B),operation:{tool:'orient',flip:[true,false,false]}},409)
    await request('imaging-plane?'+new URLSearchParams({orderId,...input(B),axis:0,index:0}),null,409)
    const models=[],widths=[]
    for(const s of [A,C]){
      await request('reconstruction-generate',{...input(s),method:'auto'})
      for(let i=0;i<600&&shared.imaging.reconstructionJobs.size;i++)await delay(50)
      const {model,job}=await status(s)
      assert.ok(model,job?.error)
      const {fileId,reconstruction:r}=model
      assert.equal(r.seriesId,s.id)
      assert.deepEqual(r.sourceAttachments.map(a=>a.id),s.attachmentIds)
      const {bytes}=storedFile(shared,fileId)
      assert.equal(bytes.readUInt32LE(80),r.triangles)
      assert.equal(bytes.length,84+50*r.triangles)
      const mask=await request('reconstruction-mask',{...input(s),mode:'read',fileId,annotationRevision:0})
      assert.equal(mask.mask.sha256,r.mask.sha256)
      widths.push(opening(mask))
      const point=[96,100,104].map(offset=>bytes.readFloatLE(offset))
      const mark={type:'point',id:s.id,name:s.name,points:[point],deliver:true}
      const updated=await request('reconstruction-annotations',{taskId,fileId,annotationRevision:0,annotations:[mark]})
      models.push(updated.model)
      t.diagnostic([s.name,widths.at(-1)+' voxels',r.triangles+' triangles',bytes.length+' bytes'].join(' / '))
    }
    const [a,c]=models
    assert.ok(widths[0]>widths[1]&&widths[1]>0)
    assert.notEqual(a.key,c.key)
    assert.notEqual(a.reconstruction.mask.sha256,c.reconstruction.mask.sha256)
    assert.deepEqual((await status(A)).model,a)
    await request('reconstruction-mask',{...input(A),mode:'read',fileId:c.fileId,annotationRevision:1},409)
    const view={mode:'view',activeSeries:assetId+':'+C.id}
    await request('reconstruction-project-save',{taskId,view})
    const document=await request('reconstruction-project-export',{taskId,view,name:'确认序列工程'})
    const copy=await request('reconstruction-project-open',{parentTaskId:taskId,document})
    const restored=await request('reconstruction-project-resume',{parentTaskId:taskId,id:copy.id})
    assert.deepEqual(restored.view,view)
    assert.deepEqual((await snapshot(copy.id,copy.id)).series,initial.series)
    for(const [i,s] of [A,C].entries()){
      const {model}=await status(s,copy.id)
      assert.equal(model.key,models[i].key)
      assert.equal(model.annotations[0].seriesId,s.id)
      assert.equal(model.reconstruction.mask.sha256,models[i].reconstruction.mask.sha256)
    }
    assert.equal(shared.imaging.view(orderId).series.length,3)
    const selected={fileId:a.fileId,annotationRevision:a.annotationRevision}
    await request('reconstruction-submit',{id:taskId,version:shared.state.tasks[0].version,artifact:{id:'formal',version:'server',...selected,models:[selected]}})
    assert.equal(shared.state.tasks[0].status,'待审核')
    assert.equal(shared.state.artifacts[0].fileHash,a.key)
    assert.deepEqual(shared.state.artifacts[0].models.map(m=>m.fileId),[a.fileId])
    assert.deepEqual(shared.state.artifacts[0].annotations.map(m=>m.seriesId),[A.id])
  },{sourceFiles})
})
