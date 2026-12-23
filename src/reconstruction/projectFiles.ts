import {saveInFolder} from './saveInFolder'
import type {Task,WorkspaceMode} from '../App'
import {FILE_TOO_LARGE,ORDER_FILE_COUNT,ORDER_FILE_LIMIT,ORDER_UPLOAD_QUOTA} from '../imaging/limits.mjs'

export type ProjectView = {mode?:WorkspaceMode;activeSeries?:string;[key:string]:unknown}
export type LocalProject = {
  id:string
  name:string
  materials:NonNullable<Task['materials']>
  view:ProjectView
  search?:string
  demo?:boolean
  anonymous?:boolean
  preprocess?:boolean
  savedAt?:string
}
const maxDocumentBytes=32*1024*1024

// These requests never publish a business change or refresh the order tabs.
async function request<T>(action:string,data:unknown):Promise<T> {
  const binary=data instanceof Blob
  const response=await fetch('/api/admin/business/reconstruction-project-'+action,{
    method:'POST',credentials:'same-origin',
    headers:{'Content-Type':binary?'application/octet-stream':'application/json','X-CliniVol-Request':'1'},
    body:binary?data:JSON.stringify(data),
  })
  if(!response.headers.get('content-type')?.includes('application/json'))throw Error('工程文件服务未连接，请使用当前本地集成服务。')
  const result=await response.json()
  if(!response.ok)throw Error(result.error||'工程操作未完成，请重试。')
  return result
}

// Only the upload itself has a known length. Server-side indexing continues
// after the last byte and must not be reported as completed at that point.
function uploadProject(payload:Blob,progress:(percent:number)=>void):Promise<LocalProject> {
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest()
    xhr.open('POST','/api/admin/business/reconstruction-project-create')
    xhr.setRequestHeader('X-CliniVol-Request','1')
    xhr.setRequestHeader('Content-Type','application/octet-stream')
    xhr.responseType='json'
    xhr.upload.onprogress=e=>{if(e.lengthComputable&&e.total)progress(Math.floor(e.loaded*100/e.total))}
    xhr.upload.onload=()=>progress(100)
    xhr.onerror=xhr.onabort=()=>reject(Error('影像传输中断，请重试。'))
    xhr.onload=()=>{
      if(xhr.status>=200&&xhr.status<300&&xhr.response?.id)resolve(xhr.response)
      else reject(Error(xhr.response?.error||'工程文件服务未连接，请重试。'))
    }
    xhr.send(payload)
  })
}

export async function createLocalProject(parentTaskId:string,kind:'dicom'|'nifti',files:File[],progress?:(percent:number)=>void,redact?:{enabled:boolean;dates:boolean;facility:boolean}):Promise<LocalProject> {
  if(!files.length||files.length>ORDER_FILE_COUNT)throw Error('请一次选择 1 至 12000 个影像文件。')
  if(files.some(f=>f.size>ORDER_FILE_LIMIT))throw Error(FILE_TOO_LARGE)
  if(files.some(f=>!f.size))throw Error('影像文件为空，请重新选择。')
  if(files.reduce((n,f)=>n+f.size,0)>ORDER_UPLOAD_QUOTA)throw Error('影像文件总量不得超过 8 GB。')
  for(const {name} of files){
    if(kind==='nifti'?!/\.nii(?:\.gz)?$/i.test(name):/\.nii(?:\.gz)?$/i.test(name))
      throw Error(kind==='nifti'?'请选择 .nii 或 .nii.gz 文件。':'请选择 DICOM 文件或序列 ZIP。')
  }
  // File parts remain binary. A small length-prefixed manifest permits streaming
  // several thousand slices without loading a whole acquisition in JavaScript.
  const header=new TextEncoder().encode(JSON.stringify({parentTaskId,kind,redact,files:files.map(({name,size})=>({name,size}))}))
  const prefix=new ArrayBuffer(4)
  new DataView(prefix).setUint32(0,header.length)
  const payload=new Blob([prefix,header,...files])
  return progress?uploadProject(payload,progress):request('create',payload)
}

export async function openLocalProject(parentTaskId:string,file:File):Promise<LocalProject> {
  if(!/\.cvp$/i.test(file.name)||!file.size||file.size>maxDocumentBytes)throw Error('请选择有效的 .cvp 三维重建工程文件。')
  let document:unknown
  try{document=JSON.parse(await file.text())}catch{throw Error('工程文件无法解析，请检查文件完整性。')}
  return request('open',{parentTaskId,document})
}

export function openDemoProject(parentTaskId:string):Promise<LocalProject> {
  return request('demo',{parentTaskId})
}

export function resumeLocalProject(parentTaskId:string,id:string):Promise<LocalProject> {
  return request('resume',{parentTaskId,id})
}

export function saveProject(taskId:string,view:ProjectView):Promise<{savedAt:string}> {
  return request('save',{taskId,view})
}

export async function saveProjectAs(taskId:string,view:ProjectView,name:string,directory?:FileSystemDirectoryHandle):Promise<void> {
  const title=name.trim().replace(/\.cvp$/i,'').trim()
  if(!title||title.length>180||/[\x00-\x1f\\/:*?"<>|]/.test(title))throw Error('请填写有效的工程文件名。')
  const data=await request('export',{taskId,view,name:title})
  if(directory){await saveInFolder(directory,title+'.cvp',JSON.stringify(data));return}
  const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/octet-stream'}))
  const link=document.createElement('a')
  link.href=url
  link.download=title+'.cvp'
  document.body.append(link)
  try{link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
}
