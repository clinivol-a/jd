import {readFileSync,lstatSync} from 'node:fs'
import {join,isAbsolute} from 'node:path'

// Only operators configure model files. Clients can select a registered ID, never a path.
export function segmentationModels(series){
 const folder=process.env.CV_SEGMENTATION_MODELS
 if(!folder||series.modality!=='CT')return []
 try{
  if(!isAbsolute(folder))throw Error()
  const rows=JSON.parse(readFileSync(join(folder,'models.json'),'utf8'))
  const keys=new Set()
  const models=[]
  for(const {id,name,target,offset,scale,channel=0} of rows){
   if(!/^[A-Za-z0-9_-]{1,60}$/.test(id)||keys.has(id)||typeof name!=='string'||!name.trim()||
    typeof target!=='string'||!Number.isFinite(offset)||!Number.isFinite(scale)||scale<=0||
    !Number.isInteger(channel)||channel<0)throw Error()
   keys.add(id)
   const files={}
   for(const resolution of [3,1.5]){
    const path=join(folder,id+'-'+resolution+'.onnx')
    if(lstatSync(path,{throwIfNoEntry:false})?.isFile())files[resolution]=path
   }
   if(Object.keys(files).length)models.push({value:'onnx:'+id,label:name,target,offset,scale,channel,files,
    resolutions:Object.keys(files).map(Number)})
  }
  return models
 }catch{throw Object.assign(Error('本地模型目录不可用，请检查模型配置。'),{status:503})}
}
