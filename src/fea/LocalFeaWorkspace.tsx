import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, Button } from 'tdesign-react'
import { ChevronRightIcon } from '../design-system/tdesign'
import { useAuth } from '../auth/AuthContext'
import { canDesignStage } from '../auth/designPermissions.mjs'
import { unifiedRequest } from '../business/unifiedClient'
import { localTestToolsEnabled } from '../professional/localTestTools'
import type { Task } from '../App'
import { TreeHeader } from './FeaTree'
import FeaWorkspace from './FeaWorkspace'
import type { Project } from './types'
import './localFea.css'

// The model, solver data and PDF stay in the authenticated local session.
// Keep only references to the reports reviewed in this tab.
type LocalRecord = {
  taskId: string
  importedAt?: string
  reviews: { caseId: string; fileId: string; fileHash: string }[]
}

function restoreRecord(key: string): LocalRecord {
  const taskId = sessionStorage.getItem(key) || ''
  const raw = sessionStorage.getItem(key + ':record')
  if (taskId && raw) {
    try {
      const record = JSON.parse(raw)
      if (record?.taskId === taskId && Array.isArray(record.reviews) && record.reviews.every(Boolean)) return record
    } catch {
      // A previously loaded model can still be reopened without review metadata.
    }
  }
  return { taskId, reviews: [] }
}

