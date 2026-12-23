import Module from 'manifold-3d'
import {stlModel} from './files.mjs'
import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const python=process.env.CV_IMAGING_PYTHON||fileURLToPath(new URL('../../.local/imaging-python/bin/python3',import.meta.url))
const wrapper=fileURLToPath(new URL('../imaging/mesh_wrap.py',import.meta.url))
function wrap(bytes,{detail,gap,protect,auto}){
 return new Promise((resolve,reject)=>{
  const child=execFile(python,[wrapper,detail,gap,Number(protect),...(auto?['auto']:[])],{encoding:'buffer',timeout:30000,maxBuffer:16*1024*1024},
   (error,out,err)=>{
    if(!error)return resolve(out)
    const msg=err?.toString().trim()
    reject(Object.assign(Error(msg&&msg.length<100?msg:'包裹失败，请检查网格或提高最小细节。'),{status:422}))
   })
  child.stdin.on('error',()=>{}).end(bytes)
 })
}
// Only allow position edits to existing welded vertices. Face order and
// connectivity stay bound to the checked, immutable source of this version.
function sculpt(bytes,data){
 const next=Buffer.from(data,'base64')
 if(bytes.length!==next.length||next.length!==84+50*next.readUInt32LE(80))invalid('画笔数据与源模型不一致。')
 const map=new Map()
 let changed=false
 for(let i=96;i<next.length;i+=50)for(let j=i;j<i+36;j+=12){
  const key=bytes.toString('hex',j,j+12),value=next.toString('hex',j,j+12)
  if(map.has(key)&&map.get(key)!==value)invalid('画笔修改导致网格出现裂缝。')
  map.set(key,value)
  changed ||= key!==value
 }
 if(!changed)invalid('尚未编辑网格。')
 return next
}
let ready
const invalid=(msg)=>{throw Object.assign(Error(msg),{status:422})}
export async function geometry(files,operation,edited){
 const {tool,value,axis,method}=operation
 const {Mesh,Manifold}=await(ready??=Module().then(m=>{m.setup();return m}))
 const dispose=[]
 const keep=m=>{dispose.push(m);return m}
 try{
 const solid=bytes=>{
  const {positions,indices}=stlModel(bytes,300000)
  const mesh=new Mesh({numProp:3,vertProperties:Float32Array.from(positions),triVerts:Uint32Array.from(indices)})
  mesh.merge()
  return keep(new Manifold(mesh))
 }
 const original=files[0].bytes
 const source=operation.brush?sculpt(original,edited):operation.wrap?await wrap(original,operation.wrap):original
 let wrapDetail
 if(operation.wrap?.auto){
  if(source.length<84||source.toString('ascii',0,8)!=='CV-WRAP1')invalid('未能读取自动包裹参数，请重试。')
  wrapDetail=source.readDoubleLE(8)
  if(!Number.isFinite(wrapDetail)||wrapDetail<.01||wrapDetail>100)invalid('自动包裹精度无效，请重试。')
 }
 let body=solid(source)
 const {min,max}=body.boundingBox(),center=min.map((n,i)=>(n+max[i])/2)
 const unit=[0,1,2].map(i=>+(i===axis)),vector=operation.vector??unit.map(n=>n*value)
 const local=keep(body.translate(center.map(n=>-n)))
 const world=m=>keep(keep(m).translate(center))
 if(tool==='编辑轮廓'){if(!operation.brush)body=world(local.trimByPlane(unit,value))}
 else if(tool==='移动')body=keep(body.translate(vector))
 else if(tool==='旋转')body=world(local.rotate(vector))
 else if(tool==='镜像操作')body=world(local.mirror(unit))
 else if(tool==='重新缩放'&&value>0)body=world(local.scale(operation.factors??value))
 else if(tool==='包裹操作'){if(!operation.wrap)body=keep(body.hull())}
 else if(tool==='光滑操作'&&Number.isInteger(value)&&value>=1&&value<=20){
  const mesh=body.getMesh(),p=mesh.vertProperties,f=mesh.triVerts,factor=operation.factor??.45
  for(let pass=0;pass<value;pass++){
   const sum=new Float64Array(p.length),count=new Uint32Array(p.length/3)
   for(let i=0;i<f.length;i++){
    const a=f[i],b=f[i%3===2?i-2:i+1]
    count[a]++
    for(let k=0;k<3;k++)sum[a*3+k]+=p[b*3+k]
   }
   for(let i=0;i<p.length;i++)if(count[Math.floor(i/3)])p[i]=(1-factor)*p[i]+factor*sum[i]/count[Math.floor(i/3)]
  }
  body=keep(new Manifold(mesh))
 }else if(tool==='减面操作'&&operation.tolerance){
  let reduced=body
  if(operation.edge){
   const {angle,passes}=operation.edge
   // Distinct normals on either side of a crease preserve property seams.
   reduced=keep(body.calculateNormals(0,angle))
   for(let i=1;i<=passes;i++)reduced=keep(reduced.simplify(operation.tolerance*i/passes))
   reduced=keep(reduced.setProperties(0,()=>{}))
  }else reduced=keep(body.simplify(operation.tolerance))
  if(reduced.numTri()>=body.numTri())invalid('当前公差无法继续减面。')
  body=reduced
 }else if(tool==='减面操作'&&value>0&&value<100){
  const target=body.numTri()*value/100
  let lo=0,hi=Math.max(...max.map((n,i)=>n-min[i]))*.2,best=body
  for(let i=0;i<10;i++){
   const mid=(lo+hi)/2,next=body.simplify(mid)
   if(next.numTri()>target)lo=mid
   else hi=mid
   if(next.numTri()&&Math.abs(next.numTri()-target)<Math.abs(best.numTri()-target)){if(best!==body)best.delete();best=next}
   else next.delete()
  }
  if(best===body)invalid('当前参数无法继续减面。')
  body=keep(best)
 }else if(tool==='3D 布尔操作'&&files.length>=2&&['add','subtract','intersect'].includes(method)){
  for(const f of files.slice(1))body=keep(body[method](solid(f.bytes)))
 }else if(tool!=='导入 STL')invalid('请检查操作参数或选择参与运算的模型。')
 const n=body.numTri()
 if(!n||n>300000||body.status()!=='NoError'||(operation.brush||operation.wrap)&&body.volume()<=0)invalid('结果为空、网格无效或超过 30 万面。')
 const {triVerts:f,vertProperties:p}=body.getMesh()
 const bytes=Buffer.alloc(84+50*n)
 bytes.writeUInt32LE(n,80)
 for(let i=0;i<n;i++){
  const offset=84+50*i,a=f[3*i]*3,b=f[3*i+1]*3,c=f[3*i+2]*3
  const normal=[0,1,2].map(k=>{const u=(k+1)%3,v=(k+2)%3;return (p[b+u]-p[a+u])*(p[c+v]-p[a+v])-(p[b+v]-p[a+v])*(p[c+u]-p[a+u])})
  const length=Math.hypot(...normal)||1
  for(let k=0;k<3;k++)bytes.writeFloatLE(normal[k]/length,offset+k*4)
  for(let j=0;j<9;j++)bytes.writeFloatLE(p[3*f[3*i+Math.floor(j/3)]+j%3],offset+12+j*4)
 }
 const bounds=body.boundingBox()
 return {bytes,wrapDetail,info:{vertices:body.numVert(),triangles:n,area:body.surfaceArea(),volume:body.volume(),bounds:[bounds.min,bounds.max]}}
 }catch(e){if(e.status)throw e;invalid('模型不是可运算的封闭实体，或本次运算失败。')}
 finally{for(const m of dispose.reverse())m.delete()}
}
