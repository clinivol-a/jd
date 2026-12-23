import { useState, type ReactNode } from 'react'
import { Alert, Button, Checkbox, Dialog, Input, Progress, Select } from 'tdesign-react'
import { PrintFileExport } from './PrintInspector'
import { PrintIcon } from './PrintTools'
import { connectionNames, printerStates, isEnd, statusNames } from './usePrintExecution'
import type { ExecutionJob, Printer, PrinterCommand } from './executionTypes'
import type { Editor } from './usePrintEditor'
import './execution.css'

const duration = (v?: number) => {
  if (v == null) return '—'
  const n = Math.round(v)
  return [
    n >= 3600 ? Math.floor(n / 3600) + ' 小时' : '',
    n >= 60 ? Math.floor((n % 3600) / 60) + ' 分' : '',
    (n % 60) + ' 秒',
  ]
    .filter(Boolean)
    .join(' ')
}
const time = (s?: string) => (s ? new Date(s).toLocaleString('zh-CN', { hour12: false }) : '—')
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fea-prop">
      <span>{label}</span>
      <div>{children}</div>
    </div>
  )
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="fea-section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}
function Objects({ e }: { e: Editor }) {
  return (
    <>
      <Field label="打印对象">{[...new Set(e.items.map((i) => i.name))].join('、')}</Field>
      <Field label="打印数量">{e.items.length} 件</Field>
    </>
  )
}
function Estimates({ e }: { e: Editor }) {
  return (
    <>
      <Field label="预计耗材">{e.stats?.grams} g</Field>
      <Field label="预计打印时间">{duration(e.stats?.seconds)}</Field>
    </>
  )
}
function PrinterDialog({ e }: { e: Editor }) {
  const x = e.execution
  const selected = x.choice?.revision ? x.choice : undefined
  const [data, set] = useState<PrinterCommand>(() => ({
    taskId: e.props.task.id,
    id: selected?.id || '',
    name: selected?.name || '',
    revision: selected?.revision ?? 0,
    preset: selected?.preset || e.s.device,
    nozzle: selected?.nozzle ?? e.s.nozzle,
    materials: selected?.materials || [e.s.material],
  }))
  const valid = /^[a-zA-Z0-9_-]{1,48}$/.test(data.id) && data.name.trim() && data.materials.length
  const back = () => {
    if (!x.saving) x.open('create')
  }
  return (
    <Dialog
      visible
      draggable
      header={data.revision ? '编辑设备' : '添加设备'}
      width={480}
      onClose={back}
      cancelBtn={{ content: '取消', disabled: x.saving }}
      confirmBtn={{ tag: 'button', content: '保存设备', disabled: !valid || !x.canExecute, loading: x.saving }}
      onConfirm={() => void x.send(data)}
    >
      <div className="print-exec-form">
        {(x.error || x.offline) && <Alert theme="error" message={x.error || x.offline} />}
        {x.current?.mode === 'test' && <Alert theme="warning" message="测试模式 · 登记设备不会连接实际打印机。" />}
        <span>登记设备参数用于检查兼容性。连接和运行状态由设备接口提供。</span>
        <Field label="设备编号">
          <Input
            aria-label="设备编号"
            placeholder="字母、数字、下划线或短横线"
            disabled={!!data.revision}
            maxlength={48}
            value={data.id}
            onChange={(id) => set({ ...data, id })}
          />
        </Field>
        <Field label="设备名称">
          <Input
            aria-label="设备名称"
            placeholder="请输入设备名称"
            maxlength={80}
            value={data.name}
            onChange={(name) => set({ ...data, name })}
          />
        </Field>
        <Field label="设备预设">
          <Select
            options={['FDM-220', 'FDM-300'].map((value) => ({ value, label: value }))}
            value={data.preset}
            onChange={(v) => set({ ...data, preset: String(v) })}
          />
        </Field>
        <Field label="喷嘴直径">
          <Select
            options={[0.4, 0.6, 0.8].map((value) => ({ value, label: value + ' mm' }))}
            value={data.nozzle}
            onChange={(v) => set({ ...data, nozzle: Number(v) })}
          />
        </Field>
        <Field label="支持材料">
          <div className="print-buttons">
            {['PLA', 'PETG'].map((m) => (
              <Checkbox
                key={m}
                checked={data.materials.includes(m)}
                onChange={(checked) =>
                  set({
                    ...data,
                    materials: checked ? [...data.materials, m] : data.materials.filter((t) => t !== m),
                  })
                }
              >
                {m}
              </Checkbox>
            ))}
          </div>
        </Field>
      </div>
    </Dialog>
  )
}
export function ExecutionDialog({ e }: { e: Editor }) {
  const x = e.execution
  const [ready, ack] = useState(false)
  const { current: data, job, printer, modal, choice } = x
  if (!modal || !data) return null
  if (modal === 'printer') return <PrinterDialog e={e} />
  const create = modal === 'create',
    start = modal === 'start',
    test = data.mode === 'test'
  if (!create && !job) return null
  const incompatible = create ? choice?.incompatible : undefined
  const problem =
    x.offline ||
    x.error ||
    (create
      ? x.outdated
        ? '打印任务已更新，请关闭后重新选择。'
        : incompatible
      : start
        ? x.startReason || (job?.status !== 'pending' ? '任务状态已变化，请重新查看。' : '')
        : job && isEnd(job)
          ? '任务已结束。'
          : '')
  return (
    <Dialog
      visible
      draggable
      width={500}
      header={create ? '创建打印任务' : start ? '确认开始打印' : '确认取消打印'}
      onClose={x.close}
      cancelBtn={{ content: create || start ? '取消' : '保留任务', disabled: x.saving }}
      confirmBtn={{
        tag: 'button',
        content: create ? '确认创建' : start ? '确认打印' : '确认取消打印',
        theme: create || start ? 'primary' : 'danger',
        loading: x.saving,
        disabled:
          !x.canExecute ||
          !!x.offline ||
          (create
            ? !choice || !!incompatible || x.outdated
            : !!job?.pendingAction ||
              !!(job && isEnd(job)) ||
              (start && (!ready || job?.status !== 'pending' || !!x.startReason))),
      }}
      onConfirm={() => void (create ? x.create() : x.control(start ? 'start' : 'cancel'))}
    >
      <div className="print-exec-form">
        {problem && <Alert theme="error" message={problem} />}
        {test && <Alert theme="warning" message="测试模式 · 仅验证设备事件，不会连接实际打印机。" />}
        <p>
          {create
            ? '请确认本次打印使用的设备及任务信息。'
            : start
              ? '请确认打印设备、材料及打印文件信息，并确认设备已完成打印前准备。'
              : job?.status === 'pending'
                ? '确认取消这条待执行的打印任务？任务记录将保留。'
                : '取消请求需要等待设备确认。取消后无法继续本次打印。'}
        </p>
        {create ? (
          <>
            <Field label="订单编号">{data.orderNo}</Field>
            <Field label="打印方案">{e.plan.name}</Field>
            <Field label="成果版本">{data.version}</Field>
            <Objects e={e} />
            <Field label="打印工艺">FDM · {e.s.device}</Field>
            <Field label="打印设备">
              <div className="print-device-select">
                <Select
                  value={x.deviceId || undefined}
                  placeholder="请选择打印设备"
                  onChange={(v) => x.device(String(v))}
                  options={data.devices.map((d) => ({
                    label: d.name + ' · ' + (d.incompatible ? '不兼容' : connectionNames[d.connection]),
                    value: d.id,
                  }))}
                />
                {data.canConfigure && (
                  <Button theme="primary" variant="text" onClick={() => x.open('printer')}>
                    {choice?.revision ? '编辑设备' : '添加设备'}
                  </Button>
                )}
              </div>
            </Field>
            {!data.devices.length && <span>尚未配置打印设备，请先添加设备。</span>}
            {choice && !incompatible && (choice.connection !== 'connected' || choice.startBlocked) && (
              <span>{choice.startBlocked || '设备未连接。可创建任务，连接后才能开始打印。'}</span>
            )}
            {choice && <Field label="设备编号">{choice.id}</Field>}
            <Field label="打印材料">{e.s.material}</Field>
            <Field label="层厚">{e.s.layer} mm</Field>
            <Estimates e={e} />
            {!test && e.p.reviewMode !== 'production' && (
              <Alert theme="warning" message="文件尚未适配实际设备，创建任务后暂不能启动打印。" />
            )}
          </>
        ) : (
          job && (
            <>
              <Field label="打印任务">{job.name}</Field>
              <Field label="打印设备">{job.deviceName}</Field>
              <Field label="连接状态">{printer ? connectionNames[printer.connection] : '未配置'}</Field>
              {start && (
                <>
                  <Field label="打印材料">{e.s.material}</Field>
                  <Field label="打印数量">{e.items.length} 件</Field>
                  <Field label="打印文件">{job.fileName}</Field>
                  <Estimates e={e} />
                  <Checkbox checked={ready} onChange={(v) => ack(v)}>
                    已核对设备、材料和打印文件，并确认打印平台已准备就绪
                  </Checkbox>
                </>
              )}
            </>
          )
        )}
      </div>
    </Dialog>
  )
}
function Device({ device, job }: { device?: Printer; job: ExecutionJob }) {
  return (
    <Section title="打印设备">
      <Field label="设备名称">{job.deviceName}</Field>
      <Field label="设备编号">{job.deviceId}</Field>
      {device && (
        <>
          <Field label="连接状态">{connectionNames[device.connection]}</Field>
          <Field label="设备状态">{printerStates[device.state]}</Field>
          <Field label="工艺及预设">
            {device.process} · {device.preset}
          </Field>
          <Field label="成型尺寸">{device.bed.join(' × ')} mm</Field>
          <Field label="喷嘴直径">{device.nozzle} mm</Field>
          <Field label="支持材料">{device.materials.join('、')}</Field>
        </>
      )}
    </Section>
  )
}
function Controls({ e, job }: { e: Editor; job: ExecutionJob }) {
  const x = e.execution
  const { printer: d } = x
  if (!x.current?.canExecute || isEnd(job)) return null
  const can = (action: 'pause' | 'resume' | 'cancel') =>
    d?.connection === 'connected' && d.capabilities.includes(action)
  const disabled = !x.canExecute || !!job.pendingAction
  const pause = job.status === 'printing' && can('pause')
  const resume = job.status === 'paused' && can('resume')
  const cancel =
    job.status === 'pending' || ((job.status === 'printing' || job.status === 'paused') && can('cancel'))
  if (!pause && !resume && !cancel && !job.pendingAction) return null
  return (
    <div className="print-buttons">
      {job.pendingAction ? (
        <span role="status">等待设备确认</span>
      ) : (
        <>
          {(pause || resume) && (
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => void x.control(pause ? 'pause' : 'resume')}
            >
              <PrintIcon name={pause ? '暂停' : '继续'} />
              {pause ? '暂停打印' : '继续打印'}
            </Button>
          )}
          {cancel && (
            <Button theme="danger" variant="outline" disabled={disabled} onClick={() => x.open('cancel')}>
              <PrintIcon name="取消打印" />
              取消打印
            </Button>
          )}
        </>
      )}
    </div>
  )
}
export function ExecutionNotice({ e }: { e: Editor }) {
  const { job, offline, error, modal, refresh, fail, startReason } = e.execution
  if (modal) return null
  if (offline)
    return (
      <Alert
        theme="warning"
        message={offline}
        operation={
          <Button variant="text" onClick={refresh}>
            刷新
          </Button>
        }
      />
    )
  if (error) return <Alert theme="error" message={error} close onClose={() => fail('')} />
  if (!job) return null
  const unknown = job.status === 'unknown'
  const text =
    job.status === 'pending'
      ? e.execution.current?.canExecute
        ? startReason
        : ''
      : job.error ||
        (unknown
          ? '连接中断，请等待设备重新同步。'
          : job.status === 'paused'
            ? '设备已暂停，等待继续打印或取消任务。'
            : '')
  if (!text) return null
  return (
    <Alert
      theme={job.status === 'failed' ? 'error' : 'warning'}
      title={statusNames[job.status] + ' · ' + time(job.updatedAt)}
      message={text}
      operation={
        unknown || job.status === 'pending' ? (
          <Button variant="text" onClick={refresh}>
            刷新
          </Button>
        ) : undefined
      }
    />
  )
}
export function PrintFiles({ e }: { e: Editor }) {
  const { job, current } = e.execution
  return (
    <Section title="打印文件">
      <Field label="打印方案">{e.plan.name}</Field>
      <Field label="成果版本">{job?.version || current?.version || e.props.presentation?.result.version}</Field>
      <Field label="文件名称">{job?.fileName || current?.fileName || 'G-code'}</Field>
      {job && <Field label="文件编号">{job.fileId}</Field>}
      {(job || current) && <Field label="SHA-256">{job?.fileHash || current?.fileHash}</Field>}
      <PrintFileExport e={e} />
      <Button variant="outline" onClick={() => e.choose('打印报告')}>
        查看打印准备报告
      </Button>
    </Section>
  )
}