type Props = {
  task?: Task
  showFormal?: boolean
  renderFormal?: (load?: () => void, busy?: boolean) => ReactNode
}
function readModel(file: File, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    const abort = () => {
      reader.abort()
      reject(signal.reason)
    }
    if (signal.aborted) return reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    reader.onloadend = () => signal.removeEventListener('abort', abort)
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('无法读取 STL 文件。'))
    reader.readAsDataURL(file)
  })
}
function release(taskId: string) {
  if (taskId)
    void unifiedRequest('fea-local-close', { taskId }).catch(() => {
      /* The server also expires idle sessions. */
    })
}
export default function LocalFeaWorkspace(props: Props) {
  const { user } = useAuth()
  if (!localTestToolsEnabled || !user || !canDesignStage(user, 2))
    return (
      props.renderFormal?.() ?? (
        <div className="panel-empty" role="alert">
          未获有限元分析权限。
        </div>
      )
    )
  const storageKey = 'clinivol-fea-local:' + user.id + ':' + (props.task?.id || 'standalone')
  return <ImportHost key={storageKey} storageKey={storageKey} {...props} />
}
function ImportHost({ task, renderFormal, showFormal, storageKey }: Props & { storageKey: string }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [record, setRecord] = useState(() => restoreRecord(storageKey))
  const id = record.taskId
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const active = useRef(false)
  const request = useRef<AbortController>()
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      request.current?.abort()
      request.current = undefined
    }
  }, [])
  const load = () => {
    if (!busy) fileInput.current?.click()
  }
  function switchProject(next: string) {
    const nextRecord: LocalRecord = { taskId: next, reviews: [] }
    if (next) {
      nextRecord.importedAt = new Date().toISOString()
      sessionStorage.setItem(storageKey + ':record', JSON.stringify(nextRecord))
      sessionStorage.setItem(storageKey, next)
    } else {
      sessionStorage.removeItem(storageKey)
      sessionStorage.removeItem(storageKey + ':record')
    }
    setRecord(nextRecord)
    setError('')
    release(id)
  }
  function versionFor(project: Project) {
    const { caseId, report } = project
    if (!report || !project.solution || project.stale) return
    const index = record.reviews.findIndex(
      (entry) => entry.caseId === caseId && entry.fileId === report.fileId && entry.fileHash === report.fileHash,
    )
    if (index >= 0) return 'V' + String(index + 1).padStart(2, '0')
  }
  async function submit(project: Project) {
    const { caseId, revision, report } = project
    const query = new URLSearchParams({ taskId: id, caseId })
    const signal = AbortSignal.timeout(60_000)
    const latest = await unifiedRequest<Project>('fea-local-project?' + query, undefined, { signal }).catch((error) => {
      if (signal.aborted) throw new Error('核对分析成果超时，请重试。')
      throw error
    })
    if (
      !active.current ||
      sessionStorage.getItem(storageKey) !== id ||
      latest.taskId !== id ||
      latest.caseId !== caseId ||
      latest.revision !== revision ||
      !latest.check?.valid ||
      !latest.solution ||
      latest.stale ||
      !report ||
      latest.report?.fileId !== report.fileId ||
      latest.report.fileHash !== report.fileHash
    ) {
      throw new Error('分析成果已变更，请刷新后重新确认。')
    }
    const entry = { caseId, fileId: report.fileId, fileHash: report.fileHash }
    const next = { ...record, reviews: [...record.reviews, entry] }
    try {
      sessionStorage.setItem(storageKey + ':record', JSON.stringify(next))
    } catch {
      throw new Error('无法保存模拟审核记录，请检查浏览器存储空间后重试。')
    }
    setRecord(next)
  }
  function cancelImport() {
    request.current?.abort()
    request.current = undefined
    setBusy(false)
  }
  async function importModel(file: File) {
    if (request.current) return
    setError('')
    if (!/\.stl$/i.test(file.name)) return setError('请选择 STL 文件。')
    if (!file.size || file.size > 100 * 1024 ** 2) return setError('请选择非空且不超过 100 MiB 的 STL 文件。')
    setBusy(true)
    const controller = new AbortController()
    request.current = controller
    const timeout = window.setTimeout(
      () => controller.abort(new Error('载入模型超时，请重新载入。')),
      60_000,
    )
    try {
      const base64 = await readModel(file, controller.signal)
      if (!active.current || request.current !== controller) return
      const next = await unifiedRequest<{ taskId: string }>(
        'fea-local-import',
        { name: file.name, base64 },
        { signal: controller.signal },
      )
      if (!active.current || request.current !== controller || controller.signal.aborted) {
        release(next.taskId)
        return
      }
      switchProject(next.taskId)
    } catch (e) {
      if (active.current && request.current === controller) {
        const failure = controller.signal.aborted ? controller.signal.reason : e
        setError(failure instanceof Error ? failure.message : '载入失败，请重新选择模型。')
      }
    } finally {
      window.clearTimeout(timeout)
      if (active.current && request.current === controller) {
        request.current = undefined
        setBusy(false)
      }
    }
  }
  return (
    <div className="fea-import-host" aria-busy={busy}>
      <input
        hidden
        type="file"
        ref={fileInput}
        aria-label="载入STL模型"
        accept=".stl"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void importModel(file)
        }}
      />
      {error && (
        <div className="fea-import-alert" role="alert">
          <Alert theme="error" message={error} close onClose={() => setError('')} />
        </div>
      )}
      {busy && (
        <div className="fea-import-busy" role="status">
          <span>正在载入模型…</span>
          <Button variant="outline" onClick={cancelImport}>取消载入</Button>
        </div>
      )}
      {id && !showFormal ? (
        <FeaWorkspace
          key={id}
          task={task}
          localSession={{
            taskId: id,
            importedAt: record.importedAt,
            versionFor,
            submitted: (caseId) => record.reviews.some((entry) => entry.caseId === caseId),
            submit,
          }}
          loadModel={load}
          importing={busy}
          closeLocal={() => switchProject('')}
        />
      ) : renderFormal ? (
        renderFormal(load, busy)
      ) : (
        <EmptyWorkspace load={load} busy={busy} />
      )}
    </div>
  )
}

function EmptyWorkspace({ load, busy }: { load: () => void; busy: boolean }) {
  const [open, toggle] = useState(true),
    [filter, setFilter] = useState('')
  return (
    <div className="cad-editor fea-editor fea-local-empty" data-task-id="fea-local">
      <div className="fea-local-body">
        {open ? (
          <aside className="cad-tree-panel">
            <TreeHeader
              loadModel={load}
              importDisabled={busy}
              close={() => toggle(false)}
              filter={filter}
              setFilter={setFilter}
            />
            <p className="fea-tree-empty">{filter ? '无匹配模型' : '暂无模型'}</p>
          </aside>
        ) : (
          <Button shape="square" variant="text" aria-label="展开模型树" onClick={() => toggle(true)}>
            <ChevronRightIcon size={16} />
          </Button>
        )}
        <div className="fea-local-picker">
          <Button theme="primary" onClick={load} disabled={busy}>
            选择 STL 文件
          </Button>
          <span>最大 100 MiB · 最多 1,000,000 个三角面</span>
        </div>
      </div>
      <footer className="workspace-status cad-status">
        <div className="cad-status-left">有限元分析</div>
        <div className="cad-status-right">单位：mm</div>
      </footer>
    </div>
  )
}
