import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Tooltip } from 'tdesign-react'
import {
  AddIcon,
  BrowseIcon,
  BrowseOffIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisIcon,
  FolderIcon,
  LockOnIcon,
} from '../design-system/tdesign'
import { CliniVolIcon } from '../design-system/CliniVolIcon'
import CadIcon from '../cad/CadIcon'
import { TreeHeader } from '../fea/FeaTree'
import { FeaIcon } from '../fea/FeaTools'
import ProfessionalTreeHeading from '../professional/ProfessionalTreeHeading'
import ProfessionalPanelAction from '../professional/ProfessionalPanelAction'
import type { Editor } from './usePrintEditor'
import { statusNames } from './usePrintExecution'
import { symbols } from './PrintTools'
import './PrintTree.css'

type Row = {
  key: string
  label: string
  status?: string
  icon?: ReactNode
  current?: boolean
  disabled?: boolean
  locked?: boolean
  action?: () => void
  fit?: () => void
  contents?: Row[]
  menu?: { kind: 'source' | 'plan' | 'item'; id: string }
  eye?: { visible: boolean; toggle: () => void }
}
const tool = (name: string, size = 16) => (
  <CliniVolIcon size={size}>
    <path d={symbols[name]} />
  </CliniVolIcon>
)
const fold = (open: boolean) => (open ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />)

function matching(row: Row, query: string): Row[] {
  if (row.label.toLowerCase().includes(query)) return [row]
  const contents = row.contents?.flatMap((child) => matching(child, query))
  return contents?.length ? [{ ...row, contents }] : []
}
function selectedPath(rows: Row[]): string[] {
  for (const row of rows) {
    if (row.current) return [row.key]
    const child = row.contents && selectedPath(row.contents)
    if (child?.length) return [row.key, ...child]
  }
  return []
}

