import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { Alert, Button, Checkbox, Dialog, MessagePlugin } from 'tdesign-react'
import { ChevronLeftIcon, ChevronRightIcon } from '../design-system/tdesign'
import type { Task } from '../App'
import { historicalResultLabel } from '../review/submissionDisplay'
import type { ReviewPresentation } from '../review/types'
import { useCadPanels } from '../cad/useCadPanels'
import FeaReport from './FeaReport'
import type { FieldDraft } from './FeaReportFields'
import { fileUrl, useFeaProject, type FeaState } from './useFeaProject'
import ResultControls, { useComparison } from './FeaResultControls'
import FeaViewport from './FeaViewport'
import { FeaTools, type Pane, type Nav } from './FeaTools'
import FeaTree, { Collapse } from './FeaTree'
import FeaNewAnalysis from './FeaNewAnalysis'
import { analysisAvailable, analysisName } from './analysisTypes.mjs'
import { localTestToolsEnabled } from '../professional/localTestTools'
import FeaInspector, { status, prerequisites } from './FeaInspector'
import type { AnalysisSummary, ViewProps, Config, Project, Tool, Display, Hit, JobAction, LocalSession } from './types'
import '../cad/cad.css'
import './fea.css'

type Props = {
  pendingStep?: { current: Nav | undefined }
  onEditStep?: (step: Nav) => void
  task?: Task
  loadModel?: () => void
  localSession?: LocalSession
  closeLocal?: () => void
  importing?: boolean
  presentation?: ReviewPresentation
  reviewing?: boolean
  doctorReview?: boolean
  panel?: ReactNode
  count?: number
  onToggleReview?: () => void
  blocked?: boolean
  onDraft?: (dirty: boolean) => void
  onSubmitted?: () => void
  openSubmitted?: (pane: Pane) => void
  initialPane?: Pane
  returnToProject?: () => void
  submitRequest?: number
}
const panelOptions = {
  storageKey: 'clinivol-fea-panel-layout',
  left: 224,
  right: 304,
  labels: ['调整分析树宽度', '调整分析属性宽度'] as [string, string],
}
export default function FeaWorkspace(props: Props) {
  const state = useFeaProject(
    props.task, props.presentation?.result, props.localSession, !!(props.returnToProject || props.onEditStep),
  )
  const comparison = useComparison()
  const handledSubmit = useRef(0)
  if (!state.project)
    return (
      <div className="fea-loading" role="status">
        {state.error ? (
          <Alert
            theme="error"
            message={state.error}
            operation={
              props.localSession && props.loadModel && state.error.includes('本地测试已结束') ? (
                <Button variant="text" onClick={props.loadModel}>重新载入模型</Button>
              ) : (
                <Button variant="text" onClick={state.reload}>重试</Button>
              )
            }
          />
        ) : (
          <span>正在加载分析工程…</span>
        )}
        {state.error && props.closeLocal && (
          <Button variant="text" onClick={props.closeLocal}>
            移除模型
          </Button>
        )}
        {props.returnToProject && (
          <Button variant="text" onClick={props.returnToProject}>
            {props.panel ? '关闭审核意见' : '返回分析工程'}
          </Button>
        )}
      </div>
    )
  return (
    <Editor comparison={comparison} key={state.editorKey} {...props} state={state} p={state.project} handledSubmit={handledSubmit} />
  )
}

