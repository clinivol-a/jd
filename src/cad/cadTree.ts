import type {CadFeature,CadObject,CadProject} from './cadProject'
import type {GeometryValues} from './medicalGeometry'
import type {MedicalGeometry} from './medicalMesh'
import type {MedicalParameter} from './medicalCatalog'
import {parseGeometryPoints} from './medicalGeometry'
import {medicalPatternPresets} from './medicalPatterns'

const propertyNumber=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:3,useGrouping:false})
const formatPropertyNumber=(value:number)=>propertyNumber.format(Number(value.toFixed(3))||0)
/** Read-only summaries; full precision and geometry remain in the saved recipe. */
export function medicalPropertyValue(parameter:MedicalParameter,values:GeometryValues,context:{objects?:Pick<CadObject,'id'|'name'>[];holes?:{id:string}[]}={}):string{
 const value=values[parameter.id]
 if(value===undefined||value==='')return '—'
 const points=()=>{try{return parseGeometryPoints(value)}catch{return undefined}}
 if(parameter.input==='pattern'){
  const preset=medicalPatternPresets.find(p=>p.id===values._patternSource||p.pattern===value)
  const name=String(values._patternName||preset?.name||(String(value).startsWith('mask:')?'图像轮廓':'自定义轮廓'))
  if(String(value).startsWith('mask:'))return name
  const count=points()?.length
  return count?`${name} · ${count} 点`:name
 }
 if(parameter.input==='hole'){
  const index=context.holes?.findIndex(h=>h.id===value)??-1
  return index>=0?`孔 ${index+1}`:'未关联孔位'
 }
 if(['curve','points','vector'].includes(parameter.input||'')){
  const object=context.objects?.find(o=>o.id===value)
  if(object)return object.name
  const parsed=points()
  if(!parsed?.length)return '坐标需检查'
  if(parameter.input==='curve'||parsed.length>1)return `${parsed.length} 个控制点`
  return `(${parsed[0].map(formatPropertyNumber).join(', ')})${parameter.input==='points'?' mm':''}`
 }
 if(parameter.kind==='number'||typeof value==='number'){
  const number=Number(value)
  return Number.isFinite(number)?formatPropertyNumber(number)+(parameter.unit?' '+parameter.unit:''):'数值需检查'
 }
 return String(value)
}
const creation=new Set(['fit-body','repair-body','insole','plate-body','plate-path','zone','trunk-zone','dental-zone','marker','attachment','guide-sleeve','mirror-reference','surface-repair','direction','guide-axis','adjust-contour','foot-outline','defect-boundary','dental-edge'])
export function objectFeatureGroups(project:CadProject,objectId:string){
 const groups=new Map<string,CadFeature[]>()
 for(const feature of project.features){if(feature.parameters?._removed||feature.objectId!==objectId||!feature.tool.startsWith('medical:'))continue;const tool=feature.tool.slice(8);if(creation.has(tool))continue
  const name=['hollow','opening'].includes(tool)?'透气镂空':tool==='strap'?'固定结构':tool==='label'?'图案标签':['guide-hole','fixation-hole','guide-fixation'].includes(tool)?'孔位':undefined
  if(name)groups.set(name,[...(groups.get(name)||[]),feature])
 }
 return [...groups].map(([name,features])=>({name,features}))
}
export function recipeStepForFeature(project:CadProject,object:CadObject,feature:CadFeature){
 if(feature.parameters?._removed)return
 if(feature.tool==='medical:hollow'&&feature.parameters?._featureId){
  const steps=object.medical?.steps
  const index=steps?.findIndex(step=>step.tool==='hollow'&&step.values._featureId===feature.parameters._featureId)
  return steps&&index!==undefined&&index>=0?{step:steps[index],index}:undefined
 }
 if(feature.parameters?._patternId)return object.medical?.steps?.map((step,index)=>({step,index})).find(s=>s.step.values._patternId===feature.parameters._patternId)
 const tool=feature.tool.replace(/^medical:/,''),ordinal=project.features.filter(f=>!f.parameters?._removed&&f.objectId===object.id&&f.tool===feature.tool).findIndex(f=>f.id===feature.id)
 return object.medical?.steps?.map((step,index)=>({step,index})).filter(s=>s.step.tool===tool)[ordinal]
}
/** Change parameters through the existing thickness/recipe replay, never reselect a source patch. */
export function editedMedicalRecipe(medical:MedicalGeometry,values:GeometryValues,stepIndex?:number):MedicalGeometry{
 if(!medical.patch&&!medical.base)throw Error('该对象缺少可重算的建模数据，原模型已保留。')
 if(stepIndex===undefined&&!medical.patch)throw Error('该对象没有可调整的壳体生成参数。')
 const next=structuredClone(medical)
 if(stepIndex===undefined){const offset=Number(values.offset);if(!Number.isFinite(offset)||Math.abs(offset)>10000)throw Error('请输入有效的法向偏移。');next.offset=offset;return next}
 const step=next.steps?.[stepIndex];if(!step)throw Error('原始特征不存在，原模型已保留。')
 step.values={...step.values,...values}
 // Edited coordinates are current world-space picks, unlike untouched historical anchors.
 if(step.anchors)for(const key of Object.keys(step.anchors))if(String(values[key]??'')!==String(medical.steps?.[stepIndex].values[key]??''))delete step.anchors[key]
 return next
}
/** Tree names carry no automatic counts or sequence suffixes. Identity stays in IDs. */
export function featureDisplayName(project:CadProject,feature:CadFeature){
 const owner=project.objects.find(o=>o.id===feature.objectId)
 const liveName=owner?recipeStepForFeature(project,owner,feature)?.step.values.name:undefined
 const original=feature.tool==='medical:hollow'&&['镂空','透气镂空'].includes(feature.name)?'透气孔':feature.tool==='medical:strap'&&['固定带位置','固定带'].includes(feature.name)?'固定带槽':feature.name
 return String(feature.displayName||liveName||feature.parameters.name||original).trim()||original
}

/** Saved regions are confirmed engineering; only different live faces/points are drafts. */
export function unsavedCadSelection(project:CadProject,selection:{faces:number[];points:unknown[];closed:boolean},sourceId:string,sourceVersion:string){
 return !!(selection.faces.length||selection.points.length)&&!project.regions?.some(r=>r.sourceId===sourceId&&r.sourceVersion===sourceVersion&&r.closed===selection.closed&&JSON.stringify(r.faces)===JSON.stringify(selection.faces)&&JSON.stringify(r.points)===JSON.stringify(selection.points))
}

export function uniqueCadObjectName(_project:CadProject,name:string){return name}
