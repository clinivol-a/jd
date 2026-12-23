import {withMultiOrder} from './helpers/ct1221.mjs'
import {submit,checkFormal} from './browser/reconstruction-ct-20261214.mjs'
import assert from 'node:assert/strict'
for(const combined of [false,true])await withMultiOrder(()=>{},{combined,bench:async x=>{
 const {status,call,input,review,tasks}=x
 let revision=0
 const send=async data=>{
  const r=await call('engineer','reconstruction-mask',{...input,library:true,revision,...data})
  revision=r.revision??revision
  return r
 }
 const add=async(i,fileId)=>{
  const args={tool:'range',low:300,high:2500,filter:'all',minVoxels:4,fileId,style:{name:'试件 '+i}}
  const p=await send({...args,mode:'preview'})
  assert(p.mask.voxels>0&&p.surface)
  return (await send({...args,mode:'apply',previewId:p.previewId})).fileId
 }
 assert.equal((await status()).models.length,0)
 const grow=await send({mode:'preview',tool:'grow',low:300,high:2500,point:[23,22,7]})
 assert(grow.mask.voxels>0)
 const ids=[]
 for(let i=1;i<=(combined?2:15);i++)ids.push(await add(i))
 assert.equal((await status()).masks.length,ids.length)
 const sample=(await status()).masks[0].reconstruction.mask
 assert.equal(sample.gray.min,1200)
 assert.equal(sample.gray.max,1200)
 const layer=await send({mode:'preview',tool:'grow',point:[23,22,7],singleSlice:true,fileId:ids[0]})
 assert(layer.mask.voxels>0&&layer.mask.voxels<grow.mask.voxels)
 const compute=async(fileId,quality='medium')=>(await send({mode:'apply',tool:'compute',quality,fileId,style:{name:'试件模型'}})).fileId
 const previousRevision=revision
 const a=await compute(ids[0])
 const late={...input,library:true,revision:previousRevision}
 assert.deepEqual(await call('engineer','reconstruction-mask',{...late,mode:'compute-progress'}),{completed:0})
 await call('engineer','reconstruction-mask',{...late,mode:'style',fileId:a,style:{visible:false}},409)
 const b=await compute(ids[1],'high')
 await compute(ids[0],'low')
 const derive=async(tool,value,axis=0,method='add')=>send({mode:'geometry',tool,ids:tool==='3D 布尔操作'?[a,b]:[a],value,axis,method})
 const c=(await derive('光滑操作',2)).fileId
 await derive('减面操作',50)
 await derive('编辑轮廓',0)
 if(!combined){
  for(const tool of ['移动','镜像操作','包裹操作','3D 布尔操作'])await derive(tool,2)
  const spin=await send({mode:'geometry',tool:'旋转',ids:[a],vector:[0,0,90]})
  const scaled=await derive('重新缩放',2)
  const models=(await status()).models
  const lengths=id=>{
    const {bounds}=models.find(m=>m.fileId===id).reconstruction
    return bounds[1].map((max,i)=>max-bounds[0][i])
  }
  const [x,y,z]=lengths(a)
  lengths(spin.fileId).forEach((n,i)=>assert(Math.abs(n-[y,x,z][i])<.001))
  lengths(scaled.fileId).forEach((n,i)=>assert(Math.abs(n-2*[x,y,z][i])<.001))
  console.log('verified rotation and scale',lengths(spin.fileId),lengths(scaled.fileId))
 }
 const newer=await add(1,ids[0])
 assert.equal((await status()).masks.find(m=>m.fileId===newer).reconstruction.maskVersion,2)
 await send({mode:'style',fileId:c,style:{name:'平滑试件',opacity:.8,color:'#449955'}})
 await send({mode:'delete',fileId:b})
 await send({mode:'undo'})
 assert((await status()).models.some(m=>m.fileId===b))
 await send({mode:'redo'})
 await send({mode:'delete',fileId:ids.at(-1)})
 assert.equal((await status()).masks.length,ids.length-1)
 await send({mode:'undo'})
 const data=(await send({mode:'fetch',fileId:c})).surface
 await send({mode:'geometry',tool:'导入 STL',ids:[],data})
 const taskId=input.taskId,view={mode:'view',activeSeries:input.assetId+':'+input.seriesId}
 const state=await status()
 console.log(combined,'masks',state.masks.length,'models',state.models.length)
 await call('engineer','reconstruction-project-save',{taskId,view})
 const document=await call('engineer','reconstruction-project-export',{taskId,view,name:'工作区复核'})
 const copy=await call('engineer','reconstruction-project-open',{parentTaskId:taskId,document})
 const restored=await call('engineer','reconstruction-status?taskId='+copy.id)
 assert.equal(restored.masks.length,ids.length)
 assert.equal(restored.models.length,state.models.length)
 await submit(x,state.models.find(m=>m.reconstruction.external),422)
 const v1=await submit(x,state.models.find(m=>m.fileId===a))
 await checkFormal(call,'doctor',v1)
 await review(v1,'returned')
 await x.start(0)
 const old=x.results().find(r=>r.id===v1.id)
 await send({mode:'style',fileId:a,style:{name:'退回后修改'}})
 const revised=(await derive('光滑操作',3)).fileId
 const v2=await submit(x,(await status()).models.find(m=>m.fileId===revised))
 assert.notEqual(v2.fileHash,v1.fileHash)
 const historical=x.results().find(r=>r.id===v1.id)
 assert.deepEqual(historical.models,old.models)
 assert.equal(historical.fileHash,v1.fileHash)
 console.log('external rejected, revised geometry, prior snapshot retained')
 const seen=await checkFormal(call,'doctor',v2)
 await review(v2,'approved')
 const approved=x.results().at(-1)
 assert.equal(tasks()[1].inputArtifact.id,approved.id)
 assert.deepEqual(await checkFormal(call,'cad',approved),seen)
 console.log('passed',combined,v1.version,v2.version)
}})
