import ProfessionalTreeHeading from '../professional/ProfessionalTreeHeading'
import EditableTreeName from '../professional/EditableTreeName'
import {useLayerNames} from '../professional/useLayerNames'
import {localTestToolsEnabled} from '../professional/localTestTools'
import CadCoordinateRulers from './CadCoordinateRulers'
import type {CoordinateRulers} from './cadRulerGeometry'
import ProfessionalPanelAction from '../professional/ProfessionalPanelAction'
import {medicalIconName} from './medicalIcons'
import {medicalParameters} from './medicalParameters'
import CadCommandPanel from './CadCommandPanel'
import CadToolAlert from './CadToolAlert'
import {cadMouseHint} from './cadMouse'
import CadRegionRow from './CadRegionRow'
import CadSubmissionDialog,{type CadDelivery} from './CadSubmissionDialog'
import {medicalPatterns} from './medicalPatterns'
import {cadSessionModel,setCadSessionModel,cadSessionView,setCadSessionView} from './cadModelSession'
import type {CadScale} from './cadScale'
import {editedMedicalRecipe,featureDisplayName,medicalPropertyValue,objectFeatureGroups,recipeStepForFeature,unsavedCadSelection,uniqueCadObjectName} from './cadTree'
import InputNumber from '../professional/ProfessionalInputNumber'
import {cadLocalStorage,readCadLocalModel} from './cadLocalModel'
import type {CadLocalModel} from './cadLocalModel'
import {emptyCadMeasure} from './CadMeasurements'
import type {CadMeasureState} from './CadMeasurements'
import type {ReviewPresentation,SpatialReview} from '../review/types';
import {readCadReference,readCadReview,cadSceneIssue,type CadReviewData,type CadAnnotation} from './cadLoading'
import {annotationAt, AnnotationOverlay} from './AnnotationOverlay'
import {annotationDisplay, annotationInfo, CadUpstreamAnnotations, type AnnotationVisibility} from './CadUpstreamAnnotations'
import type {PreviewModel} from '../sales/business/ReadOnlyModel';
import {useWorkspaceStorage,useAuth} from '../auth/AuthContext'
import {usePreparedInputs} from '../business/prepareDesign'
import { formatSavedTime } from '../dateTime'
/* CAD workspace: extend CliniVol's existing Operate surface. The shared Header
 * stays mounted; a single tool row, compact model tree and contextual inspector
 * frame a real, white WebGL viewport. Selection links all three areas. Confirmed
 * edits persist locally; immutable review snapshots use the existing task flow.
 * The supplied reference fixes this composition; no new visual identity. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Alert, Button, Dialog, Dropdown, Empty, Input, MessagePlugin, Select, Slider, Tooltip } from 'tdesign-react'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon, DeleteIcon, FolderIcon, ListDemandIcon, SearchIcon, ViewListIcon } from '../design-system/tdesign'
import { historicalResultLabel } from '../review/submissionDisplay'
import WorkspaceTaskActions, { HistoricalResultTag } from '../WorkspaceTaskActions'
import ObjectStateIcon from '../ObjectStateIcon'
import { useCadPanels } from './useCadPanels'
import { useCadHistory } from './useCadHistory'
import CadContextMenu from './CadContextMenu'
import type { CadMenuAction, CadMenuTarget } from './CadContextMenu'
import CadViewControls from './CadViewControls'
import CadWindowZoom from './CadWindowZoom'
import type { CadShading } from './cadViewGeometry'
import type { CadViewState } from './CadScene'
import { CadScene } from './CadScene'
import CadCommandParameters from './CadCommandParameters'
import { closedSketches, initialCommandParams, isExtendedCommand, prepareCadCommand } from './cadCommands'
import { transformCadObject } from './cadTransforms'
import { cadAsset, initialCadProject, newCadId, readCadProject, saveCadProject, cadProjectContent } from './cadProject'
import CadIcon from './CadIcon'
import CadToolbarTools from './CadToolbarTools'
import type { CadMetrics, CadObject, CadPreview, CadSketch, CadProject, CadFeature } from './cadProject'
import MedicalToolPanel from './MedicalToolPanel'
import {medicalMenu,medicalToolById,medicalProjectMenus,medicalToolContext,medicalToolReason,defaultMedicalScheme} from './medicalCatalog'
import {medicalSource} from './medicalContext'
import type {CadLoadIssue} from './medicalContext'
import type {CadTaskContext} from './medicalContext'
import {emptySurfaceSelection} from './medicalSelection'
import type {SurfaceSelection,SelectionMode} from './medicalSelection'
import {cadProjectCompatibility} from './cadProject'
import {useMedicalGeometry} from './useMedicalGeometry'
import {transformMedicalGeometry,inspectionTools} from './medicalGeometry'
import type {GeometryResult,GeometryValues,HollowBatchItem} from './medicalGeometry'
import {hollowBatchFeatures, hollowFeatureValues, type HollowOutline} from './hollowBatch'
import './cad.css'

type CadTask = CadTaskContext & { version?:number;cadDelivery?:CadDelivery; surgery?:string; simulationSubmission?:boolean;sharedBusiness?: boolean; upstreamApproved?: boolean; catalogDemo?: boolean; dataOrigin?: 'demo'|'production'; id: string; title: string; patient: string; orderNo: string; status: string; approvedModel?: { id: string; name: string; version: string; format?: string } }
type ReviewSummary = { id: string; title: string; unread: boolean; position: { x: number; y: number } }
type ReviewBridge = { editing:boolean; selectedId: string | null; onSelect: (id: string) => void; onClose: () => void; onSubmit: () => void; syncState: 'synced' | 'syncing' | 'failed'; syncedAt: string; onQueueSync: () => void }
type DesignerFeedback = {
  snapshot?: {id:string;data:CadReviewData}
  spatial?: SpatialReview
  close:()=>void
  leave:()=>void
}
type Props = { feedback?:DesignerFeedback; submissionRequest?:number;reviewPresentation?:ReviewPresentation;onToggleReviewPanel?:()=>void;reviewOpinionCount?:number;reviewAvailable?:boolean; task: CadTask; onBack: () => void; onSubmit: () => void; onSubmitSalesperson: () => void; comments: ReviewSummary[]; reviewFocus: { taskId: string; commentId?: string } | null; onReviewFocusConsumed: () => void; renderReviewPanel: (bridge: ReviewBridge) => ReactNode }
const featureTools = new Set(['拉伸', '孔', '圆角', '移动', '旋转对象', '缩放对象', '镜像'])
function Field({ label, children }: { label: string; children: ReactNode }) { return <div className="cad-field" role="group" aria-label={label}><span>{label}</span><div>{children}</div></div> }
function PropertyGroup({title,children,action}:{title:string;children:ReactNode;action?:ReactNode}) {
 return <details className="cad-property-group" open><summary><span className="cad-property-title">{title}</span>{action&&<span className="cad-property-action-space" aria-hidden="true"/>}<ChevronDownIcon size={16}/></summary><div>{children}</div>{action&&<span className="cad-property-heading-action">{action}</span>}</details>
}
function ToolSection({children}: {title?:string;children:ReactNode}) { return <div className="cad-tool-section">{children}</div> }

type TreeInfo={title:string;fields:[string,string][];featureId?:string;regionId?:string;ownerId?:string;annotationId?:string}
function featureInfo(project:CadProject,feature:CadFeature):TreeInfo{
 const owner=project.objects.find(o=>o.id===feature.objectId),tool=medicalToolById.get(feature.tool.replace(/^medical:/,'')),values=owner?recipeStepForFeature(project,owner,feature)?.step.values||feature.parameters:feature.parameters
 const labels=medicalParameters[tool?.id||'']||[]
 return {title:featureDisplayName(project,feature),featureId:feature.id,ownerId:owner?.id,fields:[['类型',tool?.name||feature.tool],['所属对象',owner?.name||'—'],...labels.filter(p=>values[p.id]!==undefined).map(p=>[p.name,medicalPropertyValue(p,values,{objects:project.objects,holes:owner?.medical?.holes})])] as [string,string][]}
}
function regionInfo(project:CadProject,region:NonNullable<CadProject['regions']>[number]):TreeInfo{return {title:region.name,regionId:region.id,ownerId:'jaw',fields:[['类型','表面选区'],['所属对象',project.objects.find(o=>o.id==='jaw')?.name||'参考模型'],['三角面',String(region.faces.length)],['控制点',String(region.points.length)]] as [string,string][]}}

export default function CadWorkspace(props:Props){
 const {user}=useAuth()
 const [,invalidate]=useState(0)
 const localModel=user&&!props.reviewPresentation?cadSessionModel(user.id,props.task.id):null
 const setLocalModel=(model:CadLocalModel|null)=>{if(user)setCadSessionModel(user.id,props.task.id,model);invalidate(n=>n+1)}
 const input=props.task.inputArtifact || props.task.upstreamArtifact
 const key=JSON.stringify([user?.id,props.task.id,localModel?.hash || [input?.id,input?.version,input?.fileHash]])
 return <CadWorkspaceInner key={key} {...props} localModel={localModel} onLocalModelChange={setLocalModel}/>
}
function CadWorkspaceInner({ feedback,localModel,onLocalModelChange,submissionRequest,reviewPresentation,onToggleReviewPanel,reviewOpinionCount,reviewAvailable=false, task, onSubmit, onSubmitSalesperson, comments, reviewFocus, onReviewFocusConsumed, renderReviewPanel }: Props & {localModel:CadLocalModel|null;onLocalModelChange:(model:CadLocalModel|null)=>void}) {
  const {user}=useAuth()
  const doctorReview=!!reviewPresentation&&user?.role==='doctor'
  const [reviewData,setReviewData]=useState<CadReviewData|null>(null)
  const [workingDelivery,setDelivery]=useState<CadDelivery|undefined>(task.cadDelivery)
  const located=localModel?undefined:feedback?.snapshot
  const delivery:CadDelivery|undefined=located?{
    id:located.id,version:located.data.version,reviewStatus:located.data.reviewStatus,
    locked:located.data.locked,objects:located.data.objects,
  }:workingDelivery
  const spatial=reviewPresentation?.spatial||(!localModel?feedback?.spatial:undefined)
  const [submissionProject,setSubmissionProject]=useState<CadProject|null>(null)
  const [justSubmitted,setJustSubmitted]=useState(false)
  useEffect(()=>{if(task.cadDelivery)setDelivery(task.cadDelivery)},[task.cadDelivery])
  useEffect(()=>{const result=reviewPresentation?.result;if(result?.reviewStatus)setDelivery(current=>current?.id===result.id&&current.version===result.version?{...current,reviewStatus:result.reviewStatus!,locked:result.locked??result.reviewStatus==='审核通过'}:current)},[reviewPresentation?.result.id,reviewPresentation?.result.version,reviewPresentation?.result.reviewStatus,reviewPresentation?.result.locked])
  useEffect(()=>{if(['进行中','审核退回'].includes(task.status))setJustSubmitted(false)},[task.status])
  const viewStorageKey=`clinivol-cad-view-${task.id}${reviewPresentation?':review:'+reviewPresentation.result.id+':'+reviewPresentation.result.version:''}`
  const accountStorage=useWorkspaceStorage()
  const storage=useMemo(()=>localModel?cadLocalStorage(accountStorage,localModel.hash):accountStorage,[accountStorage,localModel?.hash])
  const importRef=useRef<HTMLInputElement>(null)
  const [importing,setImporting]=useState(false)
  const [toolStatus,setToolStatus]=useState<{name:string;detail:string}|null>(null)
  const [grid,setGrid]=useState(false)
  const [measurement,setMeasurement]=useState<CadMeasureState>(emptyCadMeasure)
  const [ruler,setRuler]=useState(true)
  const [coordinateRuler,setCoordinateRuler]=useState(true)
  const [coordinates,setCoordinates]=useState<CoordinateRulers|null>(null)
  const [schemeId,setSchemeId]=useState(()=>{try{const saved=storage.getItem(`clinivol-cad-tool-scheme-${task.id}`);return medicalMenu(saved||'')?saved!:defaultMedicalScheme(task)}catch{return defaultMedicalScheme(task)}})
  const menu=medicalMenu(schemeId),source=medicalSource(task)
  const legacyDemo=!task.sharedBusiness&&task.approvedModel?.id===cadAsset.modelId
  const sourceId=reviewPresentation&&reviewData?reviewData.reference.id:localModel?'local:'+localModel.hash:source.reference?.id||task.approvedModel?.id||'unlinked:'+task.id
  const sourceVersion=reviewPresentation&&reviewData?reviewData.reference.version:localModel?'local-preview':source.reference?.version||task.approvedModel?.version||''
  const layerNames=useLayerNames(accountStorage,`cad:${task.id}:${sourceId}:${sourceVersion}`)
  const [upstream,setUpstream]=useState<{name?:string;annotations:CadAnnotation[]}>({annotations:[]})
  const objectName=(object:Pick<CadObject,'id'|'name'>)=>layerNames.name('object:'+object.id,object.id==='jaw' && upstream.name ? upstream.name : object.name)
  const [compatibilityRevision,setCompatibilityRevision]=useState(0)
  const compatibility=useMemo(()=>reviewPresentation?{status:'normal' as const,title:'正常',detail:''}:cadProjectCompatibility(task.id,sourceId,sourceVersion,storage),[task.id,sourceId,sourceVersion,storage,!!reviewPresentation,compatibilityRevision])
  const storageIssue=compatibility.detail
  const sourceError=!localModel&&!reviewPresentation&&!legacyDemo?source.error||'':''
  const storageGuard=useRef({storageIssue,sourceError});storageGuard.current={storageIssue,sourceError}
  const [surface,setSurface]=useState<SurfaceSelection>(emptySurfaceSelection)
  const [diameter,setDiameter]=useState(10)
  const [removingModel,setRemovingModel]=useState(false)
  const [clearSelectionOpen,setClearSelectionOpen]=useState(false)
  const [transition,setTransition]=useState<(()=>void)|null>(null)
  const surfaceRef=useRef(surface);surfaceRef.current=surface

  const reviewProject=(data=reviewData):CadProject=>{
    if(data){
      const snapshot=structuredClone(data.project)
      // Older submissions may store only the upstream reference ID and name.
      const reference=doctorReview?initialCadProject(task.id,snapshot.upstreamModelId,snapshot.upstreamVersion).objects[0]:undefined
      snapshot.objects=snapshot.objects.map(o=>({
        ...(reference&&o.kind==='reference'?reference:{}),...o,locked:true,visible:data.submittedIds.includes(o.id),
      }))
      return {...snapshot,camera:undefined,version:data.version,selectedId:data.submittedIds[0]||null}
    }
    return ({schema:1 as const,taskId:task.id,upstreamModelId:reviewPresentation!.result.id,upstreamVersion:reviewPresentation!.result.version,version:reviewPresentation!.result.version,savedAt:null,selectedId:'jaw',objects:[{id:'jaw',name:reviewPresentation!.result.name||'CAD设计',kind:'reference' as const,visible:true,locked:true,color:'#dfd1b7',opacity:1,material:'STL',position:[0,0,0] as [number,number,number],fillet:0,holes:[]}],sketches:[],features:[]});
  }
  // Only the renderer sees the submitted geometry. History and autosave always use the draft.
  const locatedProject=useMemo(()=>located?reviewProject(located.data):undefined,[located])
  const history = useCadHistory(() => reviewPresentation?reviewProject():(()=>{const saved=readCadProject(task.id, sourceId, sourceVersion,storage);if(!storage.getItem('clinivol-cad-project-'+task.id))saved.objects[0].name=localModel?.name||task.approvedModel?.name||saved.objects[0].name;return saved})())
  const project = history.project; const setProject = history.commit
  const [selectedId, setSelectedId] = useState<string | null>(()=>{const saved=!reviewPresentation&&cadSessionView(user!.id,task.id,sourceId);return saved?saved.selectedId:project.selectedId})
  const [treeSelection,setTreeSelection]=useState<{objectId:string;kind:'object'|'delivery';version?:string}|null>(()=>project.selectedId?{objectId:project.selectedId,kind:'object'}:null)
  useEffect(()=>{if(selectedId!==treeSelection?.objectId)setTreeSelection(selectedId?{objectId:selectedId,kind:'object'}:null)},[selectedId,treeSelection?.objectId])
  const [expandedObjects,setExpandedObjects]=useState<string[]>(()=>selectedId?[selectedId]:[])
  const [editingParameters,setEditingParameters]=useState<{objectId:string;featureId?:string;stepIndex?:number;initial:GeometryValues;remove?:boolean}|null>(null)
  const [patternDraft,setPatternDraft]=useState(0)
  const [activeTool, setActiveTool] = useState<string | null>(null)
  const geometryEngine=useMedicalGeometry()
  const [geometryResult,setGeometryResult]=useState<GeometryResult|null>(null)
  const [geometryPreview,setGeometryPreview]=useState<import('./cadProject').CadProject|null>(null)
  const [geometryBusy,setGeometryBusy]=useState(false),[geometryError,setGeometryError]=useState('')
  const [picking,setPicking]=useState<string|null>(null),[picked,setPicked]=useState<{key:string;points:number[][];normal:number[]}|null>(null)
  const geometryEpoch=useRef(0),geometryBasis=useRef<string|null>(null)
  const [view, setView] = useState<CadViewState>({ projection: 'orthographic', edges: false, hasPrevious: false, cubeMatrix: 'rotateX(-20deg) rotateY(35deg)', cubeQuaternion: [0,0,0,1], shading: 'shaded', highQuality: false, boundary: false, normalToSketch: true })
  const [viewPrefs, setViewPrefs] = useState<{ objects: Record<string, Partial<Pick<CadObject, 'color' | 'opacity' | 'visible'>>>; planes: boolean; planeVisibility?: Partial<Record<string, boolean>>; annotations?:AnnotationVisibility }>(() => {
    try { const saved = JSON.parse(storage.getItem(viewStorageKey) ?? 'null'); if (saved && saved.objects && typeof saved.planes === 'boolean') return saved } catch { /* Keep project data separate. */ }
    return { objects: {}, planes: false }
  })
  useEffect(()=>{if(reviewPresentation)setViewPrefs({objects:{},planes:false})},[reviewPresentation?.result.id,reviewPresentation?.result.version])
  const [namedRequest,setNamedRequest]=useState(0)
  const [windowZoom, setWindowZoom] = useState(false)
  const [leaveDecision,setLeaveDecision]=useState<((ok:boolean)=>void)|null>(null)
  const leavePending=useRef<Promise<boolean>|null>(null)
  const [context, setContext] = useState<CadMenuTarget | null>(null)
  const [rename, setRename] = useState<{ id: string; value: string } | null>(null)
  const [treeInfo, setTreeInfo] = useState<TreeInfo | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const contextHandlerRef = useRef<(id: string | null, x: number, y: number) => void>(() => {})
  const shortcutRef = useRef<(event: KeyboardEvent) => void>(() => {})
  const [loadState, setLoadState] = useState<'not-ready' | 'loading' | 'ready' | 'error'>('loading')
  const annotations=loadState==='ready' ? upstream.annotations : []
  const annotationScope=JSON.stringify([sourceId,sourceVersion,source.reference?.fileHash])
  const annotationView=annotationDisplay(annotations,annotationScope,viewPrefs.annotations)
  const visibleAnnotations=annotationView.visible
  const toggleAnnotation=(id?:string)=>setViewPrefs(current=>({
    ...current,annotations:annotationDisplay(annotations,annotationScope,current.annotations).toggle(id),
  }))
  const [loadIssue,setLoadIssue]=useState<CadLoadIssue|null>(null)
  const [saveError,setSaveError]=useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const prepared=usePreparedInputs(!reviewPresentation&&!localModel?task.id:undefined)
  const [saveState, setSaveState] = useState<'saving' | 'saved' | 'failed' | 'unchanged'>(project.savedAt?'saved':'unchanged')
  const [savedAt, setSavedAt] = useState(project.savedAt)
  const panels = useCadPanels()
  const [collapsed, setCollapsed] = useState<string[]>(doctorReview?['参考模型']:[])
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [selectedComment, setSelectedComment] = useState<string | null>(comments[0]?.id ?? null)
  const [sketchDraft, setSketchDraft] = useState<CadSketch | null>(null)
  const [sketchTool, setSketchTool] = useState('矩形')
  const [pendingPoints, setPendingPoints] = useState<[number, number][]>([])
  const [constraint, setConstraint] = useState('水平')
  const [dimension, setDimension] = useState(20)
  const [params, setParams] = useState({ axis: 'Z', factor: 1, spacing: 15, distance: 8, direction: 1, diameter: 2.4, depth: 5, radius: 2, offset: 9, targetId: 'plate', sketchId: '', x: 0, y: 0, z: 0, angle: 90, count: 3 })
  const [commandParams, setCommandParams] = useState(initialCommandParams)
  const preparedCommand = useMemo(() => isExtendedCommand(activeTool) ? prepareCadCommand(project, activeTool!, commandParams, true) : { project }, [project,activeTool,commandParams])
  const displayBase = geometryPreview || (preparedCommand.error ? project : preparedCommand.project)
  // Keep "show all" and isolation within the submitted objects and their reference.
  const displayObjects = useMemo(() => {
    if(!doctorReview||!reviewData)return displayBase.objects
    const submitted=new Set(reviewData.submittedIds)
    return displayBase.objects.filter(o=>o.kind==='reference'||submitted.has(o.id))
  },[displayBase.objects,doctorReview,reviewData])
  const displayProject = useMemo(() => ({ ...displayBase, objects: displayObjects.map((object) => ({ ...(['旋转对象', '缩放对象', '镜像'].includes(activeTool ?? '') && object.id === params.targetId && object.kind !== 'reference' && !object.locked ? transformCadObject(object, activeTool!, params.axis, params.angle, params.factor) : object), ...viewPrefs.objects[object.id] })) }), [displayBase, displayObjects, viewPrefs.objects, activeTool, params.targetId, params.axis, params.angle, params.factor])
  const [sectionOffset, setSectionOffset] = useState(0)
  const [sectionAxis, setSectionAxis] = useState<'X' | 'Y' | 'Z'>('X')
  const [sectionDirection, setSectionDirection] = useState(1)
  const extrudeReturnRef = useRef<typeof params | null>(null)
  const [metrics, setMetrics] = useState<CadMetrics | null>(null)
  const [scale, setScale] = useState<CadScale|null>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<CadScene | null>(null)
  const updateOutlines=useCallback((rows:HollowOutline[],hover?:GeometryValues)=>sceneRef.current?.setHollowOutlines(rows,hover),[])
  const startPick=useCallback((key:string)=>{setPicking(key);setPicked(null)},[])
  const projectRef = useRef(project)
  const savedContentRef = useRef(cadProjectContent(project))
  const sketchHandlerRef = useRef<(point: [number, number]) => void>(() => {})
  const annotationClickRef = useRef<(x:number,y:number)=>boolean>(()=>false)
  const selectHandlerRef = useRef<(id: string | null) => void>(() => {})
  const cancelHandlerRef = useRef<() => void>(() => {})
  const reviewRef=useRef(reviewPresentation);reviewRef.current=reviewPresentation;
  const [reviewPins,setReviewPins]=useState<{id:string;label:string;x:number;y:number;selected:boolean}[]>([]);
  const readOnly = justSubmitted||!!reviewPresentation||!!storageIssue||!!sourceError||!localModel&&(task.status === '待审核' || task.status === '已完成')
  const medicalTool=activeTool?.startsWith('medical:')?medicalToolById.get(activeTool.slice(8)):undefined
  const selected = (locatedProject||displayProject).objects.find((object) => object.id === selectedId)
  const patternLibrary=useMemo(()=>medicalPatterns(project.objects),[project.objects])
  const toolContext=medicalToolContext(loadState==='ready',readOnly,selected,surface)
  const editable = !readOnly && loadState==='ready' && selected && !selected.locked && selected.kind !== 'reference'
  const content = cadProjectContent(project)
  const historySelectionRef=useRef(project.selectedId)
  useEffect(() => { setTreeInfo(info=>info&&(info.annotationId||info.ownerId&&!project.objects.some(o=>o.id===info.ownerId)||info.featureId&&!project.features.some(f=>f.id===info.featureId)||info.regionId&&!project.regions?.some(r=>r.id===info.regionId))?null:info);if(historySelectionRef.current!==project.selectedId||selectedId&&!project.objects.some(o=>o.id===selectedId))setSelectedId(project.objects.some(o=>o.id===project.selectedId)?project.selectedId:null);historySelectionRef.current=project.selectedId }, [project])
  const measureMode=activeTool==='两点距离'?'distance':activeTool==='三点角度'?'angle':null
  const selecting=!!medicalTool&&['brush','lasso','contour'].includes(medicalTool.id)
  const modelCommand = Boolean(activeTool && !['测量', '分析', '截面', '视图显示设置','两点距离','三点角度'].includes(activeTool))
  projectRef.current = project
  const captureSession=useCallback(()=>{const camera=sceneRef.current?.captureView();if(camera){const saved=cadSessionView(user!.id,task.id,sourceId);setCadSessionView(user!.id,task.id,sourceId,{selectedId:saved?saved.selectedId:projectRef.current.selectedId,camera})}},[user?.id,task.id,sourceId])
  const persist = useCallback((force=false) => {
    if(reviewRef.current)return true
    const unchanged=savedContentRef.current===cadProjectContent(projectRef.current)
    if(unchanged&&(!force||projectRef.current.savedAt))return true
    if(storageGuard.current.storageIssue||storageGuard.current.sourceError)return false
    if(cadProjectCompatibility(task.id,projectRef.current.upstreamModelId,projectRef.current.upstreamVersion,storage).status!=='normal'){setCompatibilityRevision(v=>v+1);return false}
    setSaveState('saving')
    try { const saved=saveCadProject(projectRef.current,storage);savedContentRef.current=cadProjectContent(saved);projectRef.current=saved;setSavedAt(saved.savedAt);setSaveError('');setSaveState('saved');return true }
    catch(error){setSaveError(error instanceof DOMException&&error.name==='QuotaExceededError'?'浏览器存储空间不足。请保留当前页面，释放空间后重试保存。':error instanceof Error?error.message:'本地工程写入失败，请保留当前页面并重试。');setSaveState('failed');return false}
  }, [storage,task.id])
  useEffect(() => {
    if(reviewPresentation||storageIssue||sourceError)return
    if(content===savedContentRef.current){setSaveState(savedAt?'saved':'unchanged');return}
    setSaveState('saving');const timer=window.setTimeout(persist,1000);return()=>window.clearTimeout(timer)
  }, [content,persist,sourceError,storageIssue])
  useEffect(()=>{
    const flush=(event:Event)=>{
      captureSession()
      const unsavedSelection=unsavedCadSelection(project,surfaceRef.current,sourceId,sourceVersion)
      const pending=!!(sketchDraft||unsavedSelection||(medicalTool?!selecting&&!inspectionTools.has(medicalTool.id):modelCommand||isExtendedCommand(activeTool)))
      if(pending&&!leavePending.current)leavePending.current=new Promise<boolean>(resolve=>setLeaveDecision(()=>(ok:boolean)=>{leavePending.current=null;resolve(ok)}))
      const result=pending?leavePending.current!:Promise.resolve(persist())
      ;(event as CustomEvent<{checks:(boolean|Promise<boolean>)[]}>).detail.checks.push(result)
    }
    window.addEventListener('clinivol-cad-before-leave',flush);window.addEventListener('clinivol-before-account-change',flush)
    return()=>{window.removeEventListener('clinivol-cad-before-leave',flush);window.removeEventListener('clinivol-before-account-change',flush)}
  },[persist,captureSession,activeTool,sketchDraft,modelCommand,project.regions,sourceId,sourceVersion]);
  useEffect(()=>{
    const saveBeforeSwitch=(event:Event)=>{
      const detail=(event as CustomEvent<{taskIds:string[];checks:Promise<boolean>[];errors:string[]}>).detail
      if(!detail.taskIds.includes(task.id))return
      const unfinished=!!(sketchDraft||unsavedCadSelection(project,surfaceRef.current,sourceId,sourceVersion)||(medicalTool?!selecting&&!inspectionTools.has(medicalTool.id):modelCommand||isExtendedCommand(activeTool)))
      if(unfinished){detail.errors.push('请先确认或取消当前 CAD 操作，再切换订单。');detail.checks.push(Promise.resolve(false));return}
      captureSession();const saved=persist();if(!saved)detail.errors.push('CAD 工程保存失败，请重试后再切换订单。');detail.checks.push(Promise.resolve(saved))
    }
    window.addEventListener('clinivol-workspace-save-before-switch',saveBeforeSwitch)
    return()=>window.removeEventListener('clinivol-workspace-save-before-switch',saveBeforeSwitch)
  },[persist,captureSession,task.id,activeTool,sketchDraft,modelCommand,project.regions,sourceId,sourceVersion])
  useEffect(() => () => { if (!reviewRef.current&&!storageGuard.current.storageIssue&&!storageGuard.current.sourceError&&savedContentRef.current !== cadProjectContent(projectRef.current)) { try { saveCadProject(projectRef.current,storage) } catch { /* Preserve the previous successful save. */ } } }, [])
  useEffect(() => { if (readOnly) { setActiveTool(null); setSketchDraft(null); setPendingPoints([]); setContext(null); setRename(null); extrudeReturnRef.current = null; const saved = reviewPresentation?reviewProject():readCadProject(task.id, sourceId, sourceVersion,storage); savedContentRef.current = cadProjectContent(saved); history.reset(saved) } }, [readOnly, task.id, task.approvedModel])
  useEffect(() => { if (reviewFocus) { setCommentsOpen(true); setSelectedComment(reviewFocus.commentId ?? comments[0]?.id ?? null); onReviewFocusConsumed() } }, [reviewFocus, comments, onReviewFocusConsumed])
  useEffect(()=>{
    let active=true;const controller=new AbortController()
    setLoadIssue(null);setMetrics(null)
    setUpstream({annotations:[]})
    setTreeInfo(info=>info?.annotationId?null:info)
    if(sourceError){setLoadIssue(source.issue!);setLoadState('not-ready');return()=>controller.abort()}
    setLoadState('loading')
    const load=async()=>{
      let model:PreviewModel|undefined=localModel?.model
      let annotations:CadAnnotation[]=[], name:string|undefined
      if(!localModel&&reviewPresentation){const loaded=await readCadReview(reviewPresentation.result,controller.signal);model=loaded.model;if(active){if(loaded.cad){const c=loaded.cad;setReviewData(c);if(doctorReview)name=c.reference.name;const snapshot=reviewProject(c);projectRef.current=snapshot;history.reset(snapshot);setSelectedId(snapshot.selectedId);setTreeSelection(snapshot.selectedId?{objectId:snapshot.selectedId,kind:'delivery',version:c.version}:null);setCollapsed(groups=>groups.filter(g=>!['提交成果','最终成果'].includes(g)));setViewPrefs({objects:{},planes:false});setDelivery({id:reviewPresentation.result.id,version:c.version,reviewStatus:c.reviewStatus,locked:c.locked,objects:c.objects})}else{
        const snapshot=reviewProject();projectRef.current=snapshot;history.reset(snapshot)
        if(doctorReview){
          const result=reviewPresentation.result
          setReviewData(null)
          setDelivery({id:result.id,version:result.version,locked:!!result.locked,reviewStatus:result.reviewStatus||task.status,objects:[{objectId:'jaw',name:snapshot.objects[0].name}]})
          setSelectedId('jaw')
          setTreeSelection({objectId:'jaw',kind:'delivery',version:result.version})
        }
      }}}
      else if(!localModel&&task.cadDelivery&&(task.status==='已完成'||!storage.getItem('clinivol-cad-project-'+task.id))){
        const loaded=await (prepared?.cadDelivery??readCadReview(task.cadDelivery,controller.signal,source.reference));model=loaded.model;
        annotations=loaded.annotations;name=loaded.cad?.reference.name
        if(active&&loaded.cad){const c=loaded.cad,locked=task.status==='已完成',snapshot={...structuredClone(c.project),...(locked?{camera:undefined}:{}),objects:c.project.objects.map(o=>({...o,...(locked?{locked:true,visible:c.submittedIds.includes(o.id)}:{})}))};projectRef.current=snapshot;history.reset(snapshot);setSelectedId(snapshot.selectedId);setDelivery({id:task.cadDelivery.id,version:c.version,reviewStatus:c.reviewStatus,locked:c.locked,objects:c.objects})}
      }
      else if(!localModel&&source.reference){
        const reference=await (prepared?.cadReference??readCadReference(source.reference,controller.signal))
        model=reference.model;annotations=reference.annotations;name=reference.name
      }
      if(!active||!viewportRef.current)return
      const restoredCamera=reviewPresentation?undefined:cadSessionView(user!.id,task.id,sourceId)?.camera
      const scene = new CadScene(viewportRef.current!, {
        demoAsset:legacyDemo,
        selectionOutline:!reviewPresentation,
        onMeasurement:setMeasurement,
        onSurfaceSelection:reviewPresentation?undefined:setSurface,
        ...(model?{model,onReviewMarkers:setReviewPins}:{}),
        onAnnotationClick:annotations.length?(x,y)=>annotationClickRef.current(x,y):undefined,
        onLoad: () => { setUpstream({annotations,name});if(restoredCamera)scene.recallView(restoredCamera);setLoadState('ready'); setScale(scene.getScale()); setCoordinates(scene.getCoordinateRulers()); setMetrics(scene.metrics(projectRef.current.selectedId ?? 'jaw')) },
        onError:(message)=>{if(active){setLoadIssue(cadSceneIssue(new Error(message)));setLoadState('error')}},
        onView: setView, onContext: (id, x, y) => contextHandlerRef.current(id, x, y),
        onSelect: (id) => selectHandlerRef.current(id),
        onSketchPoint: (point) => sketchHandlerRef.current(point),
        onCamera: (camera) => { if(!sceneRef.current)return;setScale(sceneRef.current.getScale());setCoordinates(sceneRef.current.getCoordinateRulers());const saved=cadSessionView(user!.id,task.id,sourceId);setCadSessionView(user!.id,task.id,sourceId,{selectedId:saved?saved.selectedId:projectRef.current.selectedId,camera}) },
      })
      sceneRef.current=scene;scene.update(projectRef.current,projectRef.current.selectedId);if(reviewRef.current)scene.setReview(reviewRef.current.spatial)
    }
    void load().catch(error=>{if(active){setLoadIssue(cadSceneIssue(error));setLoadState('error')}})
    return()=>{active=false;controller.abort();sceneRef.current?.dispose();sceneRef.current=null}
  },[loadAttempt,reviewPresentation?.result.id,reviewPresentation?.result.version,sourceId,sourceVersion,sourceError,localModel?.hash,task.status==='已完成'?task.cadDelivery?.id:undefined])
  useEffect(()=>{sceneRef.current?.surface?.activate(!readOnly&&medicalTool&&['brush','lasso','contour'].includes(medicalTool.id)?medicalTool.id as SelectionMode:null,diameter)},[activeTool,diameter,readOnly,loadState]);
  useEffect(()=>{sceneRef.current?.measurements?.activate(measureMode)},[measureMode,loadState]);
  useEffect(()=>{sceneRef.current?.setGrid(grid)},[grid,loadState]);
  useEffect(()=>{sceneRef.current?.setGeometryPick(picking?(point,normal)=>setPicked(previous=>({key:picking,normal,points:['axis','direction','plane'].includes(picking)?[normal]:['path','boundary'].includes(picking)?[...(previous?.key===picking?previous.points:[]),point]:[point]})):null,editingParameters||medicalTool?.target==='design'?selectedId||undefined:'jaw')},[picking,loadState,selectedId,activeTool,editingParameters]);
  useEffect(()=>{sceneRef.current?.setReview(spatial)},[spatial,loadState])
  useEffect(()=>{
    const mark=spatial?.marks.find(m=>m.id===spatial.selectedId)
    if(!mark||loadState!=='ready')return
    const objectId=mark.anchor.kind==='model'?mark.anchor.objectId:undefined
    if(located){
      const id=objectId||located.data.submittedIds[0]
      if(id){
        setSelectedId(id)
        setTreeSelection({objectId:id,kind:'delivery',version:located.data.version})
        setTreeInfo(null)
        setSearch('')
        setCollapsed(groups=>groups.filter(g=>g!=='提交成果'&&g!=='最终成果'))
      }
    }else if(objectId)setViewPrefs(p=>({...p,objects:{...p.objects,[objectId]:{...p.objects[objectId],visible:true}}}))
    sceneRef.current?.focusReview(mark.anchor)
  },[spatial?.selectedId,spatial?.focusRequest,loadState,located])

  const preview = useMemo<CadPreview | undefined>(() => {
    const sketch = project.sketches.find((item) => item.id === params.sketchId && item.primitives.some((primitive) => ['矩形', '圆'].includes(primitive.kind)))
    if (!activeTool || !['拉伸', '孔', '圆角'].includes(activeTool) || activeTool === '拉伸' && !sketch) return undefined
    return { tool: activeTool, ...params, sketch }
  }, [activeTool, params, project.sketches])
  const highlightedObject=geometryPreview?.selectedId || (treeInfo?.annotationId && !activeTool ? null : selectedId)
  useEffect(() => {
    const draft = sketchDraft ? { ...sketchDraft, primitives: [...sketchDraft.primitives, ...(pendingPoints.length ? [{ kind: sketchTool, points: pendingPoints }] : [])] } : undefined
    if(locatedProject)sceneRef.current?.update({...locatedProject,sketches:[]},selectedId)
    else sceneRef.current?.update(reviewPresentation?{...displayProject,sketches:[]}:displayProject, highlightedObject, preview, draft,geometryPreview?.selectedId||undefined)
    setMetrics(selectedId ? sceneRef.current?.metrics(selectedId) ?? null : null)
  }, [locatedProject, displayProject, selectedId, highlightedObject, preview, sketchDraft, pendingPoints, sketchTool, loadState])
  useEffect(() => { sceneRef.current?.setSketchPlane(sketchDraft?.plane ?? null) }, [sketchDraft?.plane])
  useEffect(() => { sceneRef.current?.setSection(activeTool === '截面', sectionOffset, sectionAxis, sectionDirection) }, [activeTool, sectionOffset, sectionAxis, sectionDirection, loadState])
  useEffect(() => {
    if (selected && !selected.locked && (activeTool === '移动' || ['孔', '圆角'].includes(activeTool ?? '') && selected.kind === 'plate')) setParams((value) => value.targetId === selected.id ? value : { ...value, targetId: selected.id, x: selected.position[0], y: selected.position[1], z: selected.position[2] })
  }, [activeTool, selected])
  useEffect(() => {
    const key = (event: KeyboardEvent) => shortcutRef.current(event)
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    try { storage.setItem(viewStorageKey, JSON.stringify(viewPrefs)) } catch { /* UI settings stay usable in memory. */ }
    sceneRef.current?.setReferencePlanes(viewPrefs.planes, viewPrefs.planeVisibility)
  }, [viewPrefs, task.id, loadState])
  sketchHandlerRef.current = (point) => {
    if (!sketchDraft || ['尺寸', '约束'].includes(sketchTool)) return
    const points = [...pendingPoints, point]; const required = ['圆弧', '样条'].includes(sketchTool) ? 3 : 2
    if (points.length >= required) { setSketchDraft((draft) => draft ? { ...draft, primitives: [...draft.primitives, { kind: sketchTool, points }] } : draft); setPendingPoints([]) } else setPendingPoints(points)
  }
  const selectObject = (id: string | null,nodeKind:'object'|'delivery'=reviewPresentation&&delivery?.objects.some(o=>o.objectId===id)?'delivery':'object') => {
    // Empty viewport clicks are selection gestures, never destructive tool transitions.
    if(id===null&&(activeTool||located))return
    if(nodeKind==='object')feedback?.leave()
    if(id!==selectedId&&medicalTool&&!inspectionTools.has(medicalTool.id)&&!(id==='jaw'&&['source','region'].includes(medicalTool.target))){setTransition(()=>()=>{if(medicalTool.target==='design'){invalidateGeometry();setEditingParameters(null);setPicking(null);setPicked(null)}else{sceneRef.current?.surface?.clear();cancelTool()}setSelectedId(project.objects.some(o=>o.id===id)?id:null);setTreeInfo(null);if(id)panels.inspect()});return}
    if(id!==selectedId&&medicalTool&&inspectionTools.has(medicalTool.id))invalidateGeometry();
    setSelectedId(id);setTreeSelection(id?{objectId:id,kind:nodeKind,version:nodeKind==='delivery'?delivery?.version:undefined}:null); setTreeInfo(null); if (isExtendedCommand(activeTool)) setCommandParams((current)=>({...current,targetId:id??''}));if(activeTool&&featureTools.has(activeTool))setParams(current=>({...current,targetId:id||''}))
    if (id) {setExpandedObjects(current=>current.includes(id)?current:[...current,id]); const object = project.objects.find((item) => item.id === id); setCollapsed((current) => current.filter((group) => group !== (object?.kind === 'reference' ? '参考模型' : object?.kind === 'datum' ? '参考几何' : '设计模型'))); if (search) setSearch('') }
    if (id) panels.inspect()
  }
  useEffect(()=>{const previous=cadSessionView(user!.id,task.id,sourceId);setCadSessionView(user!.id,task.id,sourceId,{...previous,selectedId})},[selectedId,task.id,sourceId,user?.id])
  useEffect(()=>{sceneRef.current?.setNavigationOverride(windowZoom)},[windowZoom,loadState])
  selectHandlerRef.current = selectObject
  const projection=!located&&visibleAnnotations.length ? sceneRef.current?.referenceProjection() : undefined
  const selectAnnotation=(annotation:CadAnnotation)=>{
    feedback?.leave()
    // Viewing a reference never changes an active design tool's target or draft.
    if(!activeTool)setSelectedId('jaw')
    setTreeInfo(annotationInfo(annotation))
    setCollapsed(groups=>groups.filter(g=>g!=='参考模型'&&g!=='上游标注'))
    panels.toggle('right',true)
    sceneRef.current?.focusReferenceAnnotation(annotation.points)
  }
  annotationClickRef.current=(x,y)=>{
    if(activeTool || !projection)return false
    const hit=annotationAt(visibleAnnotations,projection,x,y)
    if(!hit)return false
    if(search)setSearch('')
    selectAnnotation(hit)
    return true
  }
  const changeObject = (id: string, changes: Partial<CadObject>) => {
    feedback?.leave()
    const object = project.objects.find((item) => item.id === id)
    if (!object) return
    if(changes.name!==undefined){
      if(object.kind==='reference'||readOnly||object.locked){layerNames.rename('object:'+id,changes.name);return}
      layerNames.clear('object:'+id)
    }
    // Reference appearance and read-only browsing are view preferences, never approved engineering data.
    if (object.kind === 'reference' || readOnly) {
      const display = Object.fromEntries(Object.entries(changes).filter(([key]) => ['color', 'opacity', 'visible'].includes(key)))
      if (Object.keys(display).length) setViewPrefs((current) => ({ ...current, objects: { ...current.objects, [id]: { ...current.objects[id], ...display } } }))
      return
    }
    if(geometryBasis.current){invalidateGeometry();setGeometryError('对象属性已更新，请重新生成预览。')}
    if (object.locked && Object.keys(changes).some((key) => !['visible', 'locked'].includes(key))) return
    setViewPrefs((current) => { const objects = { ...current.objects }; const display = { ...objects[id] }; for (const key of Object.keys(changes)) delete display[key as keyof typeof display]; if (Object.keys(display).length) objects[id] = display; else delete objects[id]; return { ...current, objects } })
    setProject((current) => ({ ...current, objects: current.objects.map((item) => item.id === id ? { ...item, ...changes } : item) }), Object.keys(changes).every((key) => ['name', 'color', 'opacity'].includes(key)) ? `property:${id}:${Object.keys(changes).join(',')}` : undefined)
  }
  const toggleGroup = (id: string) => setCollapsed((value) => value.includes(id) ? value.filter((item) => item !== id) : [...value, id])
  const invalidateGeometry=()=>{geometryBasis.current=null;geometryEpoch.current++;geometryEngine.cancel();setGeometryBusy(false);setGeometryPreview(null);setGeometryResult(null);setGeometryError('')}
  const cancelTool = () => {
    setEditingParameters(null);setToolStatus(null);invalidateGeometry();setPicking(null);setPicked(null)
    const resume = extrudeReturnRef.current
    extrudeReturnRef.current = null
    setSketchDraft(null); setPendingPoints([])
    if (resume) { setParams(resume); setActiveTool('拉伸') } else setActiveTool(null)
  }
  cancelHandlerRef.current = cancelTool
  const applyTool = (tool: string) => {
    setEditingParameters(null);setToolStatus(null)
    if (loadState !== 'ready') return
    if(treeInfo?.annotationId)setTreeInfo(null)
    if(tool.startsWith('medical:')){const id=tool.slice(8),definition=medicalToolById.get(id);if(!definition)return;const reason=medicalToolReason(definition,toolContext);if(reason){void MessagePlugin.warning(reason);return}if(id==='clear-region'){setClearSelectionOpen(true);return}invalidateGeometry();setPicking(null);setPicked(null);setActiveTool(activeTool===tool?null:tool);return}
    if (sketchDraft) { void MessagePlugin.info('请先完成或取消当前草图'); return }
    if (readOnly && !['测量', '分析', '截面','两点距离','三点角度','视图显示设置'].includes(tool)) return
    if (tool !== '草图') extrudeReturnRef.current = null
    invalidateGeometry();setPicking(null);setPicked(null)
    if(['测量','分析'].includes(tool)&&(!selected||!selected.visible))setSelectedId(displayProject.objects.find(o=>o.visible&&o.kind==='reference')?.id||null)
    setActiveTool(tool)
    if (isExtendedCommand(tool)) { const sketches=closedSketches(project); setCommandParams({...initialCommandParams,targetId:selected && selected.kind!=='reference'&&!selected.locked?selected.id:'',sketchId:sketches[0]?.id??'',sketch2Id:sketches[1]?.id??'',angle:tool==='拔模'?8:360}); return }
    const target = selected && !selected.locked && (['孔', '圆角'].includes(tool) ? selected.kind === 'plate' : selected.kind !== 'reference') ? selected.id : ''
    setParams((value) => ({ ...value, targetId: target, sketchId: project.sketches.find((sketch) => sketch.primitives.some((primitive) => ['矩形', '圆'].includes(primitive.kind)))?.id ?? '', x: selected?.position[0] ?? 0, y: selected?.position[1] ?? 0, z: selected?.position[2] ?? 0 }))
  }
  const chooseTool=(tool:string)=>{
    feedback?.leave()
    const next=tool.startsWith('medical:')?tool.slice(8):'',current=medicalTool?.id
    const replaceRegion=unsavedCadSelection(project,surface,sourceId,sourceVersion)&&(current&&['brush','lasso'].includes(next)&&surface.points.length||next==='contour'&&surface.faces.length&&!surface.points.length)
    const pendingParameters=!!medicalTool&&!['brush','lasso','contour'].includes(medicalTool.id)&&!inspectionTools.has(medicalTool.id)&&tool!==activeTool
    if(replaceRegion||pendingParameters){setTransition(()=>()=>{if(replaceRegion)sceneRef.current?.surface?.clear();applyTool(tool)});return}
    applyTool(tool)
  }
  const saveSurface=()=>{
    const selected=surfaceRef.current;if(readOnly||!selected.faces.length||selected.error)return
    const region={id:newCadId(),name:'选区',sourceId,sourceVersion,faces:[...selected.faces],points:structuredClone(selected.points),closed:selected.closed}
    setProject(current=>({...current,regions:[...(current.regions||[]),region]}));setActiveTool(null);void MessagePlugin.success('选区已加入工程，将自动保存。')
  }
  const computeMedical=async(values:GeometryValues,hollowBatch?:HollowBatchItem[])=>{
    if(!medicalTool||readOnly||geometryBusy||loadState!=='ready')return
    const reason=editingParameters?(!toolContext.design?'目标对象不可编辑。':''):medicalToolReason(medicalTool,toolContext);if(reason){setGeometryError(reason);return}
    invalidateGeometry();setPicking(null);const epoch=geometryEpoch.current,tool=medicalTool;geometryBasis.current=cadProjectContent(project)
    // The cutter reads the hidden source explicitly. Preserve the user's visibility
    // settings when a hollow preview is rejected and the editor stays open.
    sceneRef.current?.update(tool.id==='hollow'&&!geometryPreview?displayProject:project,selectedId)
    const sourceMesh=sceneRef.current?.geometry('jaw',true),target=selectedId&&selectedId!=='jaw'?sceneRef.current?.geometry(selectedId):null
    if(!sourceMesh){setGeometryError('源网格不可用，请重新载入模型。');return}
    const curves=project.objects.filter(o=>o.mesh?.line).map(o=>({id:o.id,name:o.name,points:sceneRef.current?.curve(o.id)||[]}))
    setGeometryBusy(true)
    try{
      const committed=project.objects.find(o=>o.id===selectedId),transformed=committed&&(committed.position.some(n=>n!==0)||committed.rotation?.some(n=>n!==0)||committed.scale?.some(n=>n!==1)),metadata=transformed?transformMedicalGeometry(committed.medical,committed):committed?.medical
      const edited=editingParameters&&metadata?(editingParameters.remove?{...structuredClone(metadata),steps:metadata.steps?.filter((_,index)=>index!==editingParameters.stepIndex)}:editedMedicalRecipe(metadata,values,editingParameters.stepIndex)):metadata
      const result=await geometryEngine.run({tool:editingParameters?'replay':tool.id,values:editingParameters?{thickness:editingParameters.stepIndex===undefined?values.thickness:metadata?.thickness||0}:values,source:sourceMesh,target:target||undefined,medical:edited,faces:surface.faces,regionPoints:surface.points,curves,hollowBatch})
      if(epoch!==geometryEpoch.current)return
      if(geometryBasis.current!==cadProjectContent(projectRef.current)){invalidateGeometry();setGeometryError('工程已更新，请重新生成预览。');return}
      if(result.mesh){
        const creates=new Set(['fit-body','repair-body','insole','zone','trunk-zone','dental-zone','adjust-contour','foot-outline','plate-path','defect-boundary','dental-edge','direction','guide-axis','marker','attachment','mirror-reference','surface-repair','plate-body','guide-sleeve'])
        const existing=creates.has(tool.id)&&!editingParameters?undefined:project.objects.find(o=>o.id===selectedId)
        if((!creates.has(tool.id)||editingParameters)&&(!existing||existing.locked||existing.kind==='reference'))throw Error('目标对象不可编辑。')
        const id=existing?.id||newCadId(),base=existing||project.objects[0]
        const object:CadObject={...base,id,name:editingParameters&&editingParameters.stepIndex===undefined?String(values.name||existing?.name||tool.name):existing?.name||uniqueCadObjectName(project,result.name||tool.name),kind:result.kind||'generated',material:existing?.material||'未指定',locked:false,visible:true,position:[0,0,0],rotation:undefined,scale:undefined,construction:undefined,draft:undefined,normalOffset:undefined,mesh:result.mesh,medical:result.medical,holes:[],fillet:0}
        const features=project.features.map(feature=>{
          if(!editingParameters||feature.id!==editingParameters.featureId)return feature
          if(editingParameters.remove)return {...feature,parameters:{...feature.parameters,_removed:1}}
          if(tool.id==='hollow'&&editingParameters.stepIndex!==undefined){
            const step=result.medical?.steps?.[editingParameters.stepIndex]
            if(step?.tool!=='hollow'||step.values._featureId!==feature.parameters._featureId)throw Error('透气孔关联已改变，请重新选择特征。')
            return {...feature,parameters:{...step.values}}
          }
          return feature
        })
        if(hollowBatch)features.push(...hollowBatchFeatures(id,hollowBatch,result))
        else features.push({
          id:newCadId(),name:editingParameters?.remove?'移除图案':editingParameters?'修改'+tool.name:tool.name,
          tool:editingParameters?'编辑参数':tool.command,objectId:id,at:new Date().toISOString(),
          parameters:{...values,...(!editingParameters&&tool.id==='label'?{_patternId:result.medical!.steps!.at(-1)!.values._patternId}:{}),...(editingParameters?.featureId?{featureId:editingParameters.featureId}:{})}
        })
        setGeometryPreview({...project,selectedId:id,objects:existing?project.objects.map(o=>o.id===id?object:o):[...project.objects,object],features})
      }
      setGeometryResult(result)
    }catch(e){if(epoch===geometryEpoch.current)setGeometryError(e instanceof Error?e.message:'计算失败，请检查参数。')}
    finally{if(epoch===geometryEpoch.current)setGeometryBusy(false)}
  }
  const applyMedical=()=>{if(!geometryPreview||geometryBusy||readOnly)return;if(geometryBasis.current!==cadProjectContent(projectRef.current)){invalidateGeometry();setGeometryError('工程已更新，请重新生成预览。');return}setProject(geometryPreview);setSelectedId(geometryPreview.selectedId);setTreeInfo(null);setExpandedObjects(current=>geometryPreview.selectedId&&!current.includes(geometryPreview.selectedId)?[...current,geometryPreview.selectedId]:current);setCollapsed(current=>current.filter(group=>group!=='设计模型'));panels.toggle('right',true);cancelTool();void MessagePlugin.success('模型已更新，将自动保存。')}
  useEffect(()=>{if(geometryBasis.current&&geometryBasis.current!==content){invalidateGeometry();setGeometryError('对象属性已更新，请重新生成预览。')}},[content])
  useEffect(()=>()=>{geometryEpoch.current++},[])
  useEffect(()=>{
    if(activeTool!=='分析'||loadState!=='ready')return
    let current=true;const mesh=selectedId?sceneRef.current?.geometry(selectedId):null
    setGeometryResult(null);setGeometryError('');if(!mesh)return
    setGeometryBusy(true);void geometryEngine.run({tool:'quality',values:{},source:mesh,target:mesh,faces:[],regionPoints:[]}).then(r=>{if(current)setGeometryResult(r)}).catch(e=>{if(current)setGeometryError(e.message)}).finally(()=>{if(current)setGeometryBusy(false)})
    return()=>{current=false;geometryEngine.cancel()}
  },[activeTool,selectedId,loadState,content])
  const changeScheme=(id:string)=>{
    if(id===schemeId||!medicalMenu(id))return
    const apply=()=>{cancelTool();setContext(null);setSchemeId(id);try{storage.setItem(`clinivol-cad-tool-scheme-${task.id}`,id)}catch{void MessagePlugin.warning('工具方案已切换，本次偏好未能保存。')}}
    if(activeTool||sketchDraft){setTransition(()=>apply);return}apply()
  }
  const finishSketch = () => {
    if (!sketchDraft?.primitives.length) { void MessagePlugin.warning('请先在视窗中绘制草图'); return }
    const sketch = { ...sketchDraft, name: '草图' }
    const resume = extrudeReturnRef.current
    if (resume && !sketch.primitives.some((primitive) => ['矩形', '圆'].includes(primitive.kind))) { void MessagePlugin.warning('请绘制矩形或圆作为拉伸轮廓'); return }
    setProject((current) => ({ ...current, sketches: [...current.sketches, sketch], features: [...current.features, { id: newCadId(), name: sketch.name, tool: '草图', at: new Date().toISOString(), parameters: { plane: sketch.plane }, objectId: sketch.id }] })); cancelTool()
    if (resume) setParams({ ...resume, sketchId: sketch.id })
  }
  const confirmFeature = () => {
    if (readOnly || !activeTool || loadState !== 'ready') return
    if (isExtendedCommand(activeTool)) { const result=prepareCadCommand(project,activeTool,commandParams); if(result.error){ void MessagePlugin.warning(result.error); return } setProject(result.project); setSelectedId(result.selectedId??null); if (result.selectedId) panels.inspect(); cancelTool(); return }
    const target = project.objects.find((object) => object.id === params.targetId)
    if (activeTool === '拉伸' && !project.sketches.some((sketch) => sketch.id === params.sketchId && sketch.primitives.some((primitive) => ['矩形', '圆'].includes(primitive.kind)))) { void MessagePlugin.warning('请选择包含矩形或圆的闭合草图'); return }
    if (activeTool !== '拉伸' && (!target || target.locked)) { void MessagePlugin.warning('请选择可编辑的设计对象'); return }
    if (target?.kind === 'reference') return
    if (['孔', '圆角'].includes(activeTool) && target?.kind !== 'plate') { void MessagePlugin.warning('请选择修复板对象'); return }
    if (['旋转对象', '缩放对象', '镜像'].includes(activeTool) && target) {
      if (!Number.isFinite(params.angle) || !Number.isFinite(params.factor) || params.factor <= 0) { void MessagePlugin.warning('请输入有效的角度和比例'); return }
      setProject((current) => ({ ...current, objects: current.objects.map((object) => object.id === target.id ? transformCadObject(object, activeTool, params.axis, params.angle, params.factor) : object), features: [...current.features, { id: newCadId(), name: `${activeTool}${current.features.filter((item) => item.tool === activeTool).length + 1}`, tool: activeTool, objectId: target.id, at: new Date().toISOString(), parameters: { axis: params.axis, angle: params.angle, factor: params.factor } }] }))
      cancelTool(); return
    }
    const objectId = activeTool === '拉伸' ? newCadId() : params.targetId
    setProject((current) => ({ ...current, selectedId: objectId,
      objects: activeTool === '拉伸' ? [...current.objects, { id: objectId, name: `拉伸实体${current.objects.filter((object) => object.kind === 'extrusion').length + 1}`, kind: 'extrusion', visible: true, locked: false, color: '#7299ad', opacity: 1, material: '未指定', position: [0, 0, 0], fillet: 0, holes: [], distance: params.distance * params.direction, sketchId: params.sketchId }] : current.objects.map((object) => object.id !== objectId ? object : { ...object, ...(activeTool === '孔' ? { holes: [...object.holes, { diameter: params.diameter, depth: params.depth, offset: params.offset }] } : activeTool === '圆角' ? { fillet: params.radius } : { position: [params.x, params.y, params.z] as [number, number, number] }) }),
      features: [...current.features, { id: newCadId(), name: `${activeTool}${current.features.filter((feature) => feature.tool === activeTool).length + 1}`, tool: activeTool, objectId, at: new Date().toISOString(), parameters: activeTool === '拉伸' ? { distance: params.distance, direction: params.direction } : activeTool === '孔' ? { diameter: params.diameter, depth: params.depth, offset: params.offset } : activeTool === '圆角' ? { radius: params.radius } : { x: params.x, y: params.y, z: params.z } }],
    })); setSelectedId(objectId); cancelTool()
  }
  const switchLocalModel=(model:CadLocalModel|null)=>{
    const apply=()=>{if(!storageIssue&&!sourceError&&!persist()){void MessagePlugin.error('当前工程保存失败，请处理后再切换模型。');return}onLocalModelChange(model)}
    if(activeTool||sketchDraft||surface.faces.length||surface.points.length||savedContentRef.current!==cadProjectContent(projectRef.current)){setRemovingModel(!model);setTransition(()=>apply)}else apply()
  }
  const importModel=async(file:File)=>{setImporting(true);try{const model=await readCadLocalModel(file);switchLocalModel(model)}catch(error){void MessagePlugin.error((error as Error).message)}finally{setImporting(false);if(importRef.current)importRef.current.value=''}}
  const requestSubmit = () => {
    if(readOnly)return
    if(localModel){void MessagePlugin.info('手动载入的模型不能作为正式成果提交。');return}
    if (!task.simulationSubmission&&loadState !== 'ready') { void MessagePlugin.warning('请等待参考模型成功加载'); return }
    if (activeTool) { void MessagePlugin.warning('请先完成或取消当前操作'); return }
    if(storageIssue||sourceError){void MessagePlugin.warning(storageIssue||sourceError);return}
    if (!persist(true)) { void MessagePlugin.error('工程保存失败，请重试后再提交'); return }
    if(task.sharedBusiness){feedback?.leave();setCommentsOpen(false);setSubmissionProject(structuredClone(projectRef.current));return}
    onSubmit()
  }
  const submissionRequestSeen=useRef(0)
  useEffect(()=>{if(submissionRequest&&submissionRequestSeen.current!==submissionRequest&&loadState==='ready'&&!reviewPresentation){submissionRequestSeen.current=submissionRequest;if(!readOnly)requestSubmit()}},[submissionRequest,loadState,!!reviewPresentation,readOnly])

  const closeContext = useCallback(() => { setContext(null); viewportRef.current?.querySelector('canvas')?.focus() }, [])
  const viewAction = (action: string) => {
    if(action==='named'){setNamedRequest(n=>n+1);return}
    const scene = sceneRef.current; if (!scene) return
    if(action==='grid'){setGrid(v=>!v);return}
    if(action==='ruler'){setRuler(v=>!v);return}
    if(action==='coordinate-ruler'){setCoordinateRuler(v=>!v);return}
    if(action==='upstream-annotations'){toggleAnnotation();return}
    if(action==='show-all'){feedback?.leave();setViewPrefs(v=>({...v,objects:Object.fromEntries(displayProject.objects.map(o=>[o.id,{...v.objects[o.id],visible:true}]))}));return}
    if (action === 'fit') { if (!scene.fit()) void MessagePlugin.info('当前没有可见模型') }
    else if (action === 'previous') scene.previousView()
    else if (action === 'projection') scene.setProjection(view.projection === 'orthographic' ? 'perspective' : 'orthographic')
    else if (action === 'edges') scene.setEdges(!view.edges)
    else if (action.startsWith('shading:')) scene.setShading(action.split(':')[1] as CadShading)
    else if (action === 'quality') scene.setHighQuality(!view.highQuality)
    else if (action === 'boundary') scene.setBoundary(!view.boundary)
    else if (action === 'normal') scene.setNormalToSketch(!view.normalToSketch)
    else if (action === 'window') { setWindowZoom(true) }
    else if (action === 'settings' || action === 'section') { if (activeTool) { void MessagePlugin.info('请先完成或取消当前操作'); return } if (action === 'settings') {setActiveTool('视图显示设置')} else chooseTool('截面') }
    else if (action.startsWith('direction:')) scene.setDirection(action.slice(10).split(',').map(Number) as [number,number,number])
    else if (action.startsWith('turn:')) { const [,direction,degrees] = action.split(':'); scene.rotateView(direction as Parameters<CadScene['rotateView']>[0],Number(degrees)) }
    else if (action === 'reset') scene.resetView()
    else scene.setView(action, true, true)
  }
  const editObjectParameters=(object:CadObject,featureId?:string)=>{
    if(readOnly||object.locked||object.kind==='reference'||activeTool||loadState!=='ready')return
    const feature=featureId?project.features.find(f=>f.id===featureId):undefined,recipe=feature?recipeStepForFeature(project,object,feature):undefined
    if(!(object.medical?.patch||object.medical?.base&&recipe)||feature&&!recipe){if(feature)inspectTree('feature',feature.id);return}
    const definition=recipe?medicalToolById.get(recipe.step.tool):medicalToolById.get('fit-body')!
    if(!definition)return
    let initial:GeometryValues=recipe?{...recipe.step.values}:{name:object.name,thickness:object.medical.thickness||0,offset:object.medical.offset||0}
    if(recipe?.step.tool==='hollow'){
      try{initial=hollowFeatureValues(object,recipe.step)}
      catch(e){void MessagePlugin.error(e instanceof Error?e.message:'无法读取透气孔位置。');return}
    }
    invalidateGeometry();setSelectedId(object.id);setTreeInfo(feature?featureInfo(project,feature):null);setActiveTool(definition.command)
    setEditingParameters({objectId:object.id,featureId:feature?.id,stepIndex:recipe?.index,initial})
    panels.toggle('right',true)
  }
  const editPattern=(stepIndex?:number)=>{
    if(readOnly||!selectedId||geometryBusy)return
    const object=project.objects.find(o=>o.id===selectedId);if(!object||object.locked||object.kind==='reference')return
    const step=stepIndex===undefined?undefined:object.medical?.steps?.[stepIndex]
    if(stepIndex!==undefined&&step?.tool!=='label')return
    const feature=step?project.features.find(f=>f.objectId===object.id&&recipeStepForFeature(project,object,f)?.index===stepIndex):undefined
    const apply=()=>{invalidateGeometry();setPicking(null);setPicked(null);setTreeInfo(null);setActiveTool('medical:label');setPatternDraft(n=>n+1);setEditingParameters(step?{objectId:object.id,stepIndex,featureId:feature?.id,initial:{...medicalPatterns([object]).find(p=>p.stepIndex===stepIndex)!.values}}:null)}
    setTransition(()=>apply)
  }
  const openRegion=(region:NonNullable<typeof project.regions>[number])=>{
    feedback?.leave()
    if(readOnly||loadState!=='ready')return
    if(region.sourceId!==sourceId||region.sourceVersion!==sourceVersion){void MessagePlugin.warning('该选区属于不同的上游成果版本。');return}
    const apply=()=>{cancelTool();setSelectedId('jaw');setTreeInfo(regionInfo(project,region));sceneRef.current?.surface?.restore({...region,error:''});setActiveTool('medical:brush');panels.toggle('right',true)}
    if(activeTool&&!['medical:brush','medical:lasso','medical:contour'].includes(activeTool)||unsavedCadSelection(project,surface,sourceId,sourceVersion))setTransition(()=>apply);else apply()
  }
  const inspectTree = (kind: 'sketch' | 'feature', id: string) => {
    feedback?.leave()
    if (activeTool) return
    const sketch = project.sketches.find((item) => item.id === id)
    const feature = project.features.find((item) => item.id === id)
    if (kind === 'sketch' && sketch) setTreeInfo({ title: sketch.name, fields: [['类型', '草图'], ['参考平面', sketch.plane], ['图元数量', String(sketch.primitives.length)]] })
    if (kind === 'feature' && feature) {setSelectedId(feature.objectId||null);setTreeInfo(featureInfo(project,feature))}
    panels.toggle('right', true)
  }
  const openContext = (target: CadMenuTarget) => {
    feedback?.leave()
    if (activeTool || loadState !== 'ready') return
    if (target.kind === 'object') { setSelectedId(target.id); setTreeInfo(null) }
    setContext(target)
  }
  contextHandlerRef.current = (id, x, y) => openContext({ id, x, y, kind: id ? 'object' : 'blank', source: 'viewport' })
  const contextObject = displayProject.objects.find((object) => object.id === context?.id)
  const contextEditable = contextObject && contextObject.kind !== 'reference' && !contextObject.locked && !readOnly
  const contextActions: CadMenuAction[] = !context || context.kind === 'blank' ? [
    { id: 'fit', label: '适配全部模型' }, { id: 'reset', label: '恢复默认视角' }, { id: 'previous', label: '上一个视图', disabled: !view.hasPrevious },
    { id: 'projection', label: view.projection === 'orthographic' ? '切换至透视投影' : '切换至正交投影' }, { id: 'showAll', label: '显示所有对象' }, { id: 'settings', label: '视图显示设置' },
  ] : context.kind === 'plane' ? [{ id: 'inspect', label: '查看属性' }, { id: 'planes', label: (viewPrefs.planeVisibility?.[context.id!] ?? viewPrefs.planes) ? '隐藏参考平面' : '显示参考平面' }] : context.kind !== 'object' ? [{ id: 'inspect', label: '查看属性' }] : [
    { id: 'inspect', label: '查看属性' }, ...(contextEditable&&contextObject?.medical?.patch?[{id:'edit-generation',label:'编辑生成参数'}]:[]), { id: 'visibility', label: contextObject?.visible ? '隐藏' : '显示' }, { id: 'isolate', label: '隔离显示' },
    { id: 'transparent', label: '使之透明' }, { id: 'fitSelected', label: '缩放至选中', disabled: !contextObject?.visible }, { id: 'restoreDisplay', label: '恢复显示状态' },
    ...(doctorReview || contextObject?.kind === 'reference' ? [] : [{ id: 'appearance', label: '修改外观', disabled: !contextEditable }, { id: 'rename', label: '重命名', disabled: !contextEditable }, { id: 'delete', label: '删除', disabled: !contextEditable, danger: true }, ...(contextEditable ? [{ id: 'move', label: '移动' }, ...(contextObject.kind === 'plate' ? [{ id: 'hole', label: '孔' }, { id: 'fillet', label: '圆角' }] : [])] : [])]),
  ]
  const deleteObject = (id: string | null) => {
    const object = project.objects.find((item) => item.id === id)
    if (!object || object.kind === 'reference' || object.locked || readOnly || activeTool) return
    setProject((current) => ({ ...current, objects: current.objects.filter((item) => item.id !== id), features: current.features.filter((item) => item.objectId !== id) }))
    if (selectedId === id) { setSelectedId(null); setTreeInfo(null) }
    setViewPrefs((current) => { const objects = { ...current.objects }; delete objects[id!]; return { ...current, objects } })
  }
  const runContext = (action: string) => {
    if(action==='edit-generation'&&contextObject)editObjectParameters(contextObject)
    else if (action === 'inspect' || action === 'appearance') {
      if (context?.kind === 'object' && contextObject) { selectObject(contextObject.id); panels.toggle('right', true) }
      else if (context?.kind === 'sketch' || context?.kind === 'feature') inspectTree(context.kind, context.id!)
      else if (context?.kind === 'plane') { setTreeInfo({ title: `${context.id} 参考平面`, fields: [['类型', '默认参考几何'], ['平面', context.id!]] }); panels.toggle('right', true) }
    } else if (action === 'showAll') setViewPrefs((current) => ({ ...current, objects: Object.fromEntries(project.objects.map((object) => [object.id, { ...current.objects[object.id], visible: true }])) }))
    else if (action === 'planes' && context?.id) setViewPrefs((current) => ({ ...current, planeVisibility: { ...current.planeVisibility, [context.id!]: !(current.planeVisibility?.[context.id!] ?? current.planes) } }))
    else if (action === 'settings') { setActiveTool('视图显示设置');panels.toggle('right',true) }
    else if (contextObject && action === 'visibility') changeObject(contextObject.id, { visible: !contextObject.visible })
    else if (contextObject && action === 'isolate') setViewPrefs((current) => ({ ...current, objects: Object.fromEntries(project.objects.map((object) => [object.id, { ...current.objects[object.id], visible: object.id === contextObject.id }])) }))
    else if (contextObject && action === 'transparent') changeObject(contextObject.id, { opacity: .3 })
    else if (action === 'restoreDisplay') setViewPrefs((current) => ({ ...current, objects: {} }))
    else if (contextObject && action === 'fitSelected') sceneRef.current?.fit(contextObject.id)
    else if (contextEditable && contextObject && action === 'rename') setRename({ id: contextObject.id, value: contextObject.name })
    else if (action === 'delete') deleteObject(contextObject?.id ?? null)
    else if (action === 'move') chooseTool('移动')
    else if (action === 'hole') chooseTool('孔')
    else if (action === 'fillet') chooseTool('圆角')
    else viewAction(action)
  }
  shortcutRef.current = (event) => {
    if (!rootRef.current?.getClientRects().length || rename || event.defaultPrevented) return
    const target = event.target as HTMLElement | null
    if (target?.closest('input, textarea, select, [contenteditable="true"], [role="combobox"], [role="menu"], .cad-tool-menu') || target?.closest('[role="dialog"]') && !rootRef.current?.contains(target)) return
    if(event.key==='Delete'&&(treeInfo?.annotationId||target?.closest('[data-node-kind="upstream-annotations"]'))){event.preventDefault();return}
    const mod = event.ctrlKey || event.metaKey
    if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); persist(); return }
    if(measureMode&&mod&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();if(event.key.toLowerCase()==='y'||event.shiftKey)sceneRef.current?.measurements?.redo();else sceneRef.current?.measurements?.undo();return}
    if(medicalTool&&['brush','lasso','contour'].includes(medicalTool.id)){if(mod&&event.key.toLowerCase()==='z'){event.preventDefault();if(event.shiftKey)sceneRef.current?.surface?.redo();else sceneRef.current?.surface?.undo();return}if(mod&&event.key.toLowerCase()==='y'){event.preventDefault();sceneRef.current?.surface?.redo();return}if(event.key==='Delete'&&medicalTool.id==='contour'){event.preventDefault();sceneRef.current?.surface?.removePoint();return}}
    if (event.key === 'Escape') { if (windowZoom) { setWindowZoom(false); return } if (context) { event.preventDefault(); closeContext() } else if (activeTool) cancelTool(); else selectObject(null); return }
    if(located&&(event.key==='Delete'||(mod&&['z','y'].includes(event.key.toLowerCase())))){event.preventDefault();return}
    if (mod && ['z', 'y'].includes(event.key.toLowerCase())) {
      event.preventDefault(); if (readOnly) return
      if (modelCommand) { cancelTool(); return }
      if (event.key.toLowerCase() === 'y' || event.shiftKey) history.redo(); else history.undo()
    } else if (!mod && !event.altKey && event.key.toLowerCase() === 'f') { event.preventDefault(); sceneRef.current?.fit(selectedId ?? undefined) }
    else if (!mod && event.key === 'Delete') { event.preventDefault(); deleteObject(selectedId) }
  }
  const matches=(name:string)=>!search.trim()||name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  const featureName=(feature:CadFeature)=>layerNames.name('feature:'+feature.id,featureDisplayName(project,feature))
  const sketchName=(sketch:CadSketch)=>layerNames.name('sketch:'+sketch.id,sketch.name)
  const groupName=(objectId:string,name:string)=>layerNames.name('group:'+objectId+':'+name,name)
  const planeName=(plane:string)=>layerNames.name('plane:'+plane,plane+' 平面')
  const deliveryName=(object:{objectId:string;name:string})=>layerNames.name('result:'+delivery?.id+':'+delivery?.version+':'+object.objectId,object.name)
  const toggleSearch=()=>{setSearchOpen(value=>!value);setSearch('')}
  const renameFeature=(feature:CadFeature,name:string)=>{
    const owner=project.objects.find(object=>object.id===feature.objectId)
    if(readOnly||owner?.locked){layerNames.rename('feature:'+feature.id,name);return}
    layerNames.clear('feature:'+feature.id)
    setProject(current=>({...current,features:current.features.map(item=>item.id===feature.id?{...item,displayName:name}:item)}))
  }
  const renameSketch=(sketch:CadSketch,name:string)=>{
    if(readOnly){layerNames.rename('sketch:'+sketch.id,name);return}
    layerNames.clear('sketch:'+sketch.id)
    setProject(current=>({...current,sketches:current.sketches.map(item=>item.id===sketch.id?{...item,name}:item)}))
  }
  const toggleObject=(key:string)=>setExpandedObjects(current=>current.includes(key)?current.filter(id=>id!==key):[...current,key])
  const featureRow=(feature:CadFeature)=>{
    const owner=project.objects.find(object=>object.id===feature.objectId)
    return <EditableTreeName key={feature.id} className="cad-tree-history" name={featureName(feature)} aria-current={treeInfo?.featureId===feature.id} prefix={<span className="cad-tree-node-icon"><CadIcon name={feature.tool.startsWith('medical:')?medicalIconName(schemeId,feature.tool.slice(8)):feature.tool} size={16}/></span>} deferSelect onSelect={()=>!readOnly&&owner&&!owner.locked&&recipeStepForFeature(project,owner,feature)?editObjectParameters(owner,feature.id):inspectTree('feature',feature.id)} onRename={name=>renameFeature(feature,name)} inputLabel="特征名称" onContextMenu={event=>{event.preventDefault();openContext({id:feature.id,kind:'feature',source:'tree',x:event.clientX,y:event.clientY})}}/>
  }
  const treeRows=(objects:CadObject[])=>objects.filter(object=>{
    if(object.id.startsWith('preview-'))return false
    if(doctorReview)return matches(objectName(object))
    return matches(objectName(object))||project.features.some(feature=>feature.objectId===object.id&&matches(featureName(feature)))||objectFeatureGroups(project,object.id).some(group=>matches(groupName(object.id,group.name)))||object.kind==='reference'&&project.regions?.some(region=>region.sourceId===sourceId&&region.sourceVersion===sourceVersion&&matches(region.name))
  }).map(object=>{
    const regions=object.kind==='reference'?(project.regions||[]).filter(r=>r.sourceId===sourceId&&r.sourceVersion===sourceVersion&&matches(r.name)):[],groups=objectFeatureGroups(project,object.id),hasChildren=!doctorReview&&(regions.length>0||groups.length>0),expanded=expandedObjects.includes(object.id)||!!search,current=!treeInfo?.annotationId&&selectedId===object.id&&treeSelection?.kind==='object'&&!(treeInfo?.ownerId===object.id&&(treeInfo.regionId||treeInfo.featureId))
    return <div className="cad-tree-object" key={object.id}>
    <div data-node-kind="object" data-object-id={object.id} className={`cad-tree-row ${current?'cad-tree-selected':''}`} onDoubleClick={()=>loadState==='ready'&&sceneRef.current?.fit(object.id)} onContextMenu={event=>{event.preventDefault();openContext({id:object.id,kind:'object',source:'tree',x:event.clientX,y:event.clientY})}}>
      {hasChildren?<button className="cad-tree-expand" aria-label={'展开'+objectName(object)+'的特征'} aria-expanded={expanded} onClick={()=>toggleObject(object.id)}>{expanded?<ChevronDownIcon size={16}/>:<ChevronRightIcon size={16}/>}</button>:<span className="cad-tree-expand-slot" aria-hidden="true"/>}
      <EditableTreeName className="cad-tree-select" name={objectName(object)} prefix={object.kind==='datum'?<CadIcon name="参考几何" size={16}/>:undefined} aria-current={current} onSelect={()=>{if(doctorReview&&!object.visible)changeObject(object.id,{visible:true});selectObject(object.id,'object')}} onRename={doctorReview?undefined:name=>changeObject(object.id,{name})} inputLabel="模型名称"/>
      <span className="cad-tree-actions"><Tooltip overlayClassName="cad-passive-tooltip" content={object.visible?'隐藏对象':'显示对象'}><button className={!object.visible?'cad-persistent':''} aria-label={`${object.visible?'隐藏':'显示'}${object.name}`} disabled={loadState!=='ready'} onClick={()=>changeObject(object.id,{visible:!object.visible})}><ObjectStateIcon kind="visibility" active={object.visible}/></button></Tooltip>{!doctorReview&&<Tooltip overlayClassName="cad-passive-tooltip" content={object.kind==='reference'?'参考模型只读':object.locked?'解锁对象':'锁定对象'}><button className={object.locked?'cad-persistent':''} aria-label={`${object.locked?'解锁':'锁定'}${object.name}`} onClick={()=>changeObject(object.id,{locked:!object.locked})} disabled={readOnly||object.kind==='reference'||loadState!=='ready'}><ObjectStateIcon kind="lock" active={object.locked}/></button></Tooltip>}</span>
    </div>
    {object.kind==='reference'&&loadState!=='ready'&&<p className="cad-tree-source-state" data-model-state={loadState}>{loadState==='loading'?'加载中':loadIssue?.title||'未就绪'}</p>}
    {hasChildren&&expanded&&<div className="cad-tree-object-features">
      {regions.length>0&&<>{regions.map(region=><CadRegionRow key={region.id} region={region} current={treeInfo?.regionId===region.id} disabled={readOnly||loadState!=='ready'} onOpen={()=>openRegion(region)} onBeginRename={()=>setTransition(null)} onRename={name=>{if(readOnly||loadState!=='ready')return;setProject(current=>({...current,regions:current.regions?.map(r=>r.id===region.id&&r.sourceId===sourceId&&r.sourceVersion===sourceVersion?{...r,name}:r)}))}}/>)}</>}
      {groups.map(group=>{const key=object.id+':'+group.name,open=expandedObjects.includes(key)||!!search;return <div key={key}><EditableTreeName className="cad-tree-history" name={groupName(object.id,group.name)} deferSelect aria-expanded={open} prefix={<span className="cad-tree-node-icon">{open?<ChevronDownIcon size={16}/>:<ChevronRightIcon size={16}/>}</span>} onSelect={()=>toggleObject(key)} onRename={name=>layerNames.rename('group:'+key,name)} inputLabel="特征分组名称"/>{open&&<div className="cad-feature-group-children">{group.features.filter(feature=>matches(featureName(feature))||matches(groupName(object.id,group.name))||matches(objectName(object))).map(featureRow)}</div>}</div>})}
    </div>}
  </div>})
  const referenceRows=<>
    {treeRows(displayProject.objects.filter(o=>o.kind==='reference'))}
    <CadUpstreamAnnotations annotations={annotations.filter(a=>matches('上游标注')||matches(a.name))}
      selectedId={treeInfo?.annotationId} enabled={annotationView.enabled} hiddenIds={annotationView.hiddenIds}
      expanded={!collapsed.includes('上游标注')||!!search} onExpand={()=>toggleGroup('上游标注')}
      onToggle={toggleAnnotation} onSelect={selectAnnotation}/>
  </>
  const designObjects=displayProject.objects.filter(object=>object.kind!=='reference')
  const showPlanes=!!sketchDraft||activeTool==='草图'||viewPrefs.planes||Object.values(viewPrefs.planeVisibility||{}).some(Boolean)||project.sketches.length>0
  const deliveryGroup=!doctorReview&&delivery?.locked?'最终成果':'提交成果'
  const treeGroups=doctorReview
    ? [deliveryGroup,...(reviewData&&displayObjects.some(o=>o.kind==='reference')?['参考模型']:[])]
    : ['参考模型','设计模型',deliveryGroup]

  const metricRows = metrics ? <dl className="cad-values">{metrics.volume!==null&&<div><dt>体积</dt><dd>{metrics.volume.toLocaleString('zh-CN',{maximumFractionDigits:1})} mm³</dd></div>}<div><dt>表面积</dt><dd>{metrics.area.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} mm²</dd></div><div><dt>包围盒尺寸</dt><dd>{metrics.bounds.map((value) => value.toFixed(1)).join(' × ')} mm</dd></div><div><dt>三角面</dt><dd>{metrics.triangles.toLocaleString('zh-CN')}</dd></div><div><dt>网格状态</dt><dd>{metrics.volume===null?'开放或非流形网格':'封闭网格'}</dd></div></dl> : selected?.construction ? <dl className="cad-values"><div><dt>几何类型</dt><dd>{selected.construction.type}</dd></div></dl> : <p className="cad-muted">请选择可见的模型对象</p>
  const commandAlert = measureMode ? <CadToolAlert message={measurement.error} theme="warning" />
    : activeTool === '分析' ? <CadToolAlert message={geometryError} />
    : isExtendedCommand(activeTool) ? <CadToolAlert message={preparedCommand.error} /> : null
  const commandParameters = measureMode?<div className="cad-measure-content"><output className="cad-measure-result" aria-label="测量结果">{measurement.value===null?'等待取点':measurement.value.toFixed(2)}{measurement.value!==null&&<span>{measureMode==='distance'?'mm':'°'}</span>}</output><div className="cad-measure-progress"><span>已取点 {measurement.points.length} / {measureMode==='distance'?2:3}</span><Button tag="button" variant="text" size="small" disabled={!measurement.points.length} onClick={()=>sceneRef.current?.measurements?.reset()}>重新测量</Button></div><p className="cad-tool-hint">{measureMode==='distance'?'依次点击模型表面的两个点。':'依次点击三个点，第二点为顶点。'}</p></div>:isExtendedCommand(activeTool) ? <CadCommandParameters command={activeTool!} project={project} params={commandParams} onChange={setCommandParams} /> : <>{activeTool === '草图' ? <ToolSection title={sketchDraft ? '草图编辑' : '选择草图平面'}>{!sketchDraft ? <><p className="cad-muted">选择一个参考平面开始绘制</p><div className="cad-plane-options">{(['XY', 'XZ', 'YZ'] as const).map((plane) => <Button key={plane} variant="outline" onClick={() => setSketchDraft({ id: newCadId(), name: '', plane, primitives: [], constraints: [] })}>{plane} 平面</Button>)}</div></> : <><dl className="cad-values"><div><dt>参考平面</dt><dd>{sketchDraft.plane}</dd></div><div><dt>已绘制图元</dt><dd>{sketchDraft.primitives.length}</dd></div></dl>{sketchTool === '尺寸' && <><Field label="尺寸 / mm"><InputNumber min={.1} max={150} value={dimension} onChange={(value) => setDimension(Number(value))} /></Field><Button variant="outline" disabled={!sketchDraft.primitives.length} onClick={() => { setSketchDraft((draft) => draft ? { ...draft, constraints: [...draft.constraints, `尺寸 ${dimension} mm`] } : draft); void MessagePlugin.info('尺寸标注已记录') }}>添加尺寸标注</Button></>}{sketchTool === '约束' && <><Field label="约束类型"><Select value={constraint} onChange={(value) => setConstraint(String(value))} options={['水平', '垂直', '重合'].map((value) => ({ label: value.replace('（示例）',''), value }))} /></Field><Button variant="outline" disabled={!sketchDraft.primitives.length} onClick={() => setSketchDraft((draft) => draft ? { ...draft, constraints: [...draft.constraints, constraint] } : draft)}>记录约束</Button></>}{sketchDraft.constraints.map((value, i) => <p className="cad-muted" key={i}>{value}</p>)}<Button variant="text" disabled={!sketchDraft.primitives.length} onClick={() => setSketchDraft((draft) => draft ? { ...draft, primitives: draft.primitives.slice(0, -1) } : draft)}>撤销最后一个图元</Button></>}</ToolSection>
          : activeTool === '拉伸' ? <ToolSection title="拉伸参数"><Field label="草图轮廓"><Select value={params.sketchId} placeholder="选择闭合草图" options={project.sketches.filter((sketch) => sketch.primitives.some((primitive) => ['矩形', '圆'].includes(primitive.kind))).map((sketch) => ({ label: sketch.name, value: sketch.id }))} onChange={(value) => setParams((p) => ({ ...p, sketchId: String(value) }))} />{!project.sketches.some((sketch) => sketch.primitives.some((primitive) => ['矩形', '圆'].includes(primitive.kind))) && <Button className="cad-profile-action" variant="text" theme="primary" onClick={() => { extrudeReturnRef.current = { ...params }; chooseTool('草图') }}>创建草图</Button>}</Field><Field label="距离 / mm"><InputNumber min={.1} max={80} value={params.distance} onChange={(value) => setParams((p) => ({ ...p, distance: Number(value) }))} /></Field><Field label="方向"><Select value={params.direction} options={[{ label: '正向', value: 1 }, { label: '反向', value: -1 }]} onChange={(value) => setParams((p) => ({ ...p, direction: Number(value) }))} /></Field><p className="cad-muted">绿色半透明几何体为当前参数预览</p></ToolSection>
          : activeTool === '孔' || activeTool === '圆角' ? <ToolSection title={`${activeTool}参数`}><dl className="cad-tool-context"><div><dt>当前操作对象</dt><dd>{project.objects.find(o=>o.id===params.targetId&&o.kind!=='reference')?.name||'请选择设计实体'}</dd></div></dl>{activeTool === '孔' ? <><Field label="孔径 / mm"><InputNumber min={.5} max={6} step={.1} value={params.diameter} onChange={(value) => setParams((p) => ({ ...p, diameter: Number(value) }))} /></Field><Field label="深度 / mm"><InputNumber min={.5} max={12} step={.5} value={params.depth} onChange={(value) => setParams((p) => ({ ...p, depth: Number(value) }))} /></Field><Field label="位置偏移 / mm"><InputNumber min={-60} max={60} value={params.offset} onChange={(value) => setParams((p) => ({ ...p, offset: Number(value) }))} /></Field><p className="cad-muted">预览在修复板上增加一个孔口；网格示意按贯穿处理</p></> : <><Field label="半径 / mm"><InputNumber min={.3} max={3.6} step={.1} value={params.radius} onChange={(value) => setParams((p) => ({ ...p, radius: Number(value) }))} /></Field><p className="cad-muted">预览修复板端部圆角</p></>}</ToolSection>
          : ['旋转对象', '缩放对象', '镜像'].includes(activeTool ?? '') ? <ToolSection title={`${activeTool}参数`}><dl className="cad-tool-context"><div><dt>当前操作对象</dt><dd>{project.objects.find(o=>o.id===params.targetId&&o.kind!=='reference')?.name||'请选择设计实体'}</dd></div></dl>{activeTool !== '缩放对象' && <Field label={activeTool === '镜像' ? '镜像法向' : '旋转轴'}><Select value={params.axis} options={['X', 'Y', 'Z'].map((axis) => ({ label: axis, value: axis }))} onChange={(value) => setParams((current) => ({ ...current, axis: String(value) }))} /></Field>}{activeTool === '旋转对象' && <Field label="角度 / °"><InputNumber min={-360} max={360} value={params.angle} onChange={(value) => setParams((current) => ({ ...current, angle: Number(value) }))} /></Field>}{activeTool === '缩放对象' && <Field label="统一比例"><InputNumber min={.1} max={10} step={.1} value={params.factor} onChange={(value) => setParams((current) => ({ ...current, factor: Number(value) }))} /></Field>}<p className="cad-muted">视窗实时预览，确认后写入工程；取消恢复原对象</p></ToolSection>
          : activeTool === '移动' ? <ToolSection title="移动设计对象"><dl className="cad-tool-context"><div><dt>当前操作对象</dt><dd>{project.objects.find(o=>o.id===params.targetId&&o.kind!=='reference')?.name||'请选择设计实体'}</dd></div></dl>{(['x', 'y', 'z'] as const).map((axis) => <Field label={`${axis.toUpperCase()} / mm`} key={axis}><InputNumber value={params[axis]} min={-100} max={100} onChange={(value) => setParams((p) => ({ ...p, [axis]: Number(value) }))} /></Field>)}</ToolSection>
          : activeTool === '测量' || activeTool === '分析' ? <div className="cad-tool-section"><Field label="测量对象"><Select aria-label="测量对象" placeholder="请选择可见模型" value={selectedId||''} options={displayProject.objects.filter(o=>o.visible&&!['curve','datum'].includes(o.kind)).map(o=>({label:o.name,value:o.id}))} onChange={n=>setSelectedId(String(n))}/></Field>{activeTool==='测量'?metricRows:geometryResult?.report?<dl className="cad-values" aria-label="网格检查结果">{geometryResult.report.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>:geometryError?null:<p className="cad-tool-hint">{geometryBusy?'正在检查网格…':'请选择可见模型'}</p>}<p className="cad-tool-hint">{activeTool==='测量'?'模型单位：mm':'检查当前网格的拓扑连接。'}</p></div>
          : activeTool === '视图显示设置' ? <ToolSection title="显示选项"><p className="cad-muted">显示偏好仅影响当前视窗，不改变模型或工程数据。</p><div className="cad-view-setting-actions"><Button variant="outline" onClick={() => viewAction('quality')}>{view.highQuality ? '关闭高质量视图' : '启用高质量视图'}</Button><Button variant="outline" onClick={() => viewAction('boundary')}>{view.boundary ? '隐藏开放边界' : '亮显开放边界'}</Button><Button variant="outline" onClick={() => viewAction('projection')}>{view.projection === 'orthographic' ? '切换至透视投影' : '切换至正交投影'}</Button><Button variant="outline" onClick={() => viewAction('edges')}>{view.edges ? '隐藏边线' : '显示边线'}</Button><Button variant="outline" onClick={() => setViewPrefs((current) => ({ ...current, planes: !current.planes, planeVisibility: {} }))}>{viewPrefs.planes ? '隐藏参考平面' : '显示参考平面'}</Button><Button variant="text" onClick={() => setViewPrefs({ objects: {}, planes: false })}>恢复显示偏好</Button></div></ToolSection>
          : activeTool === '截面' ? <ToolSection title="截面显示"><Field label="剖切平面"><Select value={sectionAxis} options={[{ label: 'YZ（X 轴）', value: 'X' }, { label: 'XZ（Y 轴）', value: 'Y' }, { label: 'XY（Z 轴）', value: 'Z' }]} onChange={(value) => setSectionAxis(value as 'X' | 'Y' | 'Z')} /></Field><Field label="剖切位置"><InputNumber aria-label="剖切位置" min={-100} max={100} value={sectionOffset} onChange={(value) => setSectionOffset(Number(value))} /></Field><Field label="剖切方向"><Select value={sectionDirection} options={[{ label: '正向', value: 1 }, { label: '反向', value: -1 }]} onChange={(value) => setSectionDirection(Number(value))} /></Field><p className="cad-muted">仅影响视图显示，原始模型保持不变</p><Button variant="outline" onClick={() => { setSectionOffset(0); setSectionAxis('X'); setSectionDirection(1) }}>重置截面</Button></ToolSection> : null}</>
  const baseTreeInfo=treeInfo?.featureId&&project.features.some(f=>f.id===treeInfo.featureId)?featureInfo(project,project.features.find(f=>f.id===treeInfo.featureId)!):treeInfo?.regionId&&project.regions?.some(r=>r.id===treeInfo.regionId)?regionInfo(project,project.regions.find(r=>r.id===treeInfo.regionId)!):treeInfo
  const liveTreeInfo=baseTreeInfo?{...baseTreeInfo,title:baseTreeInfo.featureId&&project.features.some(feature=>feature.id===baseTreeInfo.featureId)?featureName(project.features.find(feature=>feature.id===baseTreeInfo.featureId)!):baseTreeInfo.title,fields:baseTreeInfo.fields.map(([label,value])=>[label,label==='所属对象'&&baseTreeInfo.ownerId?objectName(project.objects.find(object=>object.id===baseTreeInfo.ownerId)||{id:baseTreeInfo.ownerId,name:value}):value] as [string,string])}:null
  const detailAction=liveTreeInfo&&(liveTreeInfo.regionId||liveTreeInfo.featureId&&project.objects.some(o=>o.id===liveTreeInfo.ownerId&&project.features.some(f=>f.id===liveTreeInfo.featureId&&recipeStepForFeature(project,o,f))))?<Button tag="button" className="cad-property-edit" variant="text" theme="primary" disabled={readOnly||!!activeTool} onClick={()=>{if(liveTreeInfo.regionId){const region=project.regions?.find(r=>r.id===liveTreeInfo.regionId);if(region)openRegion(region)}else{const owner=project.objects.find(o=>o.id===liveTreeInfo.ownerId);if(owner)editObjectParameters(owner,liveTreeInfo.featureId)}}}>{activeTool?'正在编辑':'编辑'+(liveTreeInfo.regionId?'选区':'参数')}</Button>:null
  const objectProperties = liveTreeInfo ? <PropertyGroup title={liveTreeInfo.title} action={detailAction}><dl className="cad-values cad-property-values">{liveTreeInfo.fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></PropertyGroup> : selected ? <>
    <PropertyGroup title="基本信息">
      <Field label="名称"><Input value={editable?selected.name:objectName(selected)} disabled={!editable} onChange={value=>changeObject(selected.id,{name:String(value)})}/></Field>
      <Field label="类型"><span>{selected.kind==='reference'?(reviewPresentation&&!(doctorReview&&reviewData)?'设计模型':'参考网格'):selected.kind==='datum'?'参考几何':selected.kind==='curve'?'空间曲线':'设计实体'}</span></Field>
      {selected.kind==='reference'&&<Field label="来源"><span>{localModel?'手动载入 STL':reviewPresentation&&!(doctorReview&&reviewData)?'审核成果':legacyDemo?'预置参考网格':`上游审核成果 · ${sourceVersion}`}</span></Field>}
      <Field label="可见性"><Select disabled={!!located} value={selected.visible?'show':'hide'} options={[{label:'显示',value:'show'},{label:'隐藏',value:'hide'}]} onChange={value=>changeObject(selected.id,{visible:value==='show'})}/></Field>
      <Field label="颜色"><span className="cad-color-input"><input aria-label="对象颜色" type="color" value={selected.color} disabled={selected.kind!=='reference'&&!editable} onChange={event=>changeObject(selected.id,{color:event.target.value})}/><span>{selected.color.toUpperCase()}</span></span></Field>
      <Field label="透明度"><Slider disabled={selected.kind!=='reference'&&!editable} value={Math.round((1-selected.opacity)*100)} min={0} max={95} onChange={value=>changeObject(selected.id,{opacity:1-Number(value)/100})}/></Field>
    </PropertyGroup>
    {selected.medical?.patch&&<PropertyGroup title="生成参数" action={!doctorReview&&<Button tag="button" className="cad-property-edit" variant="text" theme="primary" disabled={!editable||!!activeTool} onClick={()=>editObjectParameters(selected)}>{activeTool?'正在编辑':'编辑生成参数'}</Button>}><dl className="cad-values"><div><dt>厚度</dt><dd>{selected.medical.thickness} mm</dd></div><div><dt>法向偏移</dt><dd>{selected.medical.offset||0} mm</dd></div></dl></PropertyGroup>}
    <PropertyGroup title="几何信息">{metricRows}{selected.kind==='reference'&&!reviewPresentation&&(localModel||legacyDemo||task.approvedModel?.format==='STL')&&<p className="cad-tool-hint">STL 无单位元数据；当前按 mm 解释。</p>}</PropertyGroup>
    {selected.kind!=='reference'&&selected.material&&!['未指定','钛合金（示例）','树脂（示例）','原始 STL 网格'].includes(selected.material)&&<PropertyGroup title="材料信息"><Field label="材料"><span>{selected.material}</span></Field></PropertyGroup>}
  </> : !activeTool&&!toolStatus?<div className="cad-inspector-empty"><Empty title={<></>} description="请选择对象查看属性"/></div>:null

  const toolActions = activeTool && <>{(featureTools.has(activeTool) || isExtendedCommand(activeTool)) ? <><Button variant="outline" onClick={cancelTool}>取消</Button><Button tag="button" theme={activeTool==='删除零件'?'danger':'primary'} disabled={readOnly || Boolean(preparedCommand.error) || (activeTool === '拉伸' && !params.sketchId)} onClick={confirmFeature}>确认{activeTool}</Button></> : activeTool === '草图' && sketchDraft ? <><Button variant="outline" onClick={cancelTool}>取消</Button><Button theme="primary" onClick={finishSketch}>完成草图</Button></> : <Button block variant="outline" onClick={cancelTool}>{['测量','截面','分析','两点距离','三点角度'].includes(activeTool||'') ? '关闭' : '取消操作'}</Button>}</>
  const selectedReview = comments.find((comment) => comment.id === selectedComment)
  const opinionCount = reviewOpinionCount ?? reviewPresentation?.opinionCount ?? reviewPresentation?.comments.length ?? comments.length
  const opinionsVisible = reviewPresentation ? Boolean(reviewPresentation.panel) : commentsOpen
  const closeOpinions=()=>{setCommentsOpen(false);feedback?.close()}
  const toggleOpinions = reviewPresentation ? onToggleReviewPanel
    : !localModel && (reviewAvailable || opinionCount > 0) ? (commentsOpen ? closeOpinions : () => setCommentsOpen(true)) : undefined
  return <div ref={rootRef} className="cad-editor" data-task-id={task.id}>
    <div className="cad-toolbar" data-doctor-review={doctorReview} aria-label="CAD 专业工具栏">
      {!doctorReview&&<div className="cad-tool-scheme"><span>工具方案</span><Select aria-label="工具方案" placeholder="选择工具方案" value={medicalMenu(schemeId)?schemeId:undefined} options={medicalProjectMenus.map(p=>({label:p.name,value:p.id}))} onChange={id=>changeScheme(String(id))}/></div>}
      <CadToolbarTools doctorReview={doctorReview} upstreamAnnotations={annotations.length?annotationView.enabled:undefined} onStatus={setToolStatus} onStatusLeave={()=>setToolStatus(null)} projectNameId={schemeId} toolContext={toolContext} activeTool={activeTool} sketchMode={Boolean(sketchDraft)} sketchTool={sketchTool} canUndo={measureMode?measurement.canUndo:!located&&!readOnly&&(selecting?!!surface.canUndo:history.canUndo&&!modelCommand)} canRedo={measureMode?measurement.canRedo:!located&&!readOnly&&(selecting?!!surface.canRedo:history.canRedo&&!modelCommand)} onUndo={()=>{if(measureMode)sceneRef.current?.measurements?.undo();else if(selecting)sceneRef.current?.surface?.undo();else history.undo()}} onRedo={()=>{if(measureMode)sceneRef.current?.measurements?.redo();else if(selecting)sceneRef.current?.surface?.redo();else history.redo()}} onViewAction={viewAction} view={view} windowActive={windowZoom} ruler={ruler} coordinateRuler={coordinateRuler} grid={grid} onChoose={chooseTool} onSketchChoose={(tool) => { setSketchTool(tool); setPendingPoints([]) }} />
      {/* Opening a command is UI state: keep the review button mounted and its business availability stable. requestSubmit guards unfinished commands. */}
      <div className="cad-task-actions">
        {!reviewPresentation&&located&&<HistoricalResultTag label={historicalResultLabel(delivery,workingDelivery)} />}
        {toggleOpinions && <Button className={opinionsVisible ? 'review-opinion-trigger review-opinion-trigger-active' : 'review-opinion-trigger'} variant="text" theme="primary" aria-expanded={opinionsVisible} onClick={toggleOpinions}>
          <ListDemandIcon size={18} />审核意见{doctorReview&&!opinionCount?'':' '+opinionCount}{comments.some(comment => comment.unread) && <i className="cad-unread" />}
        </Button>}
        {!reviewPresentation&&<WorkspaceTaskActions submitButtonTag="button" saveState={saveState} savedAt={savedAt ?? undefined} readOnly={readOnly} disabled={!!localModel || readOnly || !!activeTool || !task.simulationSubmission&&loadState !== 'ready' || (saveState === 'saving'||saveState === 'failed')} disabledReason={localModel?'手动载入的模型不能提交审核':readOnly ? task.status==='待审核'?'成果已提交审核，暂不可修改':'当前成果已锁定' : activeTool?'请先完成或取消当前操作':saveState === 'failed' ? '工程保存失败，请重试' : ''} onSubmit={requestSubmit} onSubmitSalesperson={onSubmitSalesperson} />}
      </div>
    </div>
    {saveState==='failed'&&<div className="cad-save-notice" role="alert"><Alert theme="error" title="保存失败" message={<>{saveError}<Button tag="button" variant="text" onClick={()=>persist()}>重试保存</Button></>}/></div>}
    <div ref={panels.bodyRef} className={`cad-body ${panels.resizing ? 'cad-body-resizing' : ''}`} style={{ '--cad-left-width': `${panels.leftWidth}px`, '--cad-right-width': `${panels.rightWidth}px` } as CSSProperties}>
      <aside className="cad-tree-panel" hidden={!panels.layout.leftOpen}><header className="cad-panel-header"><h2>模型树</h2>{!reviewPresentation&&localTestToolsEnabled&&<><Tooltip overlayClassName="cad-passive-tooltip" content="移除模型"><span><ProfessionalPanelAction type="button" aria-label="移除模型" disabled={!localModel||importing} onClick={()=>switchLocalModel(null)}><DeleteIcon size={20}/></ProfessionalPanelAction></span></Tooltip><input hidden ref={importRef} type="file" accept=".stl" aria-label="载入STL模型" onChange={e=>{const file=e.target.files?.[0];if(file)void importModel(file)}}/><Tooltip overlayClassName="cad-passive-tooltip" content={'载入模型'}><ProfessionalPanelAction type="button" aria-label="载入模型" disabled={importing} onClick={()=>importRef.current?.click()}><CadIcon name="载入模型" size={20}/></ProfessionalPanelAction></Tooltip></>}<Tooltip overlayClassName="cad-passive-tooltip" content="搜索"><ProfessionalPanelAction aria-label="搜索模型树" aria-expanded={searchOpen} onClick={toggleSearch}><SearchIcon size={20} /></ProfessionalPanelAction></Tooltip><Tooltip overlayClassName="cad-passive-tooltip" content="收起"><ProfessionalPanelAction aria-label="收起模型树" onClick={() => panels.toggle('left', false)}><ViewListIcon size={20} /></ProfessionalPanelAction></Tooltip></header>{searchOpen && <div className="cad-tree-search"><Input autofocus value={search} onChange={value=>setSearch(String(value))} placeholder="搜索模型与特征" clearable ref={input=>input?.inputElement.setAttribute('aria-label','搜索模型与特征')} onKeydown={(_,context)=>{if(context.e.key==='Escape')toggleSearch()}}/></div>}<div className="cad-tree-scroll">
        {treeGroups.map(group=><section className="cad-tree-group" key={group}><ProfessionalTreeHeading className="cad-tree-group-title" label={group} open={!collapsed.includes(group)} onClick={()=>toggleGroup(group)} icon={group===deliveryGroup?<FolderIcon size={20}/>:<CadIcon name={group} size={20}/>}/>{!collapsed.includes(group)&&<div className="cad-tree-children">
          {group==='参考模型'?referenceRows:group==='设计模型'?<>{treeRows(designObjects)}{showPlanes&&(['XY','XZ','YZ'] as const).filter(plane=>matches(planeName(plane))).map(plane=><EditableTreeName className="cad-tree-history" key={plane} name={planeName(plane)} prefix={<CadIcon name="参考几何" size={16}/>} onSelect={()=>{feedback?.leave();setTreeInfo({title:planeName(plane),fields:[['类型','默认参考几何'],['平面',plane]]});panels.toggle('right',true)}} onRename={name=>layerNames.rename('plane:'+plane,name)} inputLabel="参考平面名称"/>)}{project.sketches.filter(sketch=>matches(sketchName(sketch))).map(sketch=><EditableTreeName className="cad-tree-history" key={sketch.id} name={sketchName(sketch)} prefix={<CadIcon name="草图" size={16}/>} onSelect={()=>inspectTree('sketch',sketch.id)} onRename={name=>renameSketch(sketch,name)} inputLabel="草图名称"/>)}</>:delivery?<>{delivery.objects.filter(object=>matches(deliveryName(object))).map(object=>{const current=!treeInfo?.annotationId&&treeSelection?.kind==='delivery'&&treeSelection.objectId===object.objectId&&treeSelection.version===delivery.version;return <div className={'cad-tree-row'+(current?' cad-tree-selected':'')} data-node-kind="delivery" data-object-id={object.objectId} data-result-id={delivery.id} data-result-version={delivery.version} key={object.objectId}><span className="cad-tree-expand-slot" aria-hidden="true"/><EditableTreeName className="cad-tree-select" name={deliveryName(object)} aria-current={current} onSelect={()=>{selectObject(object.objectId,'delivery');if(!located)changeObject(object.objectId,{visible:true})}} onRename={doctorReview?undefined:name=>layerNames.rename('result:'+delivery.id+':'+delivery.version+':'+object.objectId,name)} inputLabel="成果名称"/>{delivery.locked&&<span className="cad-tree-actions"><ObjectStateIcon kind="lock" active/></span>}</div>})}</>:<p className="cad-delivery-empty">尚未生成提交成果</p>}

        </div>}</section>)}
      </div></aside>
      <div className="panel-resizer cad-panel-resizer cad-resizer-left" hidden={!panels.layout.leftOpen && panels.resizing !== 'left'} {...panels.resizerProps('left')}><span /></div>
      <section className="cad-viewport" aria-label="CAD 设计视窗" data-coordinate-rulers={coordinateRuler&&!!coordinates} data-projection={view.projection} data-edges={view.edges} data-shading={view.shading} data-quality={view.highQuality} data-boundary={view.boundary}><div className="cad-webgl-host" ref={viewportRef} />{storageIssue&&<div className="cad-compatibility-notice" role="status"><Alert theme="warning" title={compatibility.title} message={storageIssue}/></div>}
        {projection&&<AnnotationOverlay annotations={visibleAnnotations} selectedId={treeInfo?.annotationId} project={projection}/>}
        {activeTool&&<CadCommandPanel key={activeTool} taskId={task.id} tool={activeTool} title={editingParameters?'编辑'+(editingParameters.stepIndex===undefined?'生成参数':medicalTool?.name||'特征参数'):medicalTool?.id==='hollow'?'透气镂空':medicalTool?.name||activeTool} onCancel={cancelTool} alert={medicalTool?null:commandAlert} actions={medicalTool?null:toolActions}>{medicalTool?<MedicalToolPanel key={medicalTool.id+':'+selectedId+':'+(editingParameters?.stepIndex??editingParameters?.objectId??'new')+':'+!!editingParameters?.remove+':'+patternDraft} initialValues={editingParameters?.initial||(medicalTool.id==='hollow'&&selected?.medical?.thickness?{depth:selected.medical.thickness*2+2}:undefined)} editing={!!editingParameters} removing={!!editingParameters?.remove} targetId={selectedId||undefined} patterns={patternLibrary} patternId={patternLibrary.find(p=>p.objectId===selectedId&&p.stepIndex===editingParameters?.stepIndex)?.id} onEditPattern={editPattern} onRemovePattern={()=>{invalidateGeometry();setPicking(null);setPicked(null);setEditingParameters(p=>p?{...p,remove:true}:null)}} unavailableReason={editingParameters?(!toolContext.design?'请选择可见且未锁定的设计实体。':''):medicalToolReason(medicalTool,toolContext)} tool={medicalTool} sourceName={localModel?.name||'上游审核成果'} targetName={toolContext.design||medicalTool.target==='any'?selected?.name:undefined} designName={menu?.designName||'设计模型'} selection={surface} diameter={diameter} onDiameter={setDiameter} onUndo={()=>sceneRef.current?.surface?.undo()} onRedo={()=>sceneRef.current?.surface?.redo()} onClear={()=>setClearSelectionOpen(true)} onSave={saveSurface} onCancel={cancelTool} onCompute={computeMedical} onApply={applyMedical} onInvalidate={invalidateGeometry} busy={geometryBusy} result={geometryResult} error={geometryError} picking={picking} picked={picked} onStopPick={()=>setPicking(null)} onPick={startPick} onOutlines={updateOutlines} curves={project.objects.filter(o=>o.mesh?.line).map(o=>({id:o.id,name:o.name,points:sceneRef.current?.curve(o.id)||[]}))} holes={selected?.medical?.holes}/>:commandParameters}</CadCommandPanel>}

        <CadViewControls disabled={loadState!=='ready'} view={view} taskId={task.id} namedRequest={namedRequest} adapter={{direction:normal=>viewAction('direction:'+normal.join(',')),turn:(direction,degrees)=>viewAction(`turn:${direction}:${degrees}`),beginDrag:()=>sceneRef.current?.beginCubeDrag(),drag:(dx,dy)=>sceneRef.current?.dragCube(dx,dy),endDrag:()=>sceneRef.current?.endCubeDrag()}} onCapture={() => sceneRef.current?.captureView()} onRestore={(camera) => sceneRef.current?.recallView(camera)} />
        {windowZoom && <CadWindowZoom onCancel={() => setWindowZoom(false)} onComplete={(rect) => { sceneRef.current?.zoomWindow(rect); setWindowZoom(false) }} />}
        {loadState === 'loading' && <div className="cad-load-overlay"><div className="cad-loading-spinner" /><strong>{localModel?'正在载入模型':reviewPresentation?'正在加载审核快照':'正在加载上游审核成果'}</strong>{!reviewPresentation&&<span>{localModel?localModel.name:(task.businessNo||task.orderNo)}</span>}</div>}
        {(loadState === 'error'||loadState==='not-ready') && <div className="cad-load-overlay" role="status" data-load-code={loadIssue?.code}><strong>{loadIssue?.title||'模型读取失败'}</strong><span>{loadIssue?.detail}</span>{loadIssue?.retryable&&<Button theme="primary" onClick={() => setLoadAttempt(value=>value+1)}>重试加载</Button>}</div>}
        {!reviewPresentation&&selectedReview && commentsOpen && <button className="cad-review-marker" style={{ left: `${selectedReview.position.x}%`, top: `${selectedReview.position.y}%` }} title={selectedReview.title} onClick={() => setSelectedComment(selectedReview.id)}>{String.fromCharCode(65 + comments.indexOf(selectedReview))}</button>}
        {spatial&&reviewPins.map(pin=><button key={pin.id} className={'review-marker'+(pin.selected?' is-selected':'')} style={{left:pin.x,top:pin.y}} aria-label={'定位建议 '+pin.label} onClick={()=>spatial.onSelect(pin.id)}>{pin.label}</button>)}
        {coordinateRuler&&coordinates&&<CadCoordinateRulers value={coordinates}/>}
        {ruler&&scale&&<div className="cad-scale" data-millimeters={scale.millimeters} data-pixels-per-mm={scale.pixelsPerMillimeter} title={scale.perspective?'观察目标深度处的参考比例；精确距离请使用测量工具':'当前正交视图比例'} style={{width:scale.pixels}}><span>{scale.label}</span></div>}
        {!panels.layout.leftOpen && <Tooltip overlayClassName="cad-passive-tooltip" content="展开模型树"><button className="panel-edge-handle panel-edge-handle-left cad-inspector-handle cad-tree-handle" aria-label="展开模型树" onClick={() => panels.toggle('left', true)}><ChevronRightIcon size={16} /></button></Tooltip>}
        {!panels.layout.rightOpen && <Tooltip overlayClassName="cad-passive-tooltip" content="展开属性面板"><button className="panel-edge-handle panel-edge-handle-right cad-inspector-handle" aria-label="展开属性面板" onClick={() => panels.toggle('right', true)}><ChevronLeftIcon size={16} /></button></Tooltip>}
      </section>
      <div className="panel-resizer cad-panel-resizer cad-resizer-right" hidden={!panels.layout.rightOpen && panels.resizing !== 'right'} {...panels.resizerProps('right')}><span /></div>
      <aside className="cad-inspector" hidden={!panels.layout.rightOpen}><header className="cad-panel-header"><h2>属性</h2><Tooltip overlayClassName="cad-passive-tooltip" content="收起属性面板"><ProfessionalPanelAction aria-label="收起属性面板" onClick={() => panels.toggle('right', false)}><ViewListIcon size={20} /></ProfessionalPanelAction></Tooltip></header><div className="cad-inspector-scroll">{toolStatus&&!activeTool&&<section className="cad-tool-status" id="cad-tool-status" aria-label="工具状态"><h3>{toolStatus.name}</h3><p>{toolStatus.detail}</p></section>}{objectProperties}</div></aside>
      {reviewPresentation?reviewPresentation.panel:!localModel&&commentsOpen && renderReviewPanel({ editing:!!(modelCommand||sketchDraft||geometryBusy), selectedId: selectedComment, onSelect: setSelectedComment, onClose: closeOpinions, onSubmit: requestSubmit, syncState: saveState === 'saved'||saveState==='unchanged' ? 'synced' : saveState === 'saving' ? 'syncing' : 'failed', syncedAt: formatSavedTime(savedAt), onQueueSync: persist })}
    </div>
    {context && <CadContextMenu target={context} actions={contextActions} bounds={(context.source === 'viewport' ? viewportRef.current! : panels.bodyRef.current!).getBoundingClientRect()} onRun={runContext} onClose={closeContext} />}
    <Dialog visible={!!leaveDecision} header="离开当前任务" confirmBtn="放弃并切换" cancelBtn="继续编辑" onClose={()=>{leaveDecision?.(false);setLeaveDecision(null)}} onConfirm={()=>{if(!persist())return;captureSession();cancelTool();sceneRef.current?.surface?.clear();leaveDecision?.(true);setLeaveDecision(null)}}>当前操作尚未完成，切换后将丢弃未确认的修改。</Dialog>
    <Dialog visible={!!transition} header={removingModel?'移除模型':'切换当前操作'} confirmBtn={removingModel?'确认移除':'放弃并切换'} cancelBtn="继续编辑" onClose={()=>{setTransition(null);setRemovingModel(false)}} onConfirm={()=>{const action=transition;setTransition(null);setRemovingModel(false);action?.()}}>{removingModel?'移除前将保存当前工程修改；未确认的参数或选区将被丢弃。已保存内容仍可恢复。':'当前操作尚未完成，切换后将丢弃未确认的修改。'}</Dialog>
    <Dialog visible={clearSelectionOpen} header="重新开始选区" confirmBtn="清空选区" cancelBtn="继续编辑" onClose={()=>setClearSelectionOpen(false)} onConfirm={()=>{sceneRef.current?.surface?.clear();setClearSelectionOpen(false)}}>将清空当前未保存的选区，已保存的选区保持不变。</Dialog>
    {submissionProject&&<CadSubmissionDialog project={submissionProject} version={task.version} onClose={()=>setSubmissionProject(null)} onInspect={id=>{setSubmissionProject(null);chooseTool('分析');selectObject(id,'object')}} onSubmitted={value=>{setDelivery(value);setJustSubmitted(true);setSubmissionProject(null);void MessagePlugin.success('成果已提交审核。')}}/>}
    <Dialog visible={!!rename} header="重命名对象" confirmBtn="保存" cancelBtn="取消" onClose={() => setRename(null)} onConfirm={() => { if (!rename?.value.trim()) { void MessagePlugin.warning('请输入对象名称'); return } changeObject(rename.id, { name: rename.value.trim() }); setRename(null) }}><Input aria-label="对象名称" value={rename?.value ?? ''} maxlength={80} onChange={(value) => setRename((current) => current ? { ...current, value: String(value) } : current)} /></Dialog>
    <footer className="workspace-status cad-status"><div className="cad-status-left"><span>{loadState==='loading'?'模型加载中':loadState==='not-ready'?'模型未就绪':loadState==='error'?'模型加载失败':medicalTool?.name??activeTool??'就绪'}</span><span>{treeInfo?.annotationId?'已选择 1 个标注':'已选择 '+(selected?1:0)+' 个对象'}</span></div><span className="cad-mouse-hint" title={cadMouseHint}>{cadMouseHint}</span><div className="cad-status-right"><span>单位：mm</span><span>{view.projection==='orthographic'?'正交视图':'透视视图'}</span></div></footer>
  </div>
}
