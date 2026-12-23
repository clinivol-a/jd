import { qaTools } from './qaTools'
import {layouts,palettes,shadows} from './reconstruction/displaySettings'
import {SegmentationDialog,segmentationTools} from './reconstruction/SegmentationDialog'
import {RebuildDialog,isRebuildDialog} from './reconstruction/RebuildDialog'
import {MeshImport} from './reconstruction/BenchViewport'
import {DialogHint} from './reconstruction/DialogHint'
import {BenchPanel,BenchDialog} from './reconstruction/BenchPanel'
import {BenchContext,useBench} from './reconstruction/useBench'
import {prepareDesign, PreparedDesignContext, useDesignHandoff} from './business/prepareDesign'
import {useAutomaticReconstruction} from './reconstruction/AutomaticReconstruction'
import {useEngineeringAnnotations} from './reconstruction/useEngineeringAnnotations'
import {ReconstructionProperties} from './reconstruction/ReconstructionProperties'
import {annotationLabels,type ReconstructionObject} from './reconstruction/engineeringAnnotations'
import {conflictingProfessionalTabs,professionalOrderLabel,restoreProfessionalTabs} from './projects/professionalTabs'
import {flushStoredCadProject} from './cad/flushStoredCadProject'
import {clearCadTaskSession} from './cad/cadModelSession'
import {commitReconstructionDrafts,discardReconstructionDrafts,reconstructionDraft,stageReconstructionDraft} from './reconstruction/workspaceDraft'
import {NotificationCenter} from './notifications/NotificationCenter';
import {notificationCategory} from './notifications/notificationModel.mjs';
import {SharedResultContent,SharedResultPreview,type ResultRef} from './business/SharedResultPreview'
import {useSourceImaging} from './reconstruction/useSourceImaging'
import {useEngineeringFiles} from './reconstruction/useEngineeringFiles'
import {openDemoProject,type LocalProject} from './reconstruction/projectFiles'
import {isDemoReconstruction} from './reconstruction/demoTasks.mjs'
import {useViewportRecorder} from './reconstruction/useViewportRecorder'
import ImageSeriesDialog, {type ImageSeriesTool} from './reconstruction/ImageSeriesDialog'
import MaskSegmentationDialog from './reconstruction/MaskSegmentationDialog'
import {SourceImagingViews,type SourceViewCommand,type SourceViewState} from './reconstruction/SourceImagingViews'
import {SharedTaskWorkspace} from './business/SharedTaskWorkspace'
import {SharedSubmissionDialog} from './business/SharedSubmissionDialog'
import {cacheDesignerValue, linkedDesignerCache} from './business/linkedCatalog'
import {useViewportPagination} from './tables/useViewportPagination';
import {unifiedRequest} from './business/unifiedClient'
import {useUnifiedDesigner} from './business/useUnifiedDesigner'
import {patientDisplayName} from './projects/patientDisplay'
import {PageBack} from './PageBack';
import {useAuth,useWorkspaceStorage} from './auth/AuthContext'
import AccountMenu,{roleName} from './auth/AccountMenu'
import AccountSecurity from './auth/AccountSecurity'
import { formatAuditTime, formatDate, formatDateTime, formatOperation, formatSavedTime, legacyTimestamp, timestamp } from './dateTime'
import { isReviewStatus, reviewRecords, filterReviewRecords } from './reviewRecords'
import type { ReviewStatus } from './reviewRecords'
import { ReferencePlaneIcon, BooleanUnionIcon, StlStatisticsIcon } from './design-system/WorkspaceSemanticIcon'
import { ReconstructionTools,command,perspectives,projections,type ToolState,type ToolId,type WorkspaceTool } from './reconstruction/ReconstructionTools'
import {
  MaskRegionIcon, NewMaskIcon, EditMaskIcon, EraseMask3DIcon, SeparateMaskIcon, MaskSplitIcon, MaskShadowIcon, VolumeStatisticsIcon,
  CornerInfoIcon, ThresholdMaskIcon, GrowRegionIcon, MultiSliceEditIcon, QuickRebuildIcon,
} from './design-system/MedicalToolIcon'
import { ReconstructIcon, BoneRebuildIcon, OrganIcon, LungVesselIcon, BronchusIcon, AbdomenIcon, SpineRibsIcon, AortaIcon, LungLobesIcon, SkinIcon, MeshEditIcon } from './design-system/MedicalToolIcon'
import { withDemoProjects, projectsFor, defaultFilters, periodRange, canEnter, owns, cleanOwner, noticeProjectTarget, formatNoticeTime, noticeTimestamp, isoDisplayTime, latestTaskActivity } from './projects/projectModel'
import type { Filters, Period, DateRange, ProjectTarget } from './projects/projectModel'
import {RecentProjectList,ProjectNoticeList} from './projects/DashboardLists'
import { ProjectDashboard, ProjectList, ProjectDetail, ExtendedTaskDetail, StageLabel, StageTypeIcon } from './projects/ProjectPages'
import { readProjectRoute, projectUrl } from './projects/routes'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { snapshotCadSubmission } from './cad/cadProject'
import { useCadPanels } from './cad/useCadPanels'
import EditableTreeName from './professional/EditableTreeName'
import ProfessionalPanelAction from './professional/ProfessionalPanelAction'
import HeaderHelp from './HeaderHelp'
import { historicalResultLabel, submissionLabel } from './review/submissionDisplay'
import WorkspaceTaskActions, { HistoricalResultTag } from './WorkspaceTaskActions'
import ReconstructionStatistics from './ReconstructionStatistics'
import { cadAsset } from './cad/cadProject'
import ObjectStateIcon from './ObjectStateIcon'
const LocalFeaWorkspace=import.meta.env.DEV?lazy(()=>import('./fea/LocalFeaWorkspace')):null
const SharedPrintWorkspace=lazy(()=>import('./print/SharedPrintWorkspace'))
const SharedFeaWorkspace=lazy(()=>import('./fea/SharedFeaWorkspace'))
const SharedCadWorkspace=lazy(()=>import('./review/SharedCadWorkspace'))
const CadWorkspace = lazy(() => import('./cad/CadWorkspace'))
const engineerText = (value: string) => value.replace(/CAD\s+设计/g,'CAD设计').replace(/3D\s+打印/g,'3D打印').replace(/工作版本\s*V\d+/g, '当前成果').replace(/版本\s*V\d+/g, '成果').replace(/(^|\s)V\d+\b/g, '$1').replace(/\s{2,}/g, ' ').replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g,'$1')
import { Alert, Button, Card, Dialog, Drawer, Input, Pagination, Select, Empty, Loading, Menu as TMenu, MessagePlugin, Popup, Switch, Table, Tag, Textarea, Tooltip } from 'tdesign-react'
import type { PrimaryTableCol } from 'tdesign-react/es/table'
import {
  AssignmentCheckedIcon, AssignmentErrorFilledIcon, AssignmentErrorIcon, ChatMessageIcon,
  BrowseIcon, CloudIcon,
  ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon,
  FileIcon, HelpCircleIcon, HomeIcon, ImageIcon as TImageIcon, LockOnIcon, ViewListIcon, MoonIcon,
  ListDemandIcon, LogoutIcon, Microphone1Icon, NotificationIcon, RefreshIcon, SendIcon as TSendIcon, SettingIcon, SunnyIcon, TaskCheckedIcon,
  TaskCheckedFilledIcon, TaskFilledIcon, TaskIcon, TimeFilledIcon, TimeIcon,
  UserCircleIcon, UserSafetyIcon, WorkFilledIcon, WorkIcon,
} from './design-system/tdesign'
import {
  Activity, Box, Boxes, Camera, Check, ChevronDown, ChevronUp,
  CircleUserRound, Combine, Compass, Contrast, Copy, Crosshair, Database, Download, Eye, EyeOff,
  FolderOpen, Gauge, Image as ImageIcon, Images, Info, LayoutGrid, Lock,
  LockKeyhole, Maximize2, Minimize2, MonitorCog, MousePointer2, Move, Paintbrush, Palette, PanelTop,
  Plus, Puzzle, Rotate3D, RotateCcw, RotateCw, Ruler, Save, ScanLine, Scissors, Search, Send,
  Settings2, SlidersHorizontal, Trash2, Unlock, Upload, WandSparkles, ZoomIn,
} from './design-system/lucide'

export type TaskStatus = '未开始' | '进行中' | '待审核' | '审核退回' | '已完成'
export type TaskType = '三维重建' | 'CAD 设计' | '有限元分析' | '3D 打印'
const taskStageOrder: Record<TaskType, number> = { 三维重建: 0, 'CAD 设计': 1, 有限元分析: 2, '3D 打印': 3 }
export type WorkspaceMode = 'file' | 'ai' | 'view' | 'image' | 'segment'
type ReviewActorRole='doctor'|'designer';
import type {ReviewComment,ReviewCommentStatus,ReviewView,ReviewReply} from './review/types'
import {useReviewCollaboration} from './review/useReviewCollaboration';
import type {SpatialReview,ReviewPresentation} from './review/types';
import './review/review.css';
import {ReviewCommentsPanel} from './review/ReviewCommentsPanel'
import type {ResultMetadata} from './business/SharedResultPreview'
import {SeriesPanel,seriesLabel} from './review/SeriesPanel'
export type ImagingSeries = {
  id: string; name: string; modality: string; format: 'DICOM' | 'NIfTI'
  slices: number; thickness: string; studyId: string; studyName: string; studyDate: string
  description: string; downloadUrl?: string
}
export type ReviewerIdentity = { id?: string; name?: string; role: string }
type ApprovedModel = {
  id: string; name: string; version: string; format?: string; approvedAt: string; approvedBy: string; approver?: ReviewerIdentity
}
export type FlowEvent = { id: string; orderNo: string; taskId: string; type: string; name: string; at: string; actor: string; role: string; description: string; version?: string; commentCount?: number; modelId?: string; relatedTaskId?: string; actorId?: string; submissionId?: string; source?:string; orderId?:string; projectId?:string; resultId?:string }
type UpstreamFeedback = { id: string; cadTaskId: string; upstreamTaskId: string; modelId: string; modelVersion: string; description: string; createdAt: string; actor: string; recipient: string }
export type Task = {
  printExecution?:import('./print/executionTypes').ExecutionSummary
  projectNameId?:string;projectNameSnapshot?:string;upstreamArtifact?:import('./cad/medicalContext').CadSourceRef;
  inputArtifact?:{isFea?:boolean;id:string;version:string;taskId:string;projectId:string;orderId:string};materials?:import("./sales/model").Attachment[];workNotes?:string;submissions?:{isPrint?:boolean;isFea?:boolean;id:string;version:string;name?:string;reviewStatus:string;submittedAt:string;fileId?:string}[];
  designDemandContent?: import("./sales/clinicalContent.mjs").ClinicalContent; designDemandOwnerId?:string;
  cadDelivery?:import('./cad/CadSubmissionDialog').CadDelivery;simulationSubmission?:boolean;workOpenedAt?:string;upstreamStage?:number;imaging?:import('./sales/model').ImagingSummary;sharedBusiness?:boolean;taskAvailable?:boolean;projectStatus?:TaskStatus;accessible?:boolean;assigneeId?:string;businessNo?:string;orderId?:string;projectId?:string;projectCreatedAt?:string;orderCreatedAt?:string;agreedDueAt?:string;upstreamApproved?:boolean;version?:number;
  id: string; title: string; patient: string; patientName?: string; orderNo: string; surgery: string; taskType: TaskType
  status: TaskStatus; owner: string; updated: string; deadline: string
  series: ImagingSeries[]; source: string
  upstreamTaskId?: string; approvedModel?: ApprovedModel; cadRequirement?: string
  catalogDemo?: boolean; catalogCreatedAt?:string; hospital?: string; dataOrigin?: 'demo' | 'production'
  reviewer?: { id?: string; name: string; role: string }; savedResultFileId?:string; workspaceModel?:{fileId:string;name:string;key:string}
  review: { time: string; actor: string; status: ReviewStatus; note: string; version?: string; round?: number; commentCount?: number; reviewerIdentity?: ReviewerIdentity; submissionId?: string; reviewId?:string; orderId?:string; taskId?:string }[]
}
type SettingsSection = 'profile' | 'security' | 'preferences'
type ThemePreference = 'light' | 'dark' | 'system'
type ResolvedTheme = 'light' | 'dark'
export type Screen = { kind: 'fea-local' | 'home' | 'tasks' | 'reviews' | 'recent-projects' | 'notices' } | { kind: 'detail' | 'workspace' | 'cad-workspace'; taskId: string } | ({ kind: 'project' } & ProjectTarget) | { kind: 'settings'; section: SettingsSection }
type UserProfile = { name: string; employeeId: string; role: string; department: string; avatar: string; phone: string; email: string }
type NotificationPreferences = { taskAssigned: boolean; reviewResult: boolean; doctorComments: boolean; systemMessages: boolean }
export type Notice = { sharedBusiness?: boolean; id: number; title: string; detail: string; time: string; createdAt?: string; eventId?: string; unread: boolean; dismissed?: boolean; projectId?: string; taskId?: string; tone: 'info' | 'success' | 'warning' | 'neutral' }
function NoticeSymbol({ notice }: { notice: Pick<Notice, 'tone' | 'unread'> }) {
  const Icon = notice.tone === 'warning' ? AssignmentErrorIcon : notice.tone === 'success' ? TaskCheckedIcon : notice.tone === 'info' ? NotificationIcon : ChatMessageIcon
  return <i className={`notice-symbol notice-symbol-${notice.tone}${notice.unread ? ' notice-symbol-unread' : ''}`} aria-hidden="true"><Icon size={16} /></i>
}
type ProfessionalTab = 'mask' | 'model' | 'measure' | 'property'
type ProfessionalObject = {
  id: string; tab: Exclude<ProfessionalTab, 'property'>; name: string; color: string
  meta: string; details: [string, string][]; value?: string
}

const originalTasks: Task[] = [
  { id: '001', title: '面部骨骼三维重建', patient: 'CV-P-2026-0184', orderNo: 'CV260910-0184', surgery: '颌面创伤术前评估；重建面中部骨性结构，供医生确认骨折范围。', taskType: '三维重建', status: '进行中', owner: '陈屿（三维重建设计师）', updated: '今天 14:32', deadline: '10 月 12 日 18:00', series: [{ id: '001-ct-thin', name: '头颌面薄层 CT', modality: 'CT', format: 'DICOM', slices: 742, thickness: '0.625 mm', studyId: 'ST-20261010-0184', studyName: '头颌面 CT 检查', studyDate: '2026-10-10', description: '原始薄层序列' }, { id: '001-ct-bone', name: '骨窗重建序列', modality: 'CT', format: 'DICOM', slices: 368, thickness: '0.625 mm', studyId: 'ST-20261010-0184', studyName: '头颌面 CT 检查', studyDate: '2026-10-10', description: '骨窗重建' }], source: '订单影像上传 / 原始 DICOM', review: [] },
  { id: '002', title: '下颌骨三维重建', patient: 'CV-P-2026-0172', orderNo: 'CV260908-0172', surgery: '下颌骨缺损修复术前规划；确认缺损边界与残余骨段。', taskType: '三维重建', status: '审核退回', owner: '陈屿（三维重建设计师）', updated: '昨天 17:48', deadline: '10 月 11 日 16:00', series: [{ id: '002-ct-mandible', name: '下颌骨薄层 CT', modality: 'CT', format: 'DICOM', slices: 816, thickness: '0.5 mm', studyId: 'ST-20261008-0172', studyName: '下颌骨 CT 检查', studyDate: '2026-10-08', description: '原始薄层序列' }], source: '订单影像上传 / 原始 DICOM', review: [{ time: '10 月 9 日 16:10', actor: '陈屿', status: '已提交审核', note: '版本 V03 已提交。', version: 'V03', round: 1 }, { time: '10 月 10 日 08:42', actor: '周医生', status: '审核退回', note: '请补充分离右侧髁突区域，并检查下颌角边缘连续性。', version: 'V03', round: 1, commentCount: 3 }] },
  { id: '003', title: '颅骨三维重建', patient: 'CV-P-2026-0168', orderNo: 'CV260907-0168', surgery: '颅骨缺损修复术前评估；输出颅骨完整表面供医生审核。', taskType: '三维重建', status: '待审核', owner: '陈屿（三维重建设计师）', updated: '10 月 9 日 18:06', deadline: '10 月 13 日 12:00', series: [{ id: '003-ct-skull', name: '颅骨薄层 CT', modality: 'CT', format: 'DICOM', slices: 694, thickness: '0.625 mm', studyId: 'ST-20261007-0168', studyName: '颅骨 CT 检查', studyDate: '2026-10-07', description: '原始薄层序列' }], source: '订单影像上传 / 原始 DICOM', review: [{ time: '10 月 9 日 18:06', actor: '陈屿', status: '已提交审核', note: '版本 V02 已提交，等待医生审核。' }] },
  { id: '004', title: '面部骨骼手术项目 A', patient: 'CV-P-2026-0211', orderNo: 'CV261019-0211', surgery: '面部骨骼修复术前设计；完成骨性结构重建并提交医生确认。', taskType: '三维重建', status: '待审核', owner: '陈屿（三维重建设计师）', updated: '今天 11:24', deadline: '10 月 24 日 18:00', series: [{ id: '004-ct-face', name: '头颌面薄层 CT', modality: 'CT', format: 'DICOM', slices: 782, thickness: '0.625 mm', studyId: 'ST-20261019-0211', studyName: '头颌面 CT 检查', studyDate: '2026-10-19', description: '原始薄层序列' }], source: '订单影像上传 / 原始 DICOM', review: [{ time: '10 月 23 日 11:24', actor: '陈屿', status: '已提交审核', note: '版本 V04 已提交，等待医生审核。', version: 'V04', round: 1 }] },
  { id: '005', title: '面部骨骼手术项目 A', patient: 'CV-P-2026-0211', orderNo: 'CV261019-0211', surgery: '基于审核通过的三维重建成果开展 CAD 修复设计。', taskType: 'CAD 设计', status: '未开始', owner: '陈屿（CAD 设计师）', updated: '-', deadline: '10 月 28 日 18:00', series: [], source: '上游三维重建成果 / 系统自动关联', upstreamTaskId: '004', cadRequirement: '面部骨骼修复体与术前导板设计。', review: [] },
  { id: '006', title: '下颌骨修复手术项目 B', patient: 'CV-P-2026-0226', orderNo: 'CV261020-0226', surgery: '下颌骨缺损修复术前设计；输出唯一审核通过模型供 CAD 使用。', taskType: '三维重建', status: '已完成', owner: '陈屿（三维重建设计师）', updated: '今天 09:36', deadline: '10 月 22 日 18:00', series: [{ id: '006-ct-mandible', name: '下颌骨薄层 CT', modality: 'CT', format: 'DICOM', slices: 824, thickness: '0.5 mm', studyId: 'ST-20261020-0226', studyName: '下颌骨 CT 检查', studyDate: '2026-10-20', description: '原始薄层序列' }], source: '订单影像上传 / 原始 DICOM', approvedModel: { id: 'MODEL-006-V05', name: '下颌骨三维重建模型', version: 'V05', format: 'STL', approvedAt: '10 月 23 日 09:36', approvedBy: '周医生' }, review: [{ time: '10 月 22 日 16:12', actor: '陈屿', status: '已提交审核', note: '版本 V05 已提交。', version: 'V05', round: 2 }, { time: '10 月 23 日 09:36', actor: '周医生', status: '审核通过', note: '模型已通过最终审核并锁定。', version: 'V05', round: 2 }] },
  { id: '007', title: '下颌骨修复手术项目 B', patient: 'CV-P-2026-0226', orderNo: 'CV261020-0226', surgery: '基于已审核通过的下颌骨模型完成修复体 CAD 设计。', taskType: 'CAD 设计', status: '进行中', owner: '陈屿（CAD 设计师）', updated: '今天 10:08', deadline: '10 月 29 日 18:00', series: [], source: '上游三维重建成果 / 系统自动关联', upstreamTaskId: '006', approvedModel: { id: 'MODEL-006-V05', name: '下颌骨三维重建模型', version: 'V05', format: 'STL', approvedAt: '10 月 23 日 09:36', approvedBy: '周医生' }, cadRequirement: '设计下颌骨修复体，并保留与残余骨段的装配关系。', review: [] },
]

const initialTasks = originalTasks

const initialReviewComments: ReviewComment[] = [
  { id: '002-r1-c1', taskId: '002', round: 1, version: 'V03', author: '周医生', time: '10 月 10 日 08:42', title: '右侧髁突边界分离不完整，请重新检查第 286 层及相邻层面的分割结果，同时确认下颌骨边缘连续性，并进一步检查三维重建后模型表面的平滑程度及局部结构是否存在异常。', content: '右侧髁突边界分离不完整，需要重新检查。请在第 286 层结合相邻层面确认。', status: '待修改', unread: true, submitted: false, view: 'Axial', seriesId: '002-ct-mandible', position: { x: 67, y: 39 }, slice: 286, replies: [] },
  { id: '002-r1-c2', taskId: '002', round: 1, version: 'V03', author: '周医生', time: '10 月 10 日 08:44', title: '下颌骨外缘连续性问题', content: '下颌骨外缘存在连续性问题，需要修正，并注意保留下颌角自然过渡。', status: '待修改', unread: true, submitted: false, view: 'Coronal', seriesId: '002-ct-mandible', position: { x: 38, y: 63 }, slice: 412, replies: [] },
  { id: '002-r1-c3', taskId: '002', round: 1, version: 'V03', author: '周医生', time: '10 月 10 日 08:47', title: '左侧骨缘过渡需要调整', content: '左侧骨缘过渡略显突兀，请调整。复核时保留当前正位观察角度。', status: '待修改', unread: true, submitted: false, view: '3D View', seriesId: '002-ct-mandible', position: { x: 31, y: 44 }, camera: '正位 · 320 mm', replies: [] },
]

const initialNotices: Notice[] = [
  { id: 1, title: '收到新的三维重建任务', detail: '任务 001 已分配，请在任务预计交付时间前完成。', time: '09:20', eventId:'001-assigned', unread: true, taskId: '001', tone: 'info' },
  { id: 2, title: '医生审核通过', detail: '任务 015 的成果已通过审核。', time: '昨天', unread: false, tone: 'success' },
  { id: 3, title: '医生审核退回', detail: '任务 002 有新的修改意见。', time: '08:42', eventId:'002-review-1', unread: true, taskId: '002', tone: 'warning' },
  { id: 4, title: 'CAD 任务已具备开始条件', detail: '任务 007 已关联审核通过的上游模型。', time: '今天', eventId:'007-model-linked', unread: false, taskId: '007', tone: 'neutral' },
]