export default function PrintTree({ e, close }: { e: Editor; close: () => void }) {
  const [filter, setFilter] = useState('')
  const [closed, setClosed] = useState<string[]>([])
  const { p, config, plan, result, pane, props, readonly, blocked, stats } = e
  const execution = e.execution,
    approved = !!execution.current
  const query = filter.trim().toLowerCase()
  const objects: Row[] = e.items.map((i) => {
    const visible = readonly ? (e.displayPlan.instances.find((t) => t.id === i.id)?.visible ?? true) : i.visible
    const toggle = () => e.planAction('显隐', i.id)
    return {
      key: 'item-' + i.id,
      label: i.name,
      current: e.selected === i.id && pane === '打印对象',
      action: () => e.jump('打印对象', i.id),
      locked: readonly || i.locked,
      eye: { visible, toggle },
      menu: { kind: 'item', id: i.id },
      fit: () => {
        if (!visible) toggle()
        requestAnimationFrame(() => e.scene.current?.fit(i.id))
      },
    }
  })
  const sources: Row[] = [
    {
      key: 'cad',
      label: 'CAD 设计',
      contents: p.models.map((m) => ({
        key: 'source-' + m.objectId,
        label: m.name,
        locked: true,
        current: pane === '上游模型' && e.source === m.objectId,
        action: () => {
          e.inspect(m.objectId)
          e.jump('上游模型')
        },
        fit: () => requestAnimationFrame(() => e.scene.current?.fit(m.objectId)),
        menu: { kind: 'source', id: m.objectId },
      })),
    },
  ]
  if (p.fea) {
    sources.push({
      key: 'fea',
      label: '有限元分析',
      contents: ['静力分析报告', '应力与位移结果'].map((label, n) => ({
        key: label,
        label,
        locked: true,
        current: pane === label,
        action: () => e.jump(label),
        icon: <FeaIcon name={n ? '总位移' : '分析报告'} size={16} />,
      })),
    })
  }
  const details: Row[] = [
    {
      key: 'settings',
      label: '打印设置',
      icon: tool('打印设置'),
      current: pane === '打印设置',
      action: () => e.choose('打印设置'),
    },
    {
      key: 'items',
      label: '打印对象',
      contents: objects,
      icon: objects.length ? undefined : <FolderIcon size={16} />,
      action: objects.length ? undefined : () => e.jump('打印方案'),
    },
  ]
  if (e.s.support || plan.add.length || plan.block.length || e.supportMode || e.check?.supports.length) {
    details.push({
      key: 'support',
      label: '支撑',
      current: pane === '支撑',
      icon: tool('支撑'),
      action: () => e.choose('支撑'),
      eye: { visible: e.supportVisible, toggle: () => e.choose('显示支撑') },
    })
  }
  if (stats || result?.stale) {
    details.push({
      key: 'slice',
      label: stats ? '切片结果' : '切片结果 · 已失效',
      icon: tool('开始切片'),
      current: pane === '切片结果',
      disabled: !stats,
      action: () => e.choose('切片结果'),
    })
  }
  const report: Row = {
    key: 'report',
    label: '打印准备报告',
    current: !e.inTask && pane === '打印报告',
    icon: tool('打印报告'),
    action: () => e.choose('打印报告'),
  }
  if (stats && result?.report) details.push(report)
  const candidates: Row[] = config.plans.map((candidate) => {
    const active = candidate.id === plan.id
    return {
      key: 'plan-' + candidate.id,
      label: candidate.name,
      current: active && pane === '打印方案',
      locked: readonly,
      contents: active ? details : undefined,
      icon: active ? undefined : fold(false),
      disabled: !active && blocked,
      menu: { kind: 'plan', id: candidate.id },
      action: () => (active ? e.jump('打印方案') : e.switchPlan(candidate.id)),
    }
  })
  const final: Row[] = [
    {
      key: 'submitted-plan',
      label: '打印方案',
      current: !approved && pane === '打印方案',
      action: () => e.jump('打印方案'),
    },
    {
      key: 'submitted-items',
      label: '打印对象',
      contents: approved ? undefined : objects,
      action: () => e.jump('打印对象', e.items[0]?.id),
    },
  ]
  if (result?.report) final.push({ ...report, current: !approved && report.current })
  if (stats)
    final.push({
      key: 'submitted-slice',
      label: '切片结果',
      current: !approved && pane === '切片结果',
      icon: tool('开始切片'),
      action: () => e.choose('切片结果'),
    })
  if (stats)
    final.push({
      key: 'file',
      label: '打印文件',
      current: pane === '成果文件',
      icon: tool('打印文件'),
      action: () => e.jump('成果文件'),
    })
  const children: Row[] =
    readonly || props.openSubmitted
      ? [
          {
            key: 'submission',
            label: '最终成果',
            locked: true,
            current: readonly && pane === '最终成果',
            action: () => (readonly ? e.jump('最终成果') : props.openSubmitted?.()),
            contents: readonly ? final : undefined,
          },
        ]
      : []
  const groups: Row[] = []
  if (!readonly || approved)
    groups.push(
      { key: 'source', label: '上游成果', icon: <CadIcon name="参考模型" size={20} />, contents: sources },
      { key: 'plans', label: '打印方案', icon: tool('打印设置', 20), contents: candidates },
    )
  groups.push({ key: 'results', label: '提交成果', icon: <FolderIcon size={20} />, contents: children })
  if (execution.current?.jobs.length)
    groups.push({
      key: 'jobs',
      label: '打印任务',
      icon: tool('打印任务', 20),
      contents: execution.current.jobs.map((j) => ({
        key: 'exec-' + j.id,
        label: j.name,
        current: execution.job?.id === j.id,
        status: statusNames[j.status],
        action: () => execution.choose(j),
        fit: () => e.scene.current?.fit(),
      })),
    })
  const path = selectedPath(groups)
  useEffect(() => {
    const ancestors = path.slice(0, -1)
    setClosed((old) => (old.some((k) => ancestors.includes(k)) ? old.filter((k) => !ancestors.includes(k)) : old))
  }, [path.join('/')])

  const tree = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const list = tree.current
    if (!list || !execution.job?.id) return
    const selected = list.querySelector('[data-current=true] .print-job-status')?.closest('.fea-tree-row')
    if (!selected) return
    const row = selected.getBoundingClientRect(),
      area = list.getBoundingClientRect()
    if (row.bottom > area.bottom) list.scrollTop += row.bottom - area.bottom
    else if (row.top < area.top) list.scrollTop += row.top - area.top
  }, [execution.job?.id, closed])
  function toggle(key: string) {
    setClosed((old) => (old.includes(key) ? old.filter((k) => k !== key) : [...old, key]))
  }
  function row(r: Row, depth: number): ReactNode {
    const folder = !!r.contents?.length,
      expanded = !!query || !closed.includes(r.key)
    const menu = !blocked || (readonly && r.menu?.kind === 'item') ? r.menu : undefined
    const planId = menu?.kind === 'plan' ? menu.id : undefined
    const editing = planId && e.dialog === '行内重命名' && e.target === planId
    const eyeLabel = r.eye && (r.eye.visible ? '隐藏' : '显示') + r.label
    return (
      <div key={r.key}>
        <div
          className="fea-tree-row"
          data-current={!!r.current}
          data-child={depth === 2}
          data-level={depth}
          onContextMenu={
            menu
              ? (event) => {
                  event.preventDefault()
                  e.context({ ...menu, x: event.clientX, y: event.clientY })
                }
              : undefined
          }
        >
          {folder && (
            <button
              className="fea-case-toggle"
              aria-label={(expanded ? '收起' : '展开') + r.label}
              aria-expanded={expanded}
              disabled={!!query}
              onClick={() => toggle(r.key)}
            >
              {fold(expanded)}
            </button>
          )}
          {editing ? (
            <input
              className="print-plan-name"
              aria-label="打印方案名称"
              autoFocus
              maxLength={120}
              value={e.name}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => e.rename(event.currentTarget.value)}
              onBlur={() => (e.name.trim() ? void e.confirm() : e.ask(''))}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Escape') e.ask('')
                if (event.key === 'Enter' && e.name.trim()) event.currentTarget.blur()
              }}
            />
          ) : (
            <button
              className="fea-node"
              title={r.label}
              disabled={r.disabled}
              data-leaf={!folder && !r.icon && depth > 1}
              aria-current={r.current || undefined}
              aria-haspopup={menu ? 'menu' : undefined}
              onClick={() => {
                if (r.action) {
                  e.expand()
                  r.action()
                } else if (!query && folder) toggle(r.key)
              }}
              onDoubleClick={planId ? () => e.planAction('行内重命名', planId) : r.fit}
            >
              {r.icon}
              <span>{r.label}</span>
            </button>
          )}
          {r.eye && (
            <button
              className="fea-eye"
              data-visible={r.eye.visible}
              aria-label={eyeLabel}
              title={eyeLabel}
              onClick={r.eye.toggle}
              disabled={blocked && !readonly}
            >
              {r.eye.visible ? <BrowseIcon size={16} /> : <BrowseOffIcon size={16} />}
            </button>
          )}
          {r.status && <small className="print-job-status">{r.status}</small>}
          {r.locked && <LockOnIcon size={16} />}
          {menu && !editing && (
            <button
              className="fea-eye"
              data-visible="true"
              aria-label={r.label + '更多操作'}
              aria-haspopup="menu"
              title="更多操作"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect()
                e.context({ ...menu, x: box.left, y: box.bottom })
              }}
            >
              <EllipsisIcon size={16} />
            </button>
          )}
        </div>
        {expanded && r.contents?.map((child) => row(child, depth + 1))}
      </div>
    )
  }
  const shown = groups.flatMap((g) => matching(g, query))
  return (
    <>
      <TreeHeader close={close} filter={filter} setFilter={setFilter} />
      <div ref={tree} className="cad-tree-scroll fea-tree print-tree">
        {shown.map((g) => {
          const expanded = !!query || !closed.includes(g.key)
          return (
            <section className="cad-tree-group" key={g.key}>
              <ProfessionalTreeHeading
                wrapperClassName="fea-tree-heading"
                className="cad-tree-group-title"
                labelTag="strong"
                open={expanded}
                label={g.label}
                icon={g.icon}
                disabled={!!query}
                onClick={() => toggle(g.key)}
                endAction={g.key === 'plans' && !readonly && (
                  <Tooltip content="新建方案">
                    <ProfessionalPanelAction
                      aria-label="新建方案"
                      disabled={blocked}
                      onClick={() => e.planAction('新建方案', '')}
                    >
                      <AddIcon size={20} />
                    </ProfessionalPanelAction>
                  </Tooltip>
                )}
              />
              {expanded && g.contents?.map((child) => row(child, 1))}
              {expanded && !g.contents?.length && <p className="fea-tree-empty">尚未生成提交成果</p>}
            </section>
          )
        })}
        {!shown.length && <p className="fea-tree-empty">未找到匹配的节点</p>}
      </div>
    </>
  )
}
