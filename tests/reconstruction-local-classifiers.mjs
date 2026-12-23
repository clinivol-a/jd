import {withMultiOrder} from './helpers/ct1221.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
await withMultiOrder(()=>{}, {bench:async ({call,input,status,run})=>{
 let revision=0
 const send=async args=>{
  const result=await call('engineer','reconstruction-mask',{...input,library:true,revision,...args})
  revision=result.revision??revision
  return result
 }
 const commit=async args=>{
  const preview=await send({...args,mode:'preview'})
  assert(preview.mask.voxels>0)
  const saved=await send({...args,mode:'apply',previewId:preview.previewId})
  const result=(await status()).masks.find(m=>m.fileId===saved.fileId)
  assert.equal(result.reconstruction.mask.sha256,preview.mask.sha256)
  console.log(args.tool,preview.algorithm,preview.mask.voxels,preview.device)
  return saved.fileId
 }
 const id=await commit({tool:'range',low:300,high:2200,filter:'all',minVoxels:4,style:{name:'训练标签'}})
 assert.deepEqual((await send({mode:'models'})).modelIds,[])
 const trained=await send({mode:'train',fileId:id})
 assert(trained.samples>4)
 assert.deepEqual((await send({mode:'models'})).modelIds,[id])
 for(const resolution of [3,1.5]){
  const predicted=await commit({tool:'ai',modelId:id,resolution})
  const mask=(await status()).masks.find(m=>m.fileId===predicted)
  assert.equal(mask.reconstruction.algorithm,'local-logistic-v1')
  assert.notEqual(predicted,id)
 }
 const assisted=await commit({tool:'assist',regions:[{label:'foreground',slice:7,nodes:[[18,19],[23,19],[23,22],[18,22]]}],foreground:[],background:[[2,2,7]]})
 const local=await commit({tool:'fill',fileId:assisted,fillMode:'local',points:[[44,22,7],[44,22,8]],erasures:[[44,22,8]],diameter:3,protect:true})
 const advanced=await commit({tool:'fill',fileId:local,fillMode:'global',gap:4,protect:true})
 assert.notEqual(advanced,local)
 assert.equal((await status()).masks.length,4)
 const original=process.env.CV_SEGMENTATION_MODELS
 try{
  // Synthetic logit graph only checks model dispatch, shape and class mapping.
  const folder=run.directory
  execFileSync(process.env.CV_IMAGING_PYTHON||'.local/imaging-python/bin/python',['-c',`
import onnx, sys
from onnx import helper as h
desc=lambda name:h.make_tensor_value_info(name,onnx.TensorProto.FLOAT,[1,1,'z','y','x'])
graph=h.make_graph([h.make_node('Identity',['x'],['scores'])],'fixture',[desc('x')],[desc('scores')])
onnx.save(h.make_model(graph,opset_imports=[h.make_opsetid('',17)],ir_version=9),sys.argv[1])
`,join(folder,'fixture-1.5.onnx')])
  writeFileSync(join(folder,'models.json'),JSON.stringify([{id:'fixture',name:'合成校验',offset:300,scale:100,target:'试件'}]))
  process.env.CV_SEGMENTATION_MODELS=folder
  const catalog=await send({mode:'models'})
  assert.deepEqual(catalog.pretrained[0].resolutions,[1.5])
  const id=await commit({tool:'ai',modelId:'onnx:fixture',resolution:1.5})
  assert.equal((await status()).masks.find(m=>m.fileId===id).reconstruction.algorithm,'local-onnx-v1')
 }finally{
  if(original)process.env.CV_SEGMENTATION_MODELS=original
  else delete process.env.CV_SEGMENTATION_MODELS
 }
 console.log('Task-local classifier, ONNX dispatch, lasso and fills passed')
}})
