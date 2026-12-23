import { useMemo, type ReactNode } from 'react'
import { Button, Radio, Select, Switch, MessagePlugin } from 'tdesign-react'
import { axes, placement, round, suggest } from './geometry'
import PrintSettings, { NumberField } from './PrintSettings'
import { formatValue } from '../fea/FeaViewGeometry'
import { paths, kinds } from './PrintScene'
import type { Editor } from './usePrintEditor'
import type { XYZ, Issue } from './types'

export function FileLink({
  url,
  name,
  children,
  label,
}: {
  url: string
  name: string
  children: ReactNode
  label?: string
}) {
  return (
    <a
      aria-label={label}
      href={url}
      download={name}
      onClick={async (event) => {
        event.preventDefault()
        try {
          const response = await fetch(url, { credentials: 'same-origin' })
          if (!response.ok) throw new Error((await response.json()).error || '读取文件失败。')
          const blob = await response.blob()
          if (!blob.size) throw new Error('打印文件为空，请重新生成。')
          const link = document.createElement('a')
          link.href = URL.createObjectURL(blob)
          link.download = name
          document.body.appendChild(link)
          link.click()
          link.remove()
          setTimeout(() => URL.revokeObjectURL(link.href), 30000)
        } catch (error) {
          void MessagePlugin.error(error instanceof Error ? error.message : '下载失败。')
        }
      }}
    >
      {children}
    </a>
  )
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fea-prop">
      <span>{label}</span>
      <div>{children}</div>
    </div>
  )
}
function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="fea-section">
      <h3>
        {title}
        {action}
      </h3>
      {children}
    </section>
  )
}
const levels = { error: '错误', warning: '警告', info: '提示' }
const displayIssues = (issues: Issue[]) =>
  issues
    .map((issue, index) => ({ issue, index }))
    .sort((a, b) => {
      const rank = { error: 0, warning: 1, info: 2 }
      return rank[a.issue.severity] - rank[b.issue.severity]
    })

