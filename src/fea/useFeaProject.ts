import { useCallback, useEffect, useRef, useState } from 'react'
import { localTestToolsEnabled } from '../professional/localTestTools'
import { unifiedRequest } from '../business/unifiedClient'
import { usePreparedInputs } from '../business/prepareDesign'
import type { ResultRef } from '../business/SharedResultPreview'
import type { Task } from '../App'
import type { CaseAction, Config, FeaJob, Project, JobAction, LocalSession, ReportFields } from './types'

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : '无法连接计算服务，请重试。')
export const running = (job?: FeaJob | null) => job?.status === 'preparing' || job?.status === 'running'
function prefix(local: boolean) {
  return localTestToolsEnabled && local ? 'fea-local-' : 'fea-'
}
export function fileUrl(
  taskId: string,
  kind: 'report' | 'data',
  result?: ResultRef,
  historyId?: string,
  local = false,
  caseId?: string,
) {
  const q = new URLSearchParams({ taskId, kind })
  if (!result && caseId) q.set('caseId', caseId)
  if (result) {
    q.set('resultId', result.id)
    q.set('version', result.version)
  }
  if (historyId) q.set('historyId', historyId)
  return '/api/admin/business/' + prefix(local) + 'file?' + q
}
export function useFeaProject(task: Task | undefined, result?: ResultRef, local?: LocalSession, keepWorking = false) {
  const localId = local?.taskId
  const taskId = localId || task?.id || ''
  const prepared = usePreparedInputs(localId ? undefined : task?.id)?.fea
  const api = prefix(!!localId)
  const query = new URLSearchParams({
    taskId,
    ...(result ? { resultId: result.id, version: result.version } : {}),
  }).toString()
  // Keep the live analysis mounted while navigating immutable review versions.
  const [archive, setArchive] = useState<{ result: ResultRef; project: Project }>()
  const [working, setProject] = useState<Project>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const loadedResult = result ? archive?.result : undefined
  const project = result && archive ? archive.project : working
  const [retry, setRetry] = useState(0),
    [connection, setConnection] = useState('')
  const history = useRef<{ prev: Config[]; next: Config[] }>({ prev: [], next: [] })
  const lock = useRef(false),
    generation = useRef(0)
  const reload = useCallback(() => setRetry((n) => n + 1), [])
  useEffect(() => {
    const token = ++generation.current
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 60_000)
    setError('')
    setConnection('')
    if (!result) setArchive(undefined)
    const workingQuery = new URLSearchParams({ taskId }).toString()
    const fetchProject = (params: string) =>
      prepared && !retry && params === workingQuery
        ? Promise.resolve(prepared)
        : unifiedRequest<Project>(api + 'project?' + params, undefined, { signal: controller.signal })
    // A notification can open a review before the initial working request finishes.
    const needsWorking = keepWorking && result && !working && task && ['进行中', '审核退回'].includes(task.status)
    const ready = needsWorking
      ? fetchProject(workingQuery).then((p) => {
          if (token === generation.current) setProject(p)
        })
      : Promise.resolve()
    ready.then(() => fetchProject(query))
      .then((p) => {
        if (token !== generation.current) return
        if (result) setArchive({ result, project: p })
        else setProject((prev) =>
          prev?.revision === p.revision && prev.job?.status === p.job?.status &&
          JSON.stringify(prev.materialOptions) === JSON.stringify(p.materialOptions) ? prev : p,
        )
      })
      .catch((e) => {
        if (token === generation.current)
          setError(controller.signal.aborted ? '分析工程加载超时，请重试。' : errorMessage(e))
      })
      .finally(() => window.clearTimeout(timeout))
    return () => {
      generation.current++
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [api, query, retry])
  const job = project?.job,
    active = running(job)
  useEffect(() => {
    if (!active || result || !job) return
    let disposed = false,
      timer: number
    async function tick() {
      try {
        const { job: next } = await unifiedRequest<{ job?: FeaJob }>(api + 'status?' + new URLSearchParams({ taskId }))
        if (disposed) return
        setConnection('')
        if (next?.id !== job?.id || !running(next)) {
          const latest = await unifiedRequest<Project>(api + 'project?' + query)
          if (disposed) return
          if (project && latest.job?.id === job?.id && latest.job?.action === 'report' && latest.job.status === 'completed' &&
            (project.config.purpose !== latest.config.purpose || project.config.notes !== latest.config.notes)) {
            history.current = { prev: [...history.current.prev.slice(-29), project.config], next: [] }
          }
          setProject(latest)
          if (!running(latest.job)) return
        } else setProject((p) => (p?.job?.id === next?.id ? { ...p!, job: next } : p))
      } catch (e) {
        if (!disposed) setConnection(errorMessage(e))
      }
      if (!disposed) timer = window.setTimeout(tick, 750)
    }
    timer = window.setTimeout(tick, 300)
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [api, taskId, job?.id, active, query, !!result])
  const localVersion = project ? local?.versionFor(project) : undefined
  const canChangeCase = !result && (localId ? localTestToolsEnabled : !!task && ['进行中', '审核退回'].includes(task.status))
  const writable = canChangeCase && !localVersion
  const mutate = async (action: string, payload: object) => {
    const allowed = action === 'case' ? canChangeCase : writable
    if (!project || !allowed || lock.current || (active && action !== 'cancel')) return false
    lock.current = true
    setBusy(true)
    setError('')
    setConnection('')
    const token = ++generation.current
    try {
      const p = await unifiedRequest<Project>(api + action, {
        taskId,
        revision: project.revision,
        caseId: project.caseId,
        ...payload,
      })
      if (token !== generation.current) return false
      if (p.caseId !== project.caseId) history.current = { prev: [], next: [] }
      setProject(p)
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const save = async (config: Config, mode: 'edit' | 'undo' | 'redo' = 'edit') => {
    if (!project) return false
    const stack = history.current
    if (!(await mutate('save', { config }))) return false
    if (mode === 'undo') {
      stack.prev.pop()
      stack.next.push(project.config)
    } else {
      if (mode === 'redo') stack.next.pop()
      else stack.next = []
      stack.prev = [...stack.prev.slice(-29), project.config]
    }
    return true
  }
  const request = useRef({ revision: -1, id: '' })
  const submit = async () => {
    if (
      !project?.report ||
      !project.solution ||
      project.stale ||
      project.returnedSolution ||
      lock.current ||
      active ||
      !writable
    )
      return false
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (local) {
        await local.submit(project)
        return true
      }
      if (!task) return false
      if (request.current.revision !== project.revision)
        request.current = { id: crypto.randomUUID(), revision: project.revision }
      await unifiedRequest('fea-submit', {
        id: taskId,
        version: task.version,
        revision: project.revision,
        artifact: { id: request.current.id, version: 'server' },
      })
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  const prev = history.current.prev.at(-1),
    next = history.current.next.at(-1)
  return {
    project,
    loadedResult,
    editorKey: working?.caseId || taskId,
    writable,
    localVersion,
    canChangeCase,
    save,
    busy,
    active,
    job,
    submit,
    lock,
    error: error || connection,
    setError,
    reload,
    undo: writable && prev ? () => save(prev, 'undo') : undefined,
    redo: writable && next ? () => save(next, 'redo') : undefined,
    run: (action: JobAction) => mutate('run', { action }),
    updateReport: (reportText: Partial<ReportFields>) => mutate('run', { action: 'report', reportText }),
    changeCase: (action: CaseAction) => mutate('case', action),
    cancel: () => mutate('cancel', { jobId: job?.id }),
  }
}
export type FeaState = ReturnType<typeof useFeaProject>
