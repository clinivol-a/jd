import { Tooltip, Button, Loading, Tag } from 'tdesign-react'
import { CliniVolIcon } from '../design-system/CliniVolIcon'
import { ListDemandIcon, RollbackIcon, RollfrontIcon, GridViewIcon } from '../design-system/tdesign'
import CadToolDropdown from '../cad/CadToolDropdown'
import CadIcon from '../cad/CadIcon'
import WorkspaceTaskActions, { HistoricalResultTag } from '../WorkspaceTaskActions'
import { localTestToolsEnabled } from '../professional/localTestTools'
import type { ReactNode } from 'react'
import type { Display, JobAction, Tool, ViewProps } from './types'

export type Pane =
  | 'case'
  | 'object'
  | 'check'
  | 'material'
  | 'mesh'
  | 'load'
  | 'support'
  | 'settings'
  | 'verify'
  | 'log'
  | 'results'
  | 'report'
  | 'measure'
  | 'info'
  | 'conditions'
export type Nav = { pane: Pane; id?: string; locate?: 'stress' | 'displacement' | 'probe' | 'deform' }
const paths: Record<string, ReactNode> = {
  几何检查: <path d="m3 7 8-4 8 4-8 4zM3 7v10l8 4v-10M19 7v4m-5 6 2.5 2.5L22 14" />,
  材料: <path d="m3 9 9-5 9 5v7l-9 5-9-5zM3 9l9 5 9-5M12 14v7M6.5 11v6.5M9.3 12.5V19" />,
  网格: <path d="M3 17 10 3l11 11-6 7zM10 3l5 18M3 17l18-3" />,
  载荷: <path d="M3 20h18M6 3v12m-3-3 3 3 3-3M18 3v12m-3-3 3 3 3-3" />,
  约束: <path d="M3 14h18M6 14l6-11 6 11M6 17l-3 4m9-4-3 4m9-4-3 4" />,
  求解设置: (
    <>
      <path d="M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11" />
      <circle cx="10" cy="6" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="8" cy="18" r="2" />
    </>
  ),
  计算日志: <path d="M4 4h16v16H4zM8 9l3 3-3 3m5 0h4" />,
  等效应力: (
    <>
      <path d="M2 12C6 3 10 3 16 4s7 10 2 14S0 21 2 12Z" />
      <path d="M7 12C9 5 20 7 16 13s-11 4-9-1Z" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  总位移: <path d="M4 4v16h16M8 15Q11 7 20 7m-4-4 4 4-4 4" />,
  结果查询: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="m15 15 6 6M8 12V9m4 3V6" />
    </>
  ),
  变形显示: (
    <>
      <path d="M3 6c6-2 11-2 18 0v6c-7-2-12-2-18 0Z" />
      <path d="M3 15v5h18v-5M6 15h12" strokeDasharray="3 3" />
    </>
  ),
  分析报告: <path d="M5 3h10l4 4v14H5zM14 3v5h5M9 12h6M9 16h4" />,
  工况: <path d="m3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4" />,
}
export const FeaIcon = ({ name, size = 20 }: { name: string; size?: number }) => (
  <CliniVolIcon size={size}>{paths[name]}</CliniVolIcon>
)
export function IconButton({
  name,
  icon,
  active,
  disabled,
  run,
}: {
  name: string
  icon?: ReactNode
  active?: boolean
  disabled?: boolean
  run: () => void
}) {
  return (
    <Tooltip content={name} overlayClassName="cad-passive-tooltip">
      <span className="cad-tool-hit">
        <button
          type="button"
          className={'cad-tool' + (active ? ' cad-tool-active' : '')}
          aria-label={name}
          aria-pressed={active}
          disabled={disabled}
          onClick={run}
        >
          {icon || <FeaIcon name={name} />}
        </button>
      </span>
    </Tooltip>
  )
}
const groups = {
  setup: [
    ['几何检查', 'check'],
    ['材料', 'material'],
    ['网格', 'mesh'],
    ['载荷', 'load'],
    ['约束', 'support'],
    ['求解设置', 'settings'],
  ],
  fields: [
    ['等效应力', 'stress'],
    ['总位移', 'displacement'],
  ],
  helpers: [
    ['结果查询', 'probe'],
    ['变形显示', 'deform'],
  ],
} as const
const runningLabel: Record<JobAction, string> = {
  check: '几何检查中',
  mesh: '生成网格中',
  solve: '求解中',
  report: '生成报告中',
}
type Props = {
  local?: boolean
  draftType?: string
  runningJob?: JobAction
  solveReason: string
  stale: boolean
  hasReport: boolean
  pane: Pane
  choose: (key: string) => void
  disabled: boolean
  readOnly: boolean
  reviewing: boolean
  doctorReview: boolean
  hasMesh: boolean
  hasResults: boolean
  showBC: boolean
  display: Display
  tool: Tool
  projection: ViewProps['projection']
  deform: number
  undo?: () => void
  redo?: () => void
  saveState: 'saving' | 'saved' | 'failed' | 'unchanged' | 'unsaved'
  savedAt?: string
  submitReason: string
  toggleReview?: () => void
  count: number
  reviewOpen: boolean
  historicalLabel?: string
}
function AnalysisTools(p: Props) {
  if (p.draftType) return <span className="fea-draft-type">{p.draftType} · 暂不支持求解</span>
  const action = (id: string) => () => p.choose(id)
  if (p.runningJob && !p.readOnly) {
    return (
      <div className="fea-job-tools">
        <IconButton name="计算日志" active={p.pane === 'log'} run={action('log')} />
        <span className="fea-running" role="status">
          <Loading size="small" />
          {runningLabel[p.runningJob]}
        </span>
        <Button variant="outline" onClick={action('cancel')}>
          取消计算
        </Button>
      </div>
    )
  }

  const results =
    p.readOnly ||
    (p.hasResults &&
      (p.pane === 'results' ||
        p.pane === 'report' ||
        (['info', 'measure', 'log'].includes(p.pane) && ['stress', 'displacement'].includes(p.display))))
  const renderTool = ([label, id]: (typeof groups)[keyof typeof groups][number]) => (
    <IconButton
      key={id}
      name={label}
      active={
        id === p.pane ||
        (p.pane !== 'report' && id === p.display) ||
        id === p.tool ||
        (id === 'deform' && !!p.deform)
      }
      disabled={p.disabled || (results && !p.hasResults)}
      run={action(id)}
    />
  )
  if (results) {
    return (
      <>
        {p.readOnly && (
          <>
            <Button variant="text" onClick={action('conditions')}>
              计算条件
            </Button>
            <span className="workspace-action-divider" aria-hidden="true" />
          </>
        )}
        <div role="group" aria-label="云图切换" className="fea-view-tools">
          {groups.fields.map(renderTool)}
        </div>
        <span className="workspace-action-divider" aria-hidden="true" />
        <div role="group" aria-label="辅助工具" className="fea-view-tools fea-view-helpers">
          {groups.helpers.map(renderTool)}
        </div>
        {!p.doctorReview && (
          <Button
            tag="button"
            className="fea-run"
            theme="primary"
            variant="outline"
            disabled={p.disabled || (p.readOnly && !p.hasReport)}
            onClick={action(p.hasReport || p.readOnly ? 'report' : 'generate')}
          >
            {p.hasReport || p.readOnly ? '查看报告' : '生成报告'}
          </Button>
        )}
      </>
    )
  }
  return (
    <>
      {groups.setup.map(renderTool)}
      {p.hasResults ? (
        <Button tag="button" className="fea-run" variant="outline" disabled={p.disabled} onClick={action('results')}>
          查看结果
        </Button>
      ) : (
        <Tooltip content={p.solveReason} overlayClassName="cad-passive-tooltip" placement="top">
          <span className="fea-run">
            <Button
              tag="button"
              theme="primary"
              variant="outline"
              disabled={p.disabled || !!p.solveReason}
              aria-description={p.solveReason || undefined}
              onClick={action('solve')}
            >
              {p.stale ? '重新求解' : '开始求解'}
            </Button>
          </span>
        </Tooltip>
      )}
    </>
  )
}