function Checks({ e }: { e: Editor }) {
  const { check, s, choose, checkStatus, readonly, blocked, stats } = e
  const issues = displayIssues(check?.issues || [])
  const layers = stats?.supportLayers
  const focus = e.issue !== undefined && check?.issues[e.issue]
  const action =
    focus &&
    (focus.kind === 'overhang' || focus.severity === 'warning'
      ? '查看支撑'
      : /成型空间|干涉|间距|贴底/.test(focus.message)
        ? '调整摆放'
        : '')
  return (
    <Section title="打印检查">
      <Row label="模型检查">{checkStatus}</Row>
      <Row label="成型范围">
        {!check
          ? '未评估'
          : check.issues.some((i) => /越界|成型范围|超出.*(平台|成型空间)/.test(i.message))
            ? '超出范围'
            : '范围内'}
      </Row>
      <Row label="支撑设置">{s.support ? '自动' : e.plan.add.length ? '手动' : '未启用'}</Row>
      <Row label="切片">{e.result?.stale ? '已失效' : stats ? '已完成' : '未切片'}</Row>
      <Row label="支撑路径">{layers === undefined ? '未评估' : layers ? layers + ' 层' : '未生成'}</Row>
      {issues.map(({ issue: v, index: n }) => {
        const faces = v.instanceId ? check?.overhangs[v.instanceId]?.length : 0
        const name = e.items.length > 1 && e.items.find((i) => i.id === v.instanceId)?.name
        return (
          <button
            key={n}
            type="button"
            className="print-issue"
            data-level={v.severity}
            aria-pressed={e.issue === n}
            onClick={() => e.locate(n)}
          >
            <strong>
              {levels[v.severity]}
              {name && ' · ' + name}
            </strong>
            {v.kind === 'overhang' && faces ? (
              <>
                <span>检测到可能需要支撑的区域</span>
                <small>按坡角筛出 {faces.toLocaleString()} 个三角面，请查看高亮区域并结合切片结果确认。</small>
              </>
            ) : (
              v.message
            )}
          </button>
        )
      })}
      {action && !readonly && e.pane === '模型检查' && (
        <Button
          variant="outline"
          disabled={blocked}
          onClick={() => {
            if (action === '查看支撑') choose('支撑')
            else if (focus && focus.instanceId) e.jump('打印对象', focus.instanceId)
          }}
        >
          {action}
        </Button>
      )}
      {e.pane === '模型检查' && !readonly && (
        <Button variant="outline" disabled={blocked} onClick={() => choose('模型检查')}>
          重新检查
        </Button>
      )}
    </Section>
  )
}
function Model({ e }: { e: Editor }) {
  const { p, item, src, plan, s, blocked, modify, pane } = e
  const locked = blocked || !!item?.locked
  const size = placement(
    src,
    item || {
      id: '',
      objectId: src.objectId,
      name: src.name,
      locked: true,
      visible: true,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
    },
  ).size
  const center: XYZ = [s.bed[0] / 2, s.bed[1] / 2, 0]
  const suggestions = useMemo(
    () => (pane === '方向建议' && item ? suggest(src, item, plan) : []),
    [src, item, pane, plan],
  )
  return (
    <>
      <Section title="对象信息">
        <Row label="模型名称">{item?.name || src.name}</Row>
        <Row label="来源模型">{src.name}</Row>
        <Row label="来源版本">CAD {p.source.version}</Row>
        <Row label="文件类型">STL</Row>
        <Row label="三角面">{(src.model.indices.length / 3).toLocaleString()}</Row>
        <Row label="尺寸 XYZ">{size.map(round).join(' × ')} mm</Row>
        {!item && pane === '上游模型' && !e.readonly && (
          <Button variant="outline" disabled={blocked} onClick={() => e.planAction('添加到方案', src.objectId)}>
            添加到打印方案
          </Button>
        )}
      </Section>
      {item && pane === '方向建议' && (
        <Section title="方向建议">
          <span>按高度、悬空面积和平台占用排序。选择方向后请重新检查。</span>
          {suggestions.map(({ rotation, size, overhang, footprint, fits }, n) => (
            <button
              key={n}
              className="print-orientation"
              type="button"
              aria-pressed={String(rotation) === String(item.rotation)}
              disabled={locked || !fits}
              onClick={() => modify(item, { rotation, position: [item.position[0], item.position[1], 0] })}
            >
              <strong>{rotation.join('° / ')}°</strong>
              <span>
                高度 {round(size[2])} mm · 占用 {Math.round(footprint)} mm²
              </span>
              <span>
                悬空 {Math.round(overhang)} mm²{fits ? '' : ' · 超出平台'}
              </span>
            </button>
          ))}
        </Section>
      )}
      {item && pane === '打印对象' && (
        <>
          <Section title="打印实例">
            <Row label="锁定位置">
              <Switch
                value={item.locked}
                disabled={blocked}
                onChange={() => modify(item, { locked: !item.locked })}
              />
            </Row>
            <NumberField
              integer
              label="打印数量"
              value={e.items.filter((i) => i.objectId === item.objectId).length}
              disabled={locked}
              min={1}
              max={60}
              onChange={(v) => e.quantity(item, Math.round(v))}
            />
          </Section>
          {(['position', 'rotation'] as const).map((key) => (
            <Section key={key} title={key === 'position' ? '位置 · mm' : '旋转 · °'}>
              {axes.map((axis, n) => (
                <NumberField
                  label={axis}
                  key={axis}
                  value={item[key][n]}
                  disabled={locked}
                  min={-100000}
                  max={100000}
                  onChange={(v) => modify(item, { [key]: item[key].map((x, i) => (i === n ? v : x)) })}
                />
              ))}
            </Section>
          ))}
          {!e.readonly && (
            <div className="fea-section">
              <Button
                disabled={locked}
                variant="outline"
                onClick={() => modify(item, { position: [item.position[0], item.position[1], 0] })}
              >
                放置到底面
              </Button>
              <Button disabled={locked} variant="outline" onClick={() => modify(item, { position: center })}>
                居中放置
              </Button>
              <Button
                disabled={locked}
                variant="outline"
                onClick={() => modify(item, { position: center, rotation: [0, 0, 0] })}
              >
                恢复初始位置
              </Button>
            </div>
          )}
        </>
      )}
    </>
  )
}
function Support({ e }: { e: Editor }) {
  const { s, plan, check, blocked, patch, choose } = e
  return (
    <>
      <Section title="支撑参数">
        <Row label="类型">FDM · 直线支撑</Row>
        <Row label="自动支撑">
          <Switch
            disabled={blocked}
            value={s.support}
            onChange={() => e.refreshSupport({ settings: { ...s, support: !s.support } })}
          />
        </Row>
        <NumberField
          integer
          label="悬空角度"
          unit="°"
          value={s.angle}
          min={20}
          max={80}
          disabled={blocked}
          onChange={(angle) => patch({ settings: { ...s, angle } })}
        />
        <NumberField
          label="支撑间距"
          unit="mm"
          value={s.spacing}
          min={2}
          max={12}
          step={0.5}
          disabled={blocked}
          onChange={(spacing) => patch({ settings: { ...s, spacing } })}
        />
        <NumberField
          label="接触间隙"
          unit="mm"
          value={s.gap}
          min={0}
          max={1}
          step={0.05}
          disabled={blocked}
          onChange={(gap) => patch({ settings: { ...s, gap } })}
        />
        <Row label="手动支撑点">{plan.add.length}</Row>
        <Row label="禁止区域">{plan.block.length}</Row>
        <Row label="支撑预览">
          <Switch value={e.supportVisible} onChange={() => choose('显示支撑')} />
        </Row>
        <Row label="悬空区域">
          <Switch value={e.showOverhang} onChange={() => choose('悬空区域')} />
        </Row>
        {check && !check.supports.length && (
          <span>
            {Object.values(check.overhangs).some((row) => row.length)
              ? '按坡角筛出候选区域。是否产生支撑路径以切片结果为准。'
              : '当前方向未检测到候选悬空区域。'}
          </span>
        )}
        {check && !!check.supports.length && <span>柱体表示支撑候选位置。实际挤出路径请在切片后查看。</span>}
        {!e.readonly && (
          <>
            {e.supportIndex !== undefined && (
              <Button variant="outline" disabled={blocked} onClick={() => e.removeBar(e.supportIndex!)}>
                移除选中支撑
              </Button>
            )}
            <Button variant="outline" disabled={blocked} onClick={() => choose('自动支撑')}>
              生成支撑
            </Button>
            <Button theme="default" disabled={blocked} onClick={() => choose('清空支撑')}>
              清空支撑
            </Button>
          </>
        )}
      </Section>
      <Checks e={e} />
    </>
  )
}
function Output({ e }: { e: Editor }) {
  const { stats, s, plan, state, choose, blocked, readonly, hidden } = e
  if (!stats) return <Checks e={e} />
  const seconds = Math.round(stats.seconds)
  const hours = Math.floor(seconds / 3600),
    minutes = Math.floor((seconds % 3600) / 60)
  const list = displayIssues(e.check?.issues || [])
  const reportStatus = state.reporting
    ? '生成中'
    : e.result?.report
      ? '已生成'
      : e.p.job?.action === 'report' && e.p.job.status === 'failed'
        ? '生成失败'
        : '未生成'
  return (
    <>
      <Section
        title="切片结果"
        action={
          !readonly && (
            <Button
              theme="primary"
              variant="text"
              size="small"
              disabled={blocked}
              onClick={() => choose('开始切片')}
            >
              重新切片
            </Button>
          )
        }
      >
        <Row label="切片状态">已完成</Row>
        <Row label="预计打印时间">
          {hours > 0 && hours + ' 小时 '}
          {(hours > 0 || minutes > 0) && minutes + ' 分 '}
          {seconds % 60} 秒
        </Row>
        <Row label="预计耗材">
          {round(stats.grams)} g · {round(stats.filament / 1000)} m
        </Row>
        <Row label="材料成本估算">¥ {stats.cost.toFixed(3)}</Row>
        <Row label="总层数">{stats.layers}</Row>
        <Row label="打印件数">{e.items.length}</Row>
        <Row label="打印准备报告">
          <span role="status">{reportStatus}</span>
        </Row>
      </Section>
      {e.preview && !e.report && (
        <Section title="显示方式">
          <Radio.Group value={e.cumulative ? '累计显示' : '单层显示'} onChange={(v) => choose(String(v))}>
            <Radio value="单层显示">单层显示</Radio>
            <Radio value="累计显示">累计显示</Radio>
          </Radio.Group>
          <div className="print-player">
            <label>
              播放方式
              <Select
                aria-label="播放方式"
                value={e.byPath ? 'path' : 'layer'}
                options={[
                  { value: 'layer', label: '逐层播放' },
                  { value: 'path', label: '按路径顺序' },
                ]}
                onChange={(v) => {
                  if ((v === 'path') !== e.byPath) choose('路径预览')
                }}
              />
            </label>
            <label>
              播放速度
              <Select
                aria-label="播放速度"
                value={e.speed}
                options={[0.25, 0.5, 1, 2, 4, 8].map((value) => ({ value, label: value + '×' }))}
                onChange={(v) => e.rate(Number(v))}
              />
            </label>
          </div>
          <div className="print-legend">
            {kinds.map((k) => (
              <div className="print-kind" key={k}>
                <i style={{ background: paths[k][1] }} />
                {paths[k][0]}
                <Switch
                  aria-label={'显示' + paths[k][0]}
                  value={!hidden.includes(k)}
                  onChange={() => e.togglePath(k)}
                />
              </div>
            ))}
          </div>
        </Section>
      )}
      <Section title="打印参数">
        <Row label="打印方案">{plan.name}</Row>
        <Row label="设备预设">{s.device}</Row>
        <Row label="打印材料">{s.material} · 1.75 mm</Row>
        <Row label="层厚">{s.layer} mm</Row>
        <Row label="最大构建高度">{round(stats.height)} mm</Row>
        {stats.supportLayers !== undefined && (
          <Row label="支撑路径">{stats.supportLayers ? stats.supportLayers + ' 层' : '未生成'}</Row>
        )}
      </Section>
      <Section title="模型检查">
        <Row label="检查状态">{e.checkStatus}</Row>
        <Row label="问题数量">{list.filter((x) => x.issue.severity !== 'info').length}</Row>
        {list.some((x) => x.issue.severity === 'info') && (
          <Row label="工程提示">{list.filter((x) => x.issue.severity === 'info').length}</Row>
        )}
        {!!list.length && (
          <div className="print-check-links">
            <Button variant="outline" onClick={() => e.jump('模型检查')}>
              查看检查结果
            </Button>
            <Button variant="outline" onClick={() => e.locate(list[0].index)}>
              {list[0].issue.severity === 'info' ? '定位提示' : '定位问题'}
            </Button>
          </div>
        )}
      </Section>
      <Section title="成果文件">
        {!e.preview && (
          <div className="print-file-row">
            <span>切片结果</span>
            <button type="button" onClick={() => choose('切片结果')}>
              预览
            </button>
          </div>
        )}
        <div className="print-file-row">
          <span>打印准备报告</span>
          {e.result?.report && !e.report && (
            <button type="button" aria-label="查看打印准备报告" onClick={() => choose('打印报告')}>
              查看
            </button>
          )}
          {!readonly && (!e.result?.report || e.report) && (
            <button
              type="button"
              disabled={blocked}
              onClick={async () => {
                if (await state.run('report')) e.show('打印报告')
              }}
            >
              {state.reporting ? '生成中' : e.result?.report || reportStatus === '生成失败' ? '重新生成' : '生成'}
            </button>
          )}
          {e.result?.report && (
            <FileLink label="下载打印准备报告" url={state.url('report')} name={plan.name + '-打印准备报告.pdf'}>
              下载
            </FileLink>
          )}
        </div>
        {!state.dirty && <PrintFileExport e={e} />}
      </Section>
    </>
  )
}
export function PrintFileExport({ e }: { e: Editor }) {
  const unqualified = e.p.reviewMode !== 'production'
  return (
    <div className="print-file-export">
      <div className="print-file-row">
        <span>打印指令文件（G-code）</span>
        <FileLink
          label="导出 G-code"
          url={e.state.url('gcode')}
          name={e.plan.name + (unqualified ? '-未适配设备' : '') + '.gcode'}
        >
          导出
        </FileLink>
      </div>
      {unqualified && <small>文件尚未适配实际设备，请勿直接用于打印。</small>}
    </div>
  )
}
export default function PrintInspector({ e }: { e: Editor }) {
  const { p, pane, plan, s, stats, items, state } = e
  if (pane === '打印设置') return <PrintSettings plan={plan} fea={p.fea} patch={e.patch} disabled={e.blocked} />
  if (['打印对象', '上游模型', '方向建议', '网格信息'].includes(pane)) return <Model e={e} />
  if (pane === '模型检查') return <Checks e={e} />
  if (pane === '支撑') return <Support e={e} />
  if (p.fea && (pane === '静力分析报告' || pane === '应力与位移结果')) {
    const { name, notes, material, maxStress, maxDisplacement } = p.fea
    const report = pane === '静力分析报告'
    return (
      <Section title={pane}>
        <Row label="来源">{name}</Row>
        <Row label="有限元材料">{material || '未提供'}</Row>
        {!report && maxStress != null && <Row label="最大等效应力">{formatValue(maxStress)} MPa</Row>}
        {!report && maxDisplacement != null && <Row label="最大总位移">{formatValue(maxDisplacement)} mm</Row>}
        {notes?.trim() && <Row label="工程说明">{notes}</Row>}
        <FileLink url={state.url(report ? 'fea-report' : 'fea-data')} name={pane + (report ? '.pdf' : '.json')}>
          下载{pane}
        </FileLink>
      </Section>
    )
  }
  if (stats && (e.preview || pane === '打印报告' || pane === '最终成果')) return <Output e={e} />
  return (
    <>
      <Section title="打印方案">
        <Row label="方案名称">{plan.name}</Row>
        <Row label="当前状态">{e.status}</Row>
      </Section>
      <Section title="打印设备">
        <Row label="打印工艺">FDM</Row>
        <Row label="设备预设">{s.device}</Row>
        <Row label="成型尺寸">{s.bed.join(' × ')} mm</Row>
        <Row label="打印设备">未选择</Row>
        <Row label="连接状态">未连接</Row>
      </Section>
      <Section title="打印材料">
        <Row label="材料规格">{s.material} · 1.75 mm</Row>
        <Row label="工艺预设">
          {s.layer} mm · 填充 {s.infill}%
        </Row>
      </Section>
      <Section title="打印对象">
        <Row label="来源模型">{new Set(items.map((i) => i.objectId)).size}</Row>
        <Row label="打印件数">{items.length}</Row>
        {items.some((i) => !i.visible) && <span>隐藏的实例仍参与打印。需要减少件数时请删除实例。</span>}
      </Section>
      <Checks e={e} />
      {stats && (
        <Button variant="text" onClick={() => e.choose('切片结果')}>
          预览切片
        </Button>
      )}
    </>
  )
}
