import { useEffect, useState } from 'react'
import { Select, Textarea } from 'tdesign-react'
import { ChevronDownIcon, ChevronRightIcon } from '../design-system/tdesign'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import type { Plan, Project, Settings, XYZ } from './types'
import './PrintSettings.css'

type NumberFieldProps = {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  integer?: boolean
  unit?: string
  disabled?: boolean
}

/** A partially entered value must not change the plate or invalidate a slice. */
export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  integer,
  unit,
  disabled,
}: NumberFieldProps) {
  const [draft, setDraft] = useState<number | ''>(value)
  useEffect(() => setDraft(value), [value, disabled])
  function commit(v: number | string | undefined) {
    if (disabled || v == null || v === '' || !Number.isFinite(Number(v))) {
      setDraft(value)
      return
    }
    const n = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, integer ? Math.round(Number(v)) : Number(v)))
    setDraft(n)
    if (n !== value) onChange(n)
  }
  return (
    <label>
      {unit ? `${label}（${unit}）` : label}
      <ProfessionalInputNumber
        aria-label={label}
        value={draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        allowInputOverLimit
        onChange={(v, { type }) => {
          if (type === 'add' || type === 'reduce') commit(v)
          if (type === 'input' || type === 'clear') setDraft(v === '' || v == null ? '' : Number(v))
        }}
        onBlur={commit}
        onEnter={commit}
      />
    </label>
  )
}

const beds: Record<string, XYZ> = { 'FDM-220': [220, 220, 250], 'FDM-300': [300, 300, 300] }
const materials = {
  PLA: { density: 1.24, nozzle: 210, bed: 60 },
  PETG: { density: 1.27, nozzle: 240, bed: 80 },
}
type Props = { plan: Plan; fea?: Project['fea']; disabled: boolean; patch: (v: Partial<Plan>) => void }
export default function PrintSettings({ plan, fea, disabled, patch }: Props) {
  const [advanced, setAdvanced] = useState(false)
  const s = plan.settings,
    preset = materials[s.material]
  function update(v: Partial<Settings>) {
    if (!disabled) patch({ settings: { ...s, ...v } })
  }
  return (
    <>
      <section className="fea-section">
        <h3>设备设置</h3>
        <div className="fea-prop">
          <span>打印工艺</span>
          <div>FDM · 熔融沉积</div>
        </div>
        <label>
          设备预设
          <Select
            aria-label="设备预设"
            disabled={disabled}
            value={s.device}
            options={Object.keys(beds).map((value) => ({ value, label: value }))}
            onChange={(v) => update({ device: String(v), bed: [...beds[String(v)]] })}
          />
        </label>
        <div className="fea-prop">
          <span>成型尺寸</span>
          <div>{s.bed.join(' × ')} mm</div>
        </div>
        <div className="fea-prop">
          <span>预设版本</span>
          <div>1.0</div>
        </div>
        <div className="fea-prop">
          <span>打印设备</span>
          <div>未选择</div>
        </div>
        <div className="fea-prop">
          <span>连接状态</span>
          <div>未连接</div>
        </div>
        <span>预设用于排版和切片。创建打印任务时选择实际设备。</span>
      </section>
      <section className="fea-section">
        <h3>材料设置</h3>
        <label>
          打印材料
          <Select
            aria-label="打印材料"
            disabled={disabled}
            value={s.material}
            options={Object.keys(materials).map((value) => ({ value, label: value }))}
            onChange={(v) => update({ material: v as Settings['material'] })}
          />
        </label>
        <div className="fea-prop">
          <span>丝材直径</span>
          <div>1.75 mm</div>
        </div>
        <div className="fea-prop">
          <span>材料密度</span>
          <div>{preset.density} g/cm³</div>
        </div>
        <div className="fea-prop">
          <span>温度预设</span>
          <div>
            喷嘴 {preset.nozzle} ℃ · 热床 {preset.bed} ℃
          </div>
        </div>
        {fea && (
          <div className="fea-prop">
            <span>有限元材料参考</span>
            <div>{fea.material || '未提供'}</div>
          </div>
        )}
      </section>
      <section className="fea-section">
        <h3>基础参数</h3>
        <label>
          层厚（mm）
          <Select
            aria-label="层厚"
            disabled={disabled}
            value={s.layer}
            options={[0.1, 0.2, 0.3, 0.4].map((value) => ({
              value,
              label: String(value),
              disabled: value >= s.nozzle,
            }))}
            onChange={(v) => update({ layer: Number(v) })}
          />
        </label>
        <NumberField
          label="填充密度"
          unit="%"
          min={0}
          max={100}
          value={s.infill}
          disabled={disabled}
          onChange={(infill) => update({ infill })}
        />
      </section>
      <section className="fea-section">
        <h3>
          <button
            type="button"
            className="print-advanced"
            aria-expanded={advanced}
            onClick={() => setAdvanced(!advanced)}
          >
            高级参数{advanced ? <ChevronDownIcon /> : <ChevronRightIcon />}
          </button>
        </h3>
        {advanced && (
          <>
            <label>
              喷嘴直径（mm）
              <Select
                aria-label="喷嘴直径"
                disabled={disabled}
                value={s.nozzle}
                options={[0.4, 0.6, 0.8].map((value) => ({
                  value,
                  label: String(value),
                  disabled: value <= s.layer,
                }))}
                onChange={(v) => update({ nozzle: Number(v) })}
              />
            </label>
            <NumberField
              label="打印速度"
              unit="mm/s"
              min={10}
              max={120}
              value={s.speed}
              disabled={disabled}
              onChange={(speed) => update({ speed })}
            />
            <NumberField
              label="材料单价"
              unit="元/kg"
              min={0}
              max={10000}
              value={s.price}
              disabled={disabled}
              onChange={(price) => update({ price })}
            />
            <span>层厚须小于喷嘴直径。材料单价用于估算本方案的材料费。</span>
          </>
        )}
      </section>
      <section className="fea-section">
        <h3>工程说明</h3>
        <Textarea
          aria-label="工程说明"
          value={plan.notes}
          disabled={disabled}
          maxlength={2000}
          placeholder="填写摆放、支撑或其他需要复核的事项"
          autosize={{ minRows: 3, maxRows: 8 }}
          onChange={(notes) => patch({ notes })}
        />
      </section>
    </>
  )
}
