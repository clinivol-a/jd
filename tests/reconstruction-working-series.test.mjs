import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {withToolbarFixture} from './helpers/reconstructionToolbarFixture.mjs'

test('派生序列串联后可重建、读蒙版、另存、恢复，且不覆盖订单源影像',async()=>{
 await withToolbarFixture(async({apiOrigin,headers,task,shared,directory})=>{
  const request=async(path,body,expected=200)=>{
    const response=await fetch(apiOrigin+'/api/admin/business/'+path,{
      headers:{...headers,'Content-Type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})
    })
    if(response.status!==expected)assert.fail(path+' '+response.status+' '+await response.text())
    return response.headers.get('content-type')?.includes('json')?response.json():Buffer.from(await response.arrayBuffer())
  }
  const {id:taskId,orderId}=task
  const order=await request('imaging?orderId='+orderId)
  const {id:assetId,defaultSeriesId:seriesId}=order
  const workspace={orderId,taskId,assetId}
  const snapshot=w=>request('imaging?'+new URLSearchParams({orderId:w.orderId,taskId:w.taskId}))
  const plane=(w,id,index=0)=>request('imaging-plane?'+new URLSearchParams({...w,seriesId:id,axis:0,index}))
  const base=join(shared.imaging.orderDirectory(orderId),assetId)
  const immutable=['manifest.json',seriesId+'.f32',seriesId+'.preview'].map(name=>join(base,name))
  const original=immutable.map(path=>readFileSync(path))
  const derive=async(id,operation)=>(
    await request('reconstruction-derive',{taskId,assetId,seriesId:id,operation})
  ).series

  const crop={tool:'crop',min:[10,6,1],max:[57,54,6]}
  const flip={tool:'orient',flip:[true,false,false]}
  const thin={tool:'organize',start:0,end:5,stride:2,reverse:true}
  const cropped=await derive(seriesId,crop)
  const flipped=await derive(cropped.id,flip)
  const organized=await derive(flipped.id,thin)
  assert.deepEqual([cropped,flipped,organized].map(s=>s.derived.sourceId),[seriesId,cropped.id,flipped.id])
  assert.deepEqual([cropped,flipped,organized].map(s=>s.derived.operation),[crop,flip,thin])
  assert.deepEqual([organized.x,organized.y,organized.z,organized.spacing],[48,49,3,[.75,.75,2.5]])
  assert.equal((await derive(flipped.id,thin)).id,organized.id)
  assert.equal((await derive(seriesId,{max:crop.max,...crop,extra:true})).id,cropped.id)
  await request('reconstruction-derive',{taskId,assetId,seriesId,operation:{...crop,max:[64,54,6]}},422)
  await request('reconstruction-derive',{taskId,assetId:'stale',seriesId,operation:crop},409)
  const all=await snapshot(workspace)
  assert.deepEqual(all.series,[...order.series,cropped,flipped,organized])
  assert.deepEqual(await request('imaging?orderId='+orderId),order)
  await request('imaging-plane?'+new URLSearchParams({orderId,assetId,seriesId:organized.id,axis:0,index:0}),null,409)

  // Crop, flip X, then reverse the selected layers. The first retained plane
  // maps to source slice 5 and starts at source column 57, row 6.
  const first=await plane(workspace,organized.id)
  const src=await plane(workspace,seriesId,5)
  assert.equal(first.length,48*49*4)
  for(let y=0;y<49;y++)for(let x=0;x<48;x++){
    assert.equal(first.readFloatLE((y*48+x)*4),src.readFloatLE(((y+6)*64+57-x)*4))
  }
  const preview=await request('imaging-volume-preview?'+new URLSearchParams({...workspace,seriesId:organized.id}))
  assert.equal(preview.length,first.length*3)
  assert.deepEqual(preview.subarray(0,first.length),first)

  const input={taskId,assetId,seriesId:organized.id}
  const status=id=>request('reconstruction-status?'+new URLSearchParams({taskId:id,seriesId:organized.id}))
  const started=await request('reconstruction-generate',{...input,method:'auto'})
  assert.equal(started.job.status,'processing')
  for(let i=0;i<500&&shared.imaging.reconstructionJobs.size;i++)await delay(50)
  const {model,job}=await status(taskId)
  assert.ok(model,job?.error)
  const recon=model.reconstruction
  assert.ok(recon.triangles>0)
  assert.equal(recon.seriesId,organized.id)
  assert.deepEqual(recon.sourceShape,[48,49,3])
  assert.deepEqual(recon.affine,[[-.75,0,0,42.75],[0,.75,0,4.5],[0,0,-2.5,6.25],[0,0,0,1]])
  assert.equal(recon.mask.voxels,(46*47-8*8)*3)
  const mask={...input,mode:'read',fileId:model.fileId,annotationRevision:model.annotationRevision}
  const current=await request('reconstruction-mask',mask)
  assert.equal(current.mask.sha256,recon.mask.sha256)

  const view={mode:'image',activeSeries:assetId+':'+organized.id}
  await request('reconstruction-project-save',{taskId,view})
  const exported=await request('reconstruction-project-export',{taskId,view,name:'合成影像副本'})
  const path=join(directory,'derived.cvp')
  writeFileSync(path,JSON.stringify(exported))
  const reopen=()=>({parentTaskId:taskId,document:JSON.parse(readFileSync(path,'utf8'))})
  const copy=await request('reconstruction-project-open',reopen())
  assert.notEqual(copy.id,taskId)
  assert.deepEqual(copy.view,view)
  const local={taskId:copy.id,orderId:copy.id,assetId}
  assert.deepEqual((await snapshot(local)).series,all.series)
  assert.deepEqual(await plane(local,organized.id),first)
  assert.equal((await status(copy.id)).model.key,model.key)
  assert.equal((await request('reconstruction-mask',{...mask,taskId:copy.id})).data,current.data)

  const filter={...mask,taskId:copy.id,mode:'preview',tool:'maskFilter',filter:'median'}
  const filtered=await request('reconstruction-mask',filter)
  assert.notEqual(filtered.mask.sha256,current.mask.sha256)
  const applied=await request('reconstruction-mask',{...filter,mode:'apply',previewId:filtered.previewId})
  assert.notEqual(applied.fileId,model.fileId)
  const edited=(await status(copy.id)).model.reconstruction
  assert.equal(edited.mask.sha256,filtered.mask.sha256)
  assert.deepEqual(edited.affine,recon.affine)
  assert.equal(edited.seriesId,organized.id)
  assert.equal((await request('reconstruction-mask',mask)).data,current.data)
  await request('reconstruction-mask',{...mask,taskId:copy.id,mode:'restore',fileId:applied.fileId})
  assert.equal((await status(copy.id)).model.key,model.key)

  // An additional derivative belongs only to the local copy, even though
  // its immutable source is shared with the order.
  const localChange={...input,taskId:copy.id,operation:flip}
  const extra=await request('reconstruction-derive',localChange)
  assert.ok((await snapshot(local)).series.some(s=>s.id===extra.series.id))
  assert.deepEqual((await snapshot(workspace)).series,all.series)
  assert.deepEqual(await request('imaging?orderId='+orderId),order)
  immutable.forEach((path,i)=>assert.deepEqual(readFileSync(path),original[i]))

  // A same-size byte change must invalidate both volume and preview references.
  for(const suffix of ['.f32','.preview']){
    const file=join(base,organized.id+suffix)
    const originalBytes=readFileSync(file),corrupt=Buffer.from(originalBytes)
    corrupt[0]^=1
    writeFileSync(file,corrupt)
    try {
      await request('reconstruction-project-open',reopen(),409)
      await request('reconstruction-project-resume',{parentTaskId:taskId,id:copy.id},409)
    } finally {
      writeFileSync(file,originalBytes)
    }
  }

  shared.transaction(()=>{shared.state.tasks[0].status='待审核'})
  await request('reconstruction-derive',{...input,operation:flip},409)
  await request('reconstruction-derive',localChange,409)
 })
})
