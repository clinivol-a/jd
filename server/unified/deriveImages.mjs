import {createHash,randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync,mkdtempSync,renameSync,rmSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {json,atomicJson,fail} from '../imaging/storage.mjs'
import {workingIndex,writeSeries} from '../imaging/workingSeries.mjs'
import {scope} from './reconstructionJobs.mjs'

const worker=fileURLToPath(new URL('../imaging/derive.py',import.meta.url))
const run=promisify(execFile)
const names={orient:'改变方向',organize:'组织图像',crop:'裁剪图像',denoise:'去噪影像'}
const pending=new Set()

export async function deriveImages(service,actor,{taskId,assetId,seriesId,operation:input}){
  const task=scope(service,actor,taskId,true)
  const imaging=service.imaging
  const load=()=>workingIndex(service,task,imaging.view(task.orderId,{schedule:false}))
  const index=load()
  const source=index.series?.find(s=>s.id===seriesId)
  if(index.id!==assetId||index.status!=='completed'||!source?.usable)fail('源影像已更新，请重新选择有效序列。',409)
  if(typeof input?.tool!=='string'||!Object.hasOwn(names,input.tool)||JSON.stringify(input).length>500)fail('请选择有效的影像操作。',422)
  // Requests for the same source and selection share one volume.
  const {tool,flip,min,max,start,end,stride,reverse}=input
  const operation=tool==='denoise'?{tool,median:input.median,radius:input.radius,diffusion:input.diffusion,
    edge:input.edge,iterations:input.iterations,rate:input.rate,post:input.post}
    :tool==='orient'?{tool,flip}:tool==='crop'?{tool,min,max}:{tool,start,end,stride,reverse}
  const key=JSON.stringify([service.directory,task.id])
  if(pending.has(key)||pending.size>=2)fail('正在处理影像，请稍后再试。',429)
  const directory=join(imaging.orderDirectory(task.orderId),index.id)
  const hash=createHash('sha256').update(JSON.stringify([taskId,assetId,seriesId,operation])).digest('hex')
  const existing=index.series.find(s=>s.derived?.key===hash)
  const send=s=>{const {file,...entry}=s;return {series:entry}}
  if(existing){
    if(statSync(join(directory,existing.file),{throwIfNoEntry:false})?.size!==4*existing.x*existing.y*existing.z)
      fail('派生序列数据不完整，请检查本机资源。',409)
    return send(existing)
  }
  const id='IS-'+randomUUID().replaceAll('-','')
  const scratch=mkdtempSync(join(directory,'.derive-'))
  const staged=[]
  pending.add(key)
  try{
    const request=join(scratch,'request.json'),result=join(scratch,'result.json')
    atomicJson(request,{id,sourceDirectory:directory,series:source,operation})
    try{await run(imaging.python,[worker,request],{timeout:120000,killSignal:'SIGKILL'})}
    catch{if(!existsSync(result))fail('影像处理服务未启动或已超时，请重试。',503)}
    const output=json(result)
    if(!output.ok)fail(output.error||'无法生成派生序列，请检查参数。',422)
    const current=scope(service,actor,taskId,true)
    const refreshed=load()
    if(current.orderId!==task.orderId||refreshed.id!==assetId||!refreshed.series.some(s=>s.id===seriesId))
      fail('源影像已更新，本次处理未应用。',409)
    const series=refreshed.series.filter(s=>s.derived)
    const row=output.series
    if(row?.id!==id||row.file!==id+'.f32'||!row.usable)fail('派生序列无效。',422)
    row.name=names[operation.tool]+' '+(series.length+1)
    row.derived={key:hash,sourceId:source.id,sourceName:source.name,operation}
    for(const [suffix,count] of [['.f32',row.x*row.y*row.z],['.preview',row.previewShape.reduce((a,b)=>a*b,1)]]){
      const path=join(scratch,id+suffix),dest=join(directory,id+suffix)
      if(statSync(path).size!==count*4)fail('派生影像写入不完整。',409)
      renameSync(path,dest)
      staged.push(dest)
    }
    writeSeries(service.directory,taskId,assetId,[...series,row])
    staged.length=0
    return send(row)
  }finally{
    pending.delete(key)
    for(const path of staged)rmSync(path,{force:true})
    rmSync(scratch,{recursive:true,force:true})
  }
}