const navItems = [
  { key: 'home', label: '工作台', icon: HomeIcon }, { key: 'tasks', label: '我的项目', icon: TaskIcon },
  { key: 'reviews', label: '审核记录', icon: TaskCheckedIcon },
] as const
const workspaceModes: { key: WorkspaceMode; label: string; icon: typeof Eye }[] = [
  { key:'file', label:'文件', icon:FileIcon }, { key: 'ai', label: '重建', icon: ReconstructIcon }, { key: 'view', label: '视图', icon: LayoutGrid },
  { key: 'image', label: '图像', icon: ImageIcon }, { key: 'segment', label: '分割', icon: MaskRegionIcon },
]
const toolsets: Record<WorkspaceMode, WorkspaceTool[]> = {
  file: [command('dicom'),command('nifti'),command('history'),command('open'),command('save'),command('saveAs'),command('exportStl'),command('exit')],
  ai: [
    {label:'快速重建',icon:QuickRebuildIcon},command('assist'),command('ai'),
    {label:'骨骼重建',icon:BoneRebuildIcon,divider:true}, {label:'器官重建',icon:OrganIcon},
    {label:'肺血管重建',icon:LungVesselIcon}, {label:'支气管重建',icon:BronchusIcon},
    {label:'腹部器官重建',icon:AbdomenIcon}, {label:'脊柱与肋骨重建',icon:SpineRibsIcon},
    {label:'腹部大血管重建',icon:AortaIcon}, {label:'肺叶重建',icon:LungLobesIcon},
    {label:'皮肤重建',icon:SkinIcon}, {label:'Mesh编辑',display:'Mesh 编辑',icon:MeshEditIcon},
  ],
  view: [
    { label: '布局', icon: LayoutGrid, options:layouts },
    command('viewpoint'),command('locate'),command('link'),command('reset'),
    { label: '参考平面', icon: ReferencePlaneIcon, persistent: true,divider:true }, { label: '层切', icon: ScanLine, persistent: true },
    { label: '四角信息显隐', icon: CornerInfoIcon }, { label: '十字线显隐', icon: Crosshair },
    { label: '浏览序列', icon: Images, persistent: true }, command('navigation'),
    { label: '伪色', icon: Palette, options:palettes,divider:true },
    { label: '蒙版阴影', icon: MaskShadowIcon, options:shadows, persistent: true },
    { label:'蒙版体积与统计',icon:VolumeStatisticsIcon,available:false,unavailableReason:'当前工程没有可用于体积统计的体素蒙版数据' },
    { label:'STL属性统计',display:'STL 属性统计',icon:StlStatisticsIcon },
  ],
  image: [
    { label: '移动图像', icon: Move, persistent: true }, { label: '缩放', icon: ZoomIn, persistent: true },
    { label: '旋转', icon: RotateCw, options: ['顺时针90', '逆时针90', '旋转180'] },
    command('orient'),command('organize'),command('crop'),
    { label: '窗宽窗位调整', icon: SlidersHorizontal, persistent: true, divider:true },
    command('filter'), { label: '图像高级预处理', icon: WandSparkles },
    { label: '测量距离', icon: Ruler, measurement:'distance', persistent: true,divider:true }, { label: '测量角度', icon: Gauge, measurement:'angle', persistent: true },
    command('triangles'),command('projection'),command('record'),
  ],
  segment: [
    { label: '新建蒙版', icon: NewMaskIcon }, { label: '阈值分割', icon: ThresholdMaskIcon, persistent: true },
    { label: '区域生长', icon: GrowRegionIcon, persistent: true }, { label: '动态区域生长', icon: Gauge, persistent: true },
    command('fill'), command('maskFilter'), { label: '编辑蒙版', icon: EditMaskIcon, persistent: true }, { label: '3D蒙版擦除',display:'3D 蒙版擦除', icon: EraseMask3DIcon, persistent: true },
    { label: '多断层编辑', icon: MultiSliceEditIcon, persistent: true }, { label: '分离蒙版', icon: SeparateMaskIcon },
    { label: '布尔操作', icon: BooleanUnionIcon }, { label: '拆分蒙版', icon: MaskSplitIcon },
    { label: '快速重建', icon: QuickRebuildIcon, options: ['快速重建','骨骼重建', '器官重建', '血管重建', '支气管重建', '皮肤重建'] },
  ],
}
const initialProfessionalObjects: ProfessionalObject[] = [
  { id: 'mask-bone', tab: 'mask', name: '牙齿与下颌骨密质骨', color: 'var(--cv-brand-color-hover)', meta: '阈值 87–1286', details: [['阈值下限', '87'], ['阈值上限', '1286'], ['来源', 'CT · Head / Bone']] },
  { id: 'mask-lesion', tab: 'mask', name: '颧骨损伤疑似影区', color: 'var(--cv-error-color)', meta: '阈值 87–1286', details: [['阈值下限', '87'], ['阈值上限', '1286'], ['来源', 'CT · Head / Bone']] },
  { id: 'mask-sinus', tab: 'mask', name: '上颌窦腔渗出软组织', color: 'var(--cv-info)', meta: '阈值 38–286', details: [['阈值下限', '38'], ['阈值上限', '286'], ['来源', 'CT · Head / Soft Tissue']] },
  { id: 'model-skull', tab: 'model', name: '颅骨模型', color: 'var(--cv-brand-color-hover)', meta: '三角面 245,320', details: [['模型类型', '表面模型'], ['三角面片', '245,320'], ['透明度', '80%']] },
  { id: 'model-teeth', tab: 'model', name: '牙骨模型', color: 'var(--cv-info)', meta: '三角面 96,450', details: [['模型类型', 'STL 模型'], ['三角面片', '96,450'], ['透明度', '80%']] },
  { id: 'measure-distance', tab: 'measure', name: '距离测量 01', color: 'var(--cv-warning-color)', meta: '32.6 mm', value: '32.6 mm', details: [['测量类型', '距离'], ['测量结果', '32.6 mm'], ['定位视图', 'Axial']] },
  { id: 'measure-angle', tab: 'measure', name: '角度测量 01', color: 'var(--cv-stage-purple)', meta: '76.5°', value: '76.5°', details: [['测量类型', '角度'], ['测量结果', '76.5°'], ['定位视图', 'Coronal']] },
]
const statusTheme: Record<TaskStatus, 'default' | 'primary' | 'warning' | 'danger' | 'success'> = { 未开始: 'default', 进行中: 'primary', 审核退回: 'danger', 待审核: 'warning', 已完成: 'success' }
const layout = { sidebar: 224, sidebarCollapsed: 64 } as const
const initialUserProfile: UserProfile = { name: '陈屿', employeeId: 'CV-DS-028', role: '三维重建设计师', department: '', avatar: '/assets/avatar-chen-yu.png', phone: '', email: '' }
const initialNotificationPreferences: NotificationPreferences = { taskAssigned: true, reviewResult: true, doctorComments: true, systemMessages: false }

function getStoredThemePreference(): ThemePreference {
  const stored = localStorage.getItem('clinivol-theme-preference')
  return stored === 'dark' || stored === 'system' ? stored : 'light'
}

function getStoredUserProfile(storage: Storage = localStorage): UserProfile {
  try {
    const stored = JSON.parse(storage.getItem('clinivol-user-profile') ?? '{}') as Partial<UserProfile>
    const profile = { ...initialUserProfile, ...stored }
    if (profile.phone === '138 0000 0280') profile.phone = ''
    if (profile.email === 'chenyu.demo@clinivol.example') profile.email = ''
    return profile
  }
  catch { return initialUserProfile }
}

function getStoredNotificationPreferences(storage: Storage = localStorage): NotificationPreferences {
  try { return { ...initialNotificationPreferences, ...JSON.parse(storage.getItem('clinivol-notification-preferences') ?? '{}') as Partial<NotificationPreferences> } }
  catch { return initialNotificationPreferences }
}

