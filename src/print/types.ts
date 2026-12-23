import type { PreviewModel } from '../sales/business/ReadOnlyModel'
export type XYZ = [number, number, number]
export type SourceModel = { objectId: string; name: string; fileHash: string; model: PreviewModel }
export type Settings = {
  device: string
  bed: XYZ
  material: 'PLA' | 'PETG'
  layer: number
  infill: number
  nozzle: number
  speed: number
  price: number
  support: boolean
  angle: number
  spacing: number
  gap: number
}
// right-handed Z-up. Subtract source bounds center, rotate THREE Euler XYZ degrees,
// then translate XY center and Z bottom to position (bed min = 0,0,0).
export type Instance = {
  id: string
  objectId: string
  name: string
  position: XYZ
  rotation: XYZ
  visible: boolean
  locked: boolean
}
export type Plan = {
  id: string
  name: string
  instances: Instance[]
  settings: Settings
  add: XYZ[]
  block: XYZ[]
  notes: string
}
// add / block: world surface points. supports: [x,y,zStart,zEnd,width]
export type Config = { activeId: string; plans: Plan[] }
export type Issue = {
  severity: 'error' | 'warning' | 'info'
  kind?: 'overhang'
  message: string
  instanceId?: string
  point?: XYZ
  faces?: number[]
}
export type Check = {
  issues: Issue[]
  overhangs: Record<string, number[]>
  supports: [number, number, number, number, number][]
  height: number
}
export type Kind = 'outer' | 'inner' | 'fill' | 'skin' | 'support' | 'travel'
export type Layer = { z: number; paths: [Kind, number[]][] } // flat XY polyline coordinates
export type Stats = {
  supportLayers?: number
  layers: number
  height: number
  grams: number
  seconds: number
  cost: number
  filament: number
  engine: string
}
export type Result = { layersHash?: string; check?: Check; stats?: Stats; report?: boolean; stale?: boolean }
export type PrintAnchor = {
  kind: 'print'
  field: 'model' | 'layer' | 'report'
  instanceId?: string
  point?: XYZ
  layer?: number
  reportPoint?: { page: number; x: number; y: number }
  camera?: XYZ
  target?: XYZ
}
export type Project = {
  reviewMode?: 'development-test' | 'production'
  returnedResult?: string
  device?: {
    status: 'unconfigured' | 'disconnected'
    jobs: {
      id: string
      status: 'prepared' | 'cancelled'
      planId: string
      name: string
      createdAt: string
      fileHash: string
    }[]
  }
  revision: number
  config: Config
  results: Record<string, Result>
  models: SourceModel[]
  source: { orderId: string; resultId: string; version: string; taskId: string }
  fea?: {
    taskId: string
    id: string
    version: string
    name: string
    notes?: string
    material?: string
    maxStress?: number
    maxDisplacement?: number
  }
  job?: { action?: 'check' | 'slice' | 'report'; id: string; status: string; error?: string; message?: string }
  savedAt?: string
}
