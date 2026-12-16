import { useEffect, useState } from 'react'
import { Input, Tooltip } from 'tdesign-react'
import {
  AddIcon,
  CheckCircleIcon,
  ErrorCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ViewListIcon,
  SearchIcon,
  LockOnIcon,
  BrowseIcon,
  BrowseOffIcon,
  FolderIcon,
  DeleteIcon,
} from '../design-system/tdesign'
import ProfessionalPanelAction from '../professional/ProfessionalPanelAction'
import CadContextMenu, { type CadMenuTarget } from '../cad/CadContextMenu'
import CadIcon from '../cad/CadIcon'
import { FeaIcon, type Nav } from './FeaTools'
import { analysisAvailable, analysisName, defaultAnalysisType } from './analysisTypes.mjs'
import type { AnalysisSummary, Project } from './types'

export function Collapse({ label, close }: { label: string; close: () => void }) {
  return (
    <Tooltip content="收起">
      <ProfessionalPanelAction aria-label={'收起' + label} onClick={close}>
        <ViewListIcon size={20} />
      </ProfessionalPanelAction>
    </Tooltip>
  )
}
export function LoadModelAction({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Tooltip content="载入模型" overlayClassName="cad-passive-tooltip">
      <ProfessionalPanelAction aria-label="载入模型" disabled={disabled} onClick={onClick}>
        <CadIcon name="载入模型" size={20} />
      </ProfessionalPanelAction>
    </Tooltip>
  )
}
type Row = Nav & { text: string; icon?: string; label?: string; analysis?: AnalysisSummary }
function TreeStatus({ row, project: p, checks }: { row: Row; project: Project; checks: Props['checks'] }) {
  const labels = { check: '几何检查', material: '材料', mesh: '计算网格', load: '载荷', support: '固定约束' }
  let state: '待配置' | '已完成' | '异常' | '已失效'
  if (row.pane === 'settings') state = ['direct', 'cg'].includes(p.config.solver) ? '已完成' : '待配置'
  else if (row.pane === 'results') state = p.stale ? '已失效' : '已完成'
  else {
    if (!(row.pane in labels)) return null
    const failed = p.job?.status === 'failed' && p.job.action === row.pane
    const ready = checks.find(([, key]) => key === labels[row.pane as keyof typeof labels])?.[0]
    if (failed || (row.pane === 'check' && p.check && !p.check.valid) ||
        (row.pane === 'mesh' && checks.some(([ok, key]) => key === '表面映射' && !ok))) state = '异常'
    else state = ready ? '已完成' : '待配置'
  }
  const Icon = state === '已完成' ? CheckCircleIcon : ErrorCircleIcon
  return (
    <span className="fea-tree-state" role="img" data-state={state} aria-label={state} title={state}>
      {state !== '待配置' && <Icon size={16} />}
    </span>
  )
}

