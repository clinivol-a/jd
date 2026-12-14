import type {CadObject} from './cadProject'
import type {GeometryValues} from './medicalGeometry'
import {parseGeometryPoints,transformMedicalGeometry} from './medicalGeometry'

const outline=(points:number[][])=>points.map(p=>[...p,0].join(',')).join('; ')
export const medicalPatternPresets=[
 {id:'rectangle',name:'矩形',pattern:outline([[0,0],[1,0],[1,1],[0,1]])},
 {id:'circle',name:'圆形',pattern:outline(Array.from({length:48},(_,i)=>[Math.cos(i*Math.PI/24),Math.sin(i*Math.PI/24)]))},
 {id:'heart',name:'心形',pattern:outline(Array.from({length:64},(_,i)=>{const t=i*Math.PI/32;return [16*Math.sin(t)**3,13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t)]}))},
 {id:'star',name:'星形',pattern:outline(Array.from({length:10},(_,i)=>{const a=Math.PI/2+i*Math.PI/5,r=i%2?.45:1;return [Math.cos(a)*r,Math.sin(a)*r]}))},
]
export type MedicalPattern={id:string;objectId:string;objectName:string;stepIndex:number;name:string;values:GeometryValues}
/** The library is a projection of confirmed geometry recipes, never a second asset store. */
export function medicalPatterns(objects:CadObject[]):MedicalPattern[]{
 return objects.flatMap(object=>{
  const transformed=object.position.some(n=>n!==0)||object.rotation?.some(n=>n!==0)||object.scale?.some(n=>n!==1)
  let metadata=object.medical
  try{if(transformed)metadata=transformMedicalGeometry(metadata,object)}catch{return []}
  return (metadata?.steps||[]).flatMap((step,stepIndex)=>{
   if(step.tool!=='label')return []
   const values={...step.values}
   for(const [key,anchor] of Object.entries(step.anchors||{}))if(metadata?.thickness!==undefined){const delta=(anchor.outer?metadata.thickness-anchor.thickness:0)+(metadata.offset||0)-(anchor.offset||0);values[key]=parseGeometryPoints(values[key])[0].map((n,i)=>n+anchor.normal[i]*delta).join(',')}
   return [{id:String(step.values._patternId||`${object.id}:${stepIndex}`),objectId:object.id,objectName:object.name,stepIndex,name:String(values.name||`图案 ${stepIndex+1}`),values}]
  })
 })
}
/** Copy the complete placed contour; the following cut owns its editable snapshot. */
export function reuseMedicalPattern(pattern:MedicalPattern,tool:'label'|'hollow'):GeometryValues{
 const keys=['pattern','position','axis','length','width','rotation','_patternSource','_patternName','_patternAspect']
 return {...Object.fromEntries(keys.filter(key=>pattern.values[key]!==undefined).map(key=>[key,pattern.values[key]])),_patternRef:pattern.id,...(tool==='label'?{height:pattern.values.height,relief:pattern.values.relief}:{} )}
}
