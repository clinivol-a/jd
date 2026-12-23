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
  const point=[23,22,7],a=await apply({tool:'dynamicGrow',point,tolerance:60})
  const {fileId}=a
  const lasso={axis:0,slice:7,points:[[20,20],[24,20],[24,24],[20,24]]}
  const first=await send({tool:'sliceBrush',mode:'preview',fileId,marks:[lasso],paint:false})
  assert.equal(first.mask.voxels,a.mask.voxels-25)
  await send({tool:'sliceBrush',mode:'preview',fileId,marks:[{...lasso,slice:-1}]},422)
  await send({tool:'eraseSphere',mode:'preview',fileId,marks:[{...lasso,projection:[0]}]},422)
  const drawn={tool:'isolate',fileId,marks:[{...lasso,slice:6},{...lasso,slice:8}]}
  assert.equal((await send({...drawn,mode:'preview'})).mask.voxels,50)
  const selected=await apply({...drawn,interpolate:true})
  assert.equal(selected.mask.voxels,75)
  const cut=await apply({tool:'sliceBrush',fileId,marks:drawn.marks,interpolate:true,threshold:[0,100]})
  assert.equal(cut.mask.voxels,a.mask.voxels-75)
  const maskCount=(await status()).masks.length
  const rebuilt=await apply({tool:'maskBoolean',fileId:cut.fileId,otherId:selected.fileId,method:'union',overwrite:true})
  assert.equal((await status()).masks.length,maskCount)
  assert.equal(rebuilt.mask.sha256,a.mask.sha256)
  const seed={axis:0,slice:7,diameter:2,points:[[23,22]]}
  const params={tool:'split',fileId:rebuilt.fileId,marks:[seed,{...seed,points:[[63,22]],remove:true}],influence:.5}
  await send({...params,marks:[seed],mode:'preview'},422)
  const split=await apply(params)
  assert.equal(split.mask.voxels+split.upperVoxels,a.mask.voxels)
  const joined=await apply({tool:'maskBoolean',fileId:split.fileId,otherId:split.secondId,method:'union'})
  assert.equal(joined.mask.sha256,a.mask.sha256)
  const overwritten=await apply({tool:'dynamicGrow',fileId:joined.fileId,point,lowTolerance:60,highTolerance:20,fillHoles:true,singleSlice:true})
  assert(overwritten.mask.voxels>0&&overwritten.mask.voxels<a.mask.voxels)
  const grown=await apply({tool:'grow',fileId:overwritten.fileId,point,neighbors:26,keepSource:true})
  assert.equal(grown.mask.sha256,overwritten.mask.sha256)
  console.log('Drawing, interpolation, threshold, replacement, seed split, hole fill and growth passed.')
}})
