import { clockTime, formatDateTime, parseTimestamp } from '../dateTime'
import { Button, Switch } from 'tdesign-react'
import { useEffect, useRef, type ReactNode } from 'react'
import NumberInput from '../professional/ProfessionalInputNumber'
import type { ReviewPresentation } from '../review/types'
import { FeaFields, method, type EditProps } from './FeaFields'
import { formatValue as fmt } from './FeaViewGeometry'
import { fileUrl } from './useFeaProject'
import type { Extreme, Display, Hit, Project } from './types'
import type { Pane } from './FeaTools'
import { analysisAvailable, analysisName } from './analysisTypes.mjs'

const titles: Record<Pane, string> = {
  case: '分析工况',
  object: 'CAD 正式成果',
  check: '几何检查',
  material: '材料',
  mesh: '计算网格',
  load: '载荷',
  support: '固定约束',
  settings: '求解设置',
  verify: '计算检查',
  log: '计算日志',
  results: '分析对象',
  report: '静力分析报告',
  measure: '测量',
  info: '网格信息',
  conditions: '计算条件',
}
function formatLogLine(line: string) {
  const [stamp] = line.split(' ', 1)
  const date = parseTimestamp(stamp)
  if (!date) return line
  return `${clockTime(date)}:${String(date.getSeconds()).padStart(2, '0')}${line.slice(stamp.length)}`
}
export function prerequisites(p: Project) {
  const c = p.config
  const checks: [boolean, string, string][] = [
    [!!p.check?.valid, '几何检查', p.check?.message || '请先检查几何。'],
    [!!c.material, '材料', '请分配材料。'],
    [!!p.mesh, '计算网格', '请生成四面体网格。'],
    [!!c.loads.length, '载荷', '请施加载荷。'],
    [!!c.supports.length, '固定约束', '请施加固定约束。'],
  ]
  if (p.mesh && (c.loads.length || c.supports.length)) {
    const mapped = new Set(p.mesh.faceMap)
    const valid = [...c.loads, ...c.supports].every((l) => l.faces.every((f) => mapped.has(f)))
    checks.push([valid, '表面映射', '请重新选择作用表面。'])
  }
  return checks
}
export const jobNames = { check: '几何检查', mesh: '网格生成', solve: '求解', report: '报告生成' }
export function status(p: Project) {
  if (!analysisAvailable(p.config.analysisType)) return '分析草稿'
  const job = p.job
  if (job) {
    if (job.status === 'preparing') return '正在准备'
    const title = jobNames[job.action]
    if (job.status === 'running') return '正在' + title
    if (job.status === 'failed') return title + '失败'
    if (job.status === 'cancelled') return '已取消'
  }
  if (p.check && !p.check.valid) return '几何检查未通过'
  return p.stale
    ? '结果已失效，请重新求解'
    : p.solution
      ? '求解完成'
      : p.mesh
        ? '网格已生成'
        : p.check
          ? '几何检查通过'
          : '未开始'
}
type Props = EditProps & {
  checks: ReturnType<typeof prerequisites>
  writable: boolean
  active: boolean
  display: Display
  hit: Hit | null
  outline: boolean
  animating: boolean
  locate: (key: Extreme) => void
  deform: number
  setDeform: (v: number) => void
  presentation?: ReviewPresentation
  reset: number
  local?: boolean
  orderNo?: string
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fea-prop">
      <span>{label}</span>
      <div>{children}</div>
    </div>
  )
}
export default function FeaInspector(props: Props) {
  const {
    project: p,
    nav: { pane, id },
    presentation,
    writable,
    display,
    choose,
    hit,
    active,
    busy,
    deform,
    setDeform,
    reset,
  } = props
  const { config: c, solution: s, mesh: m, check, job } = p
  const showDeformation = deform > 0
  const stressRows = useRef<HTMLDivElement>(null)
  const displacementRows = useRef<HTMLDivElement>(null)
  const queryPanel = useRef<HTMLElement>(null)
  const deformPanel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!props.nav.locate) return
    const targets = { stress: stressRows, displacement: displacementRows, probe: queryPanel, deform: deformPanel }
    const panel = targets[props.nav.locate].current
    if (!panel) return
    panel.scrollIntoView({ block: 'nearest' })
    const highlight = { backgroundColor: 'var(--td-brand-color-light)' }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const flash = panel.animate(
      [highlight, { ...highlight, offset: 0.5 }, {}],
      { duration: 1400, easing: reduced ? 'step-end' : 'linear' },
    )
    return () => flash.cancel()
  }, [props.nav])
  useEffect(() => {
    if (hit && props.tool === 'probe') queryPanel.current?.scrollIntoView({ block: 'nearest' })
  }, [hit, props.tool])
  const object = p.objects.find((o) => o.objectId === (pane === 'object' ? id : c.objectId))!
  const locked = busy || active,
    editable = writable && !active
  const reportFile = (kind: 'report' | 'data') =>
    fileUrl(p.taskId, kind, presentation?.result, undefined, props.local, p.caseId)
  const draft = !analysisAvailable(c.analysisType)
  const preflight = pane === 'verify' || pane === 'settings'
  const summary = !draft && (preflight || pane === 'case' || pane === 'conditions')
  const missing = props.checks.filter(([ok]) => !ok).map(([, key]) => key)
  const field = (title: string, body: ReactNode) => {
    const spatial = presentation?.spatial,
      anchor = spatial?.marks.find((k) => k.id === spatial.selectedId)?.anchor
    const linked = anchor?.kind === 'fea' && anchor.feaField === 'conditions' && anchor.feaSection === title
    // Keep the stored review anchor stable when the results pane uses a different heading.
    const heading = pane === 'results' && title === '计算结果' ? '结果概览' : title
    return (
      <section
        className="fea-section"
        key={title}
        data-linked={linked}
        ref={title === '结果查询' ? queryPanel : title === '变形显示' ? deformPanel : undefined}
      >
        <h3 aria-label={title === '变形显示' ? title : undefined}>
          {heading}
          {spatial?.placing && pane === 'conditions' && (
            <Button
              theme="primary"
              variant="text"
              size="small"
              onClick={() => spatial.onPick({ kind: 'fea', feaField: 'conditions', feaSection: title })}
            >
              在此建议
            </Button>
          )}
          {title === '变形显示' && (
            <Switch
              aria-label="显示变形"
              aria-checked={showDeformation}
              value={showDeformation}
              onChange={(enabled) => setDeform(enabled ? 1 : 0)}
            />
          )}
        </h3>
        {body}
      </section>
    )
  }
  const meshStats = m ? (
    <>
      <Row label="网格状态">已生成</Row>
      <Row label="单元类型">四面体 · TET4</Row>
      <Row label="节点">{(m.nodes.length / 3).toLocaleString()}</Row>
      <Row label="体单元">{(m.elements.length / 4).toLocaleString()}</Row>
      <Row label="目标尺寸">{fmt(c.size)} mm</Row>
      <Row label="最小质量">{fmt(m.qualityMin)}</Row>
      <Row label="平均质量">{fmt(m.qualityMean)}</Row>
      <Row label="体积">{fmt(m.volume)} mm³</Row>
      <Button variant="outline" block onClick={() => choose(display === 'mesh' ? 'geometry' : 'grid')}>
        {display === 'mesh' ? '隐藏网格' : '显示网格'}
      </Button>
    </>
  ) : (
    <span>尚未生成计算网格</span>
  )
  const autoScale = () => {
    if (!s?.maxDisplacement || !check) return
    const diagonal = Math.hypot(...check.bounds.slice(3).map((n,i) => n - check.bounds[i]))
    setDeform(Math.min(10000, Math.max(1, Number((0.08 * diagonal / s.maxDisplacement).toPrecision(3)))))
  }
  const locate = (key: Extreme, name: string) => pane === 'results' && (
    <button type="button" className="fea-locate" title={'定位' + name} aria-label={'定位' + name}
      onClick={() => props.locate(key)}>
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <circle cx="10" cy="10" r="6.5" /><circle cx="10" cy="10" r="2" />
        <path d="M10 0v4m0 12v4M0 10h4m12 0h4" />
      </svg>
    </button>
  )
  const resultInfo = s && (
    <>
      <div className="fea-result-range" ref={stressRows} role="group" aria-label="等效应力">
        <Row label="最大等效应力">{fmt(s.maxStress)} MPa{locate('maxStress', '最大等效应力')}</Row>
        <Row label="最小等效应力">{fmt(s.minStress)} MPa{locate('minStress', '最小等效应力')}</Row>
      </div>
      <div className="fea-result-range" ref={displacementRows} role="group" aria-label="总位移">
        <Row label="最大总位移">{fmt(s.maxDisplacement)} mm{locate('maxDisplacement', '最大总位移')}</Row>
        <Row label="最小总位移">{fmt(s.minDisplacement)} mm{locate('minDisplacement', '最小总位移')}</Row>
      </div>
    </>
  )
  return (
    <div className="cad-inspector-scroll fea-scroll">
      <section className="fea-section">
        <h3>{props.local && pane === 'object' ? '本地模型' : titles[pane]}</h3>
        {(preflight || ['case', 'conditions'].includes(pane)) && <Row label="分析类型">{analysisName(c.analysisType)}</Row>}
        {pane === 'case' && !editable && <Row label="工况名称">{c.name}</Row>}
        {(pane !== 'case' || !editable) && <Row label={pane === 'object' ? '名称' : '分析实体'}>{object.name}</Row>}
        {['case', 'object', 'check', 'conditions', 'report'].includes(pane) && (
          <>
            {!props.local && (
              <>
                <Row label="来源订单">{props.orderNo}</Row>
                <Row label="上游版本">CAD {p.source.version}</Row>
              </>
            )}
            <Row label="坐标系">
              {p.source.coordinateSystem} · {p.source.units}
            </Row>
            <Row label="三角面">{(object.model.indices.length / 3).toLocaleString()}</Row>
          </>
        )}
        {pane === 'object' && (
          <>
            <Row label="文件校验">
              <span title={object.fileHash}>SHA-256 · {object.fileHash.slice(0, 10)}…</span>
            </Row>
            {writable && (
              <Button block disabled={locked} variant="outline" onClick={() => choose('case')}>
                设置分析实体
              </Button>
            )}
          </>
        )}
        {['load', 'support'].includes(pane) && id && writable && (
          <Button disabled={locked || props.dirty} variant="outline" block onClick={() => choose(pane)}>
            新增{titles[pane]}
          </Button>
        )}
      </section>
      {editable && ['case', 'material', 'mesh', 'load', 'support', 'settings'].includes(pane) && (
        <FeaFields {...props} key={pane + id + reset} />
      )}
      {!draft && ['check', 'object'].includes(pane) &&
        object.objectId === c.objectId &&
        field(
          '几何信息',
          <>
            {check ? (
              <>
                <Row label="封闭性">{check.valid ? '检查通过' : '未通过'}</Row>
                <Row label="开放边">{check.openEdges}</Row>
                <Row label="非流形边">{check.nonManifold}</Row>
                <Row label="退化面">{check.degenerate}</Row>
                <Row label="包围盒">
                  {check.bounds
                    .slice(3)
                    .map((n, i) => fmt(n - check.bounds[i]))
                    .join(' × ')}{' '}
                  mm
                </Row>
                <Row label="表面积">{fmt(check.area)} mm²</Row>
                {check.valid && <Row label="体积">{fmt(check.volume)} mm³</Row>}
              </>
            ) : (
              <span>尚未检查</span>
            )}
            {writable && (
              <Button theme="primary" disabled={locked} block onClick={() => choose('check')}>
                {check ? '重新检查' : '检查几何'}
              </Button>
            )}
          </>,
        )}
      {pane === 'conditions' &&
        field(
          '工况',
          <>
            <Row label="名称">{c.name}</Row>
            <Row label="分析目的">{c.purpose || '—'}</Row>
            <Row label="工程说明">{c.notes || '—'}</Row>
          </>,
        )}
      {preflight && field('求解检查', <>
        <div className="fea-preflight" data-ready={!missing.length && !props.dirty}>
          {props.dirty ? '请先应用或取消当前修改' : missing.length ? '待完成 · ' + missing.join('、') : '已满足求解条件'}
        </div>
        <Row label="分析名称">{c.name}</Row>
        <Row label="几何检查">{p.check ? p.check.valid ? '通过' : '未通过' : '尚未检查'}</Row>
        <Row label="目标单元尺寸">{fmt(c.size)} mm</Row>
        <Row label="计算网格">{m ? (m.elements.length / 4).toLocaleString() + ' 个 TET4 单元' : '尚未生成'}</Row>
        {m && <Row label="网格节点">{(m.nodes.length / 3).toLocaleString()}</Row>}
        <Row label="边界条件">{c.loads.length} 项载荷 · {c.supports.length} 项固定约束</Row>
        {(job || p.solveLogs) && <Button block variant="outline" onClick={() => choose('log')}>计算日志</Button>}
      </>)}
      {(summary || (!writable && pane === 'material')) &&
        field(
          '材料参数',
          c.material ? (
            <>
              <Row label="材料">{c.material.name}</Row>
              <Row label="杨氏模量">{c.material.E} MPa</Row>
              <Row label="泊松比">{c.material.nu}</Row>
            </>
          ) : (
            <span>尚未分配材料</span>
          ),
        )}
      {['info', 'mesh', 'conditions'].includes(pane) && field('网格统计', meshStats)}
      {(summary || (!writable && pane === 'load')) &&
        c.loads.map((l, i) =>
          field(
            '载荷 · ' +
              l.name.slice(0, 100) +
              (c.loads.filter((other) => l.name === other.name).length > 1 ? ' (' + (i + 1) + ')' : ''),
            <>
              <Row label={l.type === 'force' ? '总力' : '压力'}>
                {l.value} {l.type === 'force' ? 'N' : 'MPa'}
              </Row>
              <Row label="作用表面">{l.faces.length} 面</Row>
              <Row label={l.type === 'force' ? '方向 (X, Y, Z)' : '方向'}>{l.type === 'force' ? l.direction.join(', ') : '法向向内'}</Row>
            </>,
          ),
        )}
      {(summary || (!writable && pane === 'support')) &&
        c.supports.map((l, i) =>
          field(
            '约束 · ' +
              l.name.slice(0, 100) +
              (c.supports.filter((other) => l.name === other.name).length > 1 ? ' (' + (i + 1) + ')' : ''),
            <>
              <Row label="固定区域">{l.faces.length} 面</Row>
              <Row label="自由度">X、Y、Z</Row>
            </>,
          ),
        )}
      {pane === 'log' &&
        field(
          status(p),
          <>
            {p.solution && job?.action !== 'solve' && p.solveLogs && <pre>{p.solveLogs.map(formatLogLine).join('\n')}</pre>}
            {job ? <pre>{job.logs.map(formatLogLine).join('\n')}</pre> : <span>暂无计算记录</span>}
            {job && writable && ['failed', 'cancelled'].includes(job.status) && (
              <Button block variant="outline" disabled={locked} onClick={() => choose('retry')}>
                重试
              </Button>
            )}
          </>,
        )}
      {['results', 'report', 'conditions'].includes(pane) && field('计算结果', resultInfo || <span>{status(p)}</span>)}
      {pane === 'results' && s && (
        <>
          {field(
            '变形显示',
            <>
              <label>
                变形倍率
                <NumberInput
                  disabled={!showDeformation}
                  value={deform || 1}
                  min={1}
                  max={10000}
                  step={1}
                  onChange={(v) => {
                    const scale = Number(v)
                    if (showDeformation && scale >= 1 && scale <= 10000) setDeform(scale)
                  }}
                />
              </label>
              <div className="fea-deform-presets" role="group" aria-label="快捷倍率">
                {[1, 10, 50, 100].map((scale) => (
                  <Button
                    key={scale}
                    tag="button"
                    variant="outline"
                    theme={deform === scale ? 'primary' : 'default'}
                    aria-pressed={deform === scale}
                    disabled={!showDeformation}
                    onClick={() => setDeform(scale)}
                  >
                    {scale === 1 ? '实际比例' : scale + '倍'}
                  </Button>
                ))}
              </div>
              <div className="fea-deform-actions">
                <Button variant="outline" disabled={!showDeformation || !s.maxDisplacement || !check}
                  title="将最大位移放大到模型包围盒对角线的约 8%" onClick={autoScale}>自动倍率</Button>
                <Button variant="outline" disabled={!showDeformation} aria-pressed={showDeformation && props.outline}
                  theme={showDeformation && props.outline ? 'primary' : 'default'}
                  onClick={() => choose('outline')}>原始轮廓</Button>
                {!presentation?.spatial && <Button variant="outline" disabled={!showDeformation || !s.maxDisplacement}
                  onClick={() => choose('animate')}>{props.animating ? '停止演示' : '播放演示'}</Button>}
              </div>
              <span>{props.animating ? '静力变形演示，不代表真实运动时间。停止后可取值。' : deform === 1 ? '当前为实际比例。变形不明显时可选自动倍率。' : '倍率仅影响显示，不改变计算结果。'}</span>
            </>,
          )}
          {field(
            '结果查询',
            hit ? (
              <>
                <Row label={hit.label}>
                  {fmt(hit.value)} {hit.unit}
                </Row>
                <Row label="坐标 / mm">{hit.point.map(fmt).join(', ')}</Row>
              </>
            ) : (
              <span>
                {props.animating ? '停止演示后可在云图上取值。' : props.tool === 'probe'
                  ? '悬停预览数值，单击固定读数'
                  : '单击云图查看数值，开启「结果查询」可悬停预览。'}
              </span>
            ),
          )}
        </>
      )}
      {pane === 'measure' &&
        field(
          '测量结果',
          hit ? (
            <Row label={hit.label}>
              {fmt(hit.value)} {hit.unit}
            </Row>
          ) : (
            <span>{props.tool === 'angle' ? '依次选择三点，第二点为顶点' : '依次选择两点'}</span>
          ),
        )}
      {pane === 'report' && (
        <>
          <section className="fea-section fea-report-actions">
            {p.report && (
              <Button variant="outline" href={reportFile('report')} target="_blank" rel="noreferrer">
                查看 PDF 报告
              </Button>
            )}
            {s && (
              <Button variant="outline" href={reportFile('data')}>
                下载计算数据
              </Button>
            )}
            {writable && (
              <Button theme="primary" block disabled={!s || locked} onClick={() => choose('generate')}>
                {p.report ? '重新生成报告' : '生成报告'}
              </Button>
            )}
          </section>
        </>
      )}
      {(summary || pane === 'results' || pane === 'log') &&
        field(
          '求解信息',
          <>
            <Row label="状态">{status(p)}</Row>
            <Row label="求解方法">{method(c.solver)}</Row>
            {s && (
              <>
                <Row label="求解器">{s.solver}</Row>
                <Row label="相对残差">{fmt(s.residual)}</Row>
                <Row label="计算时间">{formatDateTime(s.time)}</Row>
              </>
            )}
          </>,
        )}
      {['results', 'log'].includes(pane) &&
        !!p.history?.length &&
        field(
          '计算历史',
          p.history
            .slice()
            .reverse()
            .map((h) => (
              <div key={h.id}>
                {formatDateTime(h.time)} · {fmt(h.maxStress)} MPa
              </div>
            )),
        )}
    </div>
  )
}
