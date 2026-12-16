import type { Vec3 } from '../review/types'

export const annotationLabels = {
  point: '标注点', line: '辅助线', boundary: '区域边界', distance: '距离测量', angle: '角度测量',
}
export type AnnotationKind = keyof typeof annotationLabels
/** Points are absolute LPS millimetres in the archived STL, never screen pixels or face indices. */
export type EngineeringAnnotation = {
  id: string
  name: string
  type: AnnotationKind
  points: Vec3[]
  value?: number
  unit?: string
  deliver: boolean
  fileId?: string
  fileHash?: string
  taskId?: string
  assetId?: string
  seriesId?: string
  resultId?: string
  resultVersion?: string
  sourceFileId?: string
  coordinateSystem?: string
  units?: string
  createdAt?: string
  updatedAt?: string
}

export type AnnotationView = {
  annotations: EngineeringAnnotation[]
  selectedId?: string
  focusRequest: number
  onSelect: (id: string) => void
  onPick?: (point: Vec3) => void
}

export type ReconstructionSource = {
  objectName?: string
  method: string
  threshold: number | null
  samplingStep?: number
  previousFileId?: string
  mask?: {shape:number[]; voxels:number; bytes:number; sha256:string}
  assetId: string
  seriesId: string
  seriesName?: string
  triangles: number
  generatedAt: string
  units?: string
  coordinateSystem?: string
}
export type ReconstructionObject = {
  fileId: string
  name: string
  key?: string
  objectName?: string
  models?: ReconstructionObject[]
  reconstruction?: ReconstructionSource
  annotationRevision?: number
  annotations?: EngineeringAnnotation[]
}
export const objectLabel = (model: ReconstructionObject) =>
  model.objectName || model.reconstruction?.objectName || '基础重建模型'
export const measurement = (item: EngineeringAnnotation) =>
  item.value == null ? '' : Number(item.value.toFixed(2)) + (item.unit === '°' ? '°' : ' mm')
