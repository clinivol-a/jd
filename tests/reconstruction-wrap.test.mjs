import assert from 'node:assert/strict'
import test from 'node:test'
import {BoxGeometry, Group, Mesh} from 'three'
import {STLExporter} from 'three/addons/exporters/STLExporter.js'
import {geometry} from '../server/unified/benchGeometry.mjs'

// All fixtures and generated STL files stay in memory.
function filesFor(model){
 model.updateMatrixWorld()
 const data=new STLExporter().parse(model,{binary:true})
 return [{bytes:Buffer.from(data.buffer)}]
}
const box=(x,y,z)=>filesFor(new Mesh(new BoxGeometry(x,y,z)))
const wrap=(files,options)=>geometry(files,{tool:'包裹操作',wrap:{detail:.5,gap:.5,protect:true,...options}})

test('自动包裹适配大模型，手动参数严格执行，按预览精度重算的 STL 完全相同',async()=>{
 const files=box(260,110,95)
 await assert.rejects(wrap(files,{}),/包裹网格过密/)
 const preview=await wrap(files,{auto:true})
 assert(preview.wrapDetail>.5)
 assert.equal(preview.wrapDetail,Number(preview.wrapDetail.toFixed(2)))
 assert(preview.info.triangles>12&&preview.info.triangles<=300000)
 const saved=await wrap(files,{detail:preview.wrapDetail})
 assert(preview.bytes.equals(saved.bytes))
 assert.deepEqual(preview.info,saved.info)
})

test('自动包裹保留小模型原有精度，凸包仍须显式选择',async()=>{
 const files=box(32,12,8)
 const result=await wrap(files,{auto:true,protect:false})
 assert.equal(result.wrapDetail,.5)
 assert(result.bytes.equals((await wrap(files,{protect:false})).bytes))
 const hull=await geometry(files,{tool:'包裹操作'})
 assert.equal(hull.info.triangles,12)
 assert(result.info.triangles>hull.info.triangles)
})

test('仅面数超限时提高最小细节，不改变手动请求',async()=>{
 const files=box(100,80,4)
 await assert.rejects(wrap(files,{}),/包裹结果超过/)
 const result=await wrap(files,{auto:true})
 assert(result.wrapDetail>.5&&result.info.triangles<=300000)
})

test('细杆阵列的实际面数超过估计时自动重试，保存使用重试后的精度',async()=>{
 // At 0.5 mm every rod lands on a grid line. The estimated face count
 // fits, but the sampled surface has more than 300,000 triangles.
 const rods=new Group()
 for(let i=0;i<150;i++){
  const rod=new Mesh(new BoxGeometry(75,.15,.15))
  rod.position.set(0,i%15,Math.floor(i/15))
  rods.add(rod)
 }
 const files=filesFor(rods)
 await assert.rejects(wrap(files,{gap:0}),/包裹结果超过/)
 const result=await wrap(files,{auto:true,gap:0})
 assert(result.wrapDetail>.5&&result.info.triangles<=300000)
 assert(result.bytes.equals((await wrap(files,{gap:0,detail:result.wrapDetail})).bytes))
})
