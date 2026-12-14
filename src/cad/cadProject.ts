import {unpackMesh} from './medicalMesh'
import type {StoredMesh,MedicalGeometry} from './medicalMesh'
export type CadObjectKind = 'reference' | 'plate' | 'screws' | 'guide' | 'extrusion' | 'generated' | 'curve' | 'datum'
export type CadObject = {
  id: string; name: string; kind: CadObjectKind; visible: boolean; locked: boolean
  color: string; opacity: number; material: string; position: [number, number, number]
  rotation?: [number, number, number]; scale?: [number, number, number];
  mesh?:StoredMesh; medical?:MedicalGeometry;
  construction?: { type: string; parameters: Record<string, string | number> }; thickness?: number; chamfer?: number; shellThickness?: number; normalOffset?: number; draft?: { axis: string; angle: number };
  fillet: number; holes: { diameter: number; depth: number; offset: number }[]; distance?: number; sketchId?: string
}
export type SketchPrimitive = { kind: string; points: [number, number][] }
export type CadSketch = { id: string; name: string; plane: 'XY' | 'XZ' | 'YZ'; primitives: SketchPrimitive[]; constraints: string[] }
export type CadFeature = { id: string; name: string; displayName?:string; tool: string; objectId?: string; at: string; parameters: Record<string, string | number> }
export type CadCamera = { position: [number, number, number]; target: [number, number, number]; zoom: number; frustumHeight?: number; projection?: 'orthographic' | 'perspective'; up?: [number, number, number] }
export type CadProject = {
  schema: 1; taskId: string; upstreamModelId: string; upstreamVersion: string; version: string
  objects: CadObject[]; sketches: CadSketch[]; features: CadFeature[]; regions?:CadRegion[]; camera?: CadCamera; selectedId: string | null; savedAt: string | null
}
export type CadRegion={id:string;name:string;sourceId:string;sourceVersion:string;faces:number[];points:[number,number,number][];closed:boolean}
export type CadSnapshot = { id: string; version: string; at: string; reason: 'submitted'; project: CadProject }
export const cadAsset = { modelId: 'MODEL-006-V05', url: '/assets/cad/HumanSkull_Jaw.stl', filename: 'HumanSkull_Jaw.stl', origin: '用户提供的 3Demon STL 展示资源', triangles: 204768 }
const projectKey = (id: string) => `clinivol-cad-project-${id}`
const snapshotKey = (id: string) => `clinivol-cad-snapshots-${id}`
export function newCadId() { return crypto.randomUUID?.() ?? `cad-${Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, '0')).join('')}` }
export function initialCadProject(taskId: string, modelId: string, upstreamVersion: string): CadProject {
  const object = (id: string, name: string, kind: CadObjectKind, color: string, visible = true): CadObject => ({ id, name, kind, color, visible, locked: false, opacity: 1, material: '未指定', position: [0, 0, 0], fillet: 2, holes: [] })
  return { schema: 1, taskId, upstreamModelId: modelId, upstreamVersion, version: 'V01', savedAt: null, selectedId: 'jaw', sketches: [], features: [], objects: [
    { ...object('jaw', '上游审核成果', 'reference', '#dfd1b7'), locked: true, material: '原始 STL 网格' },
  ] }
}
export type CadCompatibility={status:'normal'|'version-mismatch'|'invalid-format';title:string;detail:string}
function validStoredMesh(value:StoredMesh){try{unpackMesh(value);return true}catch{return false}}
function validProject(value:unknown):value is CadProject{
 const p=value as CadProject|null
 const vector=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
 return !!(p&&p.schema===1&&typeof p.taskId==='string'&&typeof p.upstreamModelId==='string'&&typeof p.upstreamVersion==='string'&&Array.isArray(p.objects)&&p.objects.every(o=>o&&typeof o.id==='string'&&typeof o.name==='string'&&['reference','plate','screws','guide','extrusion','generated','curve','datum'].includes(o.kind)&&vector(o.position)&&(!o.rotation||vector(o.rotation))&&(!o.scale||vector(o.scale))&&typeof o.color==='string'&&typeof o.visible==='boolean'&&Number.isFinite(o.opacity)&&Array.isArray(o.holes)&&(!o.mesh||validStoredMesh(o.mesh)))&&Array.isArray(p.features)&&p.features.every(f=>f&&typeof f.id==='string'&&typeof f.name==='string'&&typeof f.tool==='string'&&f.parameters&&typeof f.parameters==='object')&&Array.isArray(p.sketches)&&p.sketches.every(s=>s&&typeof s.id==='string'&&typeof s.name==='string'&&['XY','XZ','YZ'].includes(s.plane)&&Array.isArray(s.primitives)&&s.primitives.every(v=>v&&typeof v.kind==='string'&&Array.isArray(v.points)&&v.points.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite))))&&(!p.regions||Array.isArray(p.regions)&&p.regions.every(r=>r&&typeof r.id==='string'&&typeof r.name==='string'&&Array.isArray(r.faces)&&r.faces.every(Number.isInteger)&&Array.isArray(r.points)&&r.points.every(vector))))
}
export function cadProjectCompatibility(taskId:string,modelId:string,version:string,storage:Storage):CadCompatibility{
 try{
  const text=storage.getItem(projectKey(taskId));if(!text)return {status:'normal',title:'正常',detail:''}
  const p:unknown=JSON.parse(text)
  if(!validProject(p)||p.taskId!==taskId)return {status:'invalid-format',title:'工程格式异常',detail:'本地工程格式无法读取，原工程与审核快照已保留，已停止覆盖保存。请备份后联系技术人员。'}
  if(p.upstreamModelId!==modelId||p.upstreamVersion!==version)return {status:'version-mismatch',title:'工程版本不匹配',detail:'本地工程关联的上游成果版本与当前任务不同。原工程与审核快照已保留，已停止覆盖保存，请核对来源版本。'}
  return {status:'normal',title:'正常',detail:''}
 }catch{return {status:'invalid-format',title:'工程格式异常',detail:'无法读取本地工程，原数据未作修改。请检查浏览器存储并联系技术人员。'}}
}
export function readCadProject(taskId:string,modelId:string,upstreamVersion:string,storage:Storage=localStorage):CadProject{
 if(cadProjectCompatibility(taskId,modelId,upstreamVersion,storage).status==='normal'){
  try{const value:unknown=JSON.parse(storage.getItem(projectKey(taskId))??'null');if(validProject(value))return value}catch{/* Keep original bytes. */}
 }
 return initialCadProject(taskId,modelId,upstreamVersion)
}
export function saveCadProject(project: CadProject, storage:Storage=localStorage): CadProject {
  const previous = storage.getItem(projectKey(project.taskId))
  if (previous) {
    const saved:unknown=JSON.parse(previous)
    if(!validProject(saved))throw Error('本地工程格式异常，原数据已保留。')
    if(saved.taskId!==project.taskId||saved.upstreamModelId!==project.upstreamModelId||saved.upstreamVersion!==project.upstreamVersion)throw Error('工程版本不匹配，原数据已保留。')
    if (saved.schema === 1 && saved.savedAt && cadProjectContent(saved) === cadProjectContent(project)) return saved
  }
  const saved = { ...project, savedAt: new Date().toISOString() }
  storage.setItem(projectKey(project.taskId), JSON.stringify(saved))
  return saved
}
export function cadProjectContent(project: CadProject) {
  return JSON.stringify({ taskId: project.taskId, upstreamModelId: project.upstreamModelId, upstreamVersion:project.upstreamVersion, objects: project.objects, sketches: project.sketches, features: project.features,...(project.regions?.length?{regions:project.regions}:{}) })
}
export function cadStorageIssue(taskId:string,modelId:string,version:string,storage:Storage){return cadProjectCompatibility(taskId,modelId,version,storage).detail}
export function readCadSnapshots(taskId: string, storage:Storage=localStorage): CadSnapshot[] {
  try { const value = JSON.parse(storage.getItem(snapshotKey(taskId)) ?? '[]'); return Array.isArray(value) ? value : [] } catch { return [] }
}
export function nextCadVersion(taskId: string, storage:Storage=localStorage) { return `V${String(readCadSnapshots(taskId,storage).length + 1).padStart(2, '0')}` }
export function snapshotCadSubmission(taskId: string, storage:Storage=localStorage): string {
  const project = JSON.parse(storage.getItem(projectKey(taskId)) ?? 'null') as CadProject | null
  if (!project?.savedAt) throw new Error('CAD 工程尚未保存，请返回工作区重试。')
  const snapshots = readCadSnapshots(taskId,storage)
  const version = nextCadVersion(taskId,storage)
  const frozen = { ...project, version }
  const snapshot: CadSnapshot = { id: newCadId(), version, at: new Date().toISOString(), reason: 'submitted', project: frozen }
  // Store the immutable snapshot before updating the current project pointer.
  storage.setItem(snapshotKey(taskId), JSON.stringify([...snapshots, snapshot]))
  try { storage.setItem(projectKey(taskId), JSON.stringify(frozen)) } catch (error) {
    storage.setItem(snapshotKey(taskId), JSON.stringify(snapshots)); throw error
  }
  return version
}
export function restoreCadSnapshot(snapshot: CadSnapshot, current: CadProject, storage:Storage=localStorage) {
  return saveCadProject({ ...structuredClone(snapshot.project), version: current.version },storage)
}
export type CadMetrics = { bounds: [number, number, number]; area: number; volume: number | null; triangles: number }
export type CadPreview = { tool: string; targetId: string; distance: number; diameter: number; depth: number; radius: number; direction: number; offset: number; sketch?: CadSketch }
