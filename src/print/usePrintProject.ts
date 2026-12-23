import { useEffect, useState, useRef, useCallback } from 'react'
import { unifiedRequest } from '../business/unifiedClient'
import { usePreparedInputs } from '../business/prepareDesign'
import type { ResultRef } from '../business/SharedResultPreview'
import type { Config, Project, Plan, Result } from './types'

export const activePlan = (config: Config) => config.plans.find((p) => p.id === config.activeId)!
const keyOf = (p: Plan) =>
  JSON.stringify([p.settings, p.instances.map((i) => [i.id, i.objectId, i.position, i.rotation]), p.add, p.block])
const running = (p?: Project) => ['running', 'preparing'].includes(p?.job?.status || '')
const reason = (e: unknown) => (e instanceof Error ? e.message : '打印工程操作失败。')

export function usePrintProject(
  taskId: string,
  shown: ResultRef | undefined,
  readOnly: boolean,
  onSubmitted?: () => void,
) {
  const [p, setP] = useState<Project>(),
    [loaded, mark] = useState(''),
    [error, fail] = useState(''),
    [retry, reload] = useState(0)
  const inPlace = shown && p?.returnedResult === shown.id
  const prepared = usePreparedInputs(!shown && !readOnly ? taskId : undefined)?.print
  const query = new URLSearchParams({
    taskId,
    ...(shown && !inPlace ? { resultId: shown.id, version: shown.version } : {}),
  }).toString()
  const [saving, saveState] = useState(false),
    [working, setWorking] = useState(''),
    [dirty, setDirty] = useState(false)
  const before = useRef<Config[]>([]),
    after = useRef<Config[]>([]),
    draft = useRef<Config>(),
    saved = useRef<Project>()
  const flush = useRef<Promise<boolean>>(),
    generation = useRef(0),
    timeout = useRef<number>(),
    lock = useRef(false)
  const reporting = (running(p) && p?.job?.action === 'report') || working === 'report'
  const blocked = readOnly || loaded !== query || !!working || running(p)
  const accept = useCallback((project: Project) => {
    if (saved.current && saved.current.revision > project.revision) return
    saved.current = project
    setP(project)
    if (project.job?.status === 'failed') fail(project.job.error || '切片任务失败。')
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    const token = ++generation.current
    fail('')
    setWorking('')
    lock.current = false
    draft.current = undefined
    saved.current = undefined
    setDirty(false)
    saveState(false)
    before.current = []
    after.current = []
    const request = prepared && !retry
      ? Promise.resolve(prepared)
      : unifiedRequest<Project>('print-project?' + query, undefined, { signal: controller.signal })
    request
      .then((value) => {
        if (token === generation.current) {
          accept(value)
          mark(query)
        }
      })
      .catch((e) => {
        if (token === generation.current) fail(reason(e))
      })
    return () => {
      generation.current++
      controller.abort()
      clearTimeout(timeout.current)
    }
  }, [query, retry, accept])
  const save = useCallback(() => {
    clearTimeout(timeout.current)
    if (flush.current) return flush.current
    if (!draft.current) return Promise.resolve(true)
    const token = generation.current
    saveState(true)
    const commit = async () => {
      try {
        // One writer per task, preserving edits entered while the preceding revision is in flight.
        while (draft.current && saved.current) {
          const config = draft.current
          const next = await unifiedRequest<Project>('print-save', {
            taskId,
            revision: saved.current.revision,
            config,
          })
          if (token !== generation.current) return false
          saved.current = next
          if (draft.current !== config && running(next)) {
            // A newer edit arrived while this save started a PDF. Finish that revision
            // before writing the next, without showing its report over the local draft.
            while (running(saved.current)) {
              await new Promise((resolve) => setTimeout(resolve, 200))
              if (token !== generation.current) return false
              const value = await unifiedRequest<Project>('print-project?' + query)
              if (token !== generation.current) return false
              if (value.job?.id !== next.job?.id) throw new Error('打印工程已更新，请重新打开后再操作。')
              saved.current = value
            }
          }
          if (draft.current === config) {
            draft.current = undefined
            setDirty(false)
            setP(next)
            fail('')
          }
        }
        return true
      } catch (e) {
        if (token === generation.current) fail(reason(e))
        return false
      } finally {
        flush.current = undefined
        if (token === generation.current) saveState(false)
      }
    }
    return (flush.current = commit())
  }, [taskId, query])
  useEffect(() => {
    const leave = (event: Event) => {
      const d = (event as CustomEvent<{ checks: Promise<boolean>[]; taskIds?: string[] }>).detail
      if (!d?.checks || (d.taskIds && !d.taskIds.includes(taskId))) return
      d.checks.push(save())
    }
    const unload = (e: BeforeUnloadEvent) => {
      if (draft.current || flush.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    const events = [
      'clinivol-fea-before-leave',
      'clinivol-before-account-change',
      'clinivol-workspace-save-before-switch',
    ]
    for (const ev of events) window.addEventListener(ev, leave)
    window.addEventListener('beforeunload', unload)
    return () => {
      for (const ev of events) window.removeEventListener(ev, leave)
      window.removeEventListener('beforeunload', unload)
    }
  }, [taskId, save])
  const history = (to: typeof before, value: Config) => {
    to.current = [...to.current.slice(-39), value]
  }
  function update(config: Config, step = true) {
    if (!p || blocked || lock.current) return
    const old = draft.current || p.config
    if (JSON.stringify(old) === JSON.stringify(config)) return
    if (step) {
      history(before, old)
      after.current = []
    }
    fail('')
    const results: Record<string, Result> = {}
    for (const plan of config.plans) {
      const prev = old.plans.find((x) => x.id === plan.id),
        res = p.results[plan.id]
      if (!prev || !res) continue
      results[plan.id] =
        keyOf(plan) !== keyOf(prev)
          ? { stale: !!(res.stale || res.stats) }
          : plan.name !== prev.name ||
              plan.notes !== prev.notes ||
              plan.instances.some((x, i) => x.name !== prev.instances[i].name)
            ? { ...res, report: false }
            : res
    }
    draft.current = config
    setP({ ...p, config, results, returnedResult: undefined })
    setDirty(true)
    clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => void save(), 500)
  }
  function undo(redo = false) {
    const [from, to] = redo ? [after, before] : [before, after]
    if (!p || blocked || !from.current.length) return
    history(to, p.config)
    update(from.current.pop()!, false)
  }
  const poll = useCallback(
    async (token: number, value: Project, stopAtReport = false) => {
      const id = value.job?.id
      let delay = 130
      while (running(value) && generation.current === token) {
        await new Promise((resolve) => setTimeout(resolve, delay))
        if (generation.current !== token || saved.current?.job?.id !== id) return
        value = await unifiedRequest<Project>('print-project?' + query)
        if (generation.current !== token || saved.current?.job?.id !== id) return
        accept(value)
        if (value.job?.id !== id) return
        // Keep the existing slice controls interactive while the server renders the PDF.
        if (stopAtReport && value.job?.action === 'report') break
        delay = Math.min(600, delay + 80)
      }
      return value
    },
    [query, accept],
  )
  useEffect(() => {
    if (working || !running(p) || loaded !== query) return
    const token = generation.current
    void poll(token, p!).catch((e) => {
      if (generation.current === token) fail(reason(e))
    })
  }, [loaded, query, working, p?.job?.id, retry, poll])
  async function run(action: 'check' | 'slice' | 'report' | 'submit') {
    if (lock.current || blocked || !p) return
    const token = generation.current
    lock.current = true
    setWorking(action)
    fail('')
    try {
      if (!(await save()) || token !== generation.current) return
      if (running(saved.current)) {
        const next = await poll(token, saved.current!)
        if (!next || generation.current !== token) return
        if (action === 'report' && next.job?.action === 'report') return next.job.status === 'done'
      }
      const base = { taskId, revision: saved.current!.revision }
      if (action === 'submit') {
        await unifiedRequest('print-submit', base)
        if (token === generation.current) onSubmitted?.()
        return true
      }
      const value = await unifiedRequest<Project>('print-run', { ...base, action })
      if (token !== generation.current) return
      accept(value)
      const final = await poll(token, value, action === 'slice')
      if (token !== generation.current || !final) return
      if (action === 'slice' && final.job?.action === 'report')
        return !!final.results[final.config.activeId]?.stats
      return final.job?.status === 'done'
    } catch (e) {
      if (token === generation.current) fail(reason(e))
    } finally {
      if (token === generation.current) {
        lock.current = false
        setWorking('')
      }
    }
  }
  async function cancel() {
    if (!p?.job || !running(p)) return
    const token = generation.current
    try {
      const next = await unifiedRequest<Project>('print-cancel', { taskId, jobId: p.job.id })
      if (token === generation.current) accept(next)
    } catch (e) {
      fail(reason(e))
    }
  }
  const url = (kind: string) =>
    '/api/admin/business/print-file?' +
    query +
    '&' +
    new URLSearchParams({ planId: p?.config.activeId || '', kind, rev: String(p?.revision || 0) })
  return {
    p,
    update,
    save,
    dirty,
    blocked,
    working,
    saving,
    error,
    fail,
    run,
    cancel,
    url,
    loaded: loaded === query,
    active: running(p),
    reporting,
    retry: () => reload((n) => n + 1),
    undo: before.current.length && !blocked ? () => undo() : undefined,
    redo: after.current.length && !blocked ? () => undo(true) : undefined,
  }
}
export type PrintState = ReturnType<typeof usePrintProject>
