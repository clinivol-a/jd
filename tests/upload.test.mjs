import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {checkStorage} from '../scripts/storage-check.mjs'
import {imagingHttp} from '../server/imaging/http.mjs'

test('sales archive flush uses a writable handle even on hosts permitting read-only fsync',async t=>{
  const handles=new Map()
  let merged=false
  const {openSync,closeSync,fsyncSync}=fs
  t.mock.method(fs,'openSync',(path,flags,...args)=>{
    const fd=openSync(path,flags,...args)
    if(String(path).endsWith('.partial'))handles.set(fd,flags)
    return fd
  })
  t.mock.method(fs,'closeSync',fd=>{handles.delete(fd);return closeSync(fd)})
  t.mock.method(fs,'fsyncSync',fd=>{
    if(handles.has(fd)){assert.equal(handles.get(fd),'r+');merged=true}
    return fsyncSync(fd)
  })
  syncBuiltinESMExports()
  try{assert.equal(await checkStorage(),15);assert.ok(merged)}
  finally{t.mock.restoreAll();syncBuiltinESMExports()}
})

test('archive errors retain stage and OS code without exposing private paths',async()=>{
  const uploads={complete(){throw Object.assign(Error('/private/path/image.zip'),{code:'EPERM',syscall:'fsync'})}}
  await assert.rejects(imagingHttp({imaging:{},uploads},{},'uploads/example/complete',{method:'POST'},{}),e=>{
    assert.match(e.message,/合并归档.*EPERM.*fsync/)
    assert.doesNotMatch(e.message,/private|image.zip/)
    return true
  })
})

import {Writable} from 'node:stream'
import {join} from 'node:path'
import {ImagingService} from '../server/imaging/service.mjs'
import {createArtifactManager} from '../scripts/local-artifacts.mjs'

test('four stalled preview responses do not starve the three MPR views',async()=>{
 await createArtifactManager().withRun('mpr-queue',async({directory})=>{
  const imaging=new ImagingService({directory,now:Date.now})
  const series={x:4,y:3,z:2,id:'s',file:'IS-'+'1'.repeat(32)+'.f32'}
  const dir=join(imaging.orderDirectory('o'),'asset')
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(join(dir,series.file),Buffer.from(Float32Array.from({length:24},(_,i)=>i).buffer))
  imaging.scope=()=>{}
  imaging.view=()=>({id:'asset',series:[series],status:'completed'})
  const stream=async(axis,sink)=>{
   const params=new URLSearchParams({orderId:'o',assetId:'asset',seriesId:'s',axis,index:1})
   sink.setHeader=()=>{}
   await imaging.streamPlane({id:'test'},params,sink)
  }
  const drains=[]
  const stalled=Array.from({length:4},()=>stream(0,new Writable({highWaterMark:1,write(_,enc,cb){drains.push(cb)}})))
  const read=async axis=>{
   const parts=[]
   await stream(axis,new Writable({write(chunk,enc,cb){parts.push(chunk);cb()}}))
   const b=Buffer.concat(parts)
   return Array.from(new Float32Array(b.buffer,b.byteOffset,b.length/4))
  }
  try{
   for(let i=0;i<300&&drains.length<4;i++)await new Promise(resolve=>setTimeout(resolve,10))
   assert.equal(drains.length,4)
   const results=await Promise.allSettled([0,1,2].map(read))
   assert.deepEqual(results.map(r=>r.reason?.message||'ok'),['ok','ok','ok'])
   assert.deepEqual(results.map(r=>r.value),[[12,13,14,15,16,17,18,19,20,21,22,23],[16,17,18,19,4,5,6,7],[13,17,21,1,5,9]])
  }finally{
   drains.forEach(cb=>cb())
   await Promise.all(stalled)
   imaging.close()
  }
 })
})

test('abandoned MPR reads leave the queue and never occupy another slot',async()=>{
 await createArtifactManager().withRun('mpr-cancel',async({directory})=>{
  const imaging=new ImagingService({directory})
  const permits=await Promise.all(Array.from({length:4},()=>imaging.acquirePlane()))
  const responses=Array.from({length:32},()=>new Writable())
  const pending=responses.map(r=>imaging.acquirePlane(r))
  responses.forEach(r=>r.destroy())
  assert.ok((await Promise.all(pending)).every(r=>r===null))
  assert.equal(imaging.planeWaiters.length,0)
  const read=imaging.acquirePlane()
  permits[0]();permits[0]()
  const release=await read
  assert.equal(imaging.planeJobs,4)
  release()
  permits.forEach(done=>done())
  assert.equal(imaging.planeJobs,0)
  imaging.close()
 })
})
