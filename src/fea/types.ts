import type { Vec3, SpatialReview } from '../review/types'
import type { AnalysisType } from './analysisTypes.mjs'
export type { Vec3 }
export type FeaObject = {
  objectId: string
  name: string
  fileId: string
  fileHash: string
  model: { positions: number[]; indices: number[] }
}
export type Material = { name: string; E: number; nu: number }
export type Load = {
  id: string
  name: string
  faces: number[]
  type: 'force' | 'pressure'
  value: number
  direction: Vec3
}
export type Support = { id: string; name: string; faces: number[] }
export type AnalysisSummary = { caseId: string; name: string; analysisType: AnalysisType }
export type CaseAction =
  | { operation: 'create'; analysisType: AnalysisType; name: string }
  | { operation: 'activate' | 'delete'; targetId: string }
export type Config = {
  analysisType?: AnalysisType
  objectId: string
  name: string
  purpose: string
  notes: string
  material: Material | null
  size: number
  loads: Load[]
  supports: Support[]
  solver: 'direct' | 'cg'
}
export type Mesh = {
  nodes: number[]
  elements: number[]
  surface: number[]
  surfaceElements: number[]
  faceMap: number[]
  qualityMin: number
  qualityMean: number
  volume: number
}
export type Solution = {
  displacement: number[]
  stress: number[]
  minStress: number
  maxStress: number
  minDisplacement: number
  maxDisplacement: number
  solver: string
  time: string
  residual: number
}
export type Check = {
  valid: boolean
  message: string
  volume: number
  area: number
  bounds: number[]
  openEdges: number
  nonManifold: number
  degenerate: number
}
export type Display = 'geometry' | 'mesh' | 'stress' | 'displacement'
export type Tool = 'select' | 'face' | 'region' | 'distance' | 'angle' | 'probe'
export type Hit = { point: Vec3; value: number; unit: string; label: string }
export type ColorRange = { min: number; max: number }
export type Extreme = 'maxStress' | 'minStress' | 'maxDisplacement' | 'minDisplacement'
export type ViewProps = {
  colorRange?: ColorRange
  legendActions?: React.ReactNode
  outline?: boolean
  animating?: boolean
  objects: FeaObject[]
  hidden: string[]
  config: Config
  mesh?: Mesh | null
  solution?: Solution | null
  display: Display
  tool: Tool
  faces: number[]
  showBC: boolean
  deform: number
  projection: 'orthographic' | 'perspective'
  command?: {
    key: 'fit' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'iso' | 'focus' | 'clear' | 'extreme'
    extreme?: Extreme
    seq: number
    objectId?: string
    faces?: number[]
  }
  onFaces: (faces: number[]) => void
  onObject: (id: string | null) => void
  onHit: (hit: Hit | null) => void
  review?: SpatialReview
}
// Mesh/Solution numeric arrays flat, 0-based. surface = external triangles; faceMap = CAD triangle index per external triangle.
// displacement = xyz per node, stress = von Mises per tetra. Optional surfaceElements links external triangles to tetra indices.

export type JobAction = 'check' | 'mesh' | 'solve' | 'report'
export type FeaJob = {
  id: string
  action: JobAction
  status: 'preparing' | 'running' | 'completed' | 'failed' | 'cancelled'
  logs: string[]
  error?: string
}
export type ReportFields = {
  title: string
  projectName?: string
  caseName: string
  purpose: string
  references?: string
  simplification?: string
  notes: string
  conclusion?: string
}
export type Project = {
  taskId: string
  revision: number
  caseId: string
  cases?: AnalysisSummary[]
  canDeleteCase?: boolean
  updatedAt?: string
  source: { resultId: string; version: string; orderId: string; units: string; coordinateSystem: string }
  objects: FeaObject[]
  materialOptions?: string[]
  config: Config
  check?: Check | null
  mesh?: Mesh | null
  solution?: Solution | null
  report?: { fileId: string; fileHash: string } | null
  reportFields?: ReportFields
  stale?: boolean
  returnedSolution?: boolean
  solveLogs?: string[]
  job?: FeaJob | null
  history?: { id: string; time: string; maxStress: number; maxDisplacement: number }[]
}
export type LocalSession = {
  taskId: string
  importedAt?: string
  submitted: (caseId: string) => boolean
  versionFor: (project: Project) => string | undefined
  submit: (project: Project) => Promise<void>
}
