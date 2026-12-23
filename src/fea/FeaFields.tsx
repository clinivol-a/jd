import { analysisAvailable } from './analysisTypes.mjs'
import { useState } from 'react'
import { Button, Dialog, Input, Select, Textarea } from 'tdesign-react'
import NumberInput from '../professional/ProfessionalInputNumber'
import { triangle, formatValue } from './FeaViewGeometry'
import type { Config, Project, Load, Vec3, Tool } from './types'
import type { Nav } from './FeaTools'

export type EditProps = {
  project: Project
  nav: Nav
  faces: number[]
  dirty: boolean
  change: () => void
  busy: boolean
  error: (message: string) => void
  cancel: () => void
  apply: (config: Config, conditionId?: string) => Promise<void>
  choose: (key: string) => void
  tool: Tool
}
export const method = (name: string) => (name === 'cg' ? '共轭梯度法' : '直接法')
const initialLoad = (p: Project, nav: Nav): Load => {
  const entry = (nav.pane === 'load' ? p.config.loads : p.config.supports).find((v) => v.id === nav.id)
  return {
    id: crypto.randomUUID(),
    type: 'force',
    value: NaN,
    direction: [1, 0, 0],
    faces: [],
    name: nav.pane === 'support' ? '固定约束' : '表面力',
    ...entry,
  }
}
export type ReportText = Pick<Config, 'purpose' | 'notes'>
export function ReportTextFields({ value, update, disabled }: {
  value: ReportText
  update: (patch: Partial<ReportText>) => void
  disabled?: boolean
}) {
  return (
    <>
      <label>
        分析目的
        <Textarea
          aria-label="分析目的"
          maxlength={2000}
          value={value.purpose}
          disabled={disabled}
          onChange={(purpose) => update({ purpose })}
          autosize={{ minRows: 2, maxRows: 6 }}
        />
      </label>
      <label>
        工程说明
        <Textarea
          aria-label="工程说明"
          maxlength={5000}
          value={value.notes}
          disabled={disabled}
          onChange={(notes) => update({ notes })}
          autosize={{ minRows: 3, maxRows: 8 }}
        />
      </label>
    </>
  )
}
export function FeaFields({
  project: p,
  nav,
  faces,
  dirty,
  change,
  busy,
  error,
  cancel,
  apply,
  choose,
  tool,
}: EditProps) {
  const [c, set] = useState(p.config),
    [entry, setEntry] = useState(() => initialLoad(p, nav)),
    [remove, setRemove] = useState(false)
  const [swap, setSwap] = useState('')
  const { pane, id } = nav,
    load = pane === 'load',
    area = load || pane === 'support',
    material = c.material || { name: '', nu: NaN, E: NaN }
  const materials = p.materialOptions ?? []
  const previous = p.config.material?.name
  const update = (v: Partial<Config>) => {
    set({ ...c, ...v })
    change()
  }
  const edit = (v: Partial<Load>) => {
    setEntry({ ...entry, ...v })
    change()
  }
  const current = p.objects.find((o) => o.objectId === c.objectId)!
  const submit = () => {
    if (!c.name.trim()) return error('请填写工况名称。')
    if (pane === 'mesh' && !(c.size > 0)) return error('请输入大于 0 的目标单元尺寸。')
    if (pane === 'material') {
      if (!material.name.trim()) return error('请选择材料名称。')
      if (!(material.E > 0)) return error('杨氏模量必须大于 0 MPa。')
      if (!(material.nu > -1 && material.nu < 0.5)) return error('泊松比必须大于 −1 且小于 0.5。')
    }
    if (area) {
      if (!faces.length) return error('请在分析实体上选择作用表面。')
      if (!entry.name.trim()) return error('请填写名称。')
      if (load && !(entry.value > 0)) return error('载荷值必须大于 0。')
      if (
        load &&
        entry.type === 'force' &&
        (!entry.direction.every(Number.isFinite) || !Math.hypot(...entry.direction))
      )
        return error('请填写非零方向向量。')
      const base = { id: entry.id, name: entry.name, faces }
      if (load) {
        const record: Load = { ...entry, ...base, direction: entry.type === 'pressure' ? [0, 0, 0] : entry.direction }
        return void apply(
          { ...c, loads: id ? c.loads.map((o) => (o.id === id ? record : o)) : [...c.loads, record] },
          record.id,
        )
      }
      return void apply(
        { ...c, supports: id ? c.supports.map((o) => (o.id === id ? base : o)) : [...c.supports, base] },
        base.id,
      )
    }
    void apply(c)
  }
  function field(label: string, value: string, fn: (v: string) => void) {
    return (
      <label>
        {label}
        <Input aria-label={label} maxlength={120} value={value} onChange={fn} placeholder="请输入" />
      </label>
    )
  }
  function number(label: string, n: number, fn: (n: number) => void, step = 1) {
    return (
      <label>
        {label}
        <NumberInput
          aria-label={label}
          value={Number.isFinite(n) ? n : ''}
          step={step}
          placeholder="请输入"
          onChange={(v) => fn(v === '' || v == null ? NaN : Number(v))}
        />
      </label>
    )
  }
  return (
    <fieldset className="fea-fields" disabled={busy}>
      {pane === 'case' && (
        <>
          {field('工况名称', c.name, (name) => update({ name }))}
          <label>
            分析实体
            <Select
              aria-label="分析实体"
              value={c.objectId}
              options={p.objects.map((o) => ({ value: o.objectId, label: o.name }))}
              onChange={(v) => {
                if (!v || v === c.objectId) return
                if (!analysisAvailable(c.analysisType)) update({ objectId: String(v) })
                else setSwap(String(v))
              }}
            />
          </label>
          <Dialog
            visible={!!swap}
            header="切换分析实体"
            confirmBtn="切换"
            cancelBtn="取消"
            onClose={() => setSwap('')}
            onConfirm={() => {
              update({ objectId: swap, material: null, loads: [], supports: [] })
              setSwap('')
            }}
          >
            应用后需重新分配材料、网格、载荷和约束。
          </Dialog>
          <ReportTextFields value={c} update={update} disabled={busy} />
        </>
      )}
      {pane === 'material' && (
        <>
          <label>
            材料名称
            <Select
              aria-label="材料名称"
              placeholder={materials.length ? '请选择材料' : '暂无可选材料'}
              disabled={busy || !materials.length}
              value={material.name || undefined}
              options={[
                ...(previous && !materials.includes(previous) ? [{ value: previous, label: previous + '（历史材料）', disabled: true }] : []),
                ...materials.map((name) => ({ value: name, label: name })),
              ]}
              onChange={(v) => {
                if (typeof v === 'string' && v !== material.name) update({ material: { ...material, name: v } })
              }}
            />
          </label>
          {!materials.length && <span>请联系管理员在「字段管理」中启用有限元材料。</span>}
          {number('杨氏模量 E / MPa', material.E, (E) => update({ material: { ...material, E } }), 100)}
          {number('泊松比 ν', material.nu, (nu) => update({ material: { ...material, nu } }), 0.01)}
        </>
      )}
      {pane === 'mesh' && number('目标单元尺寸 / mm', c.size, (size) => update({ size }), 0.5)}
      {area && (
        <>
          {field(load ? '载荷名称' : '约束名称', entry.name, (name) => edit({ name }))}
          <div className="fea-range">
            <div>
              作用表面
              <Button
                variant="text"
                size="small"
                theme="primary"
                disabled={!faces.length}
                onClick={() => choose('clear')}
              >
                清空
              </Button>
            </div>
            <Select
              aria-label="选择方式"
              value={tool === 'face' ? 'face' : 'region'}
              onChange={(v) => choose(String(v))}
              options={[
                { label: '相邻表面', value: 'region' },
                { label: '单个三角面', value: 'face' },
              ]}
            />
            <span role="status" className={!faces.length ? 'fea-pick-hint' : undefined}>
              {faces.length
                ? faces.length +
                  ' 面 · ' +
                  formatValue(faces.reduce((s, i) => s + triangle(current.model, i).getArea(), 0)) +
                  ' mm²'
                : load ? '请在模型上单击受力面' : '请在模型上单击固定面'}
            </span>
          </div>
          {load ? (
            <>
              <label>
                载荷类型
                <Select
                  aria-label="载荷类型"
                  value={entry.type}
                  onChange={(v) =>
                    edit({
                      type: v === 'force' ? 'force' : 'pressure',
                      value: NaN,
                      direction: [1, 0, 0],
                      ...(['表面力', '表面压力'].includes(entry.name)
                        ? { name: v === 'force' ? '表面力' : '表面压力' }
                        : {}),
                    })
                  }
                  options={[
                    { value: 'force', label: '表面力' },
                    { value: 'pressure', label: '表面压力' },
                  ]}
                />
              </label>
              {number(
                entry.type === 'force' ? '总力 / N' : '压力 / MPa',
                entry.value,
                (value) => edit({ value }),
                entry.type === 'force' ? 1 : 0.1,
              )}
              {entry.type === 'force' ? (
                <div>
                  方向向量
                  <div className="fea-vector">
                    {entry.direction.map((v, i) => (
                      <label key={i}>
                        {'XYZ'[i]}
                        <NumberInput
                          aria-label={'方向' + 'XYZ'[i]}
                          theme="normal"
                          value={Number.isFinite(v) ? v : ''}
                          onChange={(n) => {
                            const direction = [...entry.direction] as Vec3
                            direction[i] = n == null || n === '' ? NaN : Number(n)
                            edit({ direction })
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                <span>沿各受力面法向向内</span>
              )}
            </>
          ) : (
            <span>固定平移自由度 X、Y、Z</span>
          )}
        </>
      )}
      {pane === 'settings' && (
        <label>
          线性求解器
          <Select
            value={c.solver}
            onChange={(v) => update({ solver: v === 'cg' ? 'cg' : 'direct' })}
            options={['direct', 'cg'].map((value) => ({ value, label: method(value) }))}
          />
        </label>
      )}
      <div className="fea-buttons">
        {area && id && (
          <Button variant="text" theme="danger" onClick={() => setRemove(true)}>
            移除
          </Button>
        )}
        <Button variant="outline" onClick={cancel}>
          取消
        </Button>
        <Button
          tag="button"
          theme="primary"
          onClick={submit}
          disabled={busy || (area && !faces.length) || (!dirty && pane !== 'mesh')}
        >
          {pane === 'mesh'
            ? p.mesh
              ? '重新生成网格'
              : '生成网格'
            : area && !id
              ? load
                ? '施加载荷'
                : '施加约束'
              : '应用'}
        </Button>
      </div>
      <Dialog
        visible={remove}
        header={load ? '移除载荷' : '移除约束'}
        confirmBtn="移除"
        cancelBtn="取消"
        onClose={() => setRemove(false)}
        onConfirm={() => {
          setRemove(false)
          void apply({
            ...c,
            loads: c.loads.filter((l) => l.id !== id),
            supports: c.supports.filter((s) => s.id !== id),
          })
        }}
      >
        确认移除“{entry.name}”？
      </Dialog>
    </fieldset>
  )
}
