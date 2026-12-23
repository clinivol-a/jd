import { useEffect, useState, type CSSProperties } from 'react'
import { Alert, Button, Checkbox, Dialog, Input, Loading } from 'tdesign-react'
import { ChevronLeftIcon, ChevronRightIcon } from '../design-system/tdesign'
import CadContextMenu from '../cad/CadContextMenu'
import { useCadPanels } from '../cad/useCadPanels'
import FeaReport from '../fea/FeaReport'
import { historicalResultLabel } from '../review/submissionDisplay'
import { Collapse } from '../fea/FeaTree'
import { isLocked, usePrintEditor, type Editor, type WorkspaceProps } from './usePrintEditor'
import { usePrintProject, type PrintState } from './usePrintProject'
import PrintTools from './PrintTools'
import { ExecutionDialog, ExecutionInspector, ExecutionNotice, PrintFiles } from './PrintExecution'
import { statusNames } from './usePrintExecution'
import PrintInspector from './PrintInspector'
import PrintView from './PrintView'
import PrintTree from './PrintTree'
import '../cad/cad.css'
import '../fea/fea.css'
import '../review/review.css'
import './print.css'

const panelOptions = {
  storageKey: 'clinivol-print-panel-layout',
  left: 224,
  right: 304,
  labels: ['调整打印树宽度', '调整打印属性宽度'] as [string, string],
}
function Confirmation({ e }: { e: Editor }) {
  const [excluded, set] = useState<number[]>([])
  const { dialog, name, target, plan, items, stats, config, busy } = e
  const submit = dialog === '确认提交成果',
    remove = dialog === '删除方案'
  return (
    <Dialog
      header={dialog}
      width={480}
      visible
      draggable
      onClose={() => {
        if (!busy) e.ask('')
      }}
      cancelBtn={{ content: '取消', disabled: busy }}
      confirmBtn={{
        tag: 'button',
        content: submit ? '确认提交审核' : remove ? '删除' : '确认',
        theme: remove ? 'danger' : 'primary',
        loading: busy,
        disabled: submit ? !!e.submitReason || !!excluded.length : dialog === '重命名' && !name.trim(),
      }}
      onConfirm={e.confirm}
    >
      {submit && (
        <div className="fea-submit">
          <span>审核通过后，打印方案将锁定，可据此创建打印任务。</span>
          {e.p.reviewMode !== 'production' && (
            <Alert theme="warning" message="打印文件尚未适配实际设备，请勿直接用于打印。" />
          )}
          {[
            '打印方案 · ' + plan.name,
            '打印对象 · ' + items.length + ' 件',
            '打印准备报告',
            '切片结果 · ' + stats?.layers + ' 层',
            '打印指令文件（G-code）',
          ].map((label, i) => (
            <Checkbox
              key={label}
              checked={!excluded.includes(i)}
              onChange={(v) => set(v ? excluded.filter((t) => t !== i) : [...excluded, i])}
            >
              {label}
            </Checkbox>
          ))}
          {!!excluded.length && <span>请确认全部成果后提交。</span>}
        </div>
      )}
      {dialog === '重命名' && (
        <Input
          autofocus
          value={name}
          maxlength={120}
          onChange={e.rename}
          onEnter={() => {
            if (name.trim()) void e.confirm()
          }}
        />
      )}
      {remove && (
        <>删除「{config.plans.find((c) => c.id === target)?.name}」及其当前计算结果？已提交成果将保留。</>
      )}
    </Dialog>
  )
}
function Menu({ e, bounds }: { e: Editor; bounds: DOMRect }) {
  const { x, y, id, kind } = e.menu!
  const i = e.items.find((t) => t.id === id)
  const names =
    kind === 'plan'
      ? ['重命名', '复制方案', '删除方案']
      : kind === 'source'
        ? ['添加到方案']
        : ['定位', '显隐', ...(e.readonly ? [] : ['重命名', '锁定', '复制实例', '删除实例'])]
  return (
    <CadContextMenu
      target={{ x, y, id, source: 'tree', kind: 'object' }}
      bounds={bounds}
      actions={names.map((n) => ({
        id: n,
        label:
          n === '锁定' && i?.locked
            ? '解锁'
            : n === '显隐'
              ? e.displayPlan.instances.find((t) => t.id === id)?.visible
                ? '隐藏'
                : '显示'
              : n,
        danger: n.startsWith('删除'),
        disabled:
          (e.blocked && !(n === '定位' || (n === '显隐' && e.readonly))) ||
          (n === '删除方案' && e.config.plans.length < 2) ||
          (n === '删除实例' && i?.locked),
      }))}
      onClose={() => e.context(undefined)}
      onRun={(n) => {
        e.context(undefined)
        e.planAction(kind === 'plan' && n === '重命名' ? '行内重命名' : n, id)
      }}
    />
  )
}
function Workspace({ props, state }: { props: WorkspaceProps; state: PrintState }) {
  const panels = useCadPanels(panelOptions)
  const e = usePrintEditor(
    { ...props, openSubmitted: state.dirty || state.working || state.active ? undefined : props.openSubmitted },
    state,
    panels.inspect,
  )
  const { p, pane, tool, mode, choose, items, item, stats, readonly, preview, spatial, report, checkStatus } = e
  const { execution: x } = e
  const pending = props.task.status === '待审核' && !props.reviewing && pane !== '最终成果'
  const primary = pending ? { label: '查看提交成果', icon: '打印报告', run: () => e.jump('最终成果') } : x.primary
  const panel = props.presentation?.panel || props.panel
  const disabled = [
    ...(!state.loaded
      ? ['开始切片', '打印报告', '打印设置', '自动排版', '模型检查', '方向建议', '移动', '旋转', '放置', '支撑']
      : []),
    ...(!items.length ? ['开始切片', '自动排版', '支撑', ...(readonly ? [] : ['模型检查'])] : []),
    ...((item ? item.locked || !item.visible : !items.some((i) => !i.locked && i.visible))
      ? ['移动', '旋转', '放置', '方向建议']
      : []),
    ...(e.layer <= 1 ? ['上一层'] : []),
    ...(e.layer >= e.layers.length ? ['下一层'] : []),
    ...(preview ? ['选取三角面', '选取对象', '三角网格', '显示支撑', '悬空区域'] : []),
    ...(state.reporting ? ['打印报告'] : []),
    ...(!e.layers.length ? ['播放', '路径预览'] : []),
    ...(!e.check ? ['悬空区域'] : []),
    ...(e.supportMode && readonly
      ? ['悬空检查', '自动支撑', '添加支撑', '删除支撑', '禁止支撑区域', '支撑检查', '清空支撑']
      : []),
  ]
  const active = [
    pane,
    report ? '' : tool,
    preview && !report ? (e.cumulative ? '累计显示' : '单层显示') : '',
    !report && e.playing ? '播放' : '',
    !report && e.byPath ? '路径预览' : '',
    e.grid ? '平台网格' : '',
    e.platform ? '打印平台' : '',
    e.envelope ? '成型范围' : '',
    e.axes ? '坐标轴' : '',
    e.ruler ? '标尺' : '',
    e.bodies ? '模型' : '',
    e.wire ? '三角网格' : '',
    e.supportVisible ? '显示支撑' : '',
    e.showOverhang ? '悬空区域' : '',
  ]
  const back = () => e.show(x.job ? '打印文件' : preview ? '切片结果' : readonly ? '最终成果' : '打印方案')
  return (
    <div
      className="cad-editor fea-editor print-editor"
      data-task-id={props.task.id}
      data-mode={mode}
      data-revision={p.revision}
    >
      <PrintTools
        historicalLabel={
          !props.reviewing
            ? historicalResultLabel(props.presentation?.result, props.task.submissions?.at(-1))
            : undefined
        }
        {...{ state, mode, choose, disabled, active, readonly }}
        hidden={e.hidden}
        busy={e.busy}
        reporting={state.reporting}
        primary={primary}
        submitLabel={props.task.status === '审核退回' ? '重新提交' : '提交审核'}
        submitReason={e.submitReason}
        count={props.count ?? props.presentation?.opinionCount ?? props.presentation?.comments.length ?? 0}
        toggle={props.onToggleReview}
        open={!!panel}
        perspective={e.perspective}
        stale={!!(e.result?.stale || stats)}
        hasResult={!!stats}
        status={e.status}
      />
      <div
        data-reviewable={!!props.onToggleReview}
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
          <PrintTree e={e} close={() => panels.toggle('left', false)} />
        </aside>
        <div
          className="panel-resizer cad-panel-resizer cad-resizer-left"
          hidden={!panels.layout.leftOpen && panels.resizing !== 'left'}
          {...panels.resizerProps('left')}
        >
          <span />
        </div>
        <section className="fea-center">
          <PrintView e={e} />
          <FeaReport
            print
            close={back}
            url={state.url(pane === '静力分析报告' ? 'fea-report' : 'report')}
            review={pane === '静力分析报告' ? undefined : spatial}
            open={report}
          />
          {props.returnToProject && (
            <Button className="fea-return" theme="default" variant="outline" onClick={props.returnToProject}>
              返回打印工程
            </Button>
          )}
          {!state.loaded && !state.error && <span className="fea-switching">读取成果中</span>}
          {state.error && p.job?.action !== 'report' && (
            <Alert
              theme="error"
              message={state.error}
              className="print-warning"
              close
              onClose={() => state.fail('')}
              operation={
                state.dirty ? (
                  <Button variant="text" onClick={() => state.save()}>
                    重试保存
                  </Button>
                ) : !state.loaded ? (
                  <Button variant="text" onClick={state.retry}>
                    重新读取
                  </Button>
                ) : undefined
              }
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
          <ExecutionNotice e={e} />
          {state.error && p.job?.action === 'report' && (
            <Alert
              theme="error"
              message={state.error}
              close
              onClose={() => state.fail('')}
              operation={
                !readonly && !state.blocked && stats && !e.result?.report ? (
                  <Button variant="text" onClick={() => void state.run('report')}>
                    重新生成
                  </Button>
                ) : undefined
              }
            />
          )}
          <div className="fea-scroll" key={pane + e.plan.id + (x.job?.id || '')}>
            {x.job && pane !== '网格信息' ? (
              <ExecutionInspector e={e} />
            ) : pane === '成果文件' ? (
              <PrintFiles e={e} />
            ) : (
              <PrintInspector e={e} />
            )}
          </div>
        </aside>
        {panel}
      </div>
      <footer className="workspace-status cad-status">
        <div className="cad-status-left">
          {x.job ? (
            <>
              <span>{x.job.name}</span>
              <span>{statusNames[x.job.status]}</span>
            </>
          ) : (
            <>
              <span>{e.busy || state.reporting ? e.status : tool || e.status}</span>
              <span>选中 {item ? 1 : 0}</span>
              <span>{checkStatus}</span>
            </>
          )}
        </div>
        <span className="cad-mouse-hint">
          {spatial?.placing
            ? '单击' + (report ? '报告' : preview ? '切片' : '打印对象') + '添加建议'
            : report
              ? 'PDF · ' + pane
              : '左键选取定位 · 右键拖动旋转 · 中键拖动平移 · 滚轮缩放'}
        </span>
        <div className="cad-status-right">
          <span>mm</span>
          <span>{e.perspective ? '透视视图' : '正交视图'}</span>
        </div>
      </footer>
      {x.modal && <ExecutionDialog e={e} key={x.modal} />}
      {e.dialog && e.dialog !== '行内重命名' && <Confirmation e={e} />}
      {e.menu && panels.bodyRef.current && <Menu e={e} bounds={panels.bodyRef.current.getBoundingClientRect()} />}
    </div>
  )
}
export default function PrintWorkspace(props: WorkspaceProps) {
  const state = usePrintProject(props.task.id, props.presentation?.result, isLocked(props), props.onSubmitted)
  useEffect(() => props.onLinked?.(state.p?.returnedResult), [props.onLinked, state.p?.returnedResult])
  useEffect(
    () => props.onDraft?.(state.dirty || state.active || !!state.working),
    [props.onDraft, state.dirty, state.active, state.working],
  )
  if (!state.p)
    return (
      <div className="fea-loading">
        {state.error ? (
          <Alert
            message={state.error}
            theme="error"
            operation={
              <Button variant="text" onClick={state.retry}>
                重试
              </Button>
            }
          />
        ) : (
          <Loading text="正在读取上游成果" />
        )}
      </div>
    )
  return <Workspace props={props} state={state} />
}
