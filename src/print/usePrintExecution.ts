import { useEffect, useRef, useState } from 'react'
import { unifiedRequest } from '../business/unifiedClient'
import type { WorkspaceProps } from './usePrintEditor'
import type {
  ExecutionJob,
  ExecutionStatus,
  ExecutionCommand,
  ExecutionState,
  Printer,
  PrinterCommand,
} from './executionTypes'

export const statusNames: Record<ExecutionStatus, string> = {
  pending: '待执行',
  sending: '等待设备回执',
  printing: '打印中',
  paused: '已暂停',
  unknown: '执行状态待确认',
  failed: '打印失败',
  cancelled: '已取消',
  completed: '已完成',
}
export const isEnd = (job: ExecutionJob) => ['failed', 'cancelled', 'completed'].includes(job.status)
export const connectionNames = { connected: '已连接', disconnected: '未连接', unconfigured: '未配置' }
export const printerStates = { idle: '空闲', busy: '忙碌', error: '设备异常', unknown: '待确认' }
export const notReady = (printer?: Printer) =>
  !printer
    ? '尚未配置打印设备。'
    : printer.incompatible ||
      (printer.connection !== 'connected'
        ? printer.reason || '打印设备未连接。'
        : printer.state !== 'idle'
          ? printer.reason || '设备' + printerStates[printer.state] + '。'
          : printer.startBlocked || '')
export type PrimaryAction = { label: string; icon: string; run: () => void; disabled?: boolean }
type Modal = 'create' | 'start' | 'cancel' | 'printer'
const message = (err: unknown) => (err instanceof Error ? err.message : '打印任务同步失败，请刷新后重试。')

