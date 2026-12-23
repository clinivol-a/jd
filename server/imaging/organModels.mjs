import {readFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../../.local/organ-ai/',import.meta.url))
export const organPython=join(root,'venv/bin/python')
export const organWeights=join(root,'weights')

// Label order frozen to TotalSegmentator 2.18.0, CT "total" (117 classes).
// Groups always select labels in the source volume, never gray-level presets.
const range=(a,b)=>Array.from({length:b-a+1},(_,n)=>n+a)
const spinal=range(25,50), ribs=range(92,117), lungs=range(10,14)
const vascular=[...range(52,60),...range(62,68)]
const abdomen=[...range(1,9),18,19,20,21]
const rows=[]
function add(target,id,label,labels,task='total'){
 rows.push({target,value:'total:'+id,label,labels,task})
}
function individual(target,start,names){
 names.forEach((label,i)=>add(target,targetId(target)+'-'+(start+i),label,[start+i]))
}
const targetId=target=>['器官','腹部器官','肺叶','骨骼','血管','脊柱与肋骨','腹部大血管'].indexOf(target)+1
const abdominalNames=['脾脏','右肾','左肾','胆囊','肝脏','胃','胰腺','右肾上腺','左肾上腺']
const lobeNames=['左肺上叶','左肺下叶','右肺上叶','右肺中叶','右肺下叶']
const mainVessels=['下腔静脉','门静脉和脾静脉','左髂动脉','右髂动脉','左髂静脉','右髂静脉']
add('器官','liver','肝脏',[5])
add('器官','heart','心脏',[51])
add('器官','brain','脑',[90])
add('器官','lungs','双肺',lungs)
add('器官','kidneys','双肾',[2,3])
individual('器官',1,abdominalNames.slice(0,4))
individual('器官',6,abdominalNames.slice(5))
individual('器官',15,['食管','气管','甲状腺','小肠','十二指肠','结肠','膀胱','前列腺'])
individual('器官',79,['脊髓'])
add('腹部器官','abdomen','腹部器官组合',abdomen)
individual('腹部器官',1,abdominalNames)
individual('腹部器官',18,['小肠','十二指肠','结肠','膀胱'])
add('肺血管','pulmonary','肺动脉和肺静脉',[3,4],'lung_vessels')
add('肺血管','pulmonary-arteries','肺动脉',[3],'lung_vessels')
add('肺血管','pulmonary-veins','肺静脉',[4],'lung_vessels')
add('支气管','airways','气道树（含气管）',[1],'lung_vessels')
add('支气管','airways-wall','气道壁',[2],'lung_vessels')
add('肺叶','lobes','全部肺叶',lungs)
individual('肺叶',10,lobeNames)
add('皮肤','body','体表外轮廓',[1,2],'body')
add('骨骼','bones','骨骼组合',[...spinal,...range(69,78),91,...range(92,116)])
add('骨骼','skull','颅骨',[91])
individual('骨骼',69,['左肱骨','右肱骨','左肩胛骨','右肩胛骨','左锁骨','右锁骨','左股骨','右股骨','左髋骨','右髋骨'])
add('脊柱与肋骨','torso','脊柱与肋骨',[...spinal,...ribs])
add('脊柱与肋骨','spine','脊柱',spinal)
add('脊柱与肋骨','ribs','双侧肋骨',range(92,115))
individual('脊柱与肋骨',25,['骶骨','骶椎 S1',...['L5','T12','C7'].flatMap(s=>range(1,Number(s.slice(1))).reverse().map(i=>'椎骨 '+s[0]+i))])
individual('脊柱与肋骨',92,[...['左','右'].flatMap(s=>range(1,12).map(i=>s+'第 '+i+' 肋骨')),'胸骨','肋软骨'])
add('腹部大血管','abdominal-vessels','下腔、门脾及髂血管',range(63,68))
individual('腹部大血管',63,mainVessels)
add('腹部大血管','aorta','主动脉（扫描全段）',[52])
add('血管','vessels','主要血管组合',vascular)
individual('血管',52,['主动脉','肺静脉','头臂干','右锁骨下动脉','左锁骨下动脉','右颈总动脉','左颈总动脉','左头臂静脉','右头臂静脉'])
individual('血管',62,['上腔静脉',...mainVessels])

// FennecSeg limbs28 v0.1.0 labels are independent of the TotalSegmentator IDs.
function footModels(){
 try{
  const info=JSON.parse(readFileSync(join(root,'feet.json'),'utf8'))
  const folder=join(organWeights,'limbs28')
  if(info.runtime!=='0.4.0'||info.version!=='0.1.0'||statSync(join(folder,'model.json')).size!==2091||
   statSync(join(folder,'weights.safetensors')).size!==72018472)return []
  return [['foot','足骨',range(23,28)],['tarsals','跗骨',[23,24]],
   ['metatarsals','跖骨',[25,26]],['toes','趾骨',[27,28]]]
   .map(([id,label,labels])=>({value:'fennec:'+id,label,labels,target:'骨骼',task:'limbs28',resolutions:[1.5]}))
 }catch{return []}
}

export function organModels(series){
 if(series.modality!=='CT'||process.env.CV_ORGAN_AI==='off'||!statSync(organPython,{throwIfNoEntry:false})?.isFile())return []
 const feet=footModels()
 try{
  const installed=JSON.parse(readFileSync(join(root,'installed.json'),'utf8'))
  if(installed.version!=='2.18.0')return feet
  const ready=id=>{
   const files=Object.entries(installed.datasets[id]||{})
   return files.length===3&&files.every(([file,size])=>size>0&&statSync(join(organWeights,file),{throwIfNoEntry:false})?.size===size)
  }
  const fast=ready(297),fine=fast&&[291,292,293,294,295].every(ready)
  const modes={total:[...(fast?[3]:[]),...(fine?[1.5]:[])],
   lung_vessels:fast&&ready(117)?[1.5]:[],body:ready(299)?[1.5]:[]}
  return rows.filter(row=>modes[row.task].length).map(row=>({...row,resolutions:modes[row.task]})).concat(feet)
 }catch{return feet}
}
