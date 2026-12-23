import {withMultiOrder} from './helpers/ct1221.mjs'
import assert from 'node:assert/strict'
await withMultiOrder(()=>{}, {bench:async({input,call,status})=>{
  let revision=0
  const send=async (args,code=200)=>{
    const result=await call('engineer','reconstruction-mask',{...input,library:true,revision,...args},code)
    if(code===200)revision=result.revision??revision
    return result
  }
  const apply=async(args)=>{
    const initial=await status()
    const p=await send({...args,mode:'preview'})
    assert(p.mask.voxels>0&&p.surface&&p.data&&p.previewId)
    assert.deepEqual((await status()).masks,initial.masks)
    const r=await send({...args,mode:'apply',previewId:p.previewId})
    const current=await send({mode:'fetch',fileId:r.fileId})
    assert.equal(current.mask.sha256,p.mask.sha256)
    console.log(args.tool,p.mask.voxels)
    return {...r,...p}
  }
  const point=[23,22,7]
  const a=await apply({tool:'dynamicGrow',point,tolerance:60})
  const b=await apply({tool:'eraseSphere',fileId:a.fileId,point,radius:3})
  assert(b.mask.voxels<a.mask.voxels)
  const c=await apply({tool:'sliceBrush',fileId:b.fileId,point:[44,22,7],first:6,last:8,paint:true,radius:2})
  assert(c.mask.voxels>b.mask.voxels)
  const d=await apply({tool:'isolate',fileId:c.fileId,point:[44,22,7]})
  assert.equal(d.mask.voxels,c.mask.voxels-b.mask.voxels)
  await send({mode:'preview',tool:'maskBoolean',fileId:c.fileId,otherId:c.fileId,method:'union'},422)
  const sub=await apply({tool:'maskBoolean',fileId:c.fileId,otherId:d.fileId,method:'subtract'})
  assert.equal(sub.mask.sha256,b.mask.sha256)
  const count=(await status()).masks.length
  const halves=await apply({tool:'split',fileId:sub.fileId,axis:0,cut:44})
  assert.equal(halves.mask.voxels+halves.upperVoxels,sub.mask.voxels)
  assert.equal((await status()).masks.length,count+2)
  await send({mode:'undo'})
  assert.equal((await status()).masks.length,count)
  await send({mode:'redo'})
  const joined=await apply({tool:'maskBoolean',fileId:halves.fileId,otherId:halves.secondId,method:'union'})
  assert.equal(joined.mask.sha256,sub.mask.sha256)
  const taskId=input.taskId,view={mode:'segment',activeSeries:input.assetId+':'+input.seriesId}
  const document=await call('engineer','reconstruction-project-export',{taskId,view,name:'分割复核'})
  const copy=await call('engineer','reconstruction-project-open',{parentTaskId:taskId,document})
  const restored=await call('engineer','reconstruction-status?taskId='+copy.id)
  assert.equal(restored.masks.length,(await status()).masks.length)
  console.log('Split round trip, undo and project reload passed.')
}})