type Props = {
  checks: [boolean, string, string][]
  local?: boolean
  onNew?: () => void
  onActivate: (caseId: string) => void
  onDelete?: (item: AnalysisSummary) => void
  submitted?: (caseId: string) => boolean
  loadModel?: () => void
  removeModel?: () => void
  importDisabled?: boolean
  project: Project
  nav: Nav
  version?: string
  final: boolean
  submissionOnly?: boolean
  hidden: string[]
  toggle: (id: string) => void
  select: (nav: Nav) => void
  close: () => void
}
export function TreeHeader({
  loadModel,
  removeModel,
  importDisabled,
  close,
  filter,
  setFilter,
}: Pick<Props, 'loadModel' | 'removeModel' | 'importDisabled' | 'close'> & {
  filter: string
  setFilter: (text: string) => void
}) {
  const [search, setSearch] = useState(false)
  return (
    <>
      <header className="cad-panel-header">
        <h2>模型树</h2>
        {loadModel && (
          <Tooltip content="移除模型" overlayClassName="cad-passive-tooltip">
            <ProfessionalPanelAction
              aria-label="移除模型"
              disabled={!removeModel || importDisabled}
              onClick={removeModel}
            >
              <DeleteIcon size={20} />
            </ProfessionalPanelAction>
          </Tooltip>
        )}
        {loadModel && <LoadModelAction onClick={loadModel} disabled={importDisabled} />}
        <Tooltip content="搜索">
          <ProfessionalPanelAction
            aria-label="搜索"
            aria-expanded={search}
            onClick={() => {
              setSearch(!search)
              setFilter('')
            }}
          >
            <SearchIcon size={20} />
          </ProfessionalPanelAction>
        </Tooltip>
        <Collapse label="模型树" close={close} />
      </header>
      {search && (
        <div className="fea-search">
          <Input
            autofocus
            clearable
            value={filter}
            onChange={setFilter}
            placeholder="搜索模型"
            onKeydown={(_, ctx) => {
              if (ctx.e.key === 'Escape') {
                setSearch(false)
                setFilter('')
              }
            }}
          />
        </div>
      )}
    </>
  )
}
export default function FeaTree({
  local,
  onNew,
  onActivate,
  onDelete,
  submitted,
  removeModel,
  loadModel,
  importDisabled,
  project: p,
  checks,
  nav,
  version,
  final,
  submissionOnly,
  hidden,
  toggle,
  select,
  close,
}: Props) {
  const [menu, setMenu] = useState<{ target: CadMenuTarget; bounds: DOMRect }>()
  const [filter, setFilter] = useState(''),
    [closed, setClosed] = useState<string[]>([]),
    [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    if (nav.pane === 'results' && !nav.id) {
      setCollapsed(false)
      setClosed((prev) => prev.filter((title) => title !== '分析模型'))
    }
  }, [nav.pane, nav.id])
  const c = p.config
  const children: Row[] = [
    { text: '几何检查', pane: 'check', icon: '几何检查', label: '查看几何检查' },
    { text: c.material?.name || '材料', pane: 'material', icon: '材料', label: c.material ? undefined : '设置材料' },
    { text: '计算网格', pane: 'mesh', icon: '网格' },
    ...(!c.loads.length ? [{ text: '载荷', pane: 'load' as const, icon: '载荷', label: '设置载荷' }] : []),
    ...c.loads.map((l) => ({ text: l.name, pane: 'load' as const, icon: '载荷', id: l.id })),
    ...(!c.supports.length ? [{ text: '约束', pane: 'support' as const, icon: '约束', label: '设置约束' }] : []),
    ...c.supports.map((l) => ({ text: l.name, pane: 'support' as const, icon: '约束', id: l.id })),
    { text: '求解设置', pane: 'settings', icon: '求解设置', label: '查看求解设置' },
    ...(p.solution || p.stale
      ? [{ text: p.stale ? '求解结果 · 已失效' : '求解结果', pane: 'results' as const, icon: '等效应力' }]
      : []),
  ]
  const q = filter.trim().toLowerCase()
  const cases = p.cases ?? [{ caseId: p.caseId, name: c.name, analysisType: c.analysisType ?? defaultAnalysisType }]
  const item = menu && cases.find(c => c.caseId === menu.target.id)
  const blocked = !p.canDeleteCase ? '当前服务暂不支持删除' : cases.length === 1 ? '至少保留一项分析' : item && submitted?.(item.caseId) ? '待审核，无法删除' : ''
  const rows = cases.flatMap<Row>((item) => {
    const parent: Row = { text: item.name, pane: 'case', analysis: item }
    const active = item.caseId === p.caseId
    const all = !q || '分析模型'.includes(q) || (item.name + analysisName(item.analysisType)).toLowerCase().includes(q)
    const details = active && analysisAvailable(item.analysisType) && (q || !collapsed)
      ? children.filter((r) => all || (r.text + (r.icon || '')).toLowerCase().includes(q))
      : []
    return all || details.length ? [parent, ...details] : []
  })
  function group(title: string, icon: React.ReactNode, items: Row[]) {
    const analysis = items === rows
    const expanded = !!q || !closed.includes(title)
    const showChildren = !!q || !collapsed
    const showAll = analysis || !q || title.includes(q)
    const matches = items.filter((r) => showAll || (r.text + (r.icon || '')).toLowerCase().includes(q))
    if (q && !matches.length) return null
    return (
      <section className="cad-tree-group">
        <div className="fea-tree-heading">
          <button
            className="cad-tree-group-title"
            aria-expanded={expanded}
            onClick={() => setClosed(expanded ? [...closed, title] : closed.filter((t) => t !== title))}
          >
            {expanded ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />}
            {icon}
            <strong>{title}</strong>
          </button>
          {analysis && onNew && (
            <Tooltip content="新建分析">
              <ProfessionalPanelAction
                aria-label="新建分析"
                aria-haspopup="dialog"
                disabled={importDisabled}
                onClick={onNew}
              >
                <AddIcon size={20} />
              </ProfessionalPanelAction>
            </Tooltip>
          )}
        </div>
        {expanded &&
          matches.map((r) => {
            const object = r.pane === 'object',
              parent = r.analysis,
              other = parent && parent.caseId !== p.caseId,
              draft = parent && !analysisAvailable(parent.analysisType),
              visible = !hidden.includes(r.id || '')
            return (
              <div
                className="fea-tree-row"
                key={parent?.caseId ?? r.pane + (r.id || '')}
                onContextMenu={parent && onDelete ? (event) => {
                  event.preventDefault()
                  if (importDisabled) return
                  const row = event.currentTarget
                  const box = row.getBoundingClientRect()
                  const bounds = row.closest('.cad-body')!.getBoundingClientRect()
                  setMenu({
                    target: {
                      id: parent.caseId, kind: 'object', source: 'tree',
                      x: event.clientX || box.left + 40, y: event.clientY || box.bottom,
                    },
                    bounds,
                  })
                } : undefined}
                data-child={analysis && !parent}
                data-current={!other && nav.pane === r.pane && nav.id === r.id}
              >
                {parent && !other && !draft && (
                  <button
                    className="fea-case-toggle"
                    aria-label={(showChildren ? '收起' : '展开') + r.text}
                    aria-expanded={showChildren}
                    disabled={!!q}
                    onClick={() => setCollapsed(!collapsed)}
                  >
                    {showChildren ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />}
                  </button>
                )}
                <button
                  className="fea-node"
                  aria-haspopup={parent && onDelete ? 'menu' : undefined}
                  aria-label={r.label}
                  disabled={other && (importDisabled || !onNew)}
                  title={parent && r.text !== analysisName(parent.analysisType)
                    ? r.text + ' · ' + analysisName(parent.analysisType) : r.text}
                  onClick={() => other ? onActivate(parent.caseId) : select({ pane: r.pane, id: r.id })}
                >
                  {other && !draft && <ChevronRightIcon size={16} />}
                  {draft && <FeaIcon name="工况" size={16} />}
                  {r.icon && <FeaIcon name={r.icon} size={16} />}
                  <span>{r.text}</span>
                  {draft && <small>草稿</small>}
                </button>
                {analysis && !parent && <TreeStatus row={r} project={p} checks={checks} />}
                {object && (
                  <button
                    aria-label={(visible ? '隐藏' : '显示') + r.text}
                    className="fea-eye"
                    data-visible={visible}
                    onClick={() => toggle(r.id!)}
                  >
                    {visible ? <BrowseIcon size={16} /> : <BrowseOffIcon size={16} />}
                  </button>
                )}
                {(object || (final && r.id === 'submitted')) && <LockOnIcon size={16} />}
              </div>
            )
          })}
        {expanded && !items.length && <p className="fea-tree-empty">尚未生成提交成果</p>}
      </section>
    )
  }
  return (
    <>
      {menu && item && onDelete && !importDisabled && (
        <CadContextMenu
          target={menu.target}
          bounds={menu.bounds}
          actions={[{ id: 'delete', label: blocked || '删除分析', danger: !blocked, disabled: !!blocked }]}
          onRun={() => onDelete(item)}
          onClose={() => setMenu(undefined)}
        />
      )}
      <TreeHeader
        removeModel={removeModel}
        loadModel={loadModel}
        importDisabled={importDisabled}
        close={close}
        filter={filter}
        setFilter={setFilter}
      />
      <div className="cad-tree-scroll fea-tree">
        {!submissionOnly && group(
          local ? '本地模型' : 'CAD 正式成果',
          <CadIcon name="参考模型" size={18} />,
          p.objects.map((o) => ({ text: o.name, id: o.objectId, pane: 'object' })),
        )}
        {!submissionOnly && group('分析模型', <CadIcon name="设计模型" size={18} />, rows)}
        {group(
          final && !submissionOnly ? '最终成果' : '提交成果',
          <FolderIcon size={18} />,
          version
            ? [
                { text: '静力分析报告', pane: 'report', icon: '分析报告', id: 'submitted' },
                { text: '应力与位移结果', pane: 'results', icon: '总位移', id: 'submitted' },
              ]
            : [],
        )}
      </div>
    </>
  )
}