function Editor({
  comparison,
  task,
  localSession,
  closeLocal,
  loadModel,
  importing,
  onDraft,
  presentation: requested,
  reviewing = false,
  doctorReview = false,
  panel,
  onToggleReview,
  count,
  blocked,
  onSubmitted,
  openSubmitted,
  initialPane,
  pendingStep,
  onEditStep,
  returnToProject,
  submitRequest,
  handledSubmit,
  state,
  p,
}: Props & { comparison: ReturnType<typeof useComparison>; state: FeaState; p: Project; handledSubmit: { current: number } }) {
  // The panel follows the click immediately. Only bind marks and links to a matching archive.
  const loaded = state.loadedResult
  const switching = !!requested && (!loaded ||
    requested.result.id !== loaded.id || requested.result.version !== loaded.version)
  let presentation = requested
  if (switching && requested) {
    presentation = loaded ? {
      ...requested,
      result: loaded,
      spatial: { ...requested.spatial, placing: false, marks: [], selectedId: null },
    } : undefined
  }
  const panels = useCadPanels(panelOptions)
  const { writable, canChangeCase, active, busy, setError, job } = state
  const localId = localSession?.taskId
  // The submitted cloud and the analysis tree's solver results share a pane.
  function paneNav(next: Nav): Nav {
    return (reviewing || presentation?.result) && (next.pane === 'report' || next.pane === 'results')
      ? { ...next, id: 'submitted' }
      : next
  }
  const [nav, setNav] = useState<Nav>(() => {
    const pane = initialPane || (reviewing && p.report ? 'report' : active ? 'log' : p.solution ? 'results' : 'case')
    return paneNav({ pane })
  })
  const [tool, setTool] = useState<Tool>('select'),
    [faces, setFaces] = useState<number[]>([]),
    [hidden, hide] = useState<string[]>([])
  const [hit, setHit] = useState<Hit | null>(null),
    [showBC, show] = useState(!p.solution),
    [deform, setDeform] = useState(0)
  const [outline, setOutline] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [mode, display] = useState<Display>(p.solution ? 'stress' : 'geometry')
  const [projection, project] = useState<ViewProps['projection']>('orthographic'),
    [command, send] = useState<ViewProps['command']>()
  const [dirty, edit] = useState(false),
    [failed, fail] = useState(false),
    [reset, setReset] = useState(0)
  const [deleting, setDeleting] = useState<AnalysisSummary>()
  const [creating, setCreating] = useState(false)
  const [reportEdit, setReportEdit] = useState<FieldDraft>()
  const [confirm, ask] = useState(false),
    [report, checkReport] = useState(true),
    [data, checkData] = useState(true)
  const [dismiss, dismissError] = useState(''),
    [queue, queueMesh] = useState(false)
  const workspaceId = task?.id || 'fea-local'
  const latest = localId ? undefined : task?.submissions?.at(-1),
    version = state.localVersion || presentation?.result.version || (latest?.isFea ? latest.version : undefined)
  const view = mode === 'mesh' ? (!p.mesh ? 'geometry' : mode) : mode !== 'geometry' && !p.solution ? 'geometry' : mode
  const c = p.config,
    draft = !analysisAvailable(c.analysisType),
    area = ['load', 'support'].includes(nav.pane),
    locked = active || busy || queue
  // Avoid rebuilding the mesh face map on every pointer move, keystroke or status poll.
  const checks = useMemo(() => prerequisites(p), [p.check, p.mesh, p.config])
  const missing = checks.filter(([ok]) => !ok)
  const solveReason = dirty
    ? '请先应用或取消当前修改。'
    : missing.length
      ? '请先完成' + missing.map(([, name]) => name).join('、')
      : ''
  useEffect(() => {
    onDraft?.(dirty || busy)
  }, [dirty, busy, onDraft])
  const activePanel = presentation?.panel || panel
  const reason = dirty
    ? '请先应用或取消当前修改。'
    : locked
      ? '请等待当前操作完成。'
      : blocked
        ? '请先处理审核意见。'
        : p.returnedSolution
          ? '请重新求解并生成报告后提交。'
          : draft
            ? '该分析类型暂不支持求解。'
            : p.stale
              ? '请重新求解。'
              : !p.solution
                ? '请完成求解。'
                : !p.report
                  ? '请生成分析报告。'
                  : ''
  const trigger = (key: NonNullable<ViewProps['command']>['key'], objectId?: string, selection?: number[]) =>
    send((prev) => ({ seq: (prev?.seq || 0) + 1, key, objectId, faces: selection }))
  const reveal = (id = c.objectId) => hide((prev) => prev.filter((o) => o !== id))
  const canLeave = () => {
    if (!dirty && !state.lock.current) return true
    setError(reportEdit ? '请先保存或取消报告编辑。' : dirty ? '请先应用或取消当前修改。' : '正在保存，请稍候。')
    panels.toggle('right', true)
    return false
  }
  useEffect(() => {
    if (!canChangeCase) return
    function guard(event: Event) {
      const d = (event as CustomEvent<{ checks: Promise<boolean>[]; errors?: string[]; taskIds?: string[] }>).detail
      if (!d || (d.taskIds && !d.taskIds.includes(workspaceId))) return
      const ok = canLeave()
      if (!ok) d.errors?.push('请先完成有限元参数编辑。')
      d.checks.push(Promise.resolve(ok))
    }
    function unload(e: BeforeUnloadEvent) {
      if (dirty || state.lock.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    const events = [
      'clinivol-fea-before-leave',
      'clinivol-before-account-change',
      'clinivol-workspace-save-before-switch',
    ]
    events.forEach((event) => window.addEventListener(event, guard))
    window.addEventListener('beforeunload', unload)
    return () => {
      events.forEach((event) => window.removeEventListener(event, guard))
      window.removeEventListener('beforeunload', unload)
    }
  }, [dirty, !!reportEdit, canChangeCase, workspaceId])
  function resetForm() {
    edit(false)
    fail(false)
    setError('')
    setFaces([])
    setTool('select')
    setHit(null)
    setReset((n) => n + 1)
  }
  function navigate(next: Nav, fromTree = false) {
    setPlaying(false)
    if (writable && !p.check?.valid && ['material', 'load', 'support'].includes(next.pane)) {
      navigate({ pane: 'check' })
      setError(p.check?.message || '请先完成所选实体的几何检查。')
      return
    }
    setNav(fromTree ? next : paneNav(next))
    panels.toggle('right', true)
    setHit(null)
    setError('')
    setTool('select')
    setFaces([])
    setDeform(0)
    const { pane, id } = next
    if (pane === 'object') {
      reveal(id)
      display('geometry')
      if (fromTree && (nav.pane !== 'object' || nav.id !== id)) trigger('focus', id)
      return
    }
    if (pane === 'case' || pane === 'material') trigger('focus', c.objectId)
    if (pane === 'verify') {
      display('geometry')
      show(true)
      reveal()
      trigger('focus', c.objectId)
    }
    if (pane === 'mesh') {
      display(p.mesh ? 'mesh' : 'geometry')
      reveal()
    }
    if (pane === 'results') {
      display(p.solution ? 'stress' : 'geometry')
      show(false)
      reveal()
    }
    if (['case', 'material', 'check', 'load', 'support', 'settings'].includes(pane)) {
      display('geometry')
      show(true)
      reveal()
    }
    if (pane === 'load' || pane === 'support') {
      const record = (pane === 'load' ? c.loads : c.supports).find((l) => l.id === id)
      setFaces(record?.faces || (!area ? faces : []))
      if (!id && !area && faces.length) edit(true)
      if (writable && !active) setTool('region')
      if (record) trigger('focus', c.objectId, record.faces)
    }
  }
  const select = (next: Nav, fromTree = true) => {
    if (!canLeave()) return
    if (onEditStep && next.id !== 'submitted') {
      panels.inspect()
      onEditStep(next)
      return
    }
    if (next.id === 'submitted' && openSubmitted) {
      panels.inspect()
      openSubmitted(next.pane)
      return
    }
    navigate(next, fromTree)
  }
  const reportOpen = nav.pane === 'report' && p.report
  const deselect = () => {
    if (dirty || state.lock.current || tool !== 'select') return
    if (nav.pane === 'object') setNav({ pane: 'info' })
    if (hit) {
      setHit(null)
      trigger('clear')
    }
  }
  useEffect(() => {
    if (confirm || reportOpen || activePanel || creating || deleting) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || !panels.bodyRef.current?.getClientRects().length) return
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable=true],[role=dialog]')) return
      if (tool !== 'select') {
        // Keep any unapplied load/support parameters when ending the picking gesture.
        setTool('select')
        setHit(null)
        if (nav.pane === 'measure') setNav({ pane: 'info' })
      } else deselect()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  })
  const start = (action: JobAction) => {
    if (action === 'solve' && missing.length) {
      navigate({ pane: 'verify' })
      setError(missing[0][2])
      return
    }
    navigate({ pane: 'log' })
    dismissError('')
    void state.run(action)
  }
  useEffect(() => {
    if (queue && !busy) {
      queueMesh(false)
      start('mesh')
    }
  }, [queue, busy])
  const lastJob = useRef(active ? '' : job?.id)
  useEffect(() => {
    if (presentation || !job || active || lastJob.current === job.id) return
    lastJob.current = job.id
    if (job.status === 'completed') {
      if (job.action === 'report' && reportEdit) {
        setReportEdit(undefined)
        edit(false)
        void MessagePlugin.success('报告已更新')
      }
      const pane: Pane = ({ solve: 'results', mesh: 'mesh', check: 'check', report: 'report' } as const)[job.action]
      navigate({ pane })
      if (pane === 'results') trigger('focus', c.objectId)
    }
  }, [job?.id, job?.status])
  const spatial = presentation?.spatial
  const field = view === 'stress' || view === 'displacement' ? view : undefined
  const animating = !!(playing && field && deform && !spatial && nav.pane === 'results' && !hidden.includes(c.objectId))
  const selected = spatial?.marks.find((m) => m.id === spatial.selectedId)?.anchor
  const shownId = presentation && presentation.result.id + ':' + presentation.result.version
  const previousResult = useRef(shownId)
  useLayoutEffect(() => {
    if (switching) return
    const changed = previousResult.current !== shownId
    previousResult.current = shownId
    if (changed) {
      hide([])
      setOutline(false)
      show(false)
    }
    if (pendingStep?.current && writable) {
      const next = pendingStep.current
      pendingStep.current = undefined
      navigate(next, true)
      return
    }
    if (changed && !selected) {
      const pane = presentation ? initialPane || (p.report ? 'report' : 'results')
        : active ? 'log' : p.solution ? 'results' : 'case'
      navigate({ pane })
    }
    const anchor = selected
    if (!anchor) return
    if (anchor.kind === 'fea') {
      navigate({ pane: anchor.feaField })
      if (anchor.feaField === 'conditions') {
        const frame = requestAnimationFrame(() =>
          panels.bodyRef.current?.querySelector('.fea-section[data-linked=true]')?.scrollIntoView({ block: 'nearest' }),
        )
        return () => cancelAnimationFrame(frame)
      }
    } else if (anchor.kind === 'model') {
      navigate({ pane: anchor.feaField === 'geometry' ? 'conditions' : 'results' })
      display(anchor.feaField || 'geometry')
      reveal(anchor.objectId)
    }
  }, [spatial?.focusRequest, spatial?.selectedId, switching, shownId, pendingStep, writable])
  function openSubmit() {
    if (reason) {
      setError(reason)
      return
    }
    checkData(true)
    checkReport(true)
    ask(true)
  }
  useEffect(() => {
    if (submitRequest && writable && handledSubmit.current !== submitRequest) {
      handledSubmit.current = submitRequest
      openSubmit()
    }
  }, [submitRequest])
  const onFaces = (next: number[]) => {
    setFaces(next)
    if (area && writable) {
      edit(true)
      setError('')
    }
  }
  function choose(key: string) {
    if (key === 'outline' || key === 'animate') {
      reveal()
      setHit(null)
      trigger('clear')
      if (key === 'outline') setOutline(!outline)
      else {
        setTool('select')
        show(false)
        setPlaying(!animating)
      }
      return
    }
    if (['geometry', 'grid', 'bc', 'generate', 'submit'].includes(key)) setPlaying(false)
    if (
      reportOpen &&
      [
        'fit',
        'iso',
        'front',
        'back',
        'top',
        'bottom',
        'left',
        'right',
        'projection',
        'bc',
        'show',
        'clear',
        'region',
        'face',
      ].includes(key)
    )
      setNav(paneNav({ pane: 'results' }))
    if (key === 'cancel') {
      void state.cancel()
      return
    }
    if (['fit', 'iso', 'front', 'back', 'top', 'bottom', 'left', 'right'].includes(key)) {
      trigger(key as NonNullable<ViewProps['command']>['key'])
      return
    }
    if (key === 'projection') {
      project(projection === 'orthographic' ? 'perspective' : 'orthographic')
      return
    }
    if (key === 'bc') {
      show(!showBC)
      return
    }
    if (key === 'show') {
      hide([])
      trigger('fit')
      return
    }
    if (key === 'clear') {
      onFaces([])
      trigger('clear')
      return
    }
    if (key === 'region' || key === 'face') {
      display('geometry')
      reveal()
      setTool(key)
      setHit(null)
      return
    }
    if (!canLeave()) return
    if (reportOpen && ['geometry', 'grid'].includes(key)) setNav({ pane: 'info' })
    if (key === 'geometry' || key === 'grid') {
      display(key === 'geometry' ? 'geometry' : 'mesh')
      setTool('select')
      setHit(null)
      setDeform(0)
      return
    }
    if (key === 'submit') {
      openSubmit()
      return
    }
    if (key === 'solve' || key === 'check' || key === 'generate' || key === 'retry') {
      start(key === 'retry' ? job!.action : key === 'generate' ? 'report' : key)
      return
    }
    if (key === 'probe' || key === 'stress' || key === 'displacement' || key === 'deform') {
      if (!p.solution) return
      const field =
        key === 'stress' || key === 'displacement' ? key : mode === 'displacement' ? 'displacement' : 'stress'
      navigate({ pane: 'results', locate: key })
      display(field)
      if (key === 'probe' ? tool !== 'probe' : tool === 'probe') setTool('probe')
      trigger('clear')
      if (key === 'deform' && deform) setOutline(false)
      setDeform(key === 'deform' ? (deform ? 0 : 1) : deform)
      return
    }
    if (key === 'distance' || key === 'angle') {
      navigate({ pane: 'measure' })
      setTool(key)
      return
    }
    if (key === 'select') {
      navigate({ pane: view === 'stress' || view === 'displacement' ? 'results' : 'case' })
      return
    }
    navigate({ pane: key as Pane })
  }
  const apply = async (next: Config, conditionId?: string) => {
    if (busy || active) return
    // Removing a saved condition also changes the config without a preceding field edit.
    if ((dirty || area) && !(await state.save(next))) {
      fail(true)
      return
    }
    resetForm()
    if (nav.pane === 'mesh') {
      queueMesh(true)
      return
    }
    if (area) {
      const records = nav.pane === 'load' ? next.loads : next.supports
      const saved = records.find((record) => record.id === conditionId)
      if (saved) {
        setNav({ pane: nav.pane, id: saved.id })
        setFaces(saved.faces)
        setTool(tool === 'face' ? 'face' : 'region')
      } else {
        setNav({ pane: 'case' })
      }
      show(true)
    }
    if (c.objectId !== next.objectId) {
      hide([])
      display('geometry')
      trigger('focus', next.objectId)
    }
  }
  const changeHistory = async (action: () => Promise<boolean>) => {
    if (await action()) {
      resetForm()
      navigate({ pane: 'case' })
      hide([])
      trigger('fit')
    }
  }
  const warning = job?.error || (!p.check?.valid && p.check?.message) || ''
  const message = state.error || (dismiss !== warning ? warning : '')
  const savedAt = p.updatedAt || localSession?.importedAt
  return (
    <div
      className="cad-editor fea-editor"
      data-task-id={workspaceId}
      data-cad-version={p.source.version}
      data-revision={p.revision}
    >
      <FeaTools
        local={!!localId}
        draftType={draft ? analysisName(c.analysisType) : undefined}
        runningJob={active ? job?.action : undefined}
        solveReason={solveReason}
        stale={!!p.stale}
        hasReport={!!p.report}
        pane={nav.pane}
        choose={choose}
        disabled={locked || !!reportEdit}
        readOnly={!writable}
        reviewing={reviewing}
        doctorReview={doctorReview}
        hasMesh={!!p.mesh}
        hasResults={!!p.solution}
        projection={projection}
        display={view}
        tool={tool}
        showBC={showBC}
        deform={deform}
        undo={state.undo && !dirty ? () => void changeHistory(state.undo!) : undefined}
        redo={state.redo && !dirty ? () => void changeHistory(state.redo!) : undefined}
        saveState={(busy && !confirm) || (active && reportEdit) ? 'saving' : failed ? 'failed' : dirty ? 'unsaved' : savedAt ? 'saved' : 'unchanged'}
        savedAt={savedAt}
        submitReason={reason}
        historicalLabel={historicalResultLabel(presentation?.result, latest)}
        reviewOpen={!!activePanel}
        count={count ?? presentation?.comments.length ?? 0}
        toggleReview={
          onToggleReview
            ? () => {
                if (canLeave()) onToggleReview()
              }
            : undefined
        }
      />
      <div
        data-reviewable={!!onToggleReview}
        data-linked-conditions={selected?.kind === 'fea' && selected.feaField === 'conditions' && nav.pane === 'conditions'}
        ref={panels.bodyRef}
        className={'cad-body' + (panels.resizing ? ' cad-body-resizing' : '')}
        style={
          {
            '--cad-left-width': panels.leftWidth + 'px',
            '--cad-right-width': panels.rightWidth + 'px',
          } as CSSProperties
        }
      >
        <aside className="cad-tree-panel" hidden={!panels.layout.leftOpen}>
          <FeaTree
            submissionOnly={doctorReview}
            checks={checks}
            local={!!localId}
            onNew={
              canChangeCase
                ? () => {
                    if (!canLeave() || locked) return
                    setError('')
                    setCreating(true)
                  }
                : undefined
            }
            submitted={localSession?.submitted}
            onDelete={canChangeCase ? (item) => {
              if (locked || !canLeave() || localSession?.submitted(item.caseId)) return
              setError('')
              setDeleting(item)
            } : undefined}
            onActivate={(targetId) => {
              if (canChangeCase && !locked && canLeave()) {
                panels.inspect()
                void state.changeCase({ operation: 'activate', targetId })
              }
            }}
            removeModel={
              closeLocal &&
              (() => {
                if (canLeave() && !locked) closeLocal()
              })
            }
            loadModel={
              loadModel &&
              (() => {
                if (canLeave() && !locked) loadModel()
              })
            }
            importDisabled={locked || importing}
            project={p}
            nav={nav.pane === 'conditions' && !reviewing && presentation ? { pane: 'results', id: 'submitted' } : nav}
            version={version}
            final={!localId && task?.status === '已完成' && (!latest || latest.version === version)}
            hidden={hidden}
            toggle={(id) => {
              setPlaying(false)
              setHit(null)
              hide((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : prev.concat(id)))
            }}
            select={select}
            close={() => panels.toggle('left', false)}
          />
        </aside>
        <div
          className="panel-resizer cad-panel-resizer cad-resizer-left"
          hidden={!panels.layout.leftOpen && panels.resizing !== 'left'}
          {...panels.resizerProps('left')}
        >
          <span />
        </div>
        <section className="fea-center">
          <FeaViewport
            objects={p.objects}
            config={c}
            hidden={hidden}
            mesh={p.mesh}
            solution={p.solution}
            display={view}
            tool={tool}
            faces={faces}
            showBC={showBC}
            projection={projection}
            deform={deform}
            outline={!!(field && deform && outline)}
            animating={animating}
            colorRange={field && !presentation?.result ? comparison.ranges[field] : undefined}
            legendActions={field && p.solution && p.mesh && !presentation?.result && !reportOpen && !p.stale
              ? <ResultControls key={field} project={p} field={field} comparison={comparison} />
              : undefined}
            review={spatial}
            command={command}
            onObject={(id) => id ? select({ pane: 'object', id }, false) : deselect()}
            onFaces={(next) => {
              panels.inspect()
              onFaces(next)
            }}
            onHit={(value) => {
              setHit(value)
              if (value) {
                panels.toggle('right', true)
                if (tool === 'probe' || (tool === 'select' && (view === 'stress' || view === 'displacement')))
                  setNav(paneNav({ pane: 'results' }))
              }
            }}
          />
          {p.report && (reportOpen || spatial) && (
            <FeaReport
              key={spatial ? 'review' : p.caseId}
              open={!!reportOpen}
              url={fileUrl(p.taskId, 'report', presentation?.result, undefined, !!localId, p.caseId) + '&hash=' + p.report.fileHash}
              review={spatial}
              editor={writable && !reviewing && !presentation && p.solution && !p.stale && p.reportFields ? {
                values: p.reportFields,
                draft: reportEdit,
                busy: locked,
                change: (next) => {
                  setError('')
                  dismissError(warning)
                  setReportEdit(next)
                  edit(!!next)
                },
                save: ({ key, value }) => {
                  dismissError('')
                  void state.updateReport({ [key]: value })
                },
              } : undefined}
              close={() => navigate({ pane: 'results' })}
            />
          )}
          {returnToProject && !activePanel && (
            <Button className="fea-return" variant="outline" onClick={returnToProject}>
              返回分析工程
            </Button>
          )}
          {switching && !state.error && (
            <span className="fea-switching" role="status">正在定位…</span>
          )}
          {message && !creating && !confirm && (
            <Alert
              className="fea-warning"
              theme="error"
              message={message}
              operation={switching ? <Button variant="text" onClick={state.reload}>重试</Button> : undefined}
              close={!switching}
              onClose={() => {
                setError('')
                dismissError(warning)
              }}
            />
          )}
          {!panels.layout.leftOpen && (
            <button
              className="panel-edge-handle panel-edge-handle-left"
              aria-label="展开模型树"
              onClick={() => panels.toggle('left', true)}
            >
              <ChevronRightIcon size={16} />
            </button>
          )}
          {!panels.layout.rightOpen && (
            <button
              className="panel-edge-handle panel-edge-handle-right"
              aria-label="展开属性"
              onClick={() => panels.toggle('right', true)}
            >
              <ChevronLeftIcon size={16} />
            </button>
          )}
        </section>
        <div
          className="panel-resizer cad-panel-resizer cad-resizer-right"
          hidden={!panels.layout.rightOpen && panels.resizing !== 'right'}
          {...panels.resizerProps('right')}
        >
          <span />
        </div>
        <aside className="cad-inspector" hidden={!panels.layout.rightOpen}>
          <header className="cad-panel-header">
            <h2>属性</h2>
            <Collapse label="属性" close={() => panels.toggle('right', false)} />
          </header>
          <FeaInspector
            key={nav.pane + (nav.id || '')}
            project={p}
            checks={checks}
            nav={nav}
            busy={busy}
            active={active}
            local={!!localId}
            orderNo={task?.businessNo || task?.orderNo}
            writable={writable}
            presentation={presentation}
            display={view}
            tool={tool}
            hit={hit}
            deform={deform}
            outline={outline}
            animating={animating}
            locate={(extreme) => {
              setPlaying(false)
              reveal()
              setTool('select')
              display(extreme.endsWith('Stress') ? 'stress' : 'displacement')
              send(prev => ({ seq: (prev?.seq || 0) + 1, key: 'extreme', extreme }))
            }}
            setDeform={(value) => {
              setPlaying(false)
              reveal()
              if (value !== deform) setHit(null)
              if (!value) setOutline(false)
              setDeform(value)
            }}
            faces={faces}
            dirty={dirty}
            reset={reset}
            change={() => {
              edit(true)
              fail(false)
              setError('')
            }}
            error={setError}
            apply={apply}
            cancel={() => {
              resetForm()
              navigate({ pane: 'case' })
            }}
            choose={choose}
          />
        </aside>
        {activePanel}
      </div>
      <footer className="workspace-status cad-status">
        <div className="cad-status-left">
          <span>{status(p)}</span>
          {!!faces.length && <span>已选 {faces.length} 面</span>}
        </div>
        <span className="cad-mouse-hint">
          {spatial?.placing
            ? reportOpen
              ? '单击报告中的位置添加建议'
              : nav.pane === 'conditions'
                ? '单击模型表面或选择计算条件中的「在此建议」'
                : '单击模型表面添加建议'
            : reportOpen
              ? '分析报告 · PDF'
              : animating
                ? '静力变形演示 · 右键旋转 · 中键平移 · 滚轮缩放'
              : tool === 'probe'
                ? '悬停预览 · 单击固定读数 · 再点结果查询退出'
                : tool === 'region' || tool === 'face'
                  ? '单击选面 · 再次单击取消 · 右键旋转 · 滚轮缩放'
                  : '左键选择 · 右键旋转 · 中键平移 · 滚轮缩放'}
        </span>
        <div className="cad-status-right">
          <span>mm · N · MPa</span>
          <span>{projection === 'orthographic' ? '正交视图' : '透视视图'}</span>
        </div>
      </footer>
      {deleting && (
        <Dialog
          visible
          header="删除分析"
          width={420}
          body={<>
            {state.error && <Alert theme="error" message={state.error} />}
            <div style={{ overflowWrap: 'anywhere' }}>
              确认删除「{deleting.name}」及其计算结果和报告？此操作无法撤销。原始模型和其他分析将保留。
            </div>
          </>}
          confirmBtn={{ content: '删除', theme: 'danger', loading: busy, disabled: active || !canChangeCase }}
          cancelBtn={{ content: '取消', disabled: busy }}
          onClose={() => {
            if (busy) return
            setDeleting(undefined)
            setError('')
          }}
          onConfirm={async () => {
            const targetId = deleting.caseId
            if (locked || !canLeave() || localSession?.submitted(targetId)) return
            if (await state.changeCase({ operation: 'delete', targetId })) {
              if (comparison.reference?.caseId === targetId) comparison.pin(undefined)
              setDeleting(undefined)
            }
          }}
        />
      )}
      {creating && <FeaNewAnalysis state={state} close={() => setCreating(false)} />}
      {writable && (
        <Dialog
          header="确认提交成果"
          width={480}
          visible={confirm}
          onClose={() => {
            if (!busy) ask(false)
          }}
          cancelBtn={{ content: '取消', disabled: busy }}
          confirmBtn={{ tag: 'button', content: '确认提交审核', loading: busy, disabled: !!reason || !report || !data }}
          onConfirm={async () => {
            if (busy || reason || !report || !data) return
            if (await state.submit()) {
              ask(false)
              if (localTestToolsEnabled && localSession) {
                void MessagePlugin.success('已提交模拟审核')
              } else {
                void MessagePlugin.success('已提交审核')
                onSubmitted?.()
              }
            }
          }}
        >
          {state.error && <Alert theme="error" message={state.error} />}
          <div className="fea-submit">
            <span>
              {localTestToolsEnabled && localSession
                ? '本次仅模拟提交，当前分析将变为只读，不会发送给审核人。'
                : '所选分析成果将生成正式审核版本并提交审核。'}
            </span>
            <Checkbox checked={report} onChange={checkReport}>
              静力分析报告
            </Checkbox>
            <Checkbox checked={data} onChange={checkData}>
              应力与位移结果
            </Checkbox>
          </div>
        </Dialog>
      )}
    </div>
  )
}
