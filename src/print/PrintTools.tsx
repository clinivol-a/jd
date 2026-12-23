import { useLayoutEffect, useRef, useState } from 'react'
import { Button, Loading } from 'tdesign-react'
import { CliniVolIcon } from '../design-system/CliniVolIcon'
import { kinds, paths } from './PrintScene'
import type { Kind } from './types'
import { CheckIcon, ListDemandIcon, RollbackIcon, RollfrontIcon, GridViewIcon } from '../design-system/tdesign'
import CadToolDropdown from '../cad/CadToolDropdown'
import CadIcon from '../cad/CadIcon'
import WorkspaceTaskActions, { HistoricalResultTag } from '../WorkspaceTaskActions'
import { IconButton } from '../fea/FeaTools'
import type { PrimaryAction } from './usePrintExecution'
import type { PrintState } from './usePrintProject'
export const symbols: Record<string, string> = {
  模型检查: 'm3 7 8-4 8 4-8 4zM3 7v10l8 4V11M19 7v4m-5 6 2.5 2.5L22 14',
  移动: 'M3 12h18m-3-3 3 3-3 3M6 9l-3 3 3 3M12 3v18M9 6l3-3 3 3M9 18l3 3 3-3',
  旋转: 'M20 8A9 9 0 1 0 20 16M20 3v5h-5M8 12l3-3 4 4-3 3z',
  放置: 'M3 6l5-2.5L13 6v7l-5 2.5L3 13zM3 6l5 2.5L13 6M8 8.5v7M19 5v10m-2.5-2.5L19 15l2.5-2.5M3 20h18',
  自动排版: 'M3 3h18v18H3zM6.5 6.5h4v11h-4zM14 6.5h3.5v4H14zM14 13.5h3.5v4H14z',
  方向建议: 'M3 9l9-4 4 9-9 4zM5 21h15M20 12a10 10 0 0 0-3-9m0 4V3h4',
  支撑: 'M3 4h18M5 7v3l7 5 7-5V7M12 15v5M6 20h12',
  打印设置: 'm2.5 7 9-4 9 4-9 4zM2.5 12l6.5 3M2.5 17l6.5 3M13 15h8M15 13.5v3M13 20h8M19 18.5v3',
  开始切片: 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
  悬空检查: 'M3 4h18v4H8v12H3zM17 12v4m0 3.5v.25',
  自动支撑: 'M3 4h10M4 8v3l5 4 5-4V8M9 15v5m-5 0h10M19 3q0 3-3 4 3 .5 3 4 0-3.5 3-4-3-1-3-4z',
  添加支撑: 'M3 4h11M4 8v3l5 4 5-4V8M9 15v5m-5 0h10M19 13v6m-3-3h6',
  删除支撑: 'M3 4h11M4 8v3l5 4 5-4V8M9 15v5m-5 0h10M16 16h6',
  禁止支撑区域: 'M3 9V4h5M3 15v5h5M16 4h5v5M16 20h5v-5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M8.5 8.5l7 7',
  支撑检查: 'M3 4h13M4 8v3l5 4 5-4V8M9 15v5m-5 0h7M14 17l2.5 2.5L22 14',
  清空支撑: 'M3 6h18M9 3h6M5 9l1 12h12l1-12M9 10v2l3 2.5 3-2.5v-2M12 14.5V18',
  返回打印准备: 'M9 4 3 10l6 6M3 10h12a5 5 0 0 1 0 10h-3',
  单层显示: 'M3 12l9-4 9 4-9 4zM5 6l7-3 7 3M5 18l7 3 7-3',
  累计显示: 'm3 8 6-4 6 4-6 4zM3 12.5l6 4 6-4M3 17l6 4 6-4M20 17V4m-2.5 3L20 4l2.5 3',
  上一层: 'M3 16l9-4 9 4-9 4zM12 9V3M8 7l4-4 4 4',
  下一层: 'M3 8l9-4 9 4-9 4zM12 15v6M8 17l4 4 4-4',
  播放: 'M6 3l14 9-14 9z',
  暂停: 'M6 4h3v16H6zM15 4h3v16h-3z',
  显示方式: 'M3 5h3v3H3zM3 11h3v3H3zM3 17h3v3H3zM10 6.5h11M10 12.5h9M10 18.5h7',
  路径预览: 'M3 5h15a3.5 3.5 0 0 1 0 7H6a3.5 3.5 0 0 0 0 7h14m-3-3 3 3-3 3',
  打印报告: 'M4 3h10l6 6v12H4zM14 3v6h6M8 12l4 2 4-2M8 16l4 2 4-2',
  打印任务: 'M7 8V4h10v4M5 18H3V8h18v10h-2M7 14h10v7H7zM17 11h1',
  创建打印任务: 'M6 8V4h10v4M9 18H3V8h17v4M6 12h2M16 14v8m-4-4h8',
  打印执行: 'M3 4h18M8 4v4l4 3 4-3V4M5 15h14v5H5z',
  设备信息:
    'M3 3h18v8M3 3v18h8M7 3v4l3 2.5L13 7V3M6 14h4M22 17a5 5 0 1 1-10 0 5 5 0 1 1 10 0M17 16.8v2.7M17 14.5v.1',
  打印进度: 'M4 20h16M4 16h16M4 12h11M4 8h6M13 3h8v3l-4 3-4-3z',
  打印记录: 'M10 3H5v18h14v-7M8 8h2M8 12h3M8 16h7M22 7.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0M17.5 5.5v2l1.5 1',
  打印文件: 'M4 3h10l6 6v12H4zM14 3v6h6M10 11l-3 3 3 3M14 11l3 3-3 3',
  返回打印方案: 'M8 3 3 8l5 5M3 8h12a5 5 0 0 1 5 5M4 17h12l4 4H8z',
  继续: 'M5 4l11 8-11 8zM20 4v16',
  取消打印: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9h6v6H9z',
  重新打印: 'M20 8a9 9 0 1 0 .4 7M20 3v5h-5M8 12h8M8 15.5h8',
}
export function PrintIcon({ name }: { name: string }) {
  return (
    <CliniVolIcon>
      <path d={symbols[name]} />
    </CliniVolIcon>
  )
}
const groups = {
  execute: ['设备信息', '打印进度', '打印记录', '打印文件', '返回打印方案'],
  setup: ['模型检查', '移动', '旋转', '放置', '自动排版', '方向建议', '支撑', '打印设置'],
  support: [
    '返回打印准备',
    '悬空检查',
    '自动支撑',
    '添加支撑',
    '删除支撑',
    '禁止支撑区域',
    '支撑检查',
    '清空支撑',
  ],
  preview: [
    '返回打印准备',
    '单层显示',
    '累计显示',
    '上一层',
    '下一层',
    '播放',
    '显示方式',
    '路径预览',
    '打印报告',
  ],
}
type Props = {
  mode: keyof typeof groups
  busy: boolean
  hidden: Kind[]
  active: string[]
  disabled: string[]
  choose: (name: string) => void
  state: PrintState
  historicalLabel?: string
  readonly: boolean
  primary?: PrimaryAction
  submitLabel: string
  reporting: boolean
  submitReason: string
  count: number
  toggle?: () => void
  open: boolean
  perspective: boolean
  stale: boolean
  hasResult: boolean
  status: string
}
export default function PrintTools(p: Props) {
  const { state, choose, active, disabled } = p
  const toolbar = useRef<HTMLDivElement>(null)
  const [limit, resize] = useState(9)
  useLayoutEffect(() => {
    const el = toolbar.current!
    const observer = new ResizeObserver(() => {
      const w =
        el.clientWidth -
        el.querySelector('.fea-actions')!.clientWidth -
        el.querySelector('.cad-medical-common')!.clientWidth -
        (p.mode === 'setup' ? 132 : p.mode === 'preview' ? 56 : 36)
      resize(w >= 340 ? 9 : Math.max(1, Math.floor((w - 54) / 36)))
    })
    observer.observe(el)
    observer.observe(el.querySelector('.fea-actions')!)
    return () => observer.disconnect()
  }, [p.mode])
  const items =
    p.readonly && p.mode === 'setup'
      ? ['模型检查', ...(p.hasResult ? ['切片结果', '打印报告'] : [])]
      : groups[p.mode]
  const pathOptions = kinds.map((kind) => ({
    value: 'path-' + kind,
    content: (
      <span className="print-kind print-menu-kind">
        <i style={{ background: paths[kind][1] }} />
        {paths[kind][0]}
        {!p.hidden.includes(kind) && <CheckIcon size={16} />}
      </span>
    ),
  }))
  const menu = (label: string, options: string[]) => (
    <CadToolDropdown
      label={label}
      icon={label === '视图' ? <GridViewIcon /> : <CadIcon name={label} />}
      options={options.map((content) => ({
        value: content,
        content,
        active: active.includes(content),
        disabled: disabled.includes(content),
      }))}
      onChoose={choose}
      active={options.some((n) => active.includes(n)) && ['测量', '选区'].includes(label)}
    />
  )
  return (
    <div className="cad-toolbar fea-toolbar" ref={toolbar} aria-label="3D 打印专业工具栏">
      <div className="cad-tool-palette fea-palette">
        <div className="fea-phase" role="group" aria-label="A区打印工具">
          {p.busy ? (
            <span role="status" className="fea-running">
              <Loading size="small" />
              {p.status}
              {state.active && (
                <Button size="small" variant="text" onClick={state.cancel}>
                  取消计算
                </Button>
              )}
            </span>
          ) : (
            <>
              {items.slice(0, limit).map((n) => {
                if (n === '显示方式')
                  return (
                    <CadToolDropdown
                      key={n}
                      label={n}
                      icon={<PrintIcon name={n} />}
                      options={pathOptions}
                      minWidth={168}
                      onChoose={choose}
                    />
                  )
                const label = n === '播放' && active.includes('播放') ? '暂停' : n
                return (
                  <IconButton
                    key={n}
                    name={label}
                    icon={<PrintIcon name={label === '切片结果' ? '开始切片' : label} />}
                    active={active.includes(n)}
                    disabled={disabled.includes(n)}
                    run={() => choose(n)}
                  />
                )
              })}
              {items.length > limit && (
                <CadToolDropdown
                  label="更多功能"
                  icon={
                    <CliniVolIcon>
                      <path d="M4 12h.5M12 12h.5M20 12h.5" />
                    </CliniVolIcon>
                  }
                  options={items.slice(limit).map((n) => ({
                    value: n,
                    content: n,
                    children: n === '显示方式' ? pathOptions : undefined,
                    active: active.includes(n),
                    disabled: disabled.includes(n),
                  }))}
                  onChoose={choose}
                />
              )}
              {p.mode === 'setup' && !p.readonly && (
                <Button
                  className="fea-run"
                  theme="primary"
                  variant="outline"
                  disabled={disabled.includes('开始切片')}
                  onClick={() => choose('开始切片')}
                >
                  {p.stale ? '重新切片' : '开始切片'}
                </Button>
              )}
            </>
          )}
        </div>
        <div className="cad-medical-common" role="group" aria-label="B区固定通用工具">
          <span className="workspace-action-divider cad-ab-divider" />
          {!p.readonly && (
            <>
              <IconButton name="撤销" icon={<RollbackIcon />} disabled={!state.undo} run={() => state.undo?.()} />
              <IconButton name="重做" icon={<RollfrontIcon />} disabled={!state.redo} run={() => state.redo?.()} />
            </>
          )}
          {menu('选区', ['选取对象', '选取三角面', '清空选区'])}
          {menu('测量', ['两点距离', '三点角度', '结束测量'])}
          {menu('视图', [
            '适配视图',
            '等轴测',
            '前视图',
            '后视图',
            '左视图',
            '右视图',
            '上视图',
            '下视图',
            p.perspective ? '切换正交视图' : '切换透视视图',
          ])}
          {menu('显示', [
            '打印平台',
            '平台网格',
            '成型范围',
            '坐标轴',
            '模型',
            '三角网格',
            '显示支撑',
            '悬空区域',
            '标尺',
          ])}
          <IconButton
            name="网格信息"
            icon={<CadIcon name="网格信息" />}
            active={active.includes('网格信息')}
            run={() => choose('网格信息')}
          />
        </div>
      </div>
      <div className="fea-actions">
        {p.reporting && (
          <span role="status" className="fea-running">
            <Loading size="small" />
            生成打印准备报告中
          </span>
        )}
        {p.historicalLabel && <HistoricalResultTag label={p.historicalLabel} />}
        {p.toggle && (
          <Button
            variant="text"
            theme="primary"
            className={'review-opinion-trigger' + (p.open ? ' review-opinion-trigger-active' : '')}
            icon={<ListDemandIcon size={16} />}
            aria-expanded={p.open}
            onClick={p.toggle}
          >
            审核意见{p.count ? ' ' + p.count : ''}
          </Button>
        )}
        {!p.readonly && (
          <WorkspaceTaskActions
            submitLabel={p.submitLabel}
            submitButtonTag="button"
            saveState={
              state.saving
                ? 'saving'
                : state.dirty
                  ? state.error
                    ? 'failed'
                    : 'unsaved'
                  : state.p?.savedAt
                    ? 'saved'
                    : 'unchanged'
            }
            savedAt={state.p?.savedAt}
            disabled={!!p.submitReason}
            disabledReason={p.submitReason}
            readOnly={false}
            onSubmit={() => choose('提交审核')}
            onSubmitSalesperson={() => {}}
          />
        )}
        {p.readonly && p.primary && (
          <div className="workspace-persistence-actions">
            <Button
              tag="button"
              className="review-submit-main"
              theme="primary"
              disabled={p.primary.disabled}
              onClick={p.primary.run}
            >
              <PrintIcon name={p.primary.icon} />
              {p.primary.label}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