export function FeaTools(p: Props) {
  const action = (id: string) => () => p.choose(id)
  return (
    <div className="cad-toolbar fea-toolbar" data-doctor-review={p.doctorReview} aria-label="有限元专业工具栏">
      <div className="cad-tool-palette fea-palette">
        <div role="group" aria-label="A区分析工具" className="fea-phase" data-read-only={p.readOnly}>
          <AnalysisTools {...p} />
        </div>
        <div className="cad-medical-common" role="group" aria-label="B区固定通用工具">
          <span className="workspace-action-divider cad-ab-divider" />
          {!p.doctorReview && (
            <>
              <IconButton name="撤销" icon={<RollbackIcon />} disabled={!p.undo || p.disabled} run={() => p.undo?.()} />
              <IconButton name="重做" icon={<RollfrontIcon />} disabled={!p.redo || p.disabled} run={() => p.redo?.()} />
            </>
          )}
          <CadToolDropdown
            label="选区"
            icon={<CadIcon name="选区" />}
            active={['face', 'region'].includes(p.tool)}
            options={[
              { value: 'region', content: '相邻表面' },
              { value: 'face', content: '单个三角面' },
              { value: 'clear', content: '清空选区' },
            ]}
            onChoose={p.choose}
          />
          <CadToolDropdown
            label="测量"
            icon={<CadIcon name="测量" />}
            active={['distance', 'angle'].includes(p.tool)}
            options={[
              { value: 'distance', content: '两点距离' },
              { value: 'angle', content: '三点角度' },
              { value: 'select', content: '结束测量' },
            ]}
            onChoose={p.choose}
          />
          <CadToolDropdown
            label="视图"
            icon={<GridViewIcon />}
            options={[
              ...Object.entries({
                fit: '适配全部可见模型',
                iso: '等轴测',
                front: '前视图',
                back: '后视图',
                left: '左视图',
                right: '右视图',
                top: '上视图',
                bottom: '下视图',
              }).map(([value, content]) => ({ value, content, divider: value === 'fit' || value === 'bottom' })),
              { value: 'projection', content: p.projection === 'orthographic' ? '切换透视视图' : '切换正交视图' },
            ]}
            onChoose={p.choose}
          />
          <CadToolDropdown
            label="显示"
            icon={<CadIcon name="显示" />}
            options={[
              { value: 'geometry', content: p.local ? '原始几何' : 'CAD 几何', active: p.display === 'geometry' },
              { value: 'grid', content: '计算网格', disabled: !p.hasMesh, active: p.display === 'mesh' },
              { value: 'bc', content: p.showBC ? '隐藏载荷和约束' : '显示载荷和约束', divider: true },
              { value: 'show', content: '显示所有对象' },
            ]}
            onChoose={p.choose}
          />
          <IconButton
            name="网格信息"
            icon={<CadIcon name="网格信息" />}
            active={p.pane === 'info'}
            run={action('info')}
          />
        </div>
      </div>
      <div className="fea-actions">
        {p.readOnly && !p.reviewing && (
          localTestToolsEnabled && p.local
            ? <Tag size="small" theme="warning">待审核（模拟）</Tag>
            : <HistoricalResultTag label={p.historicalLabel} />
        )}
        {p.toggleReview && (
          <Button
            variant="text"
            theme="primary"
            className={p.reviewOpen ? 'review-opinion-trigger review-opinion-trigger-active' : 'review-opinion-trigger'}
            icon={<ListDemandIcon size={16} />}
            aria-expanded={p.reviewOpen}
            onClick={p.toggleReview}
          >
            审核意见{p.count ? ' ' + p.count : ''}
          </Button>
        )}
        {!p.readOnly && (
          <WorkspaceTaskActions
            submitButtonTag="button"
            saveState={p.saveState}
            savedAt={p.savedAt}
            disabled={!!p.submitReason}
            disabledReason={p.submitReason}
            readOnly={false}
            onSubmit={action('submit')}
            onSubmitSalesperson={() => {}}
          />
        )}
      </div>
    </div>
  )
}