function getDashboardDate(date = new Date()) {
  const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(date)
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日 · ${weekday}`
}

const CAD_LOCKED_REASON = '上游三维重建尚未完成，暂无法开始 CAD 设计。'
const seedDates: Record<string, [string, string, string?]> = {
  '001': ['2026-10-09T09:00:00', '2026-10-10T09:20:00', '2026-10-10T10:05:00'],
  '002': ['2026-10-07T09:00:00', '2026-10-08T09:15:00', '2026-10-08T10:00:00'],
  '003': ['2026-10-06T09:00:00', '2026-10-07T09:15:00', '2026-10-07T10:00:00'],
  '004': ['2026-10-19T09:00:00', '2026-10-19T10:00:00', '2026-10-20T09:00:00'],
  '005': ['2026-10-19T09:00:00', '2026-10-19T10:10:00'],
  '006': ['2026-10-20T09:00:00', '2026-10-20T10:00:00', '2026-10-20T11:00:00'],
  '007': ['2026-10-20T09:00:00', '2026-10-20T10:10:00', '2026-10-23T10:08:00'],
}
const eventTime = legacyTimestamp
const displayEventTime = formatAuditTime
function initialFlowEvents(): FlowEvent[] {
  return originalTasks.flatMap((task) => {
    const [created, assigned, started] = seedDates[task.id]
    const event = (suffix: string, at: string, name: string, actor: string, role: string, description: string): FlowEvent => ({ id: `${task.id}-${suffix}`, orderNo: task.orderNo, taskId: task.id, type: suffix, name, at, actor, role, description })
    const entries = [event('created', created, '任务已创建', '系统', '系统', `订单 ${task.orderNo} 创建，生成${task.taskType}任务。`), event('assigned', assigned, '任务已分配', '系统', '系统', `分配给${task.owner.split('（')[0]}`)]
    if (started) entries.push(event('started', started, '任务已开始', task.owner.split('（')[0], '工程师', `${task.taskType}任务开始处理。`))
    task.review.forEach((review, index) => { if (isReviewStatus(review.status)) entries.push({ ...event(`review-${index}`, eventTime(review.time), review.status, review.actor, review.reviewerIdentity?.role ?? (review.actor.includes('医生') ? '医生' : '工程师'), review.status === '审核退回' ? '审核退回，请处理审核意见。' : review.note), version: review.version, commentCount: review.commentCount, actorId: review.reviewerIdentity?.id, submissionId: review.submissionId, modelId: review.status === '审核通过' ? task.approvedModel?.id : undefined }) })
    if (task.status === '已完成' && task.approvedModel) entries.push({ ...event('completed', eventTime(task.approvedModel.approvedAt), '任务已完成', '系统', '系统', `审核通过的成果 ${task.approvedModel.version} 已锁定。`), modelId: task.approvedModel.id })
    if (task.taskType === 'CAD 设计' && task.approvedModel && started) entries.push({ ...event('model-linked', '2026-10-23T09:37:00', '上游成果已关联', '系统', '系统', `已关联任务 ${task.upstreamTaskId} 的正式批准模型 ${task.approvedModel.version}，CAD 任务进入进行中。`), modelId: task.approvedModel.id, relatedTaskId: task.upstreamTaskId })
    return entries
  })
}
function getStoredFlowEvents(storage: Storage = localStorage) {
  const linked=linkedDesignerCache(storage);if(linked)return linked.events;
  try {
    const saved = JSON.parse(storage.getItem('clinivol-task-flow-events') ?? 'null') as FlowEvent[] | null
    const seeds = initialFlowEvents()
    const legacy = getStoredTasks(storage).flatMap((task) => task.review.slice(initialTasks.find((item) => item.id === task.id)?.review.length ?? 0).filter((review) => isReviewStatus(review.status)).map((review, index) => ({ id: `${task.id}-legacy-review-${index}`, orderNo: task.orderNo, taskId: task.id, type: 'review-history', name: review.status, at: eventTime(review.time), actor: review.actor, role: review.actor.includes('医生') ? '医生' : '工程师', description: review.note, version: review.version, commentCount: review.commentCount } satisfies FlowEvent)))
    const combined = [...seeds, ...legacy]
    const retained = saved?.filter((event) => event.type !== 'workspace-opened' && event.name !== '进入 CAD 工作区' && event.name !== '已分配' && event.type !== 'assigned' && event.name !== '任务已分配')
    return retained ? [...combined.filter((event) => !retained.some((item) => item.id === event.id || item.taskId === event.taskId && item.name === event.name && item.at.slice(0, 16) === event.at.slice(0, 16))), ...retained] : combined
  } catch { return initialFlowEvents() }
}
function getStoredFeedback(storage: Storage = localStorage) { try { return JSON.parse(storage.getItem('clinivol-upstream-feedback') ?? '[]') as UpstreamFeedback[] } catch { return [] as UpstreamFeedback[] } }

function isCadTaskUnlocked(task: Task, tasks: Task[]) {
  if(task.sharedBusiness)return !task.upstreamTaskId||task.upstreamApproved===true;
  if (task.taskType !== 'CAD 设计' || !task.upstreamTaskId) return task.taskType !== 'CAD 设计'
  const upstream = tasks.find((item) => item.id === task.upstreamTaskId)
  return upstream?.status === '已完成' && Boolean(upstream.approvedModel)
}

function synchronizeCadTasks(tasks: Task[]): Task[] {
  return tasks.map((task) => {
    if(task.sharedBusiness)return task
    if (task.taskType !== 'CAD 设计' || !task.upstreamTaskId) return task
    const upstream = tasks.find((item) => item.id === task.upstreamTaskId)
    const unlocked = upstream?.status === '已完成' && Boolean(upstream.approvedModel)
    const status: TaskStatus = unlocked ? task.status : '未开始'
    return {
      ...task,
      status,
      approvedModel: unlocked ? task.approvedModel ?? upstream?.approvedModel : task.approvedModel,
    }
  })
}

function getStoredBaseTasks(storage: Storage = localStorage) {
  try {
    const stored = storage.getItem('clinivol-prototype-tasks')
    if (!stored) return synchronizeCadTasks(initialTasks)
    const parsed = JSON.parse(stored) as Task[]
    return synchronizeCadTasks(initialTasks.map((task) => {
      const storedTask = parsed.find((item) => item.id === task.id)
      const merged = { ...task, ...storedTask, title: task.title, taskType: task.taskType, series: task.series, upstreamTaskId: task.upstreamTaskId, approvedModel: storedTask?.approvedModel ?? task.approvedModel, source: task.source }
      if (merged.approvedModel?.id === 'MODEL-006-V05') merged.approvedModel = { ...merged.approvedModel, name: '下颌骨三维重建模型' }
      if ((storedTask?.status as string) === '审核中') merged.status = '待审核'
      if (merged.id === '005') merged.updated = '-'
      if (merged.id === '003' && storedTask?.status === '审核退回' && task.status === '待审核') {
        merged.status = task.status
        merged.updated = task.updated
        merged.review = task.review
      }
      if (merged.id === '002' && merged.status === '审核退回' && !merged.review.some((item) => item.commentCount)) {
        merged.review = merged.review.map((item, index) => index === merged.review.length - 1 ? { ...item, version: 'V03', round: 1, commentCount: 3 } : item)
      }
      return merged
    }))
  }
  catch { return synchronizeCadTasks(initialTasks) }
}

function getStoredTasks(storage: Storage = localStorage):Task[] {
 const linked=linkedDesignerCache(storage);if(linked)return linked.tasks;
 const base=getStoredBaseTasks(storage)
 let saved:Task[]=[];try {saved=JSON.parse(storage.getItem('clinivol-catalog-tasks')??'[]')}catch{}
 const catalog=withDemoProjects([]).flatMap(p=>p.tasks).map(t=>({...t,...saved.find(v=>v.id===t.id),approvedModel:t.approvedModel,upstreamTaskId:t.upstreamTaskId,catalogDemo:true}))
 // Legacy activity entries are retained for recovery; only review projections classify them.
 return [...base,...catalog]
}

function getStoredWorkspaceState(storage: Storage = localStorage): { savedAt?: Record<string, string>; mode?: Record<string, WorkspaceMode>; activeSeries?: Record<string, string> } {
  try {
    const stored = storage.getItem('clinivol-workspace-state')
    if (!stored) return {}
    const parsed = JSON.parse(stored) as { savedAt?: Record<string, string>; mode?: Record<string, string>; activeSeries?: Record<string, string> }
    const mode = Object.fromEntries(Object.entries(parsed.mode ?? {}).map(([taskId, value]) => {
      const nextMode: WorkspaceMode = value === 'model' ? 'view' : value === 'measure' ? 'image' : value === 'file' || value === 'ai' || value === 'view' || value === 'image' || value === 'segment' ? value : 'view'
      return [taskId, nextMode]
    }))
    return { ...parsed, mode }
  } catch { return {} }
}

function getStoredReviewCommentsBase(storage:Storage=localStorage) {
  try {
    const stored = storage.getItem('clinivol-review-comments')
    if (!stored) return initialReviewComments
    const parsed = JSON.parse(stored) as Array<Omit<Partial<ReviewComment>, 'status' | 'replies'> & { status?: string; replies?: Array<Partial<ReviewReply>> }>
    return parsed.map((comment, index) => {
      const fallback = initialReviewComments.find((item) => item.id === comment.id) ?? initialReviewComments[index] ?? initialReviewComments[0]
      const status: ReviewCommentStatus = comment.status === '审核通过'
        ? '审核通过'
        : comment.status === '已修改 · 待复核' || comment.status === '已解决'
          ? '已修改 · 待复核'
          : '待修改'
      return {
        ...fallback,
        ...comment,
        title: comment.id === '002-r1-c1' ? fallback.title : comment.title || fallback.title,
        status,
        unread: typeof comment.unread === 'boolean' ? comment.unread : comment.status === '未读',
        submitted: Boolean(comment.submitted),
        replies: (comment.replies ?? []).map((reply, replyIndex) => ({
          id: reply.id ?? `${comment.id ?? fallback.id}-reply-${replyIndex}`,
          author: reply.author ?? '陈屿',
          role: (reply.role === 'doctor' ? 'doctor' : reply.role === 'designer' ? 'designer' : reply.author?.includes('医生') ? 'doctor' : 'designer') as ReviewActorRole,
          time: reply.time ?? '刚刚',
          content: reply.content ?? '',
        })),
      }
    })
  } catch { return initialReviewComments }
}

function getStoredReviewComments(storage: Storage = localStorage):ReviewComment[] {
 const stored=getStoredReviewCommentsBase(storage)
 const added:ReviewComment[]=withDemoProjects([]).flatMap(p=>p.tasks).filter(t=>t.status==='审核退回').map(t=>({id:`${t.id}-review-1`,taskId:t.id,round:1,version:'V01',author:'周医生',time:`${t.catalogCreatedAt?.slice(5).replace('-',' 月 ')} 日 08:50`,title:'请检查骨骼边界连续性',content:'请核对骨骼边界与相邻层面，确认修复区域的结构连续性。',status:'待修改',unread:true,submitted:false,view:'Axial',seriesId:t.series[0].id,position:{x:50,y:50},slice:286,replies:[]}))
 return [...stored,...added.filter(c=>!stored.some(v=>v.id===c.id))]
}

function needsDesignAction(task:Task){return !!task.sharedBusiness&&(task.status==='未开始'||task.status==='审核退回')}
function canRestoreWorkspace(task:Task,tasks:Task[]){return !needsDesignAction(task)&&canEnter(task,tasks)}
function validateRoute(route:Screen,tasks:Task[]):Screen {
  if(route.kind==='detail'||route.kind==='workspace'||route.kind==='cad-workspace') {
    const task=tasks.find(t=>t.id===route.taskId)
    if(!task||(!owns(task)&&!['已完成','待审核'].includes(task.status)))return {kind:'tasks'}
    if(route.kind==='detail'&&task.taskType==='CAD 设计'&&!canEnter(task,tasks))return {kind:'project',projectId:task.orderNo}
    if((route.kind==='workspace'||route.kind==='cad-workspace')&&!canRestoreWorkspace(task,tasks))return {kind:'project',projectId:task.orderNo}
    if(route.kind!=='detail')return {kind:task.taskType==='CAD 设计'?'cad-workspace':'workspace',taskId:task.id}
  }
  if(route.kind==='detail'){const task=tasks.find(item=>item.id===route.taskId);if(task)return {kind:'project',projectId:task.orderNo,taskId:task.id}}
  return route
}
function App() {
  const auth=useAuth(), storage=useWorkspaceStorage()
  const storedWorkspaceState = useMemo(()=>getStoredWorkspaceState(storage), [storage])
  const [tasks, setTasks] = useState<Task[]>(()=>auth.user?.id==='chen-yu'?getStoredTasks(storage):[])
  const [stagePreview,setStagePreview]=useState<Task|null>(null)
  const [screen, rawSetScreen] = useState<Screen>(() => validateRoute(readProjectRoute(),auth.user?.id==='chen-yu'?getStoredTasks(storage):[]))
  const setScreen = (next:Screen,knownTasks=tasks) => { const safe=validateRoute(next,knownTasks); if(window.location.hash!==projectUrl(safe)) window.history.pushState(null,'',projectUrl(safe)); rawSetScreen(safe) }
  const detailReturnScreen=useRef<Screen>({kind:'tasks'})
  const projectReturnScreen=useRef<Screen>({kind:'tasks'})
  const [projectFilters,setProjectFilters] = useState<Filters>(()=>{try { const saved=JSON.parse(storage.getItem('project-list-filters')??'null'); return saved?{...defaultFilters(),...saved,range:saved.period==='custom'?saved.range:periodRange(saved.period)}:defaultFilters() }catch{return defaultFilters()}})
  const [homeFilter,setHomeFilter] = useState<{period:Period;range:DateRange}>(()=>{try {const saved=JSON.parse(storage.getItem('project-home-filter')??'null');return saved?{...saved,range:saved.period==='custom'?saved.range:periodRange(saved.period)}:{period:'3m',range:periodRange('3m')}}catch{return {period:'3m',range:periodRange('3m')}}})
  useEffect(()=>{cacheDesignerValue(storage,'project-list-filters',JSON.stringify(projectFilters))},[projectFilters])
  useEffect(()=>{cacheDesignerValue(storage,'project-home-filter',JSON.stringify(homeFilter))},[homeFilter])
  const settingsReturnScreen = useRef<Screen>({ kind: 'home' })
  const [themePreference, setThemePreference] = useState<ThemePreference>(getStoredThemePreference)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false)
  const [userProfile, setUserProfile] = useState<UserProfile>(()=>({...getStoredUserProfile(storage),name:auth.user!.name,role:roleName(auth.user!),department:auth.user!.department,employeeId:auth.user!.employeeId,avatar:auth.user!.avatar,phone:auth.user!.phone,email:auth.user!.email}))
  useEffect(()=>{const user=auth.user;if(user)setUserProfile(current=>({...current,name:user.name,email:user.email,phone:user.phone,avatar:user.avatar,role:roleName(user),department:user.department,employeeId:user.employeeId}))},[auth.user])
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>(()=>getStoredNotificationPreferences(storage))
  const [openTabs,setOpenTabs]=useState<string[]>(()=>{try{const value=JSON.parse(storage.getItem('clinivol-open-tabs')||(auth.user?.id==='chen-yu'?'["001"]':'[]'));return Array.isArray(value)?[...new Set(value.filter((id):id is string=>typeof id==='string'))]:[]}catch{return []}})
  type WorkspaceEntryOptions={designAction?:boolean;openComments?:boolean;commentId?:string;executionEntry?:import('./business/printProgress').PrintEntry}
  type OrderSwitch={taskId:string;options?:WorkspaceEntryOptions;closing:string[];from:string;to:string}
  const [orderSwitch,setOrderSwitch]=useState<OrderSwitch|null>(null),orderSwitchRef=useRef<OrderSwitch|null>(null)
  const [switchingOrder,setSwitchingOrder]=useState(false),[orderSwitchError,setOrderSwitchError]=useState('')
  const cancelOrderSwitch=()=>{if(switchingOrder)return;orderSwitchRef.current=null;setOrderSwitch(null);setOrderSwitchError('')}
  const [dirty, setDirty] = useState<Record<string, boolean>>({})
  const [savedAt, setSavedAt] = useState<Record<string, string>>(storedWorkspaceState.savedAt ?? {})
  const [workspaceMode, setWorkspaceMode] = useState<Record<string, WorkspaceMode>>(storedWorkspaceState.mode ?? { '001': 'view', '002': 'segment', '003': 'view' })
  const [activeSeries, setActiveSeries] = useState<Record<string, string>>(storedWorkspaceState.activeSeries ?? {})
  const [submitTask, setSubmitTask] = useState<string | null>(null)
  const [submitTarget, setSubmitTarget] = useState<'doctor' | 'salesperson'>('doctor')
  const beginReviewSubmission=(taskId:string)=>{
    const task=tasks.find(item=>item.id===taskId)
    if(!task||['待审核','已完成'].includes(task.status))return
    if(task.sharedBusiness&&['CAD 设计','有限元分析','3D 打印'].includes(task.taskType)){openWorkspace(taskId);return}
    setSubmitTarget('doctor');setSubmitTask(taskId)
  }

  const [guardAction, setGuardAction] = useState<(() => void) | null>(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notices, setNotices] = useState(()=>{const fallback=auth.user?.id==='chen-yu'?initialNotices:[];try{const saved=JSON.parse(storage.getItem('clinivol-notices')||'null');return Array.isArray(saved)?saved as Notice[]:fallback}catch{return fallback}})
  const [reviewComments, setReviewComments] = useState<ReviewComment[]>(()=>auth.user?.id==='chen-yu'?getStoredReviewComments(storage):[])
  const [flowEvents, setFlowEvents] = useState<FlowEvent[]>(()=>auth.user?.id==='chen-yu'?getStoredFlowEvents(storage):[])
  const {refresh:refreshShared,catalogMode}=useUnifiedDesigner(auth.user!.id,setTasks,setFlowEvents,setNotices)
  useEffect(()=>{
    if(!tasks.length)return
    const active=screen.kind==='workspace'||screen.kind==='cad-workspace'?screen.taskId:undefined
    setOpenTabs(current=>{const next=restoreProfessionalTabs(current,tasks.filter(task=>canRestoreWorkspace(task,tasks)),active);return JSON.stringify(next)===JSON.stringify(current)?current:next})
  },[tasks,screen.kind,'taskId' in screen?screen.taskId:undefined])
  const pendingSharedRoute=useRef<Screen|null>(readProjectRoute())
  useEffect(() => {
    if (catalogMode === 'loading') return
    const pending = pendingSharedRoute.current
    pendingSharedRoute.current = null
    const current = readProjectRoute()
    if (pending && 'taskId' in pending && 'taskId' in current && current.taskId === pending.taskId &&
        current.kind === pending.kind && tasks.some(t => t.sharedBusiness && t.id === pending.taskId)) {
      rawSetScreen(validateRoute(pending, tasks))
    }
  }, [catalogMode, tasks])
  const [upstreamFeedback, setUpstreamFeedback] = useState<UpstreamFeedback[]>(()=>auth.user?.id==='chen-yu'?getStoredFeedback(storage):[])
  const [executionEntry,setExecutionEntry]=useState<{taskId:string;entry:import('./business/printProgress').PrintEntry}>()
  const [reviewFocus, setReviewFocus] = useState<{ taskId: string; commentId?: string } | null>(null)
  const [navCollapsed, setNavCollapsed] = useState(()=>storage.getItem('clinivol-nav-collapsed')==='1')
  useEffect(()=>{cacheDesignerValue(storage,'clinivol-nav-collapsed',navCollapsed?'1':'0')},[navCollapsed,storage])
  useEffect(()=>{cacheDesignerValue(storage,'clinivol-open-tabs',JSON.stringify(openTabs))},[openTabs,storage])
  useEffect(()=>{cacheDesignerValue(storage,'clinivol-notices',JSON.stringify(notices))},[notices,storage])
  useEffect(()=>{const flush=(e:Event)=>{const checks=(e as CustomEvent<{checks:Promise<boolean>[]}>) .detail.checks;checks.push(Promise.resolve(Object.keys(dirty).filter(id=>dirty[id]&&!(screen.kind==='workspace'&&screen.taskId===id)).every(id=>saveTask(id,false))))};window.addEventListener('clinivol-before-account-change',flush);return()=>window.removeEventListener('clinivol-before-account-change',flush)},[dirty,savedAt,workspaceMode,activeSeries,screen])
  const reviewResetEnabled = qaTools
  const resolvedTheme: ResolvedTheme = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference
  useEffect(() => { if(catalogMode!=='mixed')return; storage.setItem('clinivol-prototype-tasks', JSON.stringify(tasks.filter(t=>!t.catalogDemo&&!t.sharedBusiness))); storage.setItem('clinivol-catalog-tasks',JSON.stringify(tasks.filter(t=>t.catalogDemo))) }, [tasks,catalogMode,storage])
  useEffect(() => {
    setTasks((current) => {
      const synchronized = synchronizeCadTasks(current)
      const changed = synchronized.some((task, index) => task.status !== current[index]?.status || task.approvedModel?.id !== current[index]?.approvedModel?.id)
      return changed ? synchronized : current
    })
  }, [tasks])

  useEffect(() => storage.setItem('clinivol-review-comments', JSON.stringify(reviewComments)), [reviewComments])
  useEffect(() => {if(catalogMode==='mixed')storage.setItem('clinivol-task-flow-events', JSON.stringify(flowEvents.filter(e=>e.source!=='isolated-shared')))}, [flowEvents,catalogMode,storage])
  useEffect(() => storage.setItem('clinivol-upstream-feedback', JSON.stringify(upstreamFeedback)), [upstreamFeedback])
  useEffect(() => { cacheDesignerValue(storage, 'clinivol-user-profile', JSON.stringify(userProfile)) }, [storage, userProfile])
  useEffect(() => { cacheDesignerValue(storage, 'clinivol-notification-preferences', JSON.stringify(notificationPreferences)) }, [storage, notificationPreferences])
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = (event: MediaQueryListEvent | MediaQueryList) => setSystemDark(event.matches)
    update(media)
    media.addEventListener?.('change', update)
    return () => media.removeEventListener?.('change', update)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.setAttribute('theme-mode', resolvedTheme)
    document.documentElement.style.colorScheme = resolvedTheme
    cacheDesignerValue(localStorage, 'clinivol-theme-preference', themePreference)
  }, [resolvedTheme, themePreference])

  const currentWorkspaceId = screen.kind === 'workspace' || screen.kind === 'cad-workspace' ? screen.taskId : null
  const currentTask = currentWorkspaceId ? tasks.find((task) => task.id === currentWorkspaceId) : undefined
  const [preparedDesign,handoffDesign]=useDesignHandoff(currentTask,auth.user!.id)
  const projects=useMemo(()=>auth.user?.id==='chen-yu'?withDemoProjects(projectsFor(tasks,flowEvents)):projectsFor(tasks,flowEvents),[tasks,flowEvents,auth.user?.id])
  // Review can return an open, read-only result while this tab is still mounted.
  // Route back to its stage so that only an explicit resume can enter the editor.
  useEffect(()=>{
    if(!currentWorkspaceId || catalogMode==='loading')return
    if(currentTask && (!currentTask.sharedBusiness || canRestoreWorkspace(currentTask,tasks)))return
    const target:Screen=currentTask?{kind:'project',projectId:currentTask.orderNo,taskId:currentTask.id}:{kind:'tasks'}
    window.history.replaceState(null,'',projectUrl(target))
    rawSetScreen(target)
  },[catalogMode,currentWorkspaceId,currentTask,tasks])
  const unreadCount = notices.filter((notice) => !notice.dismissed && notice.unread).length
  const navigationPending=useRef(false)
  const runWithGuard = (action: () => void) => {
    if(navigationPending.current)return
    const proceed=()=>{if(currentWorkspaceId&&dirty[currentWorkspaceId])setGuardAction(()=>action);else action()}
    const fea=screen.kind==='fea-local'||currentTask?.taskType==='有限元分析'||currentTask?.taskType==='3D 打印'
    const recon=currentTask?.taskType==='三维重建'
    if(currentTask?.taskType!=='CAD 设计'&&!fea&&!recon){proceed();return}
    const checks:(boolean|Promise<boolean>)[]=[]
    window.dispatchEvent(new CustomEvent(recon?'clinivol-reconstruction-before-leave':fea?'clinivol-fea-before-leave':'clinivol-cad-before-leave',{detail:{checks}}))
    navigationPending.current=true
    void Promise.all(checks).then(results=>{if(results.every(Boolean)){if(recon&&checks.length)action();else proceed()}else window.history.replaceState(null,'',projectUrl(screen))}).finally(()=>{navigationPending.current=false})
  }
  useEffect(()=>{const onHash=()=>{
    if(orderSwitchRef.current){window.history.replaceState(null,'',projectUrl(screen));return}
    const next=readProjectRoute()
    if(next.kind==='workspace'||next.kind==='cad-workspace'){
      window.history.replaceState(null,'',projectUrl(screen));openWorkspace(next.taskId);return
    }
    runWithGuard(()=>rawSetScreen(validateRoute(next,tasks)))
  };window.addEventListener('popstate',onHash);window.addEventListener('hashchange',onHash);return()=>{window.removeEventListener('popstate',onHash);window.removeEventListener('hashchange',onHash)}},[tasks,dirty,currentWorkspaceId,openTabs,screen])
  const [projectNavigationKey,setProjectNavigationKey]=useState(0)
  const openProject=(projectId:string,target?:ProjectTarget)=>runWithGuard(()=>{
    if(screen.kind!=='project')projectReturnScreen.current=['home','recent-projects','notices'].includes(screen.kind)?screen:{kind:'tasks'}
    setProjectNavigationKey(key=>key+1)
    setScreen({kind:'project',projectId,taskId:target?.taskId,eventId:target?.eventId})
  })
  const openStat=(status:Filters['status'])=>{setProjectFilters({...defaultFilters(),view:'tasks',status,period:'month',range:periodRange('month'),source:'a-statistics'});goPlatform('tasks')}
  const goPlatform = (kind: 'home' | 'tasks' | 'reviews') => runWithGuard(() => setScreen({ kind }))
  const openTaskDetail = (taskId: string) => {
    const task = tasks.find((item) => item.id === taskId)
    if (!task) return
    openProject(task.orderNo,{projectId:task.orderNo,taskId})
  }
  const openingTask=useRef<string|null>(null)
  const enterWorkspace=async(taskId:string,options?:WorkspaceEntryOptions,closing:string[]=[])=>{
    const activateTab=()=>{if(closing.length){for(const id of closing)clearCadTaskSession(auth.user!.id,id);setOpenTabs([taskId])}else setOpenTabs(tabs=>tabs.includes(taskId)?tabs:[...tabs,taskId])}

      let task = tasks.find((item) => item.id === taskId)
      if (!task) return false
      if(!canEnter(task,tasks))return false
      let admitted=tasks
      if(needsDesignAction(task)){
        if(!options?.designAction||openingTask.current)return false
        openingTask.current=taskId
        const location=window.location.hash
        try{
          const prepared=await prepareDesign(task,storage)
          if(window.location.hash!==location)return false
          const {task:started}=await unifiedRequest<{task?:Partial<Task>}>('task',{id:task.id,action:'start',version:task.version})
          if(!started)throw Error('任务状态已变化，请刷新后重试。')
          task={...task,...started}
          handoffDesign(task,prepared)
          const incoming=task
          admitted=tasks.map(item=>item.id===taskId?incoming:item)
          setTasks(current=>current.map(item=>item.id===taskId?incoming:item))
          void refreshShared().catch(()=>{})
        }catch(error){
          void MessagePlugin.error((error as Error).message||'工作区加载失败，请重试。')
          return false
        }finally{openingTask.current=null}
      }
      const show=(kind:'workspace'|'cad-workspace')=>setScreen({kind,taskId},admitted)
      if(task.sharedBusiness&&['有限元分析','3D 打印'].includes(task.taskType)){setExecutionEntry(task.taskType==='3D 打印'&&options?.executionEntry?{taskId,entry:options.executionEntry}:undefined);activateTab();show('workspace');setReviewFocus(options?.openComments?{taskId,commentId:options.commentId}:null);setNotificationsOpen(false);return true}
      if(task.sharedBusiness&&!['三维重建','CAD 设计'].includes(task.taskType)&&!task.series.length){activateTab();show('workspace');return true;}
      if(!['三维重建','CAD 设计'].includes(task.taskType)){setStagePreview(task);return false}
      if (task.taskType === 'CAD 设计') {
        if (!isCadTaskUnlocked(task, tasks) && !['已完成','待审核'].includes(task.status)) {
          void MessagePlugin.warning(CAD_LOCKED_REASON)
          return false
        }
        activateTab()
        show('cad-workspace')
        setReviewFocus(options?.openComments ? { taskId, commentId: options.commentId } : null)
        setNotificationsOpen(false)
        return true
      }
      if (isDemoReconstruction(task)) {
        activateTab()
        show('workspace')
        setNotificationsOpen(false)
        setReviewFocus(null)
        return true
      }
      if (task && !activeSeries[taskId]) setActiveSeries((value) => ({ ...value, [taskId]: task.series[0]?.id ?? '' }))
      activateTab(); show('workspace'); setNotificationsOpen(false)
      setReviewFocus(options?.openComments ? { taskId, commentId: options.commentId } : null)
      if (!task.sharedBusiness && task?.series.length) void MessagePlugin.success(`任务 ${taskId}：已自动加载 ${task.series.length} 组关联序列${savedAt[taskId] ? '并恢复已保存工作状态' : ''}`)
      else if (task && !task.sharedBusiness) void MessagePlugin.error('关联影像暂不可用，请稍后重试')
        return true
  }
  const openWorkspace=(taskId:string,options?:WorkspaceEntryOptions)=>{
    const target=tasks.find(task=>task.id===taskId)
    if(!target||!canEnter(target,tasks)||openingTask.current||navigationPending.current||orderSwitchRef.current)return
    if(needsDesignAction(target)&&!options?.designAction){openProject(target.orderNo,{projectId:target.orderNo,taskId});return}
    const closing=conflictingProfessionalTabs(openTabs,tasks,target)
    if(closing.length){
      const from=tasks.find(task=>task.id===closing[0])!
      const request={taskId,options,closing,from:professionalOrderLabel(from),to:professionalOrderLabel(target)}
      orderSwitchRef.current=request;setOrderSwitchError('');setOrderSwitch(request);return
    }
    if(currentWorkspaceId!==taskId)runWithGuard(()=>{void enterWorkspace(taskId,options)});else void enterWorkspace(taskId,options)
  }
  const confirmOrderSwitch=async()=>{
    const request=orderSwitchRef.current;if(!request||switchingOrder)return
    setSwitchingOrder(true);setOrderSwitchError('')
    try{
      const checks:Promise<boolean>[]=[],errors:string[]=[]
      window.dispatchEvent(new CustomEvent('clinivol-workspace-save-before-switch',{detail:{taskIds:request.closing,checks,errors}}))
      const results=await Promise.all(checks)
      if(!results.every(Boolean))throw Error(errors[0]||'工程保存失败，请重试后再切换订单。')
      for(const id of request.closing){
        const task=tasks.find(item=>item.id===id);if(!task)continue
        if(task.taskType==='CAD 设计'&&id!==currentWorkspaceId)flushStoredCadProject(storage,auth.user!.id,id)
        else if(task.taskType==='三维重建'&&id!==currentWorkspaceId&&!['待审核','已完成'].includes(task.status)&&!saveTask(id,false))throw Error('重建工程保存失败，请重试后再切换订单。')
      }
      if(!await enterWorkspace(request.taskId,request.options,request.closing))throw Error('目标任务暂不可进入，当前订单已保留。')
      orderSwitchRef.current=null;setOrderSwitch(null)
    }catch(error){setOrderSwitchError(error instanceof Error?error.message:'切换订单失败，请重试。')}
    finally{setSwitchingOrder(false)}
  }

  const closeTab = (taskId: string) => {
    const activeWorkspace = (screen.kind === 'workspace' || screen.kind === 'cad-workspace') && screen.taskId === taskId
    const action = () => { if(auth.user)clearCadTaskSession(auth.user.id,taskId);setOpenTabs((tabs) => tabs.filter((id) => id !== taskId)); if (activeWorkspace) setScreen({ kind: 'home' }) }
    if (activeWorkspace) runWithGuard(action); else action()
  }
  const saveTask = (taskId: string, announce = true) => {
    const now = new Date().toISOString()
    try { const previous=JSON.parse(storage.getItem('clinivol-workspace-state')||'{}');const saved={savedAt:{...previous.savedAt,[taskId]:now},mode:{...previous.mode,[taskId]:workspaceMode[taskId]},activeSeries:{...previous.activeSeries,[taskId]:activeSeries[taskId]}};commitReconstructionDrafts(storage,auth.user!.id,taskId,{'clinivol-workspace-state':JSON.stringify(saved)}) }
    catch { void MessagePlugin.error('工程保存失败，请重试后再离开。');return false }
    setDirty((value) => ({ ...value, [taskId]: false })); setSavedAt((value) => ({ ...value, [taskId]: now })); setTasks((items) => items.map((task) => task.id === taskId ? { ...task, updated: now } : task))
    if (announce) void MessagePlugin.success(`任务 ${taskId} 已保存`)
    return true
  }
  const continueGuard = (saveFirst: boolean) => {
    if (currentWorkspaceId && saveFirst && !saveTask(currentWorkspaceId, false)) return
    if (currentWorkspaceId && !saveFirst) {try{discardReconstructionDrafts(storage,auth.user!.id,currentWorkspaceId);const saved=JSON.parse(storage.getItem('clinivol-workspace-state')||'{}');setWorkspaceMode(value=>({...value,[currentWorkspaceId]:saved.mode?.[currentWorkspaceId]||'view'}));setActiveSeries(value=>({...value,[currentWorkspaceId]:saved.activeSeries?.[currentWorkspaceId]||''}));setDirty(value=>({...value,[currentWorkspaceId]:false}))}catch{void MessagePlugin.error('未能放弃当前修改，请重试。');return}}
    const action = guardAction; setGuardAction(null); action?.()
  }
  const submitReview = async (taskId: string) => {
    const current = tasks.find((task) => task.id === taskId)
    if (!current || current.status === '待审核' || current.status === '已完成') return
    let version = 'V04'
    if (current.taskType === 'CAD 设计') {
      if (!isCadTaskUnlocked(current, tasks)) return
      try { version = snapshotCadSubmission(taskId,storage) }
      catch { void MessagePlugin.error('CAD 工程版本保存失败，请返回工作区重试'); return }
    }
    if(current.sharedBusiness&&!current.series.length){void MessagePlugin.warning('关联工程资料暂不可用，无法提交成果。');return}
    if(current.sharedBusiness){try{await unifiedRequest('task',{id:taskId,action:'submit',version:current.version,artifact:{id:crypto.randomUUID(),version}});await refreshShared();setSubmitTask(null);void MessagePlugin.success('成果已提交审核')}catch(error){void MessagePlugin.error((error as Error).message)}return}
    const stamp = new Date().toISOString()
    const note = `工作版本 ${version} 已冻结并提交审核。`
    setTasks((items) => items.map((task) => task.id === taskId ? { ...task, status: '待审核', updated: stamp, review: [...task.review, { time: stamp, actor: '陈屿', status: '已提交审核', note, ...(current.taskType === 'CAD 设计' ? { version } : {}) }] } : task))
    setFlowEvents((events) => [...events, { id: `${taskId}-review-${crypto.randomUUID()}`, orderNo: current.orderNo, taskId, type: 'review-submit', name: '已提交审核', at: stamp, actor: '陈屿', role: '工程师', description: note, version }])
    setReviewComments((items) => items.map((comment) => comment.taskId === taskId ? { ...comment, submitted: comment.status === '已修改 · 待复核' } : comment))
    setDirty((value) => ({ ...value, [taskId]: false })); setSubmitTask(null); void MessagePlugin.success(`任务 ${taskId} 已提交审核`)
  }
  const openNotice = (notice: Notice) => {
    setNotices((items) => items.map((item) => item.id === notice.id ? { ...item, unread: false } : item))
    const target=noticeProjectTarget(notice,projects,flowEvents)
    if(target) {
      setNotificationsOpen(false)
      const event=flowEvents.find(e=>e.id===notice.eventId)
      if(notice.taskId&&event?.type.startsWith('review-comment-'))openWorkspace(notice.taskId,{openComments:true})
      else openProject(target.projectId,target)
    } else {
      // Unlinked notices remain readable in the existing notification center.
      setNotificationsOpen(true)
      if(notice.projectId||notice.taskId||notice.eventId)void MessagePlugin.warning('关联项目不可访问或已不存在')
    }
  }
  const dismissNotice = (noticeId: number) => setNotices((items) => items.map((item) => item.id === noticeId ? { ...item, dismissed: true } : item))
  const updateReviewComment = (commentId: string, changes: Partial<Pick<ReviewComment, 'status' | 'replies' | 'unread' | 'submitted'>>) => setReviewComments((items) => items.map((item) => item.id === commentId ? { ...item, ...changes } : item))
  const submitUpstreamFeedback = (task: Task, description: string) => {
    const upstream = tasks.find((item) => item.id === task.upstreamTaskId)
    if (!upstream || !task.approvedModel || !isCadTaskUnlocked(task, tasks) || !description.trim()) return false
    const id = crypto.randomUUID(); const at = new Date().toISOString()
    const feedback: UpstreamFeedback = { id, cadTaskId: task.id, upstreamTaskId: upstream.id, modelId: task.approvedModel.id, modelVersion: task.approvedModel.version, description: description.trim(), createdAt: at, actor: userProfile.name, recipient: upstream.owner }
    setUpstreamFeedback((items) => [...items, feedback])
    setFlowEvents((events) => [...events, { id: `feedback-${id}`, orderNo: task.orderNo, taskId: task.id, relatedTaskId: upstream.id, modelId: feedback.modelId, type: 'upstream-feedback', name: '已反馈上游问题', at, actor: feedback.actor, role: 'CAD 工程师', description: feedback.description }])
    return true
  }
  const resetReviewDemo = (taskId: string) => {
    const initialTask = initialTasks.find((task) => task.id === taskId)
    const initialComments = initialReviewComments.filter((comment) => comment.taskId === taskId)
    if (!initialTask || initialComments.length === 0) return
    setTasks((items) => items.map((task) => task.id === taskId ? { ...task, status: initialTask.status, updated: initialTask.updated, review: initialTask.review.map((item) => ({ ...item })) } : task))
    setReviewComments((items) => [...items.filter((comment) => comment.taskId !== taskId), ...initialComments.map((comment) => ({ ...comment, position: { ...comment.position }, replies: [] }))])
    setFlowEvents((events) => [...events.filter((event) => event.taskId !== taskId), ...initialFlowEvents().filter((event) => event.taskId === taskId)])
    setNotices((items) => items.map((notice) => notice.taskId === taskId && notice.tone === 'warning' ? { ...notice, unread: true, dismissed: false } : notice))
    setDirty((items) => ({ ...items, [taskId]: false }))
    setReviewFocus({ taskId, commentId: initialComments[0].id })
    void MessagePlugin.success(`任务 ${taskId} 的审核示例数据已重置`)
  }

  const openSettings = (section: SettingsSection) => {
    if (screen.kind !== 'settings') settingsReturnScreen.current = screen
    runWithGuard(() => setScreen({ kind: 'settings', section }))
  }
  const closeSettings = () => setScreen(settingsReturnScreen.current.kind === 'settings' ? { kind: 'home' } : settingsReturnScreen.current)
  const requestLogout = () => runWithGuard(()=>window.dispatchEvent(new Event('clinivol-request-logout')))
  const settingsReturnLabel = settingsReturnScreen.current.kind === 'home' ? '返回工作台' : settingsReturnScreen.current.kind === 'tasks' ? '返回项目' : settingsReturnScreen.current.kind === 'reviews' ? '返回审核记录' : settingsReturnScreen.current.kind === 'detail' ? '返回任务详情' : '返回专业工作区'


  return <div className="app" style={{ '--layout-sidebar-width': `${layout.sidebar}px`, '--layout-sidebar-collapsed-width': `${layout.sidebarCollapsed}px` } as React.CSSProperties}>
    <GlobalHeader screen={screen} openTabs={openTabs} tasks={tasks} user={userProfile} theme={resolvedTheme} goHome={() => goPlatform('home')} openWorkspace={openWorkspace} closeTab={closeTab} unreadCount={unreadCount} onThemeToggle={() => setThemePreference(resolvedTheme === 'light' ? 'dark' : 'light')} onNotifications={() => setNotificationsOpen(true)} onLock={()=>void auth.lock()} beforeAccountChange={runWithGuard} onOpenSettings={openSettings} onLogout={requestLogout} />
    <PreparedDesignContext.Provider value={preparedDesign}>
    <div className="content-stage">
      {LocalFeaWorkspace&&screen.kind==='fea-local'?<Suspense fallback={<div className="panel-empty">正在加载分析工程…</div>}><LocalFeaWorkspace key={auth.user?.id}/></Suspense>
      :currentTask?.sharedBusiness&&!canRestoreWorkspace(currentTask,tasks)?<div className="panel-empty" role="alert">未获该设计阶段的专业设计权限，请联系管理员。</div>
      :screen.kind==='workspace'&&currentTask?.sharedBusiness&&currentTask.taskType==='3D 打印'&&(!['待审核','已完成'].includes(currentTask.status)||currentTask.submissions?.at(-1)?.isPrint)?<Suspense fallback={<div className="panel-empty">正在加载打印工程…</div>}><SharedPrintWorkspace executionEntry={executionEntry?.taskId===currentTask.id?executionEntry.entry:undefined} onExecutionEntryConsumed={()=>setExecutionEntry(undefined)} reviewFocus={reviewFocus?.taskId===currentTask.id?reviewFocus:undefined} onReviewFocusConsumed={()=>setReviewFocus(null)} key={currentTask.id} task={currentTask} onSubmitted={()=>void refreshShared()}/></Suspense>
      :screen.kind==='workspace'&&currentTask?.sharedBusiness&&currentTask.taskType==='有限元分析'&&(!['待审核','已完成'].includes(currentTask.status)||currentTask.submissions?.at(-1)?.isFea)?<Suspense fallback={<div className="panel-empty">正在加载分析工程…</div>}><SharedFeaWorkspace reviewFocus={reviewFocus?.taskId===currentTask.id?reviewFocus:undefined} onReviewFocusConsumed={()=>setReviewFocus(null)} key={currentTask.id} task={currentTask} onSubmitted={()=>void refreshShared()}/></Suspense>
      :(screen.kind==='workspace'||screen.kind==='cad-workspace')&&currentTask?.sharedBusiness&&!['三维重建','CAD 设计'].includes(currentTask.taskType)&&!currentTask.series.length?<SharedTaskWorkspace task={currentTask} onBack={()=>openProject(currentTask.orderNo,{projectId:currentTask.orderNo,taskId:currentTask.id})} onSubmit={()=>beginReviewSubmission(currentTask.id)}/>:screen.kind === 'workspace' && currentTask ? <Workspace onExit={()=>closeTab(currentTask.id)} key={currentTask.id} task={currentTask} dirty={Boolean(dirty[currentTask.id])} savedAt={savedAt[currentTask.id]} mode={workspaceMode[currentTask.id] ?? 'view'} activeSeriesId={activeSeries[currentTask.id] ?? currentTask.series[0]?.id ?? ''} comments={reviewComments.filter((comment) => comment.taskId === currentTask.id)} reviewFocus={reviewFocus?.taskId === currentTask.id ? reviewFocus : null} reviewResetEnabled={reviewResetEnabled} onReviewFocusConsumed={() => setReviewFocus(null)} onUpdateComment={updateReviewComment} onResetReview={() => resetReviewDemo(currentTask.id)} onSeriesChange={(seriesId) => setActiveSeries((value) => ({ ...value, [currentTask.id]: seriesId }))} onModeChange={(mode) => setWorkspaceMode((value) => ({ ...value, [currentTask.id]: mode }))} onDirty={() => setDirty((value) => ({ ...value, [currentTask.id]: true }))} onSave={(announce = true) => saveTask(currentTask.id, announce)} onSubmit={() => beginReviewSubmission(currentTask.id)} onSubmitSalesperson={() => { setSubmitTarget('salesperson'); setSubmitTask(currentTask.id) }} /> : screen.kind === 'cad-workspace' && currentTask && canRestoreWorkspace(currentTask, tasks) ? <Suspense fallback={<div className="panel-empty">正在打开 CAD 工作区…</div>}>{currentTask.sharedBusiness?<SharedCadWorkspace key={currentTask.id} task={currentTask} onBack={()=>openProject(currentTask.orderNo,{projectId:currentTask.orderNo,taskId:currentTask.id})} onSubmit={()=>beginReviewSubmission(currentTask.id)}/>:<CadWorkspace reviewAvailable={currentTask.sharedBusiness&&currentTask.review.some(r=>r.status==='审核退回'&&!!r.note)} reviewFocus={reviewFocus?.taskId === currentTask.id ? reviewFocus : null} onReviewFocusConsumed={() => setReviewFocus(null)} key={currentTask.id} task={currentTask} comments={reviewComments.filter((comment) => comment.taskId === currentTask.id)} onBack={() => openProject(currentTask.orderNo,{projectId:currentTask.orderNo,taskId:currentTask.id})} onSubmit={() => beginReviewSubmission(currentTask.id)} onSubmitSalesperson={() => { setSubmitTarget('salesperson'); setSubmitTask(currentTask.id) }} renderReviewPanel={(bridge) => <ReviewCommentsPanel textReviews={currentTask.sharedBusiness?currentTask.review.filter(r=>r.status==='审核退回'&&!!r.note):[]} comments={reviewComments.filter((comment) => comment.taskId === currentTask.id)} selectedCommentId={bridge.selectedId} readOnly={currentTask.status === '待审核' || currentTask.status === '已完成'} syncState={bridge.syncState} syncedAt={bridge.syncedAt} resetEnabled={false} onSelect={(comment) => { bridge.onSelect(comment.id); if (comment.unread) updateReviewComment(comment.id, { unread: false }) }} onClose={bridge.onClose} onUpdate={updateReviewComment} onQueueSync={bridge.onQueueSync} onReset={() => {}} onSubmit={bridge.onSubmit} />} />}</Suspense> :
        <PlatformShell screen={screen} goPlatform={goPlatform} collapsed={navCollapsed} onCollapsedChange={setNavCollapsed}>
          {screen.kind === 'home' && <ProjectDashboard onOpen={openWorkspace} projects={projects} tasks={tasks} events={flowEvents} notices={notices} userName={userProfile.name} homeFilter={homeFilter} onHomeFilter={setHomeFilter} onProject={openProject} onNotice={openNotice} onDismiss={dismissNotice} onStat={openStat} onAllRecent={()=>runWithGuard(()=>setScreen({kind:'recent-projects'}))} onAllNotices={()=>runWithGuard(()=>setScreen({kind:'notices'}))} onAll={()=>{setProjectFilters({...defaultFilters(),period:homeFilter.period,range:homeFilter.range});goPlatform('tasks')}} />}
          {screen.kind === 'tasks' && <ProjectList projects={projects} tasks={tasks} events={flowEvents} filters={projectFilters} onFilters={setProjectFilters} onProject={openProject} onOpen={(id,options)=>openWorkspace(id,{...options,designAction:true})} />}
          {screen.kind==='project'&&<ProjectDetail project={projects.find(p=>p.id===screen.projectId)} tasks={tasks} events={flowEvents} target={screen} navigationKey={projectNavigationKey} backLabel={projectReturnScreen.current.kind==='recent-projects'?'返回最近项目':projectReturnScreen.current.kind==='notices'?'返回重要通知':undefined} onBack={()=>setScreen(projectReturnScreen.current)} onOpen={(id,options)=>openWorkspace(id,{...options,designAction:true})}/>}
          {screen.kind === 'recent-projects' && <RecentProjectList projects={projects} events={flowEvents} onProject={openProject} onBack={()=>goPlatform('home')}/>}
          {screen.kind === 'notices' && <ProjectNoticeList notices={notices} events={flowEvents} projects={projects} onNotice={openNotice} onBack={()=>goPlatform('home')}/>}
          {screen.kind === 'reviews' && <Reviews tasks={tasks} events={flowEvents} onDetail={openTaskDetail} />}
          {screen.kind === 'detail' && <TaskDetail task={tasks.find((task) => task.id === screen.taskId)!} tasks={tasks} events={flowEvents} feedback={upstreamFeedback} comments={reviewComments.filter((comment) => comment.taskId === screen.taskId)} onBack={() => setScreen(detailReturnScreen.current)} onOpen={(taskId, options) => openWorkspace(taskId, {...options,designAction:true})} onFeedback={submitUpstreamFeedback} />}
          {screen.kind === 'settings' && <SettingsPage section={screen.section} onSectionChange={(section) => setScreen({ kind: 'settings', section })} onBack={closeSettings} returnLabel={settingsReturnLabel} user={userProfile} onUserChange={async(profile)=>{await auth.updateProfile({name:profile.name,email:profile.email,avatar:profile.avatar.startsWith('data:')?profile.avatar:undefined});setUserProfile({...profile,phone:auth.user!.phone,role:roleName(auth.user!)})}} themePreference={themePreference} onThemePreferenceChange={setThemePreference} notificationPreferences={notificationPreferences} onNotificationPreferencesChange={setNotificationPreferences} onLogout={requestLogout} />}
        </PlatformShell>}
    </div>
    </PreparedDesignContext.Provider>
    <NotificationCenter visible={notificationsOpen} items={notices.filter(n=>!n.dismissed).map(n=>{const target=noticeProjectTarget(n,projects,flowEvents),project=projects.find(p=>p.id===target?.projectId);return {id:String(n.id),title:n.title,description:n.detail&&!/^[-—]$/.test(n.detail.trim())?n.detail:undefined,reference:[project?.businessNo,tasks.find(t=>t.id===(n.taskId||target?.taskId))?.taskType].filter(Boolean).join(' · '),at:noticeTimestamp(n,flowEvents),category:notificationCategory(n.title,flowEvents.find(e=>e.id===n.eventId)?.type),tone:n.tone,read:!n.unread,actionable:!!target};})} onClose={()=>setNotificationsOpen(false)} onRead={ids=>setNotices(items=>items.map(n=>ids.includes(String(n.id))?{...n,unread:false}:n))} onOpen={id=>{const notice=notices.find(n=>String(n.id)===id);if(notice)openNotice(notice)}}/>

    {submitTask&&tasks.find(t=>t.id===submitTask)?.sharedBusiness?<SharedSubmissionDialog key={submitTask} task={tasks.find(t=>t.id===submitTask)!} onClose={()=>setSubmitTask(null)} onSaved={async submitted=>{if(submitted)setTasks(items=>items.map(task=>task.id===submitted.id&&task.version===submitted.version?{...task,status:'待审核'}:task));await refreshShared()}} beforeSubmit={()=>{if(tasks.find(t=>t.id===submitTask)?.taskType==='CAD 设计'&&tasks.find(t=>t.id===submitTask)?.series.length)snapshotCadSubmission(submitTask,storage)}}/>:null}
    <Dialog visible={Boolean(submitTask)&&!tasks.find(t=>t.id===submitTask)?.sharedBusiness} header={submitTarget === 'doctor' ? '提交审核' : '提交业务员审核'} theme="warning" placement="center" width={520} confirmBtn={submitTarget === 'doctor' ? '确认提交审核' : '关闭'} cancelBtn={submitTarget === 'doctor' ? '取消' : null} onClose={() => setSubmitTask(null)} onConfirm={() => { if (!submitTask) return; if (submitTarget === 'doctor') submitReview(submitTask); else setSubmitTask(null) }}>
      {submitTarget === 'doctor' ? <div className="dialog-copy"><p>确认提交任务 {submitTask} 的当前成果？</p><span>提交后进入待审核，本次提交版本不可覆盖；审核退回后可修改并提交新版本。</span><div><UserSafetyIcon size={17} />当前未保存修改将一并保存后提交。</div></div> : <div className="dialog-copy"><p>当前无法提交至业务员审核</p><span>该审核方式暂不可用，请稍后重试或联系管理员。</span></div>}
    </Dialog>
    <Dialog visible={!!orderSwitch} header="切换订单" width={560} confirmBtn={{content:'保存并切换',loading:switchingOrder}} cancelBtn={{content:'取消',disabled:switchingOrder}} closeBtn={!switchingOrder} onClose={cancelOrderSwitch} onConfirm={()=>void confirmOrderSwitch()}>
      <p>当前已打开订单 {orderSwitch?.from} 的专业工作区。为保证三维模型运行流畅，同一时间仅支持打开一个订单。切换至 {orderSwitch?.to} 后，将关闭当前订单的专业工作区。</p>
      {orderSwitchError&&<p className="order-switch-error" role="alert">{orderSwitchError}</p>}
    </Dialog>
    <Dialog visible={Boolean(guardAction)} header="存在未保存修改" theme="warning" placement="center" width={560} footer={<div className="guard-actions"><Button theme="danger" variant="text" onClick={() => continueGuard(false)}>放弃修改</Button><span /><Button variant="outline" onClick={() => setGuardAction(null)}>继续编辑</Button><Button theme="primary" onClick={() => continueGuard(true)}>保存并离开</Button></div>} onClose={() => setGuardAction(null)}>
      <div className="dialog-copy"><p>当前工作有未保存的修改。</p></div>
    </Dialog>
    <Dialog visible={!!stagePreview} header={stagePreview?`${stagePreview.taskType} · ${stagePreview.status}`:''} footer={false} onClose={()=>setStagePreview(null)}><p>{stagePreview?.title}</p><p>负责人：{stagePreview?.owner}</p><p>{stagePreview?.status==='已完成'?'成果已确认，可查看关联的项目记录。':'当前阶段信息'}</p><p>当前尚无关联的分析或打印成果文件。</p></Dialog>
  </div>
}

function BrandLogo({ compact = false }: { compact?: boolean }) {
  const className = ['brand-logo', compact && 'brand-logo-compact'].filter(Boolean).join(' ')
  return <div className={className} role="img" aria-label="CliniVol"><img className="brand-logo-light" src="/assets/clinivol-logo-light.png" alt="" aria-hidden="true" /><img className="brand-logo-dark" src="/assets/clinivol-logo-dark.png" alt="" aria-hidden="true" /></div>
}

export function GlobalHeader({ showTaskTabs = true, beforeAccountChange, screen, openTabs, tasks, user, theme, goHome, openWorkspace, closeTab, unreadCount, onThemeToggle, onNotifications, onLock, onOpenSettings, onLogout }: { showTaskTabs?: boolean; screen: Screen; openTabs: string[]; tasks: Task[]; user: UserProfile; theme: ResolvedTheme; goHome: () => void; openWorkspace: (id: string) => void; closeTab: (id: string) => void; unreadCount: number; onThemeToggle: () => void; onNotifications: () => void; onLock: () => void; onOpenSettings: (section: SettingsSection) => void; onLogout: () => void; beforeAccountChange?: (action:()=>void)=>void }) {
  return <header className="global-header">
    <BrandLogo />
    {showTaskTabs && <nav className="global-tabs" aria-label="打开的任务"><button className={screen.kind !== 'workspace' && screen.kind !== 'cad-workspace' ? 'global-tab global-tab-active global-home' : 'global-tab global-home'} onClick={goHome}><HomeIcon size={16} /><span>Home</span></button><div className="task-tabs-scroll">{openTabs.map((id) => { const task = tasks.find((item) => item.id === id); const label = task ? `${task.businessNo || (task.orderId ? '—' : task.orderNo)} · ${task.title} · ${task.taskType}` : '任务'; const tabLabel=task?`${task.taskType} · ${task.businessNo || (task.orderId ? '—' : task.orderNo)}`:label; const active = (screen.kind === 'workspace' || screen.kind === 'cad-workspace') && screen.taskId === id; return <div className={active ? 'global-tab global-tab-active' : 'global-tab'} key={id}><Tooltip content={label}><button className="global-tab-main" onClick={() => openWorkspace(id)}>{tabLabel}</button></Tooltip><button className="global-tab-close" aria-label={`关闭 ${label} 标签`} onClick={() => closeTab(id)}><CloseIcon size={14} /></button></div> })}</div></nav>}
    <div className="global-actions"><Tooltip content={theme === 'light' ? '切换至深色模式' : '切换至浅色模式'}><button className="header-icon" aria-label={theme === 'light' ? '切换至深色模式' : '切换至浅色模式'} onClick={onThemeToggle}>{theme === 'light' ? <MoonIcon size={19} /> : <SunnyIcon size={19} />}</button></Tooltip><Tooltip content="通知中心"><button className="header-icon" aria-label={`通知中心，${unreadCount} 条未读`} onClick={onNotifications}><NotificationIcon size={19} />{unreadCount > 0 && <b>{unreadCount}</b>}</button></Tooltip><HeaderHelp onManageAccount={() => onOpenSettings('security')} /><Tooltip content="锁定屏幕"><button className="header-icon" aria-label="锁定屏幕" onClick={onLock}><LockOnIcon size={18} /></button></Tooltip><AccountMenu onSettings={onOpenSettings} beforeChange={beforeAccountChange}/></div>
  </header>
}

function PlatformShell({ screen, goPlatform, collapsed, onCollapsedChange, children }: { screen: Screen; goPlatform: (kind: 'home' | 'tasks' | 'reviews') => void; collapsed: boolean; onCollapsedChange: (value: boolean) => void; children: React.ReactNode }) {
  const active = screen.kind==='recent-projects'||screen.kind==='notices'?'home':screen.kind === 'detail'||screen.kind==='project' ? 'tasks' : screen.kind === 'settings' ? '' : screen.kind
  const routeKey = screen.kind === 'detail' || screen.kind === 'workspace' || screen.kind === 'cad-workspace' ? `${screen.kind}-${screen.taskId}` : screen.kind==='project'?`project-${screen.projectId}`:screen.kind
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => { mainRef.current?.scrollTo({ top: 0, left: 0 }) }, [routeKey])
  return <div className={collapsed ? 'platform-shell nav-collapsed' : 'platform-shell'}><aside className="business-nav"><TMenu value={active} collapsed={collapsed} width={[layout.sidebar, layout.sidebarCollapsed]} onChange={(value) => goPlatform(value as 'home' | 'tasks' | 'reviews')}>{navItems.map((item) => { const Icon = item.icon; const menuIcon = <span className="nav-menu-icon"><Icon size={18} /></span>; return <TMenu.MenuItem key={item.key} value={item.key} icon={collapsed ? <Tooltip content={item.label} placement="right">{menuIcon}</Tooltip> : menuIcon} content={item.label} /> })}</TMenu><Tooltip content={collapsed ? '展开导航' : '收起导航'} placement="right"><button className="nav-collapse" aria-label={collapsed ? '展开导航' : '收起导航'} onClick={() => onCollapsedChange(!collapsed)}><ViewListIcon size={18} /></button></Tooltip></aside><main ref={mainRef} className="platform-main">{children}</main></div>
}

function HomeDashboard({ userName, tasks, notices, onNotice, onDismissNotice, onDetail, onOpen, onAll }: { userName: string; tasks: Task[]; notices: Notice[]; onNotice: (notice: Notice) => void; onDismissNotice: (id: number) => void; onDetail: (id: string) => void; onOpen: (id: string) => void; onAll: () => void }) {
  const [noticeFilter, setNoticeFilter] = useState<'全部' | '未读' | '已读'>('全部')
  const todayText = useMemo(() => getDashboardDate(), [])
  const hour = new Date().getHours()
  const greeting = hour >= 5 && hour < 12 ? '上午好' : hour < 18 ? '下午好' : '晚上好'
  const actionableCount = tasks.filter((task) => task.status === '进行中' || task.status === '审核退回').length
  const reviewCount = tasks.filter((task) => task.status === '待审核').length
  const stats = [
    { label: '待处理任务', value: actionableCount, note: '含退回修改', icon: TaskFilledIcon, tone: 'pending' }, { label: '进行中任务', value: tasks.filter((task) => task.status === '进行中').length, note: '当前工作项', icon: WorkFilledIcon, tone: 'progress' },
    { label: '待审核任务', value: reviewCount, note: '已提交审核', icon: TimeFilledIcon, tone: 'review' }, { label: '审核退回任务', value: tasks.filter((task) => task.status === '审核退回').length, note: '需要修改', icon: AssignmentErrorFilledIcon, tone: 'returned' },
    { label: '已完成任务', value: tasks.filter((task) => task.status === '已完成').length, note: '本月累计', icon: TaskCheckedFilledIcon, tone: 'complete' },
  ]
  const dashboardNotices = notices.filter((notice) => !notice.dismissed && (noticeFilter === '全部' || (noticeFilter === '未读' ? notice.unread : !notice.unread))).slice(0, 7)
  return <div className="page dashboard-page"><section className="dashboard-welcome"><div className="dashboard-welcome-copy"><h1>{greeting}，{userName}</h1><p>今天有 {actionableCount} 项任务需要处理，{reviewCount} 项成果等待医生审核。</p></div><time className="dashboard-date-text" dateTime={new Date().toISOString()}>{todayText}</time></section><section className="stat-grid" aria-label="任务统计">{stats.map(({ label, value, note, icon: Icon, tone }) => <Card key={label} className={`stat-card stat-${tone}`} bordered={false}><div className="stat-card-head"><span>{label}</span><i><Icon size={20} /></i></div><strong>{value}</strong><small>{note}</small></Card>)}</section><section className="dashboard-grid"><Card className="dashboard-card task-card table-card" bordered={false}><div className="section-heading"><h2>我的任务</h2><Button className="view-all-button" variant="text" theme="primary" onClick={onAll}><span>查看全部</span><ChevronRightIcon size={15} /></Button></div><TaskTable tasks={tasks} onDetail={onDetail} onOpen={onOpen} /></Card><div className="dashboard-aside"><Card className="dashboard-card recent-card" bordered={false}><div className="section-heading"><h2>最近任务</h2></div><div className="recent-table" role="table" aria-label="最近任务"><div className="recent-table-head" role="row"><span>任务名称</span><span>任务编号</span><span>最近操作</span><span aria-hidden="true" /></div>{tasks.slice(-3).reverse().map((task) => <button className="recent-item" key={task.id} onClick={() => onDetail(task.id)} role="row"><Tooltip content={task.title}><strong>{task.title}</strong></Tooltip><span>任务 {task.id}</span><Tooltip content={task.updated}><time>{formatNoticeTime(legacyTimestamp(task.updated))}</time></Tooltip><ChevronRightIcon size={16} /></button>)}</div></Card><Card className="dashboard-card attention-card" bordered={false}><div className="section-heading notice-heading"><h2>重要通知</h2><div className="notice-filters" aria-label="通知筛选">{(['全部', '未读', '已读'] as const).map((filter) => <Button key={filter} size="small" variant="text" theme={noticeFilter === filter ? 'primary' : 'default'} className={noticeFilter === filter ? 'notice-filter-active' : ''} onClick={() => setNoticeFilter(filter)}>{filter}</Button>)}</div></div><div className="dashboard-notice-table" role="table" aria-label={`${noticeFilter}通知`}><div className="dashboard-notice-head" role="row"><span>通知类型</span><span>内容</span><span>时间</span><span>状态</span><span aria-hidden="true" /></div>{dashboardNotices.length > 0 ? dashboardNotices.map((notice) => { return <div className={notice.unread ? 'dashboard-notice-row dashboard-notice-unread' : 'dashboard-notice-row'} key={notice.id} role="row"><button className="dashboard-notice-main" onClick={() => onNotice(notice)}><span className="notice-kind"><NoticeSymbol notice={notice} /><Tooltip content={notice.title}><strong>{notice.title}</strong></Tooltip></span><Tooltip content={notice.tone === 'warning' ? '查看意见并修改' : notice.detail}><span className="notice-summary">{notice.tone === 'warning' ? '查看意见并修改' : notice.detail}</span></Tooltip><time>{formatNoticeTime(noticeTimestamp(notice))}</time><em>{notice.unread ? '未读' : '已读'}</em><ChevronRightIcon size={16} /></button>{notice.tone === 'warning' && <Tooltip content="关闭通知"><button className="notice-dismiss" aria-label={`关闭${notice.title}`} onClick={() => onDismissNotice(notice.id)}><CloseIcon size={13} /></button></Tooltip>}</div> }) : <div className="notice-empty">暂无{noticeFilter}通知</div>}</div></Card></div></section></div>
}

function StatusTag({ status }: { status: TaskStatus }) { return <Tag className={status === '进行中' ? 'status-in-progress' : undefined} theme={statusTheme[status]} variant="light" size="small">{status}</Tag> }

function ReturnedReviewAlert({ className = '', onClose }: { className?: string; onClose: () => void }) {
  return <div className={`returned-banner ${className}`.trim()} role="alert"><AssignmentErrorIcon size={17} /><span>医生审核退回，请处理审核意见</span><Tooltip content="关闭提示"><button type="button" className="returned-banner-close" aria-label="关闭审核退回提示" onClick={onClose}><CloseIcon size={15} /></button></Tooltip></div>
}

function TaskTable({ tasks, allTasks = tasks, onDetail, onOpen }: { tasks: Task[]; allTasks?: Task[]; onDetail: (id: string) => void; onOpen: (id: string) => void }) {
  const columns = useMemo<PrimaryTableCol<Task>[]>(() => [
    { colKey: 'relation', title: '', width: 30, cell: ({ row, rowIndex }) => { const next = tasks[rowIndex + 1]; const linked = next?.orderNo === row.orderNo && next.taskType !== row.taskType; return linked ? <span className="task-relation" aria-label="同订单关联任务" /> : null } },
    { colKey: 'type', title: '设计阶段', width: 105, cell: ({ row }) => <StageLabel stage={row.taskType}/> },
    { colKey: 'id', title: '任务编号', width: 95, cell: ({ row }) => `任务 ${row.id}` },
    { colKey: 'title', title: '任务名称', ellipsis: true },
    { colKey: 'patient', title: '患者', width: 145, cell: ({ row }) => patientDisplayName(row) },
    { colKey: 'status', title: '状态', width: 95, cell: ({ row }) => <StatusTag status={row.status} /> }, { colKey: 'deadline', title: '任务预计交付时间', width: 160 }, { colKey: 'updated', title: '最后更新', width: 125 },
    { colKey: 'operation', title: '操作', width: 190, cell: ({ row }) => { const lockedCad = row.taskType === 'CAD 设计' && !isCadTaskUnlocked(row, allTasks); if (lockedCad) return <div className="table-actions"><Tooltip content={CAD_LOCKED_REASON}><span className="disabled-action-wrap"><Button size="small" variant="text" disabled>查看详情</Button></span></Tooltip></div>; return <div className="table-actions"><Button size="small" variant="text" theme="primary" onClick={() => onDetail(row.id)}>查看详情</Button><Button size="small" theme="primary" variant="text" onClick={() => onOpen(row.id)}>{row.taskType === 'CAD 设计' ? '继续设计' : row.status === '审核退回' ? '进入修改' : row.status === '待审核' || row.status === '已完成' ? '查看成果' : '继续设计'}</Button></div> } },
  ], [allTasks, onDetail, onOpen, tasks])
  return <Table className="app-table" rowKey="id" data={tasks} columns={columns} size="small" hover bordered={false} tableLayout="fixed" empty="当前筛选条件下没有任务" />
}

function TaskList({ tasks, title, onDetail, onOpen }: { tasks: Task[]; title: string; onDetail: (id: string) => void; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<TaskStatus | '全部'>('全部'); const [typeFilter, setTypeFilter] = useState<TaskType | '全部'>('全部'); const [query, setQuery] = useState('')
  const filtered = tasks.filter((task) => (filter === '全部' || task.status === filter) && (typeFilter === '全部' || task.taskType === typeFilter) && `${task.id}${task.title}${patientDisplayName(task)}${task.orderNo}${task.taskType}`.toLowerCase().includes(query.toLowerCase()))
  return <div className="page"><Card className="dashboard-card list-card table-card unified-list-card" bordered={false}><section className="list-page-heading"><h1>{title}</h1><Input className="task-search" value={query} onChange={(value) => setQuery(String(value))} placeholder="搜索任务、患者或订单" clearable /></section><div className="filter-groups"><div className="filter-bar"><span>设计阶段</span>{(['全部', '三维重建', 'CAD 设计'] as const).map((item) => <Button key={item} size="small" theme={typeFilter === item ? 'primary' : 'default'} variant={typeFilter === item ? 'base' : 'text'} onClick={() => setTypeFilter(item)}>{item}</Button>)}</div><div className="filter-bar"><span>任务状态</span>{(['全部', '未开始', '进行中', '待审核', '审核退回', '已完成'] as const).map((item) => <Button key={item} size="small" theme={filter === item ? 'primary' : 'default'} variant={filter === item ? 'base' : 'text'} onClick={() => setFilter(item)}>{item}</Button>)}</div></div><TaskTable tasks={filtered} allTasks={tasks} onDetail={onDetail} onOpen={onOpen} /></Card></div>
}

function groupImagingStudies(seriesList: ImagingSeries[]) {
  const studies = new Map<string, { id: string; name: string; date: string; series: ImagingSeries[] }>()
  seriesList.forEach((series) => {
    const study = studies.get(series.studyId)
    if (study) study.series.push(series)
    else studies.set(series.studyId, { id: series.studyId, name: series.studyName, date: series.studyDate, series: [series] })
  })
  return [...studies.values()]
}

function TaskDetail({ task, tasks, events, feedback, comments, onBack, onOpen, onFeedback }: { task: Task; tasks: Task[]; events: FlowEvent[]; feedback: UpstreamFeedback[]; comments: ReviewComment[]; onBack: () => void; onOpen: (id: string, options?: { openComments?: boolean; commentId?: string }) => void; onFeedback: (task: Task, description: string) => boolean }) {
  if (task.taskType==='有限元分析'||task.taskType==='3D 打印') return <ExtendedTaskDetail task={task} tasks={tasks} events={events} onBack={onBack}/>
  if (task.taskType === 'CAD 设计') return <CadTaskDetail task={task} tasks={tasks} upstreamTask={tasks.find((item) => item.id === task.upstreamTaskId)} events={events} feedback={feedback} onBack={onBack} onOpen={onOpen} onFeedback={onFeedback} />
  return <ReconstructionTaskDetail task={task} tasks={tasks} events={events} comments={comments} onBack={onBack} onOpen={onOpen} />
}

function TaskFlow({ task, tasks, events, comments, onOpen }: { task: Task; tasks: Task[]; events: FlowEvent[]; comments?: ReviewComment[]; onOpen?: (id: string, options?: { openComments?: boolean; commentId?: string }) => void }) {
  const orderTasks = tasks.filter((item) => item.orderNo === task.orderNo)
  const orderEvents = [...new Map(events.filter((event) => event.orderNo === task.orderNo).map((event) => [event.id, event])).values()]
  const firstAssignments = new Map<string, string>()
  orderEvents.filter((event) => event.type === 'assigned').sort((a, b) => timestamp(a.at) - timestamp(b.at) || a.id.localeCompare(b.id)).forEach((event) => {
    if (!firstAssignments.has(event.taskId)) firstAssignments.set(event.taskId, event.id)
  })
  const visible = orderEvents.filter((event) => {
    const eventTask = orderTasks.find((item) => item.id === event.taskId)
    if (!eventTask) return false
    return event.type === 'created' || firstAssignments.get(event.taskId) === event.id || taskStageOrder[eventTask.taskType] <= taskStageOrder[task.taskType]
  }).sort((a, b) => timestamp(b.at) - timestamp(a.at) || b.id.localeCompare(a.id))
  return <InfoSection title="任务流转记录"><div className="timeline">{visible.map((event) => <div className="timeline-item" key={event.id}><i /><div><strong>{event.name}{orderTasks.length > 1 && <span className="flow-source">{orderTasks.find((item) => item.id === event.taskId)?.taskType ?? '关联任务'}</span>}</strong><p><span className="timeline-meta">{displayEventTime(event.at)} · {event.actor}</span><span className="timeline-note">{engineerText(event.description)}</span>{event.commentCount && onOpen ? <Button variant="text" theme="primary" size="small" onClick={() => onOpen(event.taskId, { openComments: true, commentId: comments?.find((item) => item.taskId === event.taskId)?.id })}>查看{event.commentCount}条意见</Button> : null}</p></div></div>)}</div></InfoSection>
}

function ReconstructionTaskDetail({ task, tasks, events, comments, onBack, onOpen }: { task: Task; tasks: Task[]; events: FlowEvent[]; comments: ReviewComment[]; onBack: () => void; onOpen: (id: string, options?: { openComments?: boolean; commentId?: string }) => void }) {
  const [metadataSeries, setMetadataSeries] = useState<ImagingSeries | null>(null)
  const imagingStudies = groupImagingStudies(task.series)
  const totalSlices = task.series.reduce((total, series) => total + series.slices, 0)
  const primaryAction = task.status === '待审核' || task.status === '已完成' ? '查看成果' : task.status==='未开始'?'开始设计':'继续设计'
  return <div className="page detail-page">
    <PageBack label="返回项目" onBack={onBack}/>
    <Card className="detail-title-card" bordered={false}><section className="detail-title"><div className="detail-title-copy"><div className="detail-title-line"><h1>{task.title}</h1></div><p>三维重建 · 任务 {task.id} · {patientDisplayName(task)} · 订单 {task.businessNo||task.orderNo}</p></div><div className="detail-actions"><Button theme="primary" onClick={() => onOpen(task.id, { openComments: task.status === '审核退回' })}>{primaryAction}</Button></div></section></Card>
    <section className="detail-grid"><div className="detail-main">
      <InfoSection title="病例与任务信息"><dl className="info-grid"><div><dt>订单编号</dt><dd>{task.businessNo||task.orderNo}</dd></div><div><dt>患者</dt><dd>{patientDisplayName(task)}</dd></div><div><dt>任务负责人</dt><dd>{cleanOwner(task)}</dd></div><div><dt>设计阶段</dt><dd><StageLabel stage={task.taskType}/></dd></div><div><dt>当前任务状态</dt><dd><StatusTag status={task.status} /></dd></div><div><dt>最后更新</dt><dd>{formatDateTime(latestTaskActivity(task,events))}</dd></div><div className="info-wide"><dt>手术需求</dt><dd>{task.surgery}</dd></div></dl></InfoSection>
      <InfoSection title="医学影像资料">
        <div className="imaging-studies">{imagingStudies.map((study) => <section className="imaging-study" key={study.id}>
          <header className="imaging-study-header"><FileIcon size={18} /><span className="imaging-study-name"><strong>{study.name}</strong><small>{study.date} · Study {study.id} · {study.series.length} 个 Series</small></span></header>
          <div className="series-list">{study.series.map((series) => <div className="series-data-row" key={series.id}><TImageIcon size={18} /><span className="series-data-name"><strong>{series.name}</strong><small>{series.modality} · {series.format} · {series.slices} 张图像 · 层厚 {series.thickness}</small></span><div className="series-data-actions"><Button theme="primary" variant="text" size="small" icon={<BrowseIcon size={15} />} onClick={() => setMetadataSeries(series)}>查看资料</Button></div></div>)}</div>
        </section>)}</div>
      </InfoSection>
      <TaskFlow task={task} tasks={tasks} events={events} comments={comments} onOpen={onOpen} />
    </div><aside className="detail-aside">
      <Card className="source-guide-card" bordered={false}><h3>数据来源与使用说明</h3><dl className="source-summary"><div><dt>资料来源</dt><dd>{task.source}</dd></div><div><dt>关联资料数量</dt><dd>{imagingStudies.length} 项检查 · {task.series.length} 个序列 · {totalSlices.toLocaleString('zh-CN')} 张图像</dd></div><div><dt>数据就绪状态</dt><dd><Tag theme="success" variant="light" size="small"><CloudIcon size={14} />已就绪</Tag></dd></div></dl><div className="source-guide-instructions"><span>使用说明</span><ul><li>进入专业工作区时自动加载关联影像及已保存进度，无需提前下载导入</li><li>再次进入会恢复最近保存的工作状态和当前序列</li><li>提交审核后本次版本不可覆盖，审核通过后正式锁定</li></ul></div></Card>
    </aside></section>
    <Dialog visible={Boolean(metadataSeries)} header="影像资料信息" width={520} footer={false} onClose={() => setMetadataSeries(null)}>
      <DialogHint>查看当前序列的检查信息、影像格式和切片参数。</DialogHint>
      {metadataSeries && <dl className="metadata-grid"><div><dt>序列名称</dt><dd>{metadataSeries.name}</dd></div><div><dt>检查资料包</dt><dd>{metadataSeries.studyName}</dd></div><div><dt>影像类型</dt><dd>{metadataSeries.modality}</dd></div><div><dt>影像格式</dt><dd>{metadataSeries.format}</dd></div><div><dt>切片数量</dt><dd>{metadataSeries.slices} 张</dd></div><div><dt>层厚</dt><dd>{metadataSeries.thickness}</dd></div><div><dt>检查日期</dt><dd>{metadataSeries.studyDate}</dd></div><div><dt>Study 标识</dt><dd>{metadataSeries.studyId}</dd></div><div className="metadata-wide"><dt>任务关联</dt><dd>任务 {task.id} · {patientDisplayName(task)}</dd></div></dl>}
    </Dialog>
  </div>
}

function CadTaskDetail({ task, tasks, upstreamTask, events, feedback, onBack, onOpen, onFeedback }: { task: Task; tasks: Task[]; upstreamTask?: Task; events: FlowEvent[]; feedback: UpstreamFeedback[]; onBack: () => void; onOpen: (id: string, options?: { openComments?: boolean; commentId?: string }) => void; onFeedback: (task: Task, description: string) => boolean }) {
  const [feedbackVisible, setFeedbackVisible] = useState(false)
  const [description, setDescription] = useState('')
  const [feedbackError, setFeedbackError] = useState('')
  const model = task.approvedModel
  const closeFeedback = () => { setFeedbackVisible(false); setDescription(''); setFeedbackError('') }
  const submitFeedback = () => { if (!description.trim()) { setFeedbackError('请填写问题描述'); return } if (onFeedback(task, description)) { closeFeedback(); void MessagePlugin.success('上游问题已记录') } else setFeedbackError('当前关联模型不可用，请返回任务列表检查') }
  return <div className="page detail-page cad-detail-page">
    <PageBack label="返回项目" onBack={onBack}/>
    <Card className="detail-title-card" bordered={false}><section className="detail-title"><div className="detail-title-copy"><div className="detail-title-line"><h1>{task.title}</h1></div><p>CAD 设计 · 任务 {task.id} · {patientDisplayName(task)} · 订单 {task.businessNo||task.orderNo}</p></div><div className="detail-actions"><Button theme="primary" onClick={() => onOpen(task.id)}>继续设计</Button></div></section></Card>
    <section className="detail-grid"><div className="detail-main">
      <InfoSection title="病例与任务信息"><dl className="info-grid"><div><dt>订单编号</dt><dd>{task.businessNo||task.orderNo}</dd></div><div><dt>患者</dt><dd>{patientDisplayName(task)}</dd></div><div><dt>任务负责人</dt><dd>{cleanOwner(task)}</dd></div><div><dt>设计阶段</dt><dd><StageLabel stage={task.taskType}/></dd></div><div><dt>当前任务状态</dt><dd><StatusTag status={task.status} /></dd></div><div><dt>最后更新</dt><dd>{formatDateTime(latestTaskActivity(task,events))}</dd></div><div className="info-wide"><dt>设计需求</dt><dd>{task.cadRequirement}</dd></div></dl></InfoSection>
      <InfoSection title="上游三维重建成果">
        {model && upstreamTask ? <div className="approved-model-card"><dl><div><dt>模型名称</dt><dd>{model.name}</dd></div><div><dt>文件格式</dt><dd>{model.format ?? '未提供'}</dd></div><div><dt>来源任务</dt><dd>任务 {upstreamTask.id} · 三维重建</dd></div><div><dt>审核人</dt><dd>{model.approvedBy}</dd></div><div><dt>审核通过时间</dt><dd>{formatDateTime(legacyTimestamp(model.approvedAt)||model.approvedAt)}</dd></div></dl><Button variant="outline" onClick={() => setFeedbackVisible(true)}>反馈上游问题</Button></div> : <div className="cad-empty-state"><Box size={28} /><strong>上游成果尚未就绪</strong><span>{CAD_LOCKED_REASON}</span></div>}
      </InfoSection>
      <TaskFlow task={task} tasks={tasks} events={events} onOpen={onOpen} />
    </div><aside className="detail-aside">
      <Card className="source-guide-card" bordered={false}><h3>数据来源与使用说明</h3><dl className="source-summary"><div><dt>资料来源</dt><dd>{task.source}</dd></div><div><dt>关联模型</dt><dd>{model ? model.name : '尚未就绪'}</dd></div><div><dt>数据就绪状态</dt><dd>{model ? <Tag theme="success" variant="light" size="small"><CloudIcon size={14} />已就绪</Tag> : <Tag theme="warning" variant="light" size="small">等待上游</Tag>}</dd></div></dl><div className="source-guide-instructions"><span>使用说明</span><ul><li>进入 CAD 工作区后自动加载医生最终批准的三维模型</li><li>上游原始成果保持锁定，不允许在 CAD 阶段直接修改</li></ul></div></Card>
    </aside></section>
    <Dialog visible={feedbackVisible} header="反馈上游问题" width={560} footer={<div className="feedback-actions"><Button variant="outline" onClick={closeFeedback}>取消</Button><Button theme="primary" onClick={submitFeedback}>提交反馈</Button></div>} onClose={closeFeedback}><dl className="feedback-context"><div><dt>当前 CAD 任务</dt><dd>任务 {task.id} · {task.title}</dd></div><div><dt>来源三维重建任务</dt><dd>任务 {upstreamTask?.id} · {upstreamTask?.title}</dd></div><div><dt>最终批准模型</dt><dd>{model?.name}</dd></div></dl><label className="feedback-label" htmlFor={`feedback-description-${task.id}`}>问题描述 <em>*</em></label><Textarea id={`feedback-description-${task.id}`} value={description} onChange={(value) => { setDescription(String(value)); setFeedbackError('') }} placeholder="请说明模型问题、出现位置及对 CAD 设计的影响" maxlength={1000} autosize={{ minRows: 4, maxRows: 7 }} />{feedbackError && <p className="feedback-error" role="alert">{feedbackError}</p>}{feedback.filter((item) => item.cadTaskId === task.id).length > 0 && <p className="feedback-count">已记录 {feedback.filter((item) => item.cadTaskId === task.id).length} 条上游问题反馈</p>}</Dialog>
  </div>
}
function InfoSection({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) { return <Card className="info-section" bordered={false}><div className="info-section-title"><h2>{title}</h2>{action}</div>{children}</Card> }


function Reviews({ tasks, events, onDetail }: { tasks: Task[]; events: FlowEvent[]; onDetail: (id: string) => void }) {
  const storage=useWorkspaceStorage()
  const [filters,setFilters]=useState<{project:string;stage:string;status:string;page:number}>(()=>{try{return {...{project:'',stage:'',status:'',page:1},...JSON.parse(storage.getItem('designer-review-list')||'{}')}}catch{return {project:'',stage:'',status:'',page:1}}})
  useEffect(()=>{storage.setItem('designer-review-list',JSON.stringify(filters))},[filters,storage])
  const records = reviewRecords(tasks, events),matched=filterReviewRecords(records,filters)
  const paging=useViewportPagination(matched.length,matched.map(r=>r.recordId).join('|'),{page:filters.page,onChange:page=>setFilters(previous=>({...previous,page}))})
  const change=(patch:Partial<typeof filters>)=>setFilters(previous=>({...previous,...patch,page:1}))
  const columns: PrimaryTableCol<(typeof records)[number]>[] = [
    {colKey:'projectNumber',title:'项目编号',width:150,fixed:'left',ellipsis:true},
    {colKey:'taskName',title:'项目名称',width:220,fixed:'left',ellipsis:true,cell:({row})=>row.task.title},
    {colKey:'hospital',title:'医院',width:210,fixed:'left',ellipsis:true},
    {colKey:'patientName',title:'患者',width:110,ellipsis:true},
    { colKey: 'taskType', title: '设计阶段', width: 130, cell: ({ row }) => <StageTypeIcon stage={row.task.taskType}/> },
    { colKey: 'submission', title: '提交轮次', width: 120, cell: ({ row }) => row.version ? submissionLabel(row.version) : '-' },
    { colKey: 'status', title: '审核状态', width: 125, cell: ({ row }) => <Tag theme={row.status.includes('退回')?'danger':row.status.includes('通过')?'success':'warning'} variant="light">{row.status}</Tag> },
    { colKey: 'note', title: '审核意见', width: 330, ellipsis: true, cell: ({ row }) => row.note||'-' },
    { colKey: 'reviewerName', title: '审核人', width: 150 },
    { colKey: 'time', title: '审核时间', width: 180, cell: ({ row }) => formatDateTime(row.at) },
    { colKey: 'operation', title: '操作', width: 108, align:'left', className:'designer-action-cell', fixed:'right', cell: ({ row }) => <Button variant="text" size="small" theme="primary" onClick={() => onDetail(row.task.id)}>查看任务</Button> },
  ]
  return <div className="page project-page designer-list-page"><Card className="project-list-card review-card" bordered={false}><div className="project-page-heading"><h1>审核记录</h1></div><div className="project-filters"><label><span>项目编号</span><Input clearable value={filters.project} placeholder="搜索项目编号" onChange={project=>change({project:String(project)})}/></label><label><span>设计阶段</span><Select value={filters.stage} options={[{label:'全部',value:''},...['三维重建','CAD 设计','有限元分析','3D 打印'].map(value=>({value,label:engineerText(value)}))]} onChange={stage=>change({stage:String(stage)})}/></label><label><span>审核状态</span><Select value={filters.status} options={[{label:'全部',value:''},...Array.from(new Set(records.map(r=>r.status))).map(value=>({value,label:value}))]} onChange={status=>change({status:String(status)})}/></label><Button variant="outline" onClick={()=>setFilters({project:'',stage:'',status:'',page:1})}>重置筛选</Button></div><div className="viewport-table" ref={paging.ref}><Table className="app-table project-data-table designer-review-table" rowKey="recordId" data={matched.slice(paging.start,paging.end)} columns={columns} size="medium" hover bordered={false} tableLayout="fixed" empty={<Empty description="暂无符合条件的审核记录"/>}/>{paging.showPagination&&<div className="project-pagination" data-viewport-pagination><Pagination current={paging.page} pageSize={paging.pageSize} total={matched.length} showPageSize={false} showJumper={false} onCurrentChange={paging.setPage}/></div>}</div></Card></div>
}

type ReconstructionProps = { task: Task; onExit?:()=>void; dirty: boolean; savedAt?: string; mode: WorkspaceMode; activeSeriesId: string; comments: ReviewComment[]; reviewFocus: { taskId: string; commentId?: string } | null; reviewResetEnabled: boolean; onReviewFocusConsumed: () => void; onUpdateComment: (commentId: string, changes: Partial<Pick<ReviewComment, 'status' | 'replies' | 'unread' | 'submitted'>>) => void; onResetReview: () => void; onSeriesChange: (seriesId: string) => void; onModeChange: (mode: WorkspaceMode) => void; onDirty: () => void; onSave: (announce?: boolean) => boolean; onSubmit: () => void; onSubmitSalesperson: () => void; reviewPresentation?: ReviewPresentation; onToggleReviewPanel?: () => void }

export function Workspace(props:ReconstructionProps) {
  const [project,open]=useState<LocalProject>()
  if(!props.reviewPresentation && isDemoReconstruction(props.task))
    return <DemoReconstruction key={props.task.id} parent={props}/>
  if(!project||props.reviewPresentation||['待审核','已完成'].includes(props.task.status))
    return <ReconstructionEditor key={props.task.id} {...props} parentId={props.task.id} onOpen={open}/>
  return <LocalReconstruction key={project.id} parent={props} project={project} onOpen={open}/>
}

// A demo opens an editable local copy even when its example stage is locked.
// The original task is only used for navigation and never submitted or started.
function DemoReconstruction({parent}:{parent:ReconstructionProps}) {
  const [project,open]=useState<LocalProject>()
  const [error,setError]=useState('')
  const [attempt,retry]=useState(0)
  const id=parent.task.id
  useEffect(()=>{
    let active=true
    setError('')
    openDemoProject(id).then(result=>{
      if(active)open(result)
    }).catch(reason=>{
      if(active)setError(reason instanceof Error ? reason.message : '工程加载失败')
    })
    return ()=>{active=false}
  },[id,attempt])
  if(project)return <LocalReconstruction key={project.id} parent={parent} project={project} onOpen={open}/>
  return <div className="panel-empty">
    {error ? <>
      <strong role="alert">无法打开三维重建工程</strong>
      <span>{error}</span>
      <Button theme="primary" variant="outline" onClick={()=>retry(n=>n+1)}>重试</Button>
    </> : <Loading text="正在加载影像和模型…" />}
  </div>
}

function LocalReconstruction({parent,project,onOpen}:{parent:ReconstructionProps;project:LocalProject;onOpen:(value:LocalProject)=>void}){
  const [mode,onModeChange]=useState<WorkspaceMode>(project.view.mode??'view')
  const [series,onSeriesChange]=useState(project.view.activeSeries??'')
  const task=useMemo<Task>(()=>({...parent.task,id:project.id,orderId:project.id,status:'进行中',
    patient:project.demo?'合成体模':project.anonymous?'匿名患者':parent.task.patient,patientName:project.demo?'合成体模':project.anonymous?'匿名患者':parent.task.patientName,materials:project.materials,series:[],sharedBusiness:true,catalogDemo:false,imaging:undefined,
    workspaceModel:undefined,approvedModel:undefined,savedResultFileId:undefined,submissions:[],review:[],
  }),[parent.task,project])
  return <ReconstructionEditor {...parent} task={task} project={project} parentId={parent.task.id} onOpen={onOpen}
    mode={mode} onModeChange={onModeChange} activeSeriesId={series} onSeriesChange={onSeriesChange}
    comments={[]} reviewFocus={null} reviewResetEnabled={false} dirty={false} savedAt={project.savedAt}/>
}

function ReconstructionEditor({project,parentId,onOpen,onExit,reviewPresentation, onToggleReviewPanel, task:inputTask, dirty:parentDirty, savedAt, mode, activeSeriesId, comments:localComments, reviewFocus, reviewResetEnabled, onReviewFocusConsumed, onUpdateComment, onResetReview, onSeriesChange, onModeChange, onDirty:markDirty, onSave, onSubmit, onSubmitSalesperson }: ReconstructionProps & {
  project?:LocalProject;parentId:string;onOpen:(value:LocalProject)=>void
}) {
  const {user:workspaceUser}=useAuth()
  const doctorReview=!!reviewPresentation&&workspaceUser?.role==='doctor'
  const latestResult=reviewPresentation?.result||(inputTask.sharedBusiness?inputTask.submissions?.at(-1):undefined)
  const sharedReview=useReviewCollaboration(reviewPresentation?undefined:latestResult,inputTask.id)
  const comments=reviewPresentation?.comments||(inputTask.sharedBusiness?sharedReview.comments:localComments)
  const [reviewFocusRequest,setReviewFocusRequest]=useState(0)
  const source=useSourceImaging(inputTask)
  const task=source.enabled?{...inputTask,series:source.series}:inputTask
  const [resultMetadata,setResultMetadata]=useState<ResultMetadata|null>(null)
  // The viewed submission can outlive the active discussion, including an older version.
  const [locatedResult,setLocatedResult]=useState<(ResultRef & {slice:boolean})>()
  const locateResult=(comment:ReviewComment)=>{
    if(!comment.anchor)return
    setResultSelected(true)
    if(comment.resultId&&comment.resultVersion)setLocatedResult({
      id:comment.resultId,version:comment.resultVersion,slice:comment.anchor.kind==='slice',
    })
  }
  const [resultSelected,setResultSelected]=useState(!!reviewPresentation||['待审核','已完成'].includes(task.status)),[resultFocusRequest,focusResult]=useState(doctorReview?1:0)
  useEffect(()=>{setResultMetadata(null);setLocatedResult(undefined);setResultSelected(!!reviewPresentation||['待审核','已完成'].includes(task.status))},[task.id,reviewPresentation?.result.id,reviewPresentation?.result.version,task.status])
  const [statisticsOpen,setStatisticsOpen]=useState(false)
  const [hiddenModels,setHiddenModels]=useState<string[]>([])
  const [activeObject, setActiveObject] = useState('mask-bone'); const [tool, setTool] = useState((toolsets[mode].find(definition=>!definition.id&&definition.available!==false)?.label ?? '—')); const [toolAction, setToolAction] = useState((toolsets[mode].find(definition=>!definition.id&&definition.available!==false)?.label ?? '—'))
  const [toolRevision, setToolRevision] = useState(0)
  const [professionalTab, setProfessionalTab] = useState<ProfessionalTab>(source.enabled?'model':'mask')
  const panels = useCadPanels({ storageKey: 'clinivol-reconstruction-panel-layout', left: 228, right: 308, labels: ['调整影像与模型面板宽度','调整对象管理面板宽度'] })
  const leftOpen = panels.layout.leftOpen; const rightOpen = panels.layout.rightOpen
  const [loadNoticeVisible, setLoadNoticeVisible] = useState(true)
  const [returnAlertVisible, setReturnAlertVisible] = useState(task.status === '审核退回')
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [selectedCommentId, setSelectedCommentId] = useState<string | null>(null)
  const [reviewSyncState, setReviewSyncState] = useState<'synced' | 'syncing' | 'failed'>('synced')
  const [reviewSyncedAt, setReviewSyncedAt] = useState(savedAt ?? '')
  const reviewSyncTimer = useRef<number | null>(null)
  const readOnly = !!reviewPresentation || task.status === '待审核' || task.status === '已完成'
    || (source.enabled && task.status !== '进行中')
  const reviewPending = task.status === '待审核'
  useEffect(() => {
    const defaultTool = source.enabled ? (mode==='image'?'移动图像':'—') : (toolsets[mode].find(definition=>!definition.id&&definition.available!==false)?.label ?? '—')
    setTool(defaultTool)
    setToolAction(defaultTool)
  }, [mode,source.enabled])
  useEffect(() => setLoadNoticeVisible(true), [task.id])
  useEffect(() => setReturnAlertVisible(task.status === '审核退回'), [task.id, task.status])
  useEffect(() => {
    setReviewSyncState('synced')
    setReviewSyncedAt(savedAt ?? '')
    return () => {
      if (reviewSyncTimer.current) window.clearTimeout(reviewSyncTimer.current)
      reviewSyncTimer.current = null
    }
  }, [task.id])
  useEffect(() => {
    if (!reviewFocus || inputTask.sharedBusiness&&!sharedReview.loaded) return
    if(inputTask.sharedBusiness&&!sharedReview.canView){onReviewFocusConsumed();return}
    const nextCommentId = reviewFocus.commentId ?? comments[0]?.id ?? null
    setCommentsOpen(true)
    setSelectedCommentId(nextCommentId)
    const focused = comments.find((comment) => comment.id === nextCommentId)
    if (focused){locateResult(focused);if(focused.seriesId)onSeriesChange(focused.seriesId);setReviewFocusRequest(n=>n+1);if(focused.unread){if(inputTask.sharedBusiness){if(!sharedReview.busy)void sharedReview.read(focused.id).catch(()=>{})}else onUpdateComment(focused.id, { unread: false })}}
    onReviewFocusConsumed()
  }, [comments, onReviewFocusConsumed, onUpdateComment, reviewFocus])
  const chooseTool = (label: string) => {
    const definition=toolsets[mode].find(item=>item.label===label)
    if(definition?.available===false)return
    if(label==='STL属性统计'){if(task.approvedModel?.id===cadAsset.modelId)setStatisticsOpen(true);return}
    const isMutation = mode === 'segment' || ['测量距离', '测量角度', '图像高级预处理'].includes(label)
    if (readOnly && isMutation) {
      void MessagePlugin.warning('当前成果待审核，暂不可修改')
      return
    }
    if (!source.enabled && (isMutation || ['顺时针90', '逆时针90', '旋转180'].includes(label))) {
      void MessagePlugin.info('请先打开影像工程，再使用此工具。')
      return
    }
    if(source.enabled&&definition?.measurement){
      if(!controls.canEdit)return
      panels.toggle('right',true)
      bench.select('测量')
      controls.start(definition.measurement)
      return
    }
    controls.cancel()
    if(source.enabled&&isMutation){void MessagePlugin.info('当前未连接影像计算服务，未修改源影像或生成重建结果');return}
    setToolAction(label)
    const selectedDefinition = toolsets[mode].find((definition) => definition.label === label || definition.options?.includes(label))
    if (selectedDefinition?.persistent) setTool(label)
    setToolRevision((value) => value + 1)
    const implementedViewAction = ['三位四窗', '四角信息显隐', '十字线显隐', '移动图像', '缩放', '窗宽窗位调整'].includes(label)
    if (!readOnly && isMutation && !implementedViewAction) onDirty()
  }
  const currentMode = workspaceModes.find((item) => item.key === mode) ?? workspaceModes[0]
  const visibleTools = doctorReview
    ? toolsets[mode].filter(t=>['布局','层切','四角信息显隐','移动图像','缩放','旋转','窗宽窗位调整'].includes(t.label))
        .map(t=>t.label==='布局'?{...t,label:'三位四窗',options:undefined}:t)
    : toolsets[mode]
  const setPanelOpen = panels.toggle
  const [pendingMode,confirmMode]=useState<WorkspaceMode>()
  const changeMode = (next:WorkspaceMode)=>{
    if(next===mode)return
    if(next!=='file'&&controls.draft){
      confirmMode(next)
      return
    }
    onModeChange(next)
  }
  const selectedSeries = task.series.find((series) => series.id === activeSeriesId) ?? task.series[0]
  const selectedSource = source.items.find(item=>item.id===selectedSeries?.id)
  const selectedComment = comments.find((comment) => comment.id === selectedCommentId)
  const unreadReviewCount = comments.filter((comment) => comment.unread).length
  const textReviews = task.sharedBusiness?sharedReview.textReviews:[]
  const reviewOpinionCount = reviewPresentation?.opinionCount ?? comments.length
  const locateComment = (comment: ReviewComment) => {
    if(reviewPresentation){reviewPresentation.onSelect(comment);return}
    locateResult(comment)
    setSelectedCommentId(comment.id);setReviewFocusRequest(n=>n+1)
    if(comment.seriesId)onSeriesChange(comment.seriesId)
    if (comment.unread) {if(task.sharedBusiness){if(!sharedReview.busy)void sharedReview.read(comment.id).catch(()=>{})}else onUpdateComment(comment.id, { unread: false })}
  }
  const feedbackResult:ResultRef|undefined=reviewPresentation?.result||locatedResult||latestResult
  const exactMetadata=resultMetadata?.id===feedbackResult?.id&&resultMetadata?.version===feedbackResult?.version?resultMetadata:null
  const submittedResult=task.submissions?.find(result=>result.id===feedbackResult?.id&&result.version===feedbackResult?.version)
  const deliveryName=exactMetadata?.name||feedbackResult?.name||submittedResult?.name
  const formal=!!feedbackResult&&(readOnly||resultSelected)
  const generation=useAutomaticReconstruction(task.id,!readOnly&&selectedSource?.usable?selectedSource.volume:undefined)
  const shownModel=formal?exactMetadata??undefined:generation.model
  const controls=useEngineeringAnnotations(task.id,shownModel,!formal&&!readOnly&&!generation.busy,
    saved=>{generation.update(saved);onDirty()},formal?feedbackResult!.id+':'+feedbackResult!.version:'work',
    ()=>{setProfessionalTab('measure');if(!rightOpen)panels.toggle('right',true)})
  const annotationBlock=controls.saving?'标注正在保存':controls.error?'请先处理标注保存失败':controls.draft?'请先完成或取消标注':''
  const workspace=useRef<HTMLElement>(null)
  const [viewCommand,setViewCommand]=useState<SourceViewCommand|undefined>(()=>project?.view.viewport?
    {id:'restore',value:project.view.viewport as SourceViewState}:undefined)
  const [viewport,setViewport]=useState<SourceViewState>()
  const [maskTool,setMaskTool]=useState<'assist'|'ai'|'fill'|'maskFilter'>()
  const [imageTool,setImageTool]=useState<ImageSeriesTool>()
  const [imageBusy,setImageBusy]=useState(false)
  const [maskBusy,setMaskBusy]=useState(false)
  const [filterPreview,setFilterPreview]=useState(false)
  const [parameterDraft,setParameterDraft]=useState(false)
  const recorder=useViewportRecorder(workspace)
  const volumeReady=!!selectedSource?.volume&&!source.loading&&!selectedSource.error
  const bench=useBench({taskId:task.id,demo:project?.demo,generation,volume:selectedSource?.volume,controls,formal,result:exactMetadata??undefined,inspect:()=>panels.inspect(),dirty:()=>onDirty()})
  const files=useEngineeringFiles({
    id:task.id,parentId,local:project,source:source.enabled,ready:volumeReady,readOnly,
    patient:inputTask.patient,view:{mode,activeSeries:selectedSeries?.id,viewport},dirty:parentDirty,savedAt,
    editorBlock:bench.styleSaving?'正在保存图层，请稍候':imageBusy?'正在处理影像，请稍后再离开':maskBusy?'正在处理蒙版，请稍后再离开':controls.saving||controls.error?annotationBlock:'',
    draft:!!controls.draft,preview:!!bench.dialog||!!bench.busy||!!maskTool||!!imageTool||filterPreview||parameterDraft,generating:generation.busy,onOpen,onDirty:markDirty,onSave,recordingGuard:recorder.guard,
  })
  const {onDirty,dirty,state:engineeringSaveState}=files
  const saveInFlight=bench.styleSaving || controls.saving || engineeringSaveState==='saving' || reviewSyncState==='syncing'
  const locked=readOnly?'当前成果已提交或锁定，暂不可修改':''
  const fileBlock=locked||(!source.enabled?'需要可编辑的订单重建任务':files.pending?'工程正在处理中':'')
  const importPreview=useRef(project?.preprocess)
  useEffect(()=>{
    if(importPreview.current&&viewport&&volumeReady&&!readOnly){
      importPreview.current=false
      setViewCommand({id:'enhance'})
    }
  },[viewport,volumeReady,readOnly])
  const imageBlock=volumeReady?'':'请先加载有效的影像序列'
  const modelBlock=imageBlock||(!shownModel?'请等待三维模型生成':'')
  const previewBlock=bench.dialog||bench.busy||filterPreview||parameterDraft||maskTool||imageTool?'请先完成或取消当前操作':''
  const saveBlock=locked||annotationBlock||(filterPreview?'请先应用或取消筛选器预览':'')||(source.enabled?imageBlock:'')||(generation.busy?'正在生成模型，请稍后保存':'')
  const maskBlock=locked||(formal?'请先选择工作模型':imageBlock||(!selectedSource?.usable?'请先加载有效的多层影像':'')||annotationBlock||(generation.busy?'请等待重建完成':''))
  const imageEditBlock=maskBlock||(recorder.active?'请先结束录像':'')
  const existingMaskBlock=maskBlock||(!(bench.tab==='蒙版'&&bench.selected)?'请先选择已有分割蒙版':'')
  const commands:Record<ToolId,ToolState>={
    dicom:{reason:fileBlock,run:()=>files.show('dicom')},
    nifti:{reason:fileBlock,run:()=>files.show('nifti')},
    history:{reason:fileBlock,run:()=>files.show('history')},
    open:{reason:fileBlock,run:()=>files.show('open')},
    save:{reason:saveBlock,run:()=>void files.save(true)},
    saveAs:{reason:fileBlock||saveBlock,run:()=>files.show('saveAs')},
    exportStl:{reason:fileBlock||previewBlock||imageBlock||(formal?'请先返回工作区':!bench.models.length?'请先计算或导入模型':''),run:()=>bench.open('批量导出 STL')},
    exit:{reason:onExit?'':'请从当前预览窗口返回',run:()=>onExit?.()},
    assist:{reason:maskBlock||previewBlock,run:()=>setMaskTool('assist')},
    ai:{reason:maskBlock||previewBlock,run:()=>setMaskTool('ai')},
    viewpoint:{reason:imageBlock,run:i=>setViewCommand({id:'viewpoint',value:perspectives[i]})},
    locate:{reason:imageBlock,run:()=>setViewCommand({id:'locate'})},
    link:{reason:imageBlock||((selectedSource?.volume?.z??0)<2?'切面联动需要多层影像':''),
      active:!!viewport?.linked,run:()=>setViewCommand({id:'link'})},
    reset:{reason:imageBlock,run:()=>setViewCommand({id:'reset'})},
    navigation:{reason:imageBlock,active:viewport?.navigation??false,run:()=>setViewCommand({id:'navigation'})},
    orient:{reason:imageEditBlock,run:()=>setImageTool('orient')},
    organize:{reason:imageEditBlock,run:()=>setImageTool('organize')},
    crop:{reason:imageEditBlock,run:()=>setImageTool('crop')},
    filter:{reason:imageBlock,active:!!viewport?.filter,run:()=>setViewCommand({id:'filter'})},
    triangles:{reason:modelBlock,active:!!viewport?.triangles,run:()=>setViewCommand({id:'triangles'})},
    projection:{reason:imageBlock,selected:viewport?projections.indexOf(viewport.projection):undefined,
      run:i=>setViewCommand({id:'projection',value:projections[i]})},
    record:{reason:recorder.reason||(!recorder.active?imageBlock:''),active:recorder.active,run:recorder.show},
    fill:{reason:existingMaskBlock,run:()=>setMaskTool('fill')},
    maskFilter:{reason:existingMaskBlock,run:()=>setMaskTool('maskFilter')},
  }
  const activeTool=controls.draft?.type==='distance'?'测量距离':controls.draft?.type==='angle'?'测量角度':tool
  const boundTools=visibleTools.map(definition=>{
    if(definition.id){
      const command=commands[definition.id]
      return {...definition,...command,reason:command.reason||(mode!=='file'?previewBlock:'')}
    }
    const {label,options,persistent}=definition
    if(source.enabled){
      const block=imageBlock||previewBlock
      if(isRebuildDialog(label))return {...definition,reason:maskBlock||previewBlock,run:()=>bench.open(label)}
      if(segmentationTools.includes(label)){
        const need=label==='动态区域生长'?0:label==='布尔操作'?2:1
        return {...definition,reason:maskBlock||previewBlock||(bench.masks.length<need?need===2?'请先创建至少两个蒙版':'请先创建蒙版':''),run:()=>bench.open(label)}
      }
      if(label==='快速重建')return {...definition,reason:maskBlock||previewBlock,run:(i:number)=>options?.[i]&&i>0?bench.open(options[i]):void bench.quick()}
      if(label==='布局')return {...definition,reason:block,selected:viewport?.layout??0,run:(value:number)=>setViewCommand({id:'layout',value})}
      if(label==='参考平面')return {...definition,reason:block,active:!!viewport?.reference,run:()=>setViewCommand({id:'reference'})}
      if(label==='伪色')return {...definition,reason:block,selected:viewport?.palette??0,run:(value:number)=>setViewCommand({id:'palette',value})}
      if(label==='蒙版阴影')return {...definition,reason:block||(!bench.masks.length?'请先创建蒙版':''),selected:viewport?.shadow,run:(value:number)=>setViewCommand({id:'shadow',value})}
      if(label==='图像高级预处理')return {...definition,reason:block,active:!!viewport?.enhancement,run:()=>setViewCommand({id:'enhance'})}
      if(label==='四角信息显隐')return {...definition,reason:block,active:viewport?.info,run:()=>setViewCommand({id:'info'})}
    }
    if(source.enabled&&['新建蒙版','阈值分割','区域生长'].includes(label))return {...definition,options:undefined,reason:maskBlock||previewBlock,run:()=>bench.open(label)}
    if(source.enabled&&label==='蒙版体积与统计')return {...definition,reason:imageBlock||previewBlock||(!bench.masks.length?'请先创建蒙版':''),run:()=>setViewCommand({id:'maskStats'})}
    if(source.enabled&&label==='STL属性统计')return {...definition,reason:imageBlock||previewBlock||(!bench.models.length?'请先生成三维模型':''),run:()=>setViewCommand({id:'meshStats'})}
    if(source.enabled&&!formal&&label==='层切')return {...definition,reason:imageBlock||previewBlock||(!bench.models.length&&!bench.masks.length&&!bench.volumeOn?'请先显示蒙版、模型或体渲染':''),active:!!viewport?.cuts?.some(Boolean),run:()=>setViewCommand({id:'cut'})}
    if(source.enabled&&label==='十字线显隐')return {...definition,active:!!viewport?.crosshair,reason:imageBlock,run:()=>setViewCommand({id:'crosshair'})}
    const mutation=mode==='segment'||mode==='ai'||['测量距离','测量角度','图像高级预处理'].includes(label)
    const reason=(mode==='ai'&&'请在已加载影像的重建工程中使用 AI 工具')||(mutation&&(locked||(formal?'请先选择工作模型':'')))
      ||(definition.available===false&&(definition.unavailableReason||'当前操作不可用'))
      ||(source.enabled&&(imageBlock||previewBlock))
      ||(source.enabled&&definition.measurement&&!controls.canEdit&&'请先选择可编辑的分割结果')
      ||(label==='STL属性统计'&&task.approvedModel?.id!==cadAsset.modelId&&'当前任务没有可读取的 STL 文件')||''
    return {...definition,reason,active:persistent?!!(activeTool===label||options?.includes(activeTool)):undefined,
      run:(index:number)=>chooseTool(options?.[index]??label)}
  })
  const [workSelection,setWorkSelection]=useState<string>()
  const selectSeries=(id:string,generated=false)=>{
    if((previewBlock||bench.styleSaving)&&!generated)return
    if(controls.saving||controls.error)return
    panels.inspect()
    controls.select()
    if(source.enabled)setProfessionalTab('mask')
    if(!readOnly&&source.items.some(row=>row.id===id&&row.volume)&&id!==selectedSeries?.id)onDirty()
    setViewCommand(undefined);setLocatedResult(undefined);setWorkSelection(undefined);setResultSelected(false);setSelectedCommentId(null);onSeriesChange(id)
    if(doctorReview)chooseTool('三位四窗')
  }
  const selectWork=(model:ReconstructionObject)=>{
    if(controls.saving||controls.error)return
    panels.inspect()
    const r=model.reconstruction
    if(r&&selectedSeries?.id!==r.assetId+':'+r.seriesId){
      setViewCommand(undefined)
      onSeriesChange(r.assetId+':'+r.seriesId)
      onDirty()
    }
    controls.select();setLocatedResult(undefined);setResultSelected(false);setSelectedCommentId(null);setProfessionalTab('model')
    bench.select('对象',[model.fileId]);setWorkSelection(model.fileId)
  }
  const pickModel=(hit:boolean)=>{
    if(annotationBlock||maskTool||imageTool||parameterDraft||filterPreview||generation.busy)return
    if(!hit){
      if(!controls.selected&&!workSelection&&!resultSelected)return
      if(controls.selected)controls.select()
      setWorkSelection(undefined)
      // Keep the displayed version and its camera when viewing a submitted result.
      if(readOnly)setResultSelected(false)
      if(!formal||readOnly)setProfessionalTab('property')
      return
    }
    if(formal){
      controls.select()
      setResultSelected(true)
      setProfessionalTab('model')
      panels.inspect()
    }else if(shownModel)selectWork(shownModel)
  }
  useEffect(()=>{
    if(!source.enabled||annotationBlock||commentsOpen||reviewPresentation)return
    const escape=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||!workspace.current?.getClientRects().length)return
      if(event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable=true],[role=dialog]'))return
      if(!formal&&!readOnly&&!previewBlock&&(event.metaKey||event.ctrlKey)&&['z','y'].includes(event.key.toLowerCase())){
        event.preventDefault()
        const redo=event.shiftKey||event.key.toLowerCase()==='y'
        if(redo?generation.canRedo:generation.canUndo)void bench.history(redo?'redo':'undo')
      }
      if(event.key==='Escape'&&!previewBlock)pickModel(false)
    }
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  })
  const segmentation={
    models:readOnly?exactMetadata?.models??(exactMetadata?.reconstruction?[exactMetadata]:[]):generation.models,
    selectedId:!controls.selected&&!resultSelected?workSelection:undefined,
    busy:generation.busy,error:generation.error,onSelect:selectWork,controls,
  }
  const reconstructionDelivery=task.sharedBusiness&&!task.catalogDemo?{version:feedbackResult?.version,locked:!!(exactMetadata?.locked||feedbackResult?.locked||feedbackResult?.reviewStatus==='审核通过'||submittedResult?.reviewStatus==='审核通过'||task.review.some(review=>review.submissionId===feedbackResult?.id&&review.version===feedbackResult?.version&&review.status==='审核通过')),model:feedbackResult&&deliveryName?{id:feedbackResult.id,name:deliveryName}:undefined,selected:resultSelected&&!locatedResult?.slice&&!controls.selected,onSelect:()=>{
    if(controls.saving||controls.error)return
    panels.inspect()
    controls.select();setLocatedResult(previous=>previous&&{...previous,slice:false});setWorkSelection(undefined);setResultSelected(true);setProfessionalTab('model');focusResult(n=>n+1)
  }}:undefined
  const spatialReview:SpatialReview={placing:false,marks:comments.flatMap((c,i)=>c.anchor&&c.resultId===feedbackResult?.id&&c.resultVersion===feedbackResult?.version?[{id:c.id,label:String.fromCharCode(65+i),status:c.status,anchor:c.anchor}]:[]),selectedId:selectedCommentId,focusRequest:reviewFocusRequest,onPick:()=>{},onSelect:id=>{const c=comments.find(c=>c.id===id);if(c){locateComment(c);setCommentsOpen(true)}}}
  const closeCommentsPanel = () => {
    setCommentsOpen(false)
    if (task.sharedBusiness && !reviewPresentation) {
      setSelectedCommentId(null)
    }
  }
  useEffect(() => {
    if (task.sharedBusiness && sharedReview.loaded && !sharedReview.canView && commentsOpen) closeCommentsPanel()
  }, [task.id, sharedReview.loaded, sharedReview.canView, task.sharedBusiness, commentsOpen])
  const toggleCommentsPanel = () => {
    if (commentsOpen) return closeCommentsPanel()
    if (!task.sharedBusiness) {
      const next = selectedComment ?? comments[0]
      if (next) locateComment(next)
    }
    setCommentsOpen(true)
  }
  const opinionsVisible = reviewPresentation ? Boolean(reviewPresentation.panel) : commentsOpen
  const toggleOpinions = reviewPresentation ? onToggleReviewPanel
    : (task.sharedBusiness ? sharedReview.canView : reviewOpinionCount > 0) ? toggleCommentsPanel : undefined
  const queueReviewSync = () => {
    setReviewSyncState('syncing')
    if (reviewSyncTimer.current) window.clearTimeout(reviewSyncTimer.current)
    reviewSyncTimer.current = window.setTimeout(() => {
      try {
        const stamp = new Date().toISOString()
        setReviewSyncedAt(stamp)
        setReviewSyncState('synced')
      } catch {
        setReviewSyncState('failed')
      }
      reviewSyncTimer.current = null
    }, 650)
  }
  const resetCurrentReview = () => {
    if (reviewSyncTimer.current) window.clearTimeout(reviewSyncTimer.current)
    reviewSyncTimer.current = null
    setReviewSyncState('synced')
    setReviewSyncedAt('09:02')
    setSelectedCommentId(initialReviewComments.find((comment) => comment.taskId === task.id)?.id ?? null)
    onResetReview()
  }
  const requestReviewSubmit = async () => {
    if(project||readOnly||previewBlock)return
    if(bench.styleSaving){void MessagePlugin.warning('正在保存图层，请稍候再提交');return}
    if(annotationBlock){void MessagePlugin.warning(annotationBlock);return}
    if ((dirty || engineeringSaveState !== 'saved')&&!await files.save()) {void MessagePlugin.warning('工程保存失败，暂不可提交');return}
    if (comments.length > 0) {
      const pendingCount = comments.filter((comment) => comment.status === '待修改').length
      const modifiedCount = comments.filter((comment) => comment.status === '已修改 · 待复核').length
      if (reviewSyncState === 'syncing') { void MessagePlugin.warning('云端正在同步，请稍候再提交'); return }
      if (reviewSyncState === 'failed') { void MessagePlugin.error('云端同步失败，恢复同步后才能提交'); return }
      if (pendingCount > 0) { void MessagePlugin.warning(`仍有 ${pendingCount} 条问题未标记已修改`); return }
      if (modifiedCount === 0&&!task.sharedBusiness) { void MessagePlugin.warning('当前没有待提交的修改问题'); return }
    }
    if(task.sharedBusiness&&task.workspaceModel)setSelectedCommentId(null)
    onSubmit()
  }
  const workspaceStyle = { '--series-panel-width': `${panels.leftWidth}px`, '--object-panel-width': `${panels.rightWidth}px` } as React.CSSProperties
  return <BenchContext.Provider value={source.enabled?bench:null}><main className="workspace-shell" ref={workspace}>
    {pendingMode&&<Dialog visible header="切换工具" theme="warning" confirmBtn="确认切换" cancelBtn="继续标注"
      onClose={()=>confirmMode(undefined)} onConfirm={()=>{controls.cancel();onModeChange(pendingMode);confirmMode(undefined)}}>
      切换工具会放弃当前未完成的标注，确认切换吗？
    </Dialog>}
    {bench.quickStage&&<Loading fullscreen size="large" className="quick-reconstruction-loading"
      style={{backgroundColor:'var(--td-mask-active, rgba(0,0,0,.6))'}}
      text={<span role="status" aria-atomic="true">正在快速重建<span>{bench.quickStage}…</span></span>}/>}
    {source.enabled&&<MeshImport b={bench}/>}
    {bench.dialog&&(segmentationTools.includes(bench.dialog)?<SegmentationDialog b={bench} key={bench.dialog}/>:
      isRebuildDialog(bench.dialog)?<RebuildDialog b={bench} key={bench.dialog}/>:<BenchDialog key={bench.dialog} b={bench}/>)}
    <section className="professional-toolbar" aria-label="三维重建专业工具栏">
      <div className="workspace-mode-group" role="group" aria-label="工具类型切换">
        {workspaceModes.filter(({key})=>!doctorReview||key==='view'||key==='image').map(({ key, label, icon: Icon }) => <button type="button" key={key} className={mode === key ? 'workspace-mode-button workspace-mode-button-active' : 'workspace-mode-button'} aria-pressed={mode === key} onClick={() => changeMode(key)}><Icon size={20} /><span>{label}</span></button>)}
      </div>
      <span className="toolbar-module-divider" aria-hidden="true" />
      <ReconstructionTools key={mode} label={currentMode.label+'工具'} items={boundTools}/>
      <div className="workspace-task-actions">
        {!reviewPresentation && formal && <HistoricalResultTag label={historicalResultLabel(feedbackResult,latestResult)} />}
        {toggleOpinions && <Button className={opinionsVisible ? 'review-opinion-trigger review-opinion-trigger-active' : 'review-opinion-trigger'} size="small" variant="text" theme="primary" aria-expanded={opinionsVisible} onClick={toggleOpinions}>
          <span className="review-opinion-icon"><ListDemandIcon size={16} />{unreadReviewCount > 0 && <i aria-label={`${unreadReviewCount} 条未读审核意见`} />}</span>审核意见{doctorReview&&!reviewOpinionCount?'':' '+reviewOpinionCount}
        </Button>}
        {!reviewPresentation && <WorkspaceTaskActions submitButtonTag="button" quietAutosave={source.enabled ? (saveInFlight ? 'writing' : 'queued') : undefined}
          saveState={controls.error || engineeringSaveState === 'failed' || reviewSyncState === 'failed' ? 'failed'
            : saveInFlight || dirty ? 'saving' : 'saved'} savedAt={files.savedAt} readOnly={readOnly} disabled={!!project || source.enabled&&!generation.models.some(m=>!m.reconstruction?.external)|| !!previewBlock || !!controls.error || !!controls.draft || readOnly || engineeringSaveState==='failed'
            || !source.enabled&&(dirty||controls.saving||engineeringSaveState!=='saved') || reviewSyncState !== 'synced'} disabledReason={project?'本机工程不参与订单审核':source.enabled&&!generation.models.some(m=>!m.reconstruction?.external)?'请先计算生成三维模型':previewBlock||annotationBlock || (readOnly ? task.status==='待审核'?'成果已提交审核，暂不可修改':'当前成果已锁定' : engineeringSaveState === 'failed' || reviewSyncState === 'failed' ? '保存失败，暂不可提交' : '')} onSubmit={requestReviewSubmit} onSubmitSalesperson={onSubmitSalesperson} />}
      </div>
    </section>
    <div className="workspace-banner-slot">
      {controls.error&&<Alert theme="error" message={controls.error} operation={<><Button variant="text" onClick={()=>void controls.retry()}>重试</Button><Button variant="text" onClick={()=>{controls.discard();generation.retry()}}>放弃更改</Button></>}/>}
      {!reviewPresentation&&<>{task.status === '审核退回' && returnAlertVisible && <ReturnedReviewAlert onClose={() => setReturnAlertVisible(false)} />}{readOnly && <div className="locked-banner"><LockKeyhole size={17} /><span>{reviewPending ? '当前成果正在审核：影像浏览与视图操作可用，分割、模型及测量修改已锁定。' : '当前成果版本已锁定，仅可查看。'}</span></div>}</>}</div>
    <div ref={panels.bodyRef} className={`workspace-body unified-workspace-body ${panels.resizing ? 'workspace-resizing' : ''} ${!leftOpen ? 'workspace-no-left' : ''} ${!rightOpen ? 'workspace-no-right' : ''}`} style={workspaceStyle}>{!leftOpen && <Tooltip content="展开影像序列" placement="right"><button className="panel-edge-handle panel-edge-handle-left" aria-label="展开影像序列" onClick={() => setPanelOpen('left', true)}><ChevronRightIcon size={16} /></button></Tooltip>}<div className="workspace-left-panel" hidden={!leftOpen}><SeriesPanel localName={project?.name} doctorReview={doctorReview} segmentation={source.enabled?segmentation:undefined} source={source.enabled?{open:readOnly?undefined:()=>files.show('open'),loading:source.loading,retry:source.retry,errors:source.items.filter(item=>item.error).length||(source.error?1:0)}:undefined} task={task} activeSeriesId={source.enabled?selectedSeries?.id??'':locatedResult?.slice?selectedSeries?.id??'':resultSelected||workSelection||controls.selected?'':selectedSeries?.id ?? ''} delivery={reconstructionDelivery} onSeriesChange={selectSeries} loadNoticeVisible={loadNoticeVisible} onCloseLoadNotice={() => setLoadNoticeVisible(false)} onShowLoadNotice={() => setLoadNoticeVisible(true)} onCollapse={() => setPanelOpen('left', false)} /></div><div className="panel-resizer workspace-resizer-left" hidden={!leftOpen && panels.resizing !== 'left'} {...panels.resizerProps('left')}><span /></div>{source.enabled?<SourceImagingViews command={viewCommand} onViewChange={setViewport} onProcessing={setImageBusy} onDerived={imageEditBlock?undefined:entry=>{selectSeries(source.addSeries(entry),true);onDirty()}} onFilterPreview={setFilterPreview} onParameterDraft={setParameterDraft} modelSelected={!!(formal&&resultSelected||shownModel&&(bench.tab==='对象'||workSelection===shownModel.fileId))} editable={!readOnly} taskId={task.id} item={selectedSource} loading={source.loading} retry={source.retry} generation={readOnly?undefined:generation} engineering={{...controls.overlay,annotations:controls.overlay.annotations.filter(a=>!bench.hidden.includes(a.id)),onModel:pickModel}} blocked={!!annotationBlock} onResultMetadata={setResultMetadata} resultFocusRequest={resultFocusRequest} result={formal?feedbackResult:undefined} review={reviewPresentation?.spatial||(task.sharedBusiness&&formal&&commentsOpen?spatialReview:undefined)} tool={toolAction} dragTool={tool} toolRevision={toolRevision} onDirty={()=>{if(!readOnly)onDirty()}}/>:<ViewGrid result={task.sharedBusiness?feedbackResult:undefined} spatial={reviewPresentation?.spatial||(task.sharedBusiness?spatialReview:undefined)} hiddenModels={hiddenModels} taskId={task.id} series={selectedSeries} tool={toolAction} toolRevision={toolRevision} activeObject={activeObject} comments={comments} selectedComment={selectedComment} onSelectComment={locateComment} onChooseTool={chooseTool} />}<div className="panel-resizer workspace-resizer-right" hidden={!rightOpen && panels.resizing !== 'right'} {...panels.resizerProps('right')}><span /></div><div className="workspace-right-panel" hidden={!rightOpen}>{source.enabled?<BenchPanel b={bench} collapse={()=>setPanelOpen('right',false)}
 back={formal&&!readOnly?()=>{setResultSelected(false);setLocatedResult(undefined)}:undefined}
 history={!formal&&feedbackResult?()=>setResultSelected(true):undefined}/>:(<ProfessionalPanel onCollapse={()=>setPanelOpen('right',false)} doctorReview={doctorReview} sourceContent={<ReconstructionProperties tab={professionalTab} series={!workSelection&&!resultSelected?selectedSeries:undefined} model={shownModel} controls={controls} version={formal?feedbackResult?.version:undefined} onSelectModel={()=>shownModel&&selectWork(shownModel)}/>} onViewVisibility={(id,hidden)=>setHiddenModels(current=>hidden?[...current.filter(item=>item!==id),id]:current.filter(item=>item!==id))} task={task} savedAt={savedAt} activeObject={activeObject} setActiveObject={setActiveObject} tab={professionalTab} onTabChange={tab=>{controls.cancel();setProfessionalTab(tab)}} readOnly={readOnly} onDirty={onDirty} />)}</div>{!rightOpen && <Tooltip content="展开对象管理" placement="left"><button className="panel-edge-handle panel-edge-handle-right" aria-label="展开对象管理" onClick={() => setPanelOpen('right', true)}><ChevronLeftIcon size={16} /></button></Tooltip>}{reviewPresentation?reviewPresentation.panel:commentsOpen && <ReviewCommentsPanel requireSelection={!!task.sharedBusiness} collaboration={task.sharedBusiness?sharedReview.collaboration:undefined} readOnlyReason={task.status==='待审核'?'当前成果正在审核，审核退回后可修改并重新提交。':task.status==='已完成'?'当前任务已完成，成果不可修改或重复提交。':'当前成果为只读状态。'} textReviews={textReviews} comments={comments} selectedCommentId={selectedCommentId} readOnly={readOnly} syncState={reviewSyncState} syncedAt={formatSavedTime(reviewSyncedAt)} resetEnabled={reviewResetEnabled} onSelect={locateComment} onClose={closeCommentsPanel} onUpdate={onUpdateComment} onQueueSync={queueReviewSync} onReset={resetCurrentReview} onSubmit={requestReviewSubmit} />}</div>
    <footer className="workspace-status"><span>当前序列：{selectedSeries ? seriesLabel(selectedSeries) : '无'}</span><span>{selectedSeries ? `${selectedSource?.derived?'层间距':'层厚'} ${selectedSeries.thickness} · ${selectedSeries.slices} 张` : '未关联影像'}</span><span>{project?.demo?'本机工程 · 合成 CT':project?'本机工程 · '+project.name:selectedSource?.derived?'派生影像':source.enabled?'订单源影像':'视图联动：开启'}</span><span /><span>当前工具：{controls.draft?annotationLabels[controls.draft.type]:tool}</span></footer>{files.dialog}{recorder.ui}
    {imageTool&&selectedSource?.volume&&!readOnly&&!formal&&<ImageSeriesDialog key={task.id+selectedSource.id+imageTool}
      tool={imageTool} volume={selectedSource.volume} viewport={viewport} onBusy={setImageBusy}
      onClose={()=>setImageTool(undefined)} onApply={(entry)=>{
        selectSeries(source.addSeries(entry),true)
        onDirty()
        setImageTool(undefined)
      }}/>}
    {maskTool&&selectedSource?.volume&&!readOnly&&!formal&&<MaskSegmentationDialog key={task.id+selectedSource.id+maskTool} tool={maskTool} onBusy={setMaskBusy}
      taskId={task.id} volume={selectedSource.volume} generation={generation} blocked={!!annotationBlock} onClose={()=>setMaskTool(undefined)}/>}
    <ReconstructionStatistics visible={statisticsOpen} onClose={()=>setStatisticsOpen(false)}/>
  </main></BenchContext.Provider>
}

function ProfessionalPanel({ onCollapse, doctorReview, sourceContent, task, savedAt, activeObject, setActiveObject, tab, onTabChange, readOnly, onDirty, onViewVisibility }: { onCollapse:()=>void; doctorReview:boolean; sourceContent:React.ReactNode; task: Task; savedAt?: string; activeObject: string; setActiveObject: (value: string) => void; tab: ProfessionalTab; onTabChange: (value: ProfessionalTab) => void; readOnly: boolean; onDirty: () => void; onViewVisibility:(id:string,hidden:boolean)=>void }) {
  const actualSource=Boolean(task.sharedBusiness&&!task.catalogDemo)
  const storage=useWorkspaceStorage(),{user}=useAuth(),owner=user?.id||'',objectKey='clinivol-reconstruction-source:'+task.id+':objects';
  const initial=useRef((()=>{try{return JSON.parse(reconstructionDraft(storage,owner,objectKey)||storage.getItem(objectKey)||'null')}catch{return null}})());
  const [objects, setObjects] = useState<ProfessionalObject[]>(actualSource?[]:initial.current?.objects||initialProfessionalObjects)
  const [expanded, setExpanded] = useState<string[]>(['mask-bone'])
  const [hidden, setHidden] = useState<string[]>(initial.current?.hidden||[])
  const [locked, setLocked] = useState<string[]>(initial.current?.locked||['mask-bone'])
  const [deleteTarget, setDeleteTarget] = useState<ProfessionalObject | null>(null)
  const [opacity, setOpacity] = useState<Record<string, number>>(initial.current?.opacity||{ 'model-skull': 80, 'model-teeth': 80 })
  const objectContent=JSON.stringify({objects,hidden,locked,opacity}),previousObjects=useRef(objectContent);
  useEffect(()=>{if(actualSource||readOnly)return;if(reconstructionDraft(storage,owner,objectKey)!==null)onDirty();for(const id of hidden)onViewVisibility(id,true)},[task.id]);
  useEffect(()=>{if(actualSource||readOnly||previousObjects.current===objectContent)return;previousObjects.current=objectContent;onDirty();try{stageReconstructionDraft(storage,owner,objectKey,objectContent)}catch{void MessagePlugin.warning('当前修改尚未保存，请保存工程。')}},[objectContent,actualSource,readOnly]);
  const selectedObject = objects.find((item) => item.id === activeObject) ?? objects[0]
  const selectObject = (object: ProfessionalObject) => { setActiveObject(object.id); if (object.tab !== tab) onTabChange(object.tab) }
  const selectTab = (nextTab: ProfessionalTab) => {
    onTabChange(nextTab)
    if (nextTab !== 'property') {
      const firstObject = objects.find((object) => object.tab === nextTab)
      if (firstObject) setActiveObject(firstObject.id)
    }
  }
  const confirmDelete = () => {
    if (!deleteTarget) return
    const remaining = objects.filter((object) => object.id !== deleteTarget.id)
    setObjects(remaining)
    if (activeObject === deleteTarget.id) setActiveObject(remaining.find((object) => object.tab === deleteTarget.tab)?.id ?? remaining[0]?.id ?? '')
    setDeleteTarget(null); onDirty(); void MessagePlugin.success(`${deleteTarget.name} 已从当前工程移除`)
  }
  return <aside className="professional-panel"><div className="professional-tab-header"><div className="professional-tabs" role="tablist" aria-label="专业对象面板" style={doctorReview?{gridTemplateColumns:"repeat(3, 1fr)"}:undefined}>{([['mask', '蒙版'], ['model', '对象'], ['measure', '测量'], ['property', '属性']] as const).filter(([key])=>!doctorReview||key!=='mask').map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'professional-tab-active' : ''} onClick={() => selectTab(key)}>{label}</button>)}</div><Tooltip content="收起对象面板"><ProfessionalPanelAction aria-label="收起对象面板" onClick={onCollapse}><ViewListIcon size={20}/></ProfessionalPanelAction></Tooltip></div><div className="professional-content">{actualSource&&sourceContent}{!actualSource&&tab !== 'property' && <ObjectTabContent onRename={(id,name)=>setObjects(items=>items.map(o=>o.id===id?{...o,name}:o))} tab={tab} objects={objects.filter((object) => object.tab === tab)} activeObject={activeObject} expanded={expanded} hidden={hidden} locked={locked} opacity={opacity} readOnly={readOnly} onSelect={selectObject} onExpand={(id) => setExpanded((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id])} onVisibility={(id) => { setHidden((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]); onViewVisibility(id,!hidden.includes(id)); if(!readOnly)onDirty() }} onLock={(id) => { setLocked((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]); onDirty() }} onOpacity={(id, value) => { setOpacity((items) => ({ ...items, [id]: value })); onDirty() }} onDelete={setDeleteTarget} />}{tab === 'property' && selectedObject && <PropertiesContent task={task} savedAt={savedAt} activeObject={selectedObject} hidden={hidden.includes(selectedObject.id)} readOnly={readOnly} onVisibility={(id) => { setHidden((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]); onViewVisibility(id,!hidden.includes(id)); if(!readOnly)onDirty() }} />}</div><Dialog visible={Boolean(deleteTarget)} header="删除专业对象" theme="danger" confirmBtn="确认删除" cancelBtn="取消" onClose={() => setDeleteTarget(null)} onConfirm={confirmDelete}><div className="dialog-copy"><p>确认删除“{deleteTarget?.name}”吗？</p><span>该操作只影响当前工程中的对象，不会删除原始医学影像资料。</span></div></Dialog></aside>
}

function ObjectTabContent({ onRename, tab, objects, activeObject, expanded, hidden, locked, opacity, readOnly, onSelect, onExpand, onVisibility, onLock, onOpacity, onDelete }: { onRename:(id:string,name:string)=>void; tab: Exclude<ProfessionalTab, 'property'>; objects: ProfessionalObject[]; activeObject: string; expanded: string[]; hidden: string[]; locked: string[]; opacity: Record<string, number>; readOnly: boolean; onSelect: (object: ProfessionalObject) => void; onExpand: (id: string) => void; onVisibility: (id: string) => void; onLock: (id: string) => void; onOpacity: (id: string, value: number) => void; onDelete: (object: ProfessionalObject) => void }) {
  const [contextMenu, setContextMenu] = useState<{ object: ProfessionalObject; x: number; y: number } | null>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)
  const renameRef=useRef<()=>void>(null)
  const title = tab === 'mask' ? '蒙版列表' : tab === 'model' ? '对象列表' : '测量结果'
  const disabledTip = '当前成果待审核，暂不可修改'
  useEffect(() => {
    if (!contextMenu) return
    const closeOnPointerDown = (event: PointerEvent) => { if (!contextMenuRef.current?.contains(event.target as Node)) setContextMenu(null) }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setContextMenu(null) }
    document.addEventListener('pointerdown', closeOnPointerDown)
    window.addEventListener('keydown', closeOnEscape)
    return () => { document.removeEventListener('pointerdown', closeOnPointerDown); window.removeEventListener('keydown', closeOnEscape) }
  }, [contextMenu])
  const contextActions = tab === 'mask'
    ? ['重命名', '更改颜色', '删除', '蒙版透明度', '计算零件']
    : tab === 'model'
      ? ['重命名', '更改颜色', '模型透明度', '移动', '旋转', '编辑轮廓', '光滑操作', '减面操作', '包裹操作', '镜像操作', '3D布尔操作', '重新缩放', '导出STL', '批量导出STL', '删除模型']
      : ['重命名', '更改颜色', '删除', '导出测量结果']
  const openContextMenu = (event: React.MouseEvent, object: ProfessionalObject) => {
    event.preventDefault(); event.stopPropagation(); onSelect(object)
    const menuWidth = 196; const menuHeight = Math.min(contextActions.length * 34 + 12, window.innerHeight - 16)
    setContextMenu({ object, x: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)), y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)) })
  }
  const runContextAction = (action: string) => {
    if (!contextMenu) return
    if(action==='重命名')renameRef.current?.()
    else if (action === '删除' || action === '删除模型') onDelete(contextMenu.object)
    else void MessagePlugin.info('请先打开可编辑的影像工程。')
    setContextMenu(null)
  }
  return <div className="object-list"><div className="object-list-title"><span><strong>{title}</strong><small>{objects.length}</small></span><Tooltip content={readOnly ? disabledTip : `添加${title}`}><span><button aria-label={`添加${title}`} disabled={readOnly} onClick={() => void MessagePlugin.info(`请先在中央视图中创建${tab === 'measure' ? '测量' : '对象'}`)}><Plus size={16} /></button></span></Tooltip></div>{objects.length === 0 ? <div className="panel-empty"><Info size={22} /><strong>暂无{title}</strong><span>当前工程中没有可显示的对象。</span></div> : objects.map((object) => { const isExpanded = expanded.includes(object.id); const isHidden = hidden.includes(object.id); const isLocked = locked.includes(object.id); return <div key={object.id} className={activeObject === object.id ? 'object-row object-row-active' : 'object-row'} onContextMenu={(event) => openContextMenu(event, object)}><EditableTreeName className="object-main" labelTag="strong" name={object.name}
    renameRef={activeObject===object.id?renameRef:undefined}
    onSelect={()=>onSelect(object)} onRename={readOnly||isLocked?undefined:name=>onRename(object.id,name)}
    prefix={<i className="object-color" style={{background:object.color}}/>}
    suffix={<><small>{object.meta}</small>{object.value&&<b>{object.value}</b>}</>}/><div className="object-actions"><Tooltip content={readOnly&&tab!=='model' ? disabledTip : isHidden ? '显示对象' : '隐藏对象'}><span><button className={isHidden ? 'object-state-action object-state-persistent' : 'object-state-action'} aria-label={isHidden ? `显示${object.name}` : `隐藏${object.name}`} disabled={readOnly&&tab!=='model'} onClick={() => onVisibility(object.id)}><ObjectStateIcon kind="visibility" active={!isHidden} /></button></span></Tooltip>{tab === 'mask' && <Tooltip content={readOnly ? disabledTip : isLocked ? '解锁对象' : '锁定对象'}><span><button className={isLocked ? 'object-state-action object-state-persistent' : 'object-state-action'} aria-label={isLocked ? `解锁${object.name}` : `锁定${object.name}`} disabled={readOnly} onClick={() => onLock(object.id)}><ObjectStateIcon kind="lock" active={isLocked} /></button></span></Tooltip>}{tab === 'model' && <Tooltip content="查看模型设置"><button aria-label={`${object.name}设置`} onClick={() => { onSelect(object); onExpand(object.id) }}><Settings2 size={15} /></button></Tooltip>}<Tooltip content={readOnly ? disabledTip : '删除对象'}><span><button className="danger-icon" aria-label={`删除${object.name}`} disabled={readOnly} onClick={() => onDelete(object)}><Trash2 size={15} /></button></span></Tooltip><button aria-label={isExpanded ? `收起${object.name}详情` : `展开${object.name}详情`} aria-expanded={isExpanded} onClick={() => onExpand(object.id)}>{isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</button></div>{isExpanded && <div className="object-details"><dl>{object.details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{label === '透明度' && tab === 'model' ? `${opacity[object.id] ?? 80}%` : value}</dd></div>)}</dl>{tab === 'model' && <Tooltip content={readOnly ? disabledTip : '调整模型透明度'}><label className="opacity-control"><span>透明度</span><input aria-label={`${object.name}透明度`} type="range" min="0" max="100" value={opacity[object.id] ?? 80} disabled={readOnly} onChange={(event) => onOpacity(object.id, Number(event.target.value))} /></label></Tooltip>}</div>}</div> })}{contextMenu && <div ref={contextMenuRef} className="object-context-menu" role="menu" aria-label={`${contextMenu.object.name}操作菜单`} style={{ left: contextMenu.x, top: contextMenu.y }} onContextMenu={(event) => event.preventDefault()}>{contextActions.map((action) => { const disabled = (readOnly && !action.startsWith('导出')) || (action==='重命名'&&locked.includes(contextMenu.object.id)); return <button key={action} type="button" role="menuitem" disabled={disabled} onClick={() => runContextAction(action)}>{action}</button> })}</div>}</div>
}

function PropertiesContent({ task, savedAt, activeObject, hidden, readOnly, onVisibility }: { task: Task; savedAt?: string; activeObject: ProfessionalObject; hidden: boolean; readOnly: boolean; onVisibility: (id: string) => void }) { const history = [['创建下颌骨蒙版', '14:32', '陈屿'], ['调整窗宽窗位', '14:20', '陈屿'], ['生成三维模型', '13:56', '陈屿'], ['导入 CT 数据', '11:03', '系统']].map(([action, clock, actor]) => ({ action, actor, at: clock })).sort((a,b) => { const rawMinutes = (value: string) => { const [hour,minute] = value.split(':').map(Number); return hour*60+minute }; return rawMinutes(b.at)-rawMinutes(a.at) }); return <div className="properties-content"><div className="selected-object"><i style={{ background: activeObject.color }} /><span><strong>{activeObject.name}</strong><small>{activeObject.tab === 'mask' ? '蒙版对象' : activeObject.tab === 'model' ? '三维模型' : '测量对象'} · {hidden ? '已隐藏' : '可见'}</small></span></div><section className="property-section"><h3><Info size={14} />当前对象属性</h3><dl><div><dt>对象类型</dt><dd>{activeObject.tab === 'mask' ? '蒙版' : activeObject.tab === 'model' ? '模型' : '测量'}</dd></div>{activeObject.details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><label><span>当前显示</span><input key={activeObject.id} type="checkbox" checked={!hidden} disabled={readOnly&&activeObject.tab!=='model'} onChange={() => onVisibility(activeObject.id)} /></label></section><section className="property-section"><h3><Info size={14} />任务信息</h3><dl><div><dt>任务</dt><dd>三维重建 · {task.id}</dd></div><div><dt>患者</dt><dd>{patientDisplayName(task)}</dd></div><div><dt>订单编号</dt><dd>{task.businessNo||task.orderNo}</dd></div><div><dt>任务状态</dt><dd>{task.status}</dd></div><div><dt>最后保存</dt><dd>{formatSavedTime(savedAt) || '—'}</dd></div></dl></section><section className="property-section activity-section"><h3><Activity size={14} />操作记录</h3>{history.map(({action, at, actor}) => <div className="history-item" key={`${action}-${at}`}><strong>{action}</strong><small>{formatOperation(at,actor)}</small></div>)}</section></div> }

export function ViewGrid({ result,spatial,hiddenModels, taskId, series, tool, toolRevision, activeObject, comments, selectedComment, onSelectComment, onChooseTool }: { result?:ResultRef;spatial?:SpatialReview;hiddenModels: string[]; taskId: string; series?: ImagingSeries; tool: string; toolRevision: number; activeObject: string; comments: ReviewComment[]; selectedComment?: ReviewComment; onSelectComment: (comment: ReviewComment) => void; onChooseTool: (label: string) => void }) {
  const [focusedView, setFocusedView] = useState<number | null>(null)
  const [locatedView, setLocatedView] = useState<number | null>(null)
  const [showCrosshair, setShowCrosshair] = useState(true)
  const [showDirections, setShowDirections] = useState(true)
  const [active3DTool, setActive3DTool] = useState('选择视角')
  const [volumeRendering, setVolumeRendering] = useState(false)
  const [showGyroscope, setShowGyroscope] = useState(true)
  const [dark3DBackground, setDark3DBackground] = useState(false)
  const [contextMenu, setContextMenu] = useState<{ viewIndex: number; x: number; y: number } | null>(null)
  const viewAreaRef = useRef<HTMLElement>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)
  const rightDragRef = useRef<{ startX: number; startY: number; moved: boolean; ctrl: boolean } | null>(null)
  const suppressContextMenuRef = useRef(false)
  useEffect(() => {
    if (tool === '三位四窗' || tool === '重置视角') setFocusedView(null)
    if (tool === '重置视角') { setShowCrosshair(true); setShowDirections(true) }
    if (tool === '四角信息显隐') setShowDirections((value) => !value)
    if (tool === '十字线显隐') setShowCrosshair((value) => !value)
  }, [tool, toolRevision])
  useEffect(() => {
    if (!selectedComment) { setLocatedView(null); return }
    const viewIndex = ['Axial', 'Coronal', 'Sagittal', '3D View'].indexOf(selectedComment.view)
    setLocatedView(viewIndex >= 0 ? viewIndex : null)
  }, [selectedComment])
  useEffect(() => {
    if (!contextMenu) return
    const closeOnPointerDown = (event: PointerEvent) => {
      if (!contextMenuRef.current?.contains(event.target as Node)) setContextMenu(null)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null)
    }
    document.addEventListener('pointerdown', closeOnPointerDown)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [contextMenu])
  const sliceCount = series?.slices ?? 0
  const thickness = series?.thickness ?? '—'
  const locatedSlice = selectedComment?.slice
  const views = [{ name: 'Axial', cn: '轴位', info: [`S: ${selectedComment?.view === 'Axial' && locatedSlice ? locatedSlice : Math.min(126, sliceCount)} / ${sliceCount}`, 'WL: 300  WW: 1500', `T: ${thickness}`], dirs: ['A', 'R', 'L', 'P'] }, { name: 'Coronal', cn: '冠状位', info: [`S: ${selectedComment?.view === 'Coronal' && locatedSlice ? locatedSlice : Math.min(386, sliceCount)} / ${sliceCount}`, 'WL: 300  WW: 1500', `T: ${thickness}`], dirs: ['S', 'R', 'L', 'I'] }, { name: 'Sagittal', cn: '矢状位', info: [`S: ${selectedComment?.view === 'Sagittal' && locatedSlice ? locatedSlice : Math.min(318, sliceCount)} / ${sliceCount}`, 'WL: 300  WW: 1500', `T: ${thickness}`], dirs: ['S', 'A', 'P', 'I'] }, { name: '3D View', cn: '三维视图', info: [selectedComment?.view === '3D View' && selectedComment.camera ? selectedComment.camera : '表面预览', 'R / A / S'], dirs: ['', '', '', ''] }]
  const toggleFocusedView = (viewIndex: number) => setFocusedView((value) => value === viewIndex ? null : viewIndex)
  const openContextMenu = (event: React.MouseEvent, viewIndex: number) => {
    event.preventDefault()
    event.stopPropagation()
    if (suppressContextMenuRef.current) { suppressContextMenuRef.current = false; return }
    const bounds = viewAreaRef.current?.getBoundingClientRect()
    if (!bounds) return
    const menuWidth = 176
    const itemCount = viewIndex === 3 ? 4 : 5
    const menuHeight = itemCount * 34 + 18
    setContextMenu({
      viewIndex,
      x: Math.max(8, Math.min(event.clientX - bounds.left, bounds.width - menuWidth - 8)),
      y: Math.max(8, Math.min(event.clientY - bounds.top, bounds.height - menuHeight - 8)),
    })
  }
  const runContextAction = (action: string) => {
    if (!contextMenu) return
    onChooseTool(action)
    setContextMenu(null)
  }
  const contextActions = contextMenu ? [
    ...(contextMenu.viewIndex < 3 ? [{ label: '窗宽窗位调整', icon: SlidersHorizontal }] : []),
    { label: '缩放', icon: ZoomIn },
    { label: '移动图像', icon: Move },
    { label: '旋转', icon: Rotate3D },
    { label: '重置视角', icon: RotateCcw },
  ] : []
  const beginRightDrag = (event: React.PointerEvent) => {
    if (event.button !== 2) return
    rightDragRef.current = { startX: event.clientX, startY: event.clientY, moved: false, ctrl: event.ctrlKey || event.metaKey }
  }
  const updateRightDrag = (event: React.PointerEvent) => {
    const gesture = rightDragRef.current
    if (!gesture || (event.buttons & 2) === 0) return
    if (Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) <= 5 || gesture.moved) return
    gesture.moved = true
    onChooseTool(gesture.ctrl ? '缩放' : '窗宽窗位调整')
  }
  const endRightDrag = (event: React.PointerEvent) => {
    if (event.button !== 2 || !rightDragRef.current) return
    suppressContextMenuRef.current = rightDragRef.current.moved
    rightDragRef.current = null
  }
  const quick3DTools = [
    { label: '选择视角', icon: MousePointer2 }, { label: '重置视角', icon: RotateCcw },
    { label: '体渲染开关', icon: Contrast }, { label: '导入STL', icon: Upload },
    { label: '导出STL', icon: Download }, { label: '截图', icon: Camera },
    { label: '陀螺仪显隐', icon: Compass }, { label: '背景黑白切换', icon: MonitorCog },
  ]
  const run3DQuickAction = (label: string) => {
    if (label === '选择视角') setActive3DTool(label)
    else if (label === '重置视角') { setActive3DTool('选择视角'); onChooseTool(label) }
    else if (label === '体渲染开关') setVolumeRendering((value) => !value)
    else if (label === '陀螺仪显隐') setShowGyroscope((value) => !value)
    else if (label === '背景黑白切换') setDark3DBackground((value) => !value)
    else void MessagePlugin.info('请先打开影像工程。')
  }
  return <section className="view-area" ref={viewAreaRef}>
    <div className={focusedView === null ? 'view-grid' : 'view-grid view-grid-focused'}>{views.map((view, index) => <div className={`medical-view view-${index}${index===3&&hiddenModels.includes('model-skull')?' result-hide-skull':''}${index===3&&hiddenModels.includes('model-teeth')?' result-hide-teeth':''}${index === 3 && dark3DBackground ? ' view-3-dark' : ''}${focusedView !== null && focusedView !== index ? ' medical-view-hidden' : ''}${locatedView === index ? ' medical-view-comment-target' : ''}`} key={view.name} onPointerDown={beginRightDrag} onPointerMove={updateRightDrag} onPointerUp={endRightDrag} onPointerCancel={() => { rightDragRef.current = null }} onContextMenu={(event) => openContextMenu(event, index)}><div className="view-label"><span>{view.name} <b>{view.cn}</b></span><button aria-label={focusedView === index ? `恢复${view.name}四视图` : `放大${view.name}`} aria-pressed={focusedView === index} onClick={() => toggleFocusedView(index)}>{focusedView === index ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button></div><>{index===3&&result?<div className="review-submitted-result"><SharedResultContent result={result} review={spatial} navigation={showGyroscope}/></div>:<MedicalGraphic kind={index} taskId={taskId}/>}</>{index < 3 && <>{showDirections && <><span className="dir dir-top">{view.dirs[0]}</span><span className="dir dir-left">{view.dirs[1]}</span><span className="dir dir-right">{view.dirs[2]}</span><span className="dir dir-bottom">{view.dirs[3]}</span></>}{showCrosshair && <><div className="crosshair crosshair-h" /><div className="crosshair crosshair-v" /></>}</>}{comments.filter((comment) => !comment.anchor && comment.view === view.name && comment.seriesId === series?.id).map((comment) => { const markerIndex = comments.findIndex((item) => item.id === comment.id); const markerKey = String.fromCharCode(65 + markerIndex); const statusClass = comment.status === '审核通过' ? 'review-marker-approved' : comment.status === '已修改 · 待复核' ? 'review-marker-modified' : 'review-marker-pending'; return <button key={comment.id} className={`review-marker ${statusClass}${comment.id === selectedComment?.id ? ' review-marker-active' : ''}`} style={{ left: `${comment.position.x}%`, top: `${comment.position.y}%` }} aria-label={`定位审核意见 ${markerKey}`} onClick={(event) => { event.stopPropagation(); onSelectComment(comment) }}>{markerKey}</button> })}{activeObject === 'measure-distance' && index === 0 && <div className="measurement-overlay measurement-distance"><span /><b>32.6 mm</b></div>}{activeObject === 'measure-angle' && index === 1 && <div className="measurement-overlay measurement-angle"><span /><span /><b>76.5°</b></div>}<div className="view-info">{view.info.map((item) => <span key={item}>{item}</span>)}</div><small className="simulation-label">图像预览</small>{index === 3 && <><div className="view-3-toolbar" role="toolbar" aria-label="三维视图快捷工具">{quick3DTools.map(({ label, icon: Icon }) => { const active = label === active3DTool || (label === '体渲染开关' && volumeRendering) || (label === '陀螺仪显隐' && showGyroscope) || (label === '背景黑白切换' && dark3DBackground); return <Tooltip key={label} content={label} placement="left"><button type="button" className={active ? 'view-3-tool view-3-tool-active' : 'view-3-tool'} aria-label={label} aria-pressed={['选择视角', '体渲染开关', '陀螺仪显隐', '背景黑白切换'].includes(label) ? active : undefined} onClick={(event) => { event.stopPropagation(); run3DQuickAction(label) }}><Icon size={16} /></button></Tooltip> })}</div>{activeObject.startsWith('model-') && <div className="viewport-selection">已选：{initialProfessionalObjects.find((object) => object.id === activeObject)?.name}</div>}</>}</div>)}</div>
    {contextMenu && <div ref={contextMenuRef} className="viewport-context-menu" role="menu" aria-label={`${contextMenu.viewIndex === 3 ? '三维视图' : `${views[contextMenu.viewIndex].cn}视图`}快捷操作`} style={{ left: contextMenu.x, top: contextMenu.y }} onContextMenu={(event) => event.preventDefault()}>{contextActions.map(({ label, icon: Icon }) => <button key={label} type="button" role="menuitem" onClick={() => runContextAction(label)}><Icon size={15} /><span>{label}</span></button>)}</div>}
    <div className="floating-tool"><MousePointer2 size={14} />{tool}</div>
  </section>
}
function MedicalGraphic({ kind, taskId }: { kind: number; taskId: string }) {
  if (kind === 3) return <svg className="medical-graphic skull-3d" viewBox="0 0 320 240" role="img" aria-label={`任务 ${taskId} 的三维骨骼预览`}><path className="bone-main" d="M111 46C72 64 58 104 69 141c7 24 22 39 37 48l3 28 18-4 11-24h45l11 24 19 4 2-30c20-15 34-43 31-74-4-44-40-78-83-78-19 0-36 4-52 11Z" /><path className="bone-hole" d="M95 95c11-18 34-21 50-6-5 21-17 31-36 26-11-3-17-10-14-20Zm82-6c16-15 39-12 49 6 4 10-2 17-13 20-19 5-31-5-36-26Z" /><path className="bone-hole" d="m150 115-11 28h34l-12-28Z" /><path className="bone-line" d="M113 154c24 12 71 12 95 0l-11 36h-72l-12-36ZM128 161v29m16-26v28m18-28v28m18-31v29" /></svg>
  const shape = kind === 0 ? 'M160 31c65 0 116 38 116 91 0 57-51 91-116 91S44 179 44 122c0-53 51-91 116-91Z' : kind === 1 ? 'M160 22c62 0 99 43 99 104 0 40-18 62-44 80l-11 25h-28l-9-22h-15l-9 22h-28l-10-25c-27-17-44-40-44-80 0-61 37-104 99-104Z' : 'M128 23c43-4 84 25 99 70 10 30 5 63-13 90l8 33-31 6-19-25c-30 2-61-11-78-40-19-32-13-75 7-103 7-12 17-22 27-31Z'
  return <svg className="medical-graphic slice-graphic" viewBox="0 0 320 240" aria-hidden="true"><ellipse className="scan-halo" cx="160" cy="122" rx="124" ry="103" /><path className="scan-soft" d={shape} /><path className="scan-bone" d={kind === 0 ? 'M78 119c13-48 52-70 82-70s70 22 83 70c-8 50-46 76-83 76s-75-26-82-76Zm42-16c9-15 25-19 40-7 15-12 31-8 40 7 10 17 0 35-18 37-9 1-16-3-22-10-6 7-13 11-22 10-18-2-28-20-18-37Z' : kind === 1 ? 'M100 83c17-32 103-32 120 0l5 62c-11 35-35 56-65 56s-54-21-65-56l5-62Zm27 12c10-14 25-14 33 0 9-14 24-14 34 0-3 19-13 28-32 28s-31-9-35-28Z' : 'M104 74c31-31 82-20 96 22 10 29-2 64-29 80-30 18-65 5-78-25-11-27-6-56 11-77Z'} /><path className="scan-detail" d={kind === 0 ? 'M87 123h146M160 49v146M112 72c12 7 22 9 48 9s37-2 49-9' : kind === 1 ? 'M160 43v158M104 145h112M126 169c22 13 46 13 68 0' : 'M103 133h98M160 47v151M121 89c24-17 56-8 65 18'} /></svg>
}

export function SettingsPage({ section, onSectionChange, onBack, returnLabel, user, onUserChange, themePreference, onThemePreferenceChange, notificationPreferences, onNotificationPreferencesChange, onLogout }: { section: SettingsSection; onSectionChange: (section: SettingsSection) => void; onBack: () => void; returnLabel: string; user: UserProfile; onUserChange: (user: UserProfile) => Promise<void>; themePreference: ThemePreference; onThemePreferenceChange: (theme: ThemePreference) => void; notificationPreferences: NotificationPreferences; onNotificationPreferencesChange: (preferences: NotificationPreferences) => void; onLogout: () => void }) {
  const {user:account}=useAuth()
  const profileRole=account?.role==='designer'&&!['业务组长','管理员'].includes(user.role)?'工程设计师':user.role
  const profilePosition=account?.role==='designer'||account?.role==='sales'?'普通员工':account?.role==='doctor'?'医生':'无专业岗位'
  const [editing, setEditing] = useState(false)
  const [profileDraft, setProfileDraft] = useState(user)
  const [profileError, setProfileError] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [passwordError, setPasswordError] = useState('')
  const [avatarVisible, setAvatarVisible] = useState(false)
  const [avatarPreview, setAvatarPreview] = useState(user.avatar)
  const [avatarFileName, setAvatarFileName] = useState('')
  const [avatarError, setAvatarError] = useState('')
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const [verificationVisible, setVerificationVisible] = useState(false)
  const [verificationMethod, setVerificationMethod] = useState<'alipay' | 'wechat' | null>(null)
  const [verificationError, setVerificationError] = useState('')
  useEffect(() => { if (!editing) setProfileDraft(user) }, [editing, user])
  const saveProfile = async () => {
    const name = profileDraft.name.trim()
    if (!name) { setProfileError('姓名不能为空'); return }
    if (profileDraft.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileDraft.email)) { setProfileError('请输入有效的电子邮箱'); return }
    try {await onUserChange({ ...profileDraft, name });setProfileError('');setEditing(false);void MessagePlugin.success('个人资料已保存')}catch(e){setProfileError((e as Error).message)}
  }
  const closePassword = () => { setPasswordVisible(false); setPasswords({ current: '', next: '', confirm: '' }); setPasswordError('') }
  const validatePassword = () => {
    if (!passwords.current || !passwords.next || !passwords.confirm) { setPasswordError('请完整填写三项密码'); return }
    if (passwords.next.length < 8 || !/[A-Za-z]/.test(passwords.next) || !/\d/.test(passwords.next)) { setPasswordError('新密码至少 8 位，且需同时包含字母和数字'); return }
    if (passwords.next !== passwords.confirm) { setPasswordError('两次输入的新密码不一致'); return }
    setPasswordError('密码服务当前不可用，请稍后重试或联系管理员。')
  }
  const openAvatar = () => { setAvatarPreview(user.avatar); setAvatarFileName(''); setAvatarError(''); setAvatarVisible(true) }
  const closeAvatar = () => { setAvatarVisible(false); setAvatarPreview(user.avatar); setAvatarFileName(''); setAvatarError('') }
  const handleAvatarFile = (file?: File) => {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setAvatarError('请选择 JPG、PNG 或 WebP 格式的图片。'); return }
    if (file.size > 2 * 1024 * 1024) { setAvatarError('图片大小不能超过 2 MB。'); return }
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') { setAvatarPreview(reader.result); setAvatarFileName(file.name); setAvatarError('') } }
    reader.onerror = () => setAvatarError('图片读取失败，请重新选择。')
    reader.readAsDataURL(file)
  }
  const confirmAvatar = async () => {
    if (!avatarFileName || avatarError) return
    const updated = { ...user, avatar: avatarPreview }
    try { await onUserChange(updated) } catch(e) { setAvatarError((e as Error).message); return }
    setProfileDraft((draft) => ({ ...draft, avatar: avatarPreview }))
    setAvatarVisible(false)
    void MessagePlugin.success('头像已更新')
  }
  const closeVerification = () => { setVerificationVisible(false); setVerificationMethod(null); setVerificationError('') }
  const requestVerificationSession = () => {
    if (!verificationMethod) { setVerificationError('请选择实名认证方式。'); return }
    setVerificationError('认证服务当前不可用，请稍后重试或联系管理员。')
  }
  const navigation: { key: SettingsSection; label: string; icon: React.ReactNode }[] = [
    { key: 'profile', label: '个人资料', icon: <UserCircleIcon size={18} /> },
    { key: 'security', label: '账户安全', icon: <UserSafetyIcon size={18} /> },
    { key: 'preferences', label: '偏好设置', icon: <SettingIcon size={18} /> },
  ]
  return <div className="page settings-page"><PageBack label={returnLabel} onBack={onBack}/><div className="settings-layout"><nav className="settings-nav" aria-label="账户设置导航">{navigation.map((item) => <button key={item.key} className={section === item.key ? 'settings-nav-item settings-nav-active' : 'settings-nav-item'} onClick={() => onSectionChange(item.key)}>{item.icon}<span>{item.label}</span></button>)}</nav><main className="settings-content">
    {section === 'profile' && <section className="settings-section"><header><h2>个人资料</h2>{editing ? <div className="settings-actions"><Button variant="outline" onClick={() => { setProfileDraft(user); setProfileError(''); setEditing(false) }}>取消</Button><Button theme="primary" onClick={saveProfile}>保存</Button></div> : <Button theme="primary" variant="outline" onClick={() => setEditing(true)}>编辑资料</Button>}</header><div className="profile-overview"><div className="profile-avatar-control"><img src={user.avatar} alt={`${user.name}头像`} /><Button variant="text" theme="primary" onClick={openAvatar}>更换头像</Button></div><div><strong>{user.name}</strong><span>{profileRole}</span></div></div><div className="settings-form-grid"><SettingField label="姓名" value={profileDraft.name} editable={editing} onChange={(value) => setProfileDraft((draft) => ({ ...draft, name: value }))} /><SettingField label="所属组织" value={account?.organizationName||'-'} /><SettingField label="岗位 / 角色" value={`${profilePosition} / ${profileRole}`} /><SettingField label="手机号码" value={user.phone} /><SettingField label="电子邮箱" value={profileDraft.email} editable={editing} onChange={(value) => setProfileDraft((draft) => ({ ...draft, email: value }))} /></div>{profileError && <p className="settings-error" role="alert">{profileError}</p>}</section>}
    {section === 'security' && <section className="settings-section"><header><h2>账户安全</h2></header><AccountSecurity/></section>}
    {section === 'preferences' && <section className="settings-section"><header><h2>偏好设置</h2></header><div className="settings-group"><h3>外观设置</h3><div className="theme-options" role="group" aria-label="外观主题">{([{ key: 'light', label: '浅色模式', icon: <SunnyIcon size={18} /> }, { key: 'dark', label: '深色模式', icon: <MoonIcon size={18} /> }, { key: 'system', label: '跟随系统', icon: <SettingIcon size={18} /> }] as const).map((item) => <button key={item.key} className={themePreference === item.key ? 'theme-option theme-option-active' : 'theme-option'} aria-pressed={themePreference === item.key} onClick={() => onThemePreferenceChange(item.key)}>{item.icon}<span>{item.label}</span></button>)}</div></div><div className="settings-group"><h3>语言设置</h3><div className="language-setting"><span>界面语言</span><strong>简体中文</strong><small>当前仅支持简体中文</small></div></div><div className="settings-group"><h3>通知偏好</h3><div className="preference-list">{([{ key: 'taskAssigned', label: '任务分配通知' }, { key: 'reviewResult', label: '审核结果通知' }, { key: 'doctorComments', label: '医生评论与回复通知' }, { key: 'systemMessages', label: '系统消息通知' }] as const).map((item) => <label key={item.key}><span>{item.label}</span><Switch value={notificationPreferences[item.key]} aria-checked={notificationPreferences[item.key]} onChange={(value) => onNotificationPreferencesChange({ ...notificationPreferences, [item.key]: value })} /></label>)}</div></div></section>}
  </main></div>
  <Dialog visible={avatarVisible} header="更换头像" width={460} footer={<div className="settings-dialog-actions"><Button variant="outline" onClick={closeAvatar}>取消</Button><Button theme="primary" disabled={!avatarFileName || Boolean(avatarError)} onClick={confirmAvatar}>确认更换</Button></div>} onClose={closeAvatar}><div className="avatar-upload"><img src={avatarPreview} alt="头像预览" /><div><Button variant="outline" onClick={() => avatarInputRef.current?.click()}>选择本地图片</Button><span>支持 JPG、PNG、WebP，文件不超过 2 MB。</span>{avatarFileName && <strong>{avatarFileName}</strong>}</div><input ref={avatarInputRef} className="avatar-file-input" type="file" accept="image/jpeg,image/png,image/webp" onClick={(event) => { event.currentTarget.value = '' }} onChange={(event) => handleAvatarFile(event.target.files?.[0])} />{avatarError && <p className="settings-error" role="alert">{avatarError}</p>}</div></Dialog>
  <Dialog visible={verificationVisible} header="实名认证" width={520} footer={<div className="settings-dialog-actions"><Button variant="outline" onClick={closeVerification}>取消</Button><Button theme="primary" disabled={!verificationMethod} onClick={requestVerificationSession}>获取认证二维码</Button></div>} onClose={closeVerification}><div className="verification-panel"><ol className="verification-steps"><li>选择认证方式</li><li>使用对应 App 扫码</li><li>确认认证结果</li></ol><div className="verification-methods"><button type="button" className={verificationMethod === 'alipay' ? 'verification-method verification-method-active' : 'verification-method'} aria-pressed={verificationMethod === 'alipay'} onClick={() => { setVerificationMethod('alipay'); setVerificationError('') }}><UserSafetyIcon size={20} /><span><strong>支付宝实名认证</strong><small>使用支付宝扫码完成实名核验</small></span></button><button type="button" className={verificationMethod === 'wechat' ? 'verification-method verification-method-active' : 'verification-method'} aria-pressed={verificationMethod === 'wechat'} onClick={() => { setVerificationMethod('wechat'); setVerificationError('') }}><UserSafetyIcon size={20} /><span><strong>微信实名认证</strong><small>使用微信扫码完成实名核验</small></span></button></div><p className="verification-privacy">认证过程由第三方认证服务完成，CliniVol 不在当前页面采集身份证照片或人脸影像。</p>{verificationError && <p className="settings-error" role="alert">{verificationError}</p>}</div></Dialog>
  <Dialog visible={passwordVisible} header="修改密码" width={480} footer={<div className="settings-dialog-actions"><Button variant="outline" onClick={closePassword}>取消</Button><Button theme="primary" onClick={validatePassword}>确认修改</Button></div>} onClose={closePassword}><div className="password-form"><label><span>原密码</span><Input type="password" value={passwords.current} onChange={(value) => setPasswords((draft) => ({ ...draft, current: String(value) }))} placeholder="请输入原密码" /></label><label><span>新密码</span><Input type="password" value={passwords.next} onChange={(value) => setPasswords((draft) => ({ ...draft, next: String(value) }))} placeholder="至少 8 位，包含字母和数字" /></label><label><span>确认新密码</span><Input type="password" value={passwords.confirm} onChange={(value) => setPasswords((draft) => ({ ...draft, confirm: String(value) }))} placeholder="请再次输入新密码" /></label>{passwordError && <p className="settings-error" role="alert">{passwordError}</p>}<p className="security-note">密码修改仅在验证当前密码并通过安全策略后生效。</p></div></Dialog></div>
}

function SettingField({ label, value, hint, editable = false, onChange }: { label: string; value: string; hint?: string; editable?: boolean; onChange?: (value: string) => void }) {
  return <label className="setting-field"><span>{label}</span>{editable ? <Input value={value} placeholder="未填写" onChange={(next) => onChange?.(String(next))} /> : <div className="setting-readonly"><strong>{value || '未填写'}</strong>{hint && <small>{hint}</small>}</div>}</label>
}



export default App
