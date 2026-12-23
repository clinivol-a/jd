import {createHash,createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto'
import {copyFileSync,createReadStream,existsSync,mkdirSync,readFileSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {workingIndex,writeSeries} from '../imaging/workingSeries.mjs'
import {ImagingService} from '../imaging/service.mjs'
import {atomicJson,fail,json} from '../imaging/storage.mjs'
import {readProjectUpload} from '../imaging/projectUpload.mjs'
import {assertTaskDesignAccess} from './designAccess.mjs'
import {taskExecutionReady} from './orderAssignment.mjs'
import {publicFile,storedFile} from './files.mjs'
import {reconstructionModels,verifyReconstructionSource} from './reconstruction.mjs'
import {reconstructionMask} from './reconstructionMasks.mjs'
import {isDemoReconstructionId} from '../../src/reconstruction/demoTasks.mjs'

const localId=id=>typeof id==='string'&&/^CVP-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
const sha=value=>createHash('sha256').update(value).digest('hex')
const repository=root=>join(root.directory,'reconstruction-projects')
const statePath=directory=>join(directory,'workspace.json')
const maxDocumentBytes=32*1024*1024
const resourceError=()=>fail('工程引用的本机源影像、模型或蒙版已缺失或损坏，请恢复原资源。',409)

function parentTask(root,actor,id,demoParent=false){
  if(!root.imaging||!root.directory)fail('工程文件服务尚未配置。',503)
  root.reload()
  root.actor(actor,'designer','projects:own')
  // Only a local workspace may use a catalog entry as its parent. Never
  // substitute it for a real task, even if their IDs were to collide.
  if(demoParent){
    if(!isDemoReconstructionId(id)||root.state.catalogMode==='linked-only'||root.state.tasks.some(t=>t.id===id)||
      process.env.NODE_ENV==='production'||process.env.VERCEL)fail('当前任务不支持重建演示。',403)
    assertTaskDesignAccess(root,actor,{stage:0})
    return
  }
  const task=root.state.tasks.find(t=>t.id===id&&t.stage===0&&t.assignee===actor.id)
  if(!task)fail('无此三维重建任务权限。',403)
  assertTaskDesignAccess(root,actor,task)
  if(!taskExecutionReady(root.state,task))
    fail('当前任务不可修改工程。',409)
  return task
}

function projectInfo(service) {
  const {project,orders}=service.state
  return {id:project.id,name:project.name,demo:project.demo,anonymous:project.anonymous,search:project.search,view:project.view,savedAt:project.savedAt,materials:orders[0].materials}
}

// Only imaging and engineering operations can receive this adapter. Its task
// and order are workspace-local projections for the existing reconstruction
// pipeline. It has neither a business write method nor a submission route.
export function reconstructionService(root,actor,id) {
  if(!localId(id))return root
  if(!root.directory||!root.imaging)fail('工程文件服务尚未配置。',503)
  const directory=join(repository(root),id)
  const local={
    directory,now:root.now,directoryProvider:root.directoryProvider,actor:root.actor.bind(root),
    reload(){
      let data
      try{data=json(statePath(directory))}catch{fail('本机工程不存在或无法读取。',404)}
      if(data.project?.id!==id||data.project.ownerId!==actor.id)fail('无此工程访问权限。',403)
      parentTask(root,actor,data.project.parentTaskId,data.project.demoParent)
      // The parent was checked above. Mirror its editable state in this local
      // projection, including projects saved before order status was required.
      data.orders[0].status='处理中'
      this.state=data
      return data
    },
    transaction(work){
      this.reload()
      const result=work()
      atomicJson(statePath(directory),this.state)
      return result
    },
    event(){/* Local computation does not generate order events. */},
  }
  const {project}=local.reload()
  local.imaging=new ImagingService(local)
  local.imaging.reconstructionJobs=root.imaging.reconstructionJobs??=new Map()
  // Save As shares only the immutable acquisition. Each reopened copy owns
  // its current objects, edits, masks and annotations in a separate directory.
  if(project.sourceId!==id){
    const source=reconstructionService(root,actor,project.sourceId)
    const sourceOrder=source.state.tasks.find(t=>t.id===project.sourceId)?.orderId
    if(!sourceOrder)resourceError()
    local.imaging.orderDirectory=()=>source.imaging.orderDirectory(sourceOrder)
    local.imaging.sources=()=>source.imaging.sources(sourceOrder)
    local.imaging.fingerprint=()=>source.imaging.fingerprint(sourceOrder)
    local.imaging.view=()=>{
      const index=source.imaging.view(sourceOrder,{schedule:false})
      if(index.id!==local.state.tasks[0].imagingAssetId||index.status!=='completed')resourceError()
      return {...index,orderId:id}
    }
  }
  return local
}

async function newWorkspace(root,actor,parentTaskId,name,initialize){
  const demoParent=isDemoReconstructionId(parentTaskId)
  const task=parentTask(root,actor,parentTaskId,demoParent)
  const hospitalId=task&&root.state.orders.find(o=>o.id===task.orderId)?.hospitalId
  const id='CVP-'+randomUUID(),directory=join(repository(root),id)
  mkdirSync(repository(root),{recursive:true,mode:0o700})
  mkdirSync(directory,{mode:0o700})
  const workspace={
    project:{id,name,parentTaskId,ownerId:actor.id,sourceId:id,view:{},demoParent},
    tasks:[{id,orderId:id,stage:0,status:'进行中',assignee:actor.id}],
    orders:[{id,hospitalId,materials:[]}],files:[],reconstructionAnnotations:{},
  }
  try{
    await initialize(workspace,directory,id)
    parentTask(root,actor,parentTaskId,demoParent)
    atomicJson(statePath(directory),workspace)
    return projectInfo({state:workspace})
  }catch(error){
    rmSync(directory,{recursive:true,force:true})
    throw error
  }
}

async function createProject(root,actor,req){
  const upload=await readProjectUpload(req)
  const {parentTaskId,kind,title}=upload
  const name=upload.redact?'匿名影像工程':title.replace(/\.(?:dcm|dicom|nii|nii\.gz|zip|7z|rar|tar(?:\.gz|\.bz2)?)$/i,'').slice(0,180)||'三维重建'
  return newWorkspace(root,actor,parentTaskId,name,async (state,directory,id)=>{
    state.files=await upload.store(join(directory,'files'),actor,id,new Date(root.now()).toISOString())
    if(kind==='dicom'&&(upload.redact||state.files.some(row=>/\.(7z|rar|tar(?:\.gz|\.bz2)?)$/i.test(row.name)))){
      const folder=join(directory,'files'),input=join(folder,'prepare.json'),output=join(folder,'result.json')
      atomicJson(input,{redact:upload.redact,files:state.files.map(({id,name})=>({id,name}))})
      try{
        const script=fileURLToPath(new URL('../imaging/projectDicom.py',import.meta.url))
        await promisify(execFile)(root.imaging.python,[script,folder],{timeout:180000,killSignal:'SIGKILL'})
      }catch{fail('\u5de5\u7a0b\u5f71\u50cf\u9884\u5904\u7406\u8d85\u65f6\u6216\u672c\u673a\u89e3\u6790\u4f9d\u8d56\u4e0d\u53ef\u7528\u3002',503)}
      const result=json(output)
      if(result.error)fail(result.error,422)
      state.files=state.files.map((row,i)=>({...row,...result.files[i]}))
      rmSync(input);rmSync(output)
    }
    await indexWorkspace(root,actor,state,directory,kind)
    state.project.anonymous=!!upload.redact
  })
}

async function indexWorkspace(root,actor,state,directory,kind){
  const {id}=state.project
  state.orders[0].materials=state.files.map(row=>({...publicFile(row),category:'imaging'}))
  atomicJson(statePath(directory),state)
  const service=reconstructionService(root,actor,id)
  await service.imaging.run(id)
  const index=service.imaging.view(id,{schedule:false})
  if(index.status!=='completed'||!index.series.length)fail(index.error||'未识别到有效影像序列。',422)
  if(index.series.some(s=>s.format!==(kind==='nifti'?'NIfTI':'DICOM')))fail('影像序列与工程类型不匹配。',422)
  state.tasks[0].imagingAssetId=index.id
  state.project.sourceDigest=await sourceDigest({service,task:state.tasks[0],index})
  state.project.search=[...new Set(index.series.flatMap(s=>[s.studyDate,s.modality,s.name]))].join(' ').slice(0,4096)
  state.project.view.activeSeries=index.id+':'+index.defaultSeriesId
  return {service,index}
}

// Use the same synthetic DICOM volume as the local doctor demo. Generate it
// inside the private workspace, then use the regular indexing and edit paths.
async function initializeDemo(root,actor,state,directory,id){
  const folder=join(directory,'phantom'),fileId=randomUUID(),target=join(directory,'files',fileId+'.bin')
  mkdirSync(join(directory,'files'),{mode:0o700})
  try{
    const script=fileURLToPath(new URL('../doctor/demo-imaging.py',import.meta.url))
    await promisify(execFile)(root.imaging.python,[script,folder],{timeout:30000,killSignal:'SIGKILL'})
    renameSync(join(folder,'complete-series.zip'),target)
  }catch{fail('合成 CT 初始化失败，请先运行 pnpm imaging:setup 并重试。',503)}
  finally{rmSync(folder,{recursive:true,force:true})}
  const bytes=readFileSync(target)
  state.files=[{id:fileId,name:'合成 CT.zip',type:'application/zip',size:bytes.length,sha256:sha(bytes),
    purpose:'order',category:'imaging',linked:true,orderId:id,ownerId:actor.id,uploadedByName:actor.name,uploadedAt:new Date(root.now()).toISOString()}]
  state.project.demo=true
  state.project.view.mode='segment'
  const {service,index}=await indexWorkspace(root,actor,state,directory,'dicom')
  atomicJson(statePath(directory),state)
  const base={taskId:id,assetId:index.id,seriesId:index.defaultSeriesId,library:true}
  const range={...base,revision:0,tool:'range',low:226,high:3071,filter:'all',minVoxels:50,style:{name:'演示蒙版',color:'#218E6D'}}
  const {previewId}=await reconstructionMask(service,actor,{...range,mode:'preview'})
  const {fileId:mask,revision}=await reconstructionMask(service,actor,{...range,mode:'apply',previewId})
  await reconstructionMask(service,actor,{...base,mode:'apply',revision,fileId:mask,tool:'compute',quality:'medium',style:{name:'演示模型'}})
  Object.assign(state,service.state)
  state.tasks[0].bench.past=[]
}

// The local server may receive simultaneous opens (e.g. two tabs). Publish
// only fully seeded workspaces. A failed first open is safe to retry.
function demoProject(root,actor,parentTaskId){
  parentTask(root,actor,parentTaskId,true)
  const openingDemos=root.imaging.openingDemos??=new Map()
  const pointer=join(repository(root),'demo-'+sha(JSON.stringify([actor.id,parentTaskId]))+'.json')
  if(openingDemos.has(pointer))return openingDemos.get(pointer)
  if(existsSync(pointer)){
    const {id}=json(pointer)
    if(!localId(id))resourceError()
    return resumeProject(root,actor,{id,parentTaskId})
  }
  // Leave a compute slot for interactive work when several examples are opened.
  const pending=Promise.allSettled([...openingDemos.values()])
    .then(()=>newWorkspace(root,actor,parentTaskId,'合成 CT · 三维重建演示',initializeDemo.bind(null,root,actor)))
    .then(project=>{
      atomicJson(pointer,{id:project.id})
      return project
    }).finally(()=>openingDemos.delete(pointer))
  openingDemos.set(pointer,pending)
  return pending
}

function resolveProject(root,actor,id){
  const service=reconstructionService(root,actor,id)
  const task=service===root?parentTask(root,actor,id):service.state.tasks[0]
  const parentTaskId=service.state.project?.parentTaskId||id
  service.imaging.scope(actor,task.orderId,{taskId:id})
  const index=service.imaging.view(task.orderId,{schedule:false})
  if(index.status!=='completed'||!index.series?.length)fail('工程源影像尚未就绪或已缺失。',409)
  return {service,task,parentTaskId,index:workingIndex(service,task,index)}
}

function maskPath(directory,taskId,jobId){
  if(!/^[a-f0-9]{64}$/.test(jobId))resourceError()
  return join(directory,'imaging','reconstruction',sha(taskId),jobId,'mask.bin')
}

async function checksum(path,expectedBytes){
  if(!path||statSync(path,{throwIfNoEntry:false})?.size!==expectedBytes)resourceError()
  const hash=createHash('sha256')
  try{for await(const chunk of createReadStream(path))hash.update(chunk)}catch{resourceError()}
  return hash.digest('hex')
}

// Pin each local workspace to the freshly indexed (or signed) volume. Check
// that baseline on reopen and export so even same-length damage is detected.
// Routine autosaves use the indexed identity without rescanning large volumes.
async function sourceDigest({service,task,index}){
  const files=service.imaging.sources(task.orderId)
  if(!files.length||files.length!==index.attachments.length)resourceError()
  for(const file of files)if(await checksum(file.path,file.size)!==file.sha256)resourceError()
  const directory=join(service.imaging.orderDirectory(task.orderId),index.id)
  const hashes=[]
  // Later edits must not invalidate a previously exported source snapshot.
  const original=index.series.filter(s=>!s.derived)
  for(const s of original){
    hashes.push(await checksum(join(directory,s.id+'.f32'),4*s.x*s.y*s.z))
    hashes.push(await checksum(join(directory,s.id+'.preview'),4*s.previewShape.reduce((n,x)=>n*x,1)))
  }
  const digest=sha(JSON.stringify([index.id,original,hashes]))
  const expected=service.state.project?.sourceDigest
  if(expected!==undefined&&expected!==digest)resourceError()
  return digest
}

async function checkDerived({service,task,index},entries){
  const directory=join(service.imaging.orderDirectory(task.orderId),index.id)
  for(const s of entries){
    if(!s.derived||!index.series.some(row=>row.id===s.id&&JSON.stringify(row)===JSON.stringify(s)))resourceError()
    if(await checksum(join(directory,s.file),s.x*s.y*s.z*4)!==s.volumeHash||
       await checksum(join(directory,s.id+'.preview'),s.previewShape.reduce((a,b)=>a*b,4))!==s.previewHash)resourceError()
  }
}

function workingModels({service,task}) {
  const models=reconstructionModels(service.state,task)
  const expected=new Set([task.reconstructionModelId,...Object.values(task.reconstructionModelIds||{})].filter(Boolean))
  if(models.length!==expected.size)fail('当前工作模型不完整，请重新读取。',409)
  return models
}

function verifyModel({service,task,index},model){
  const saved=storedFile(service,model.fileId)
  verifyReconstructionSource(service,task,saved,index)
  const {row}=saved
  if(row.sha256!==model.key||JSON.stringify(row.reconstruction)!==JSON.stringify(model.reconstruction))resourceError()
  if(!row.reconstruction)fail('模型缺少可恢复的源影像或重建参数。',409)
  const {mask,jobId}=row.reconstruction
  let path
  if(mask){
    path=maskPath(service.directory,task.id,jobId)
    if(statSync(path,{throwIfNoEntry:false})?.size!==mask.bytes||sha(readFileSync(path))!==mask.sha256)resourceError()
  }
  return {row,path}
}

// Preserve the undo chain of applied mask edits, including the annotations
// attached to those surfaces. Never copy unrelated task files or review data.
function maskHistory(context,models){
  const {service,task}=context
  const seen=new Set(models.map(m=>m.fileId))
  const history=[]
  const queue=[...models]
  for(const model of queue){
    const r=model.reconstruction
    for(const previous of [r.previousFileId,...(r.parentIds||[])]){
      if(!previous||seen.has(previous))continue
      seen.add(previous)
      const [prior]=reconstructionModels(service.state,{...task,reconstructionModelId:previous,reconstructionModelIds:{}})
      if(prior?.reconstruction?.seriesId!==r.seriesId)resourceError()
      verifyModel(context,prior)
      history.push(prior)
      queue.push(prior)
    }
  }
  return history
}

// Files can carry annotations and reconstruction parameters. Authenticate the
// complete document before using any external reference or editable metadata.
function signature(root,payload,create=false){
  const dir=repository(root),key=join(dir,'signing-key')
  if(create&&!existsSync(key)){
    mkdirSync(dir,{recursive:true,mode:0o700})
    writeFileSync(key,randomBytes(32),{flag:'wx',mode:0o600})
  }
  if(!existsSync(key))fail('请在保存此工程的本机服务中打开。',409)
  return createHmac('sha256',readFileSync(key)).update(JSON.stringify(payload)).digest('hex')
}

async function saveProject(root,actor,{taskId,view,name},exportFile){
  const context=resolveProject(root,actor,taskId)
  const {service,index,parentTaskId}=context
  if(!view||typeof view!=='object'||Array.isArray(view)||view.mode!==undefined&&!['ai','view','image','segment','file'].includes(view.mode))
    fail('工程工具分类或视图状态无效。',422)
  if(view.activeSeries&&!index.series.some(s=>index.id+':'+s.id===view.activeSeries))
    fail('当前序列与工程源影像不匹配，请重新选择。',409)
  if(exportFile&&(typeof name!=='string'||!name.trim()||name.length>180||/[\x00-\x1f/\\]/.test(name)))fail('请填写有效的工程文件名。')
  const models=workingModels(context)
  for(const model of models)verifyModel(context,model)
  const savedAt=new Date(root.now()).toISOString()
  const task=context.task; const snapshot={bench:task.bench?{masks:task.bench.masks,styles:task.bench.styles}:undefined,format:'CliniVol',version:1,parentTaskId,taskId,ownerId:actor.id,assetId:index.id,view,models,savedAt}
  if(exportFile){
    const extra=(task.bench?.masks||[]).map(id=>reconstructionModels(service.state,{...task,reconstructionModelId:id,reconstructionModelIds:{}})[0])
    for(const mask of extra)verifyModel(context,mask)
    const history=[...extra,...maskHistory(context,[...models,...extra])]
    const source=await sourceDigest(context)
    const derived=index.series.filter(s=>s.derived)
    await checkDerived(context,derived)
    parentTask(root,actor,parentTaskId,service.state.project?.demoParent)
    const payload={...snapshot,name:name.trim(),source,history,...(derived.length?{derived}:{})}
    const document={...payload,signature:signature(root,payload,true)}
    if(Buffer.byteLength(JSON.stringify(document))>maxDocumentBytes)fail('工程文件超出可保存大小。',413)
    return document
  }
  if(service===root){
    const directory=join(repository(root),'saves')
    mkdirSync(directory,{recursive:true,mode:0o700})
    atomicJson(join(directory,sha(JSON.stringify([actor.id,taskId]))+'.json'),snapshot)
  }else{
    service.transaction(()=>Object.assign(service.state.project,{view,savedAt}))
  }
  return {savedAt}
}

async function openProject(root,actor,{parentTaskId,document}){
  parentTask(root,actor,parentTaskId,isDemoReconstructionId(parentTaskId))
  if(document?.format!=='CliniVol')fail('无法识别此工程文件。',422)
  if(document.version!==1)fail('工程文件版本不兼容。',422)
  if(document.parentTaskId!==parentTaskId||document.ownerId!==actor.id)fail('工程与当前任务或登录账号不匹配。',403)
  const {signature:mac,...payload}=document
  if(typeof mac!=='string'||!/^[a-f0-9]{64}$/.test(mac)||!timingSafeEqual(Buffer.from(mac,'hex'),Buffer.from(signature(root,payload),'hex')))
    fail('工程文件完整性校验失败，请核对原文件及本机服务。',422)
  const context=resolveProject(root,actor,payload.taskId)
  if(context.parentTaskId!==parentTaskId||context.index.id!==payload.assetId||await sourceDigest(context)!==payload.source)resourceError()
  const {service,index}=context
  await checkDerived(context,payload.derived||[])
  return newWorkspace(root,actor,parentTaskId,payload.name,(state,directory,id)=>{
    Object.assign(state.project,{anonymous:service.state.project?.anonymous,search:service.state.project?.search,view:payload.view,savedAt:payload.savedAt,sourceDigest:payload.source,
      sourceId:service.state.project?.sourceId||payload.taskId})
    state.orders[0].materials=index.attachments.map(row=>({...publicFile(row),orderId:id,category:'imaging'}))
    // A reopened copy shares the full source store but inherits the original
    // order's confirmed series. Do not reintroduce other series from a ZIP.
    const selection=service.state.orders.find(o=>o.id===context.task.orderId)?.imagingSelection
    if(selection)state.orders[0].imagingSelection={...selection,orderId:id}
    const task=state.tasks[0]
    task.imagingAssetId=index.id
    if(payload.derived?.length)writeSeries(directory,id,index.id,payload.derived)
    task.bench=payload.bench
    task.reconstructionModelIds={}
    mkdirSync(join(directory,'files'),{mode:0o700})
    for(const model of payload.models){
      task.reconstructionModelId??=model.fileId
      task.reconstructionModelIds[model.fileId]=model.fileId
    }
    for(const model of [...payload.models,...payload.history]){
      const {row,path}=verifyModel(context,model)
      const {reconstruction}=row
      copyFileSync(join(service.directory,'files',row.id+'.bin'),join(directory,'files',row.id+'.bin'))
      if(path){
        const folder=join(directory,'imaging','reconstruction',sha(id),reconstruction.jobId)
        mkdirSync(folder,{recursive:true,mode:0o700})
        copyFileSync(path,join(folder,'mask.bin'))
      }
      state.files.push({...row,reconstruction,taskId:id,orderId:id})
      state.reconstructionAnnotations[row.id]={revision:model.annotationRevision,items:model.annotations.map(a=>({...a,taskId:id}))}
    }
  })
}

async function resumeProject(root,actor,input){
  const context=resolveProject(root,actor,input.id)
  if(context.parentTaskId!==input.parentTaskId)fail('工程与当前任务不匹配。',403)
  await sourceDigest(context)
  await checkDerived(context,context.index.series.filter(s=>s.derived))
  for(const model of workingModels(context))verifyModel(context,model)
  return projectInfo(context.service)
}

export async function reconstructionProjectCommand(root,actor,action,req){
  if(req.method!=='POST')fail('工程操作无效。',405)
  root.actor(actor,'designer','projects:own')
  if(action==='reconstruction-project-create')return createProject(root,actor,req)
  const chunks=[]
  let size=0
  for await(const chunk of req){
    size+=chunk.length
    if(size>maxDocumentBytes+4096)fail('工程文件过大。',413)
    chunks.push(chunk)
  }
  let input
  try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail('工程文件无法解析。',422)}
  if(!input||typeof input!=='object')fail('工程请求格式无效。')
  if(action==='reconstruction-project-demo')return demoProject(root,actor,input.parentTaskId)
  if(action==='reconstruction-project-open')return openProject(root,actor,input)
  if(action==='reconstruction-project-save'||action==='reconstruction-project-export')
    return saveProject(root,actor,input,action==='reconstruction-project-export')
  if(action==='reconstruction-project-resume'&&localId(input.id))return resumeProject(root,actor,input)
  fail('工程操作无效。',404)
}
