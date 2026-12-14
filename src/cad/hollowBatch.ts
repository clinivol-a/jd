import type {CadFeature,CadObject} from './cadProject'
import type {GeometryResult, GeometryValues, HollowBatchItem} from './medicalGeometry'
import type {GeometryStep} from './medicalMesh'
import {parseGeometryPoints, patternPolygons, transformMedicalGeometry} from './medicalGeometry'

export type HollowOutline = HollowBatchItem & {active:boolean}

/** Keep malformed drafts out of the viewport. Solid and intersection checks run in the worker. */
export function hollowOutlineError(values:GeometryValues,placed=true) {
  if (!values.pattern) return '请选择图案或输入轮廓。'
  for (const key of ['length','width','rotation']) {
    const n=Number(values[key])
    if (values[key]==='' || !Number.isFinite(n) || Math.abs(n)>10000 || (key!=='rotation' && n<.001))
      return '请填写有效的长宽和旋转角度。'
  }
  try {
    patternPolygons(values)
    if (!placed) return ''
    if (!values.position || parseGeometryPoints(values.position).length!==1) return '请在设计模型表面放置图案。'
    const axis=parseGeometryPoints(values.axis)
    if (axis.length!==1 || Math.hypot(...axis[0])<1e-6) return '请选择有效的轴向。'
  } catch (e) {
    return e instanceof Error ? e.message : '请检查图案轮廓和位置。'
  }
  return ''
}

export function hollowInputError(values:GeometryValues) {
  const depth=Number(values.depth)
  if (!(depth>=.001 && depth<=10000)) return '请填写有效的贯穿深度。'
  return hollowOutlineError(values)
}

/** A preview is eligible for a single commit only when every enabled ID has a matching cut. */
export function hollowBatchFeatures(objectId:string, items:HollowBatchItem[], result:GeometryResult):CadFeature[] {
  const enabled=items.filter(item=>item.enabled)
  const steps=result.medical?.steps?.slice(-enabled.length)
  if (!result.mesh || !enabled.length || !steps || steps.length!==enabled.length ||
      new Set(enabled.map(item=>item.id)).size!==enabled.length ||
      enabled.some(({id},i)=>!id || steps[i].tool!=='hollow' || steps[i].values._featureId!==id))
    throw Error('镂空结果与列表不一致，请重新生成预览。')
  const at=new Date().toISOString()
  return enabled.map(({id},i)=>({
    id,objectId,at,tool:'medical:hollow',name:'透气孔',parameters:{...steps[i].values}
  }))
}


/** Show the current surface position, including shell thickness/offset edits and object transforms. */
export function hollowFeatureValues(object:CadObject,step:GeometryStep):GeometryValues {
  const {thickness,offset}=object.medical||{}
  const transformed=object.position.some(n=>n!==0)||object.rotation?.some(n=>n!==0)||object.scale?.some(n=>n!==1)
  const current=transformed?transformMedicalGeometry({thickness,offset,steps:[step]},object):object.medical
  const live=transformed?current!.steps![0]:step
  const values={...live.values},anchor=live.anchors?.position
  if (anchor && current?.thickness!==undefined) {
    const delta=(anchor.outer?current.thickness-anchor.thickness:0)+(current.offset||0)-(anchor.offset||0)
    if (delta) values.position=parseGeometryPoints(values.position)[0].map((n,i)=>n+anchor.normal[i]*delta).join(',')
  }
  return values
}
