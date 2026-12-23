import {createHash,randomUUID} from 'node:crypto'
import {mkdirSync,createWriteStream} from 'node:fs'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {fail} from './storage.mjs'
import {FILE_TOO_LARGE,ORDER_FILE_COUNT,ORDER_FILE_LIMIT,ORDER_UPLOAD_QUOTA} from '../../src/imaging/limits.mjs'

// Consume a sequence of length-bounded file parts, keeping only the current
// network chunk and the small UTF-8 header in memory.
export async function readProjectUpload(request) {
  const chunks=request[Symbol.asyncIterator]()
  let pending=Buffer.alloc(0)
  async function* take(size) {
    while(size>0) {
      if(!pending.length){
        const next=await chunks.next()
        if(next.done)fail('影像文件传输不完整，请重新选择。',422)
        pending=next.value
      }
      const part=pending.subarray(0,size)
      pending=pending.subarray(part.length)
      size-=part.length
      yield part
    }
  }
  const header=async size=>{
    const parts=[]
    for await(const part of take(size))parts.push(part)
    return Buffer.concat(parts)
  }
  const length=(await header(4)).readUInt32BE()
  if(!length||length>12*1024*1024)fail('影像文件列表无效。',413)
  let metadata
  try{metadata=JSON.parse((await header(length)).toString('utf8'))}catch{fail('影像文件列表损坏。')}
  const {parentTaskId,kind,files}=metadata||{}
  if(!['dicom','nifti'].includes(kind)||!Array.isArray(files)||!files.length||files.length>ORDER_FILE_COUNT)
    fail('请选择有效的 DICOM 序列或 NIfTI 影像。')
  let total=0
  for(const entry of files){
    const {name,size}=entry||{}
    if(typeof name!=='string'||!name.trim()||name.length>255||/[\x00-\x1f/\\]/.test(name)
      ||(kind==='nifti')!==/\.nii(?:\.gz)?$/i.test(name))
      fail('文件名称或医学影像格式不符合当前工程类型。')
    if(!Number.isSafeInteger(size)||size<=0)fail('影像文件为空。')
    if(size>ORDER_FILE_LIMIT)fail(FILE_TOO_LARGE,413)
    total+=size
  }
  if(total>ORDER_UPLOAD_QUOTA)fail('影像文件总量不得超过 8 GB。',413)
  if(request.headers['content-length']!==undefined&&Number(request.headers['content-length'])!==total+4+length)
    fail('影像文件大小与清单不一致。',422)
  const redact=kind==='dicom'&&metadata.redact?.enabled===true?{facility:metadata.redact.facility===true,dates:metadata.redact.dates===true}:undefined
  return {parentTaskId,kind,redact,title:files[0].name,async store(directory,actor,orderId,uploadedAt){
    mkdirSync(directory,{recursive:true,mode:0o700})
    const rows=[]
    for(const {name,size} of files){
      const id=randomUUID(),hash=createHash('sha256')
      async function* bytes(){for await(const part of take(size)){hash.update(part);yield part}}
      await pipeline(bytes(),createWriteStream(join(directory,id+'.bin'),{flags:'wx',mode:0o600}))
      const type=kind==='nifti'?(/\.gz$/i.test(name)?'application/gzip':'application/octet-stream'):/\.zip$/i.test(name)?'application/zip':'application/dicom'
      rows.push({id,name,size,type,sha256:hash.digest('hex'),purpose:'order',category:'imaging',linked:true,
        orderId,ownerId:actor.id,uploadedByName:actor.name,uploadedAt})
    }
    if(pending.length||!(await chunks.next()).done)fail('影像文件大小与清单不一致。',422)
    return rows
  }}
}