export function ExecutionInspector({ e }: { e: Editor }) {
  const x = e.execution,
    { job, printer } = x
  if (!job) return null
  const complete = job.status === 'completed'
  const history = e.pane === '打印记录'
  const controls = <Controls e={e} job={job} />
  const device = <Device job={job} device={isEnd(job) ? job.device : printer || job.device} />
  const summary = (
    <Section title={complete ? '打印结果' : '打印任务'}>
      <Field label="任务名称">{job.name}</Field>
      <Field label="当前状态">{statusNames[job.status]}</Field>
      {(history || complete) && <Field label="任务编号">{job.id}</Field>}
      <Field label="打印方案">
        {e.plan.name} · {job.version}
      </Field>
      <Objects e={e} />
      {complete && (
        <>
          <Field label="打印设备">{job.deviceName}</Field>
          <Field label="开始时间">{time(job.startedAt)}</Field>
          <Field label="结束时间">{time(job.endedAt)}</Field>
          <Field label="实际耗时">{duration(job.elapsed)}</Field>
          {job.actualGrams != null && <Field label="实际耗材">{job.actualGrams} g</Field>}
          <Field label="执行人员">{job.operator}</Field>
        </>
      )}
    </Section>
  )
  if (e.pane === '设备信息')
    return (
      <>
        {device}
        <Section title="任务操作">
          {controls}
          <Button variant="outline" onClick={x.refresh}>
            刷新设备状态
          </Button>
        </Section>
        {summary}
      </>
    )
  if (e.pane === '打印文件' || e.report)
    return (
      <>
        <PrintFiles e={e} />
        {summary}
      </>
    )
  return (
    <>
      {summary}
      {!history && !complete && (
        <Section title="打印进度">
          {job.percent != null ? (
            <Progress percentage={job.percent} status={job.status === 'failed' ? 'error' : undefined} />
          ) : (
            <span>{job.status === 'pending' ? '尚未启动' : '设备未返回进度百分比'}</span>
          )}
          {job.layer != null && (
            <Field label="当前层数">
              {job.layer} / {e.stats?.layers} 层
            </Field>
          )}
          <Field label="已用时间">{duration(job.elapsed)}</Field>
          <Field label="预计剩余">{duration(job.remaining)}</Field>
          <Field label="开始时间">{time(job.startedAt)}</Field>
          {controls}
        </Section>
      )}
      {history && (
        <Section title="打印记录">
          {job.events
            .slice()
            .reverse()
            .map((v, i) => (
              <div className="print-event" key={job.events.length - i}>
                <div>{v.message}</div>
                <small>
                  {time(v.at)} · {v.actor}
                </small>
              </div>
            ))}
          {controls}
        </Section>
      )}
      {isEnd(job) && (
        <Section title="关联成果">
          <Button variant="outline" onClick={() => e.choose('打印文件')}>
            查看打印文件
          </Button>
          <Button variant="outline" onClick={() => e.choose('打印报告')}>
            查看打印准备报告
          </Button>
          {job.status === 'completed' && x.current?.canExecute && x.latest && isEnd(x.latest) && (
            <Button variant="outline" disabled={!x.canExecute} onClick={() => x.open('create')}>
              <PrintIcon name="重新打印" />
              重新打印
            </Button>
          )}
        </Section>
      )}
      {device}
      <Section title="打印信息">
        <Field label="打印材料">{e.s.material}</Field>
        <Field label="层厚">{e.s.layer} mm</Field>
        <Field label="打印文件">{job.fileName}</Field>
        <Estimates e={e} />
        <Field label="成果版本">{job.version}</Field>
      </Section>
    </>
  )
}