export function usePrintExecution(
  props: WorkspaceProps,
  loaded: boolean,
  executing: boolean,
  pane: string,
  enter: (section: string) => void,
) {
  const { task, presentation, executionEntry } = props
  const taskId = task.id
  const approved =
    !props.reviewing &&
    task.status === '已完成' &&
    loaded &&
    presentation?.result.id === task.submissions?.at(-1)?.id
      ? presentation?.result
      : undefined
  const resultId = approved?.id
  const [snapshot, accept] = useState<ExecutionState>()
  const [selected, select] = useState('')
  const [manual, inspect] = useState(false)
  const [modal, setModal] = useState<Modal>()
  const [deviceId, device] = useState('')
  const [error, fail] = useState('')
  const [offline, networkError] = useState('')
  const [saving, setSaving] = useState(false)
  const [retry, reload] = useState(0)
  const busy = useRef(false),
    version = useRef(0),
    initialized = useRef(''),
    expected = useRef<string | null>(null)
  const current =
    snapshot && snapshot.resultId === resultId && snapshot.version === approved?.version ? snapshot : undefined
  const latest = current?.jobs[0]
  const job = executing ? current?.jobs.find((j) => j.id === selected) : undefined
  const printer = current?.devices.find((d) => d.id === job?.deviceId)
  const choice = current?.devices.find((d) => d.id === deviceId)
  const canExecute = !!current?.canExecute && !offline && !saving
  const choose = (j: ExecutionJob, section?: string) => {
    select(j.id)
    inspect(false)
    fail('')
    enter(section || (isEnd(j) ? '打印记录' : '打印进度'))
  }
  const refresh = () => reload((n) => n + 1)
  const close = () => {
    if (!busy.current) {
      setModal(undefined)
      fail('')
    }
  }
  function open(name: Modal) {
    if (name === 'create') {
      expected.current = latest?.id ?? null
      device('')
    }
    fail('')
    setModal(name)
  }
  // Poll only the execution resource. The immutable project and the WebGL scene stay mounted.
  useEffect(() => {
    if (!resultId) {
      accept(undefined)
      setModal(undefined)
      networkError('')
      fail('')
      initialized.current = ''
      return
    }
    const controller = new AbortController()
    let timer: number
    const poll = async () => {
      let next: ExecutionState | undefined
      const token = version.current
      try {
        if (!busy.current) {
          next = await unifiedRequest<ExecutionState>(
            'print-execution?' + new URLSearchParams({ taskId }),
            undefined,
            { signal: controller.signal },
          )
          if (controller.signal.aborted || token !== version.current) return
          if (next.resultId !== resultId || next.version !== approved.version)
            throw new Error('打印成果版本已变化，请重新打开当前任务。')
          accept(next)
          networkError('')
        }
      } catch (err) {
        if (!controller.signal.aborted && token === version.current) networkError(message(err))
      } finally {
        if (!controller.signal.aborted) {
          const j = next?.jobs[0]
          timer = window.setTimeout(poll, j && !isEnd(j) ? 1400 : 4500)
        }
      }
    }
    void poll()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [taskId, resultId, approved?.version, retry])
  useEffect(() => {
    if (!current || props.panel || presentation?.spatial?.selectedId) return
    if (!executionEntry && initialized.current === resultId) return
    initialized.current = current.resultId
    if (executionEntry === 'create' && current.canExecute && (!latest || isEnd(latest))) open('create')
    else if (current.canExecute && latest && (executionEntry || !isEnd(latest)))
      choose(latest, executionEntry === 'record' ? '打印记录' : undefined)
    if (executionEntry) props.onExecutionEntryConsumed?.()
  }, [current, executionEntry, props.panel, presentation?.spatial?.selectedId])
  const finished = job?.status === 'completed'
  useEffect(() => {
    if (finished) {
      inspect(false)
      enter('打印记录')
    }
  }, [finished, job?.id])
  async function send(command: ExecutionCommand | PrinterCommand) {
    if (!current || busy.current || offline) return
    busy.current = true
    const token = ++version.current
    setSaving(true)
    fail('')
    try {
      const next = await unifiedRequest<ExecutionState>(
        'action' in command ? 'print-execution' : 'print-printer',
        command,
      )
      if (token !== version.current || next.resultId !== resultId) return
      networkError('')
      accept(next)
      if (!('action' in command)) {
        device(command.id)
        setModal('create')
      } else {
        setModal(undefined)
        const actionJob =
          command.action === 'create' ? next.jobs[0] : next.jobs.find((j) => j.id === command.jobId)
        if (actionJob) choose(actionJob)
        props.onSubmitted?.()
      }
    } catch (err) {
      fail(message(err))
      refresh()
    } finally {
      busy.current = false
      setSaving(false)
    }
  }
  const control = (action: 'pause' | 'resume' | 'cancel' | 'start') => {
    if (!job || !canExecute || job.pendingAction) return
    return send({ taskId, action, jobId: job.id, revision: job.revision, confirmed: true })
  }
  function create() {
    if (!current || !canExecute || !choice || choice.incompatible) return
    return send({
      action: 'create',
      taskId,
      resultId: current.resultId,
      deviceId: choice.id,
      expectedLastId: expected.current,
    })
  }
  const startReason = notReady(printer)
  const action = (): PrimaryAction | undefined => {
    if (!current || props.panel) return
    const goTo = (j: ExecutionJob) => () => choose(j)
    if (!latest || latest.status === 'cancelled' || latest.status === 'failed') {
      const label = latest ? '重新打印' : '创建打印任务'
      if (current.canExecute) return { label, icon: label, run: () => open('create'), disabled: !canExecute }
    }
    if (!latest) return
    if (latest.status === 'pending' && current.canExecute) {
      const ready = current.devices.find((d) => d.id === latest.deviceId)
      if (!notReady(ready))
        return {
          label: '开始打印',
          icon: '打印执行',
          run: () => {
            if (job !== latest) choose(latest)
            open('start')
          },
          disabled: !canExecute || !!latest.pendingAction,
        }
    }
    const record = isEnd(latest)
    const section = record ? '打印记录' : '打印进度'
    if (job === latest && pane === section) return
    return {
      label: record ? '查看打印记录' : latest.status === 'pending' ? '继续打印任务' : '查看打印进度',
      icon: section,
      run: goTo(latest),
    }
  }
  return {
    current,
    latest,
    job,
    printer,
    choice,
    device,
    deviceId,
    choose,
    canExecute,
    modal,
    open,
    close,
    send,
    control,
    create,
    primary: action(),
    offline,
    error,
    fail,
    saving,
    refresh,
    manual,
    inspect,
    startReason,
    outdated: modal === 'create' && expected.current !== (latest?.id ?? null),
  }
}
export type Execution = ReturnType<typeof usePrintExecution>
