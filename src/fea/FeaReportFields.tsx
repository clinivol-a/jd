import { useLayoutEffect, useRef } from 'react'
import { Button, Input, Textarea } from 'tdesign-react'
import type { ReportFields } from './types'

type Field = keyof ReportFields
const fields: Record<Field, { label: string; limit: number; multiline?: boolean }> = {
  title: { label: '报告标题', limit: 22 },
  projectName: { label: '项目名称', limit: 60 },
  caseName: { label: '工况', limit: 120 },
  purpose: { label: '分析目的', limit: 2000, multiline: true },
  references: { label: '参考标准', limit: 1500, multiline: true },
  simplification: { label: '是否简化及说明', limit: 800, multiline: true },
  notes: { label: '工程说明', limit: 5000, multiline: true },
  conclusion: { label: '结论与建议', limit: 2000, multiline: true },
}
const rowKeys = new Map((Object.keys(fields) as Field[]).filter(key => key !== 'title').map(key => [fields[key].label, key]))
export type FieldDraft = { key: Field; value: string }
export type ReportEditor = {
  values: ReportFields
  draft?: FieldDraft
  busy: boolean
  change: (draft?: FieldDraft) => void
  save: (draft: FieldDraft) => void
}

type TextRun = { str: string; transform: number[]; height: number; width: number }
type FieldRegion = { key: Field; left: number; top: number; width: number; height: number }

// PDF.js can split a Chinese label at each subset font boundary, and a heading
// between its number and name. Join adjacent runs, never the two field columns.
export function reportRuns(items: TextRun[]) {
  const runs: TextRun[] = []
  for (const item of items) {
    if (!item.str.trim()) continue
    const previous = runs.at(-1)
    if (previous && previous.height === item.height && previous.transform[5] === item.transform[5]) {
      const gap = item.transform[4] - previous.transform[4] - previous.width
      if (gap >= -.5 && gap <= item.height) {
        previous.str += item.str
        previous.width += gap + item.width
        continue
      }
    }
    runs.push({ ...item })
  }
  return runs
}

// Match the title and the label column in report.py, then follow the value's actual PDF text
// runs. This works for existing files as well as reports with optional rows and wrapped names.
export function reportRegions(items: TextRun[], page: number, width: number, height: number) {
  const regions: FieldRegion[] = []
  let row: Field | undefined
  let lastY = 0
  for (const { str, transform, height: size, width: length } of items) {
    const [, , , , x, y] = transform
    if (x < 100) {
      row = undefined
      if (Math.abs(x - 41) > 1) continue
      if (page === 1 && size > 15 && Math.abs(y - 730) < 1) row = 'title'
      else if (Math.abs(size - 10) < .5) {
        row = rowKeys.get(str.trim().replace(/\s*（续）$/, ''))
        lastY = y
        continue
      }
    }
    if (!row) continue
    const previous = regions.at(-1)
    if (row !== 'title') {
      // Only values in the report row column are editable. Table data and section
      // headings can include the same labels and must not acquire edit handles.
      const dy = lastY - y
      const sameLine = previous?.key === row && Math.abs(dy) < 1 && x >= 141
      const aligned = Math.abs(x - 142) <= 1 && dy >= -1 && Math.abs(dy - 14 * Math.round(dy / 14)) < 1
      if (Math.abs(size - 10) >= .5 || (!sameLine && !aligned)) {
        row = undefined
        continue
      }
    }
    const left = x / width
    const top = 1 - (y + size) / height
    const bottom = 1 - (y - size * .32) / height
    if (previous?.key === row) {
      previous.height = bottom - previous.top
      previous.width = Math.max(previous.width, (x + length) / width - previous.left)
    } else {
      regions.push({ key: row, left, top, width: length / width, height: bottom - top })
    }
    lastY = y
    if (row === 'title') row = undefined
  }
  return regions
}

export function FeaReportFields({ regions, editor }: { regions: FieldRegion[]; editor: ReportEditor }) {
  const { values, draft, busy, change, save } = editor
  const form = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => {
    const input = form.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
    input?.focus()
    input?.select()
  }, [draft?.key])
  return regions.map(({ key, left, top, width, height }) => {
    const value = values[key]
    if (value === undefined || (draft && draft.key !== key)) return null
    const { label, limit, multiline } = fields[key]
    const start = () => change({ key, value })
    if (!draft) return (
      <button
        key={key}
        type="button"
        className="fea-report-value"
        style={{ left: left * 100 + '%', top: top * 100 + '%', width: width * 100 + '%', height: height * 100 + '%' }}
        aria-label={'编辑' + label + '，' + (value.slice(0, 80) || '未填写')}
        title={'双击编辑' + label}
        disabled={busy}
        onDoubleClick={start}
        onClick={(e) => { if (!e.detail) start() }}
        onKeyDown={(e) => { if (e.key === 'F2') { e.preventDefault(); start() } }}
      />
    )
    const valid = !busy && (multiline || !!draft.value.trim()) && draft.value.trim() !== value
    const props = {
      'aria-label': label,
      value: draft.value,
      disabled: busy,
      maxlength: limit,
      onChange: (value: string) => change({ key, value }),
    }
    return (
      <form
        key={key}
        className="fea-report-inline"
        ref={form}
        style={{ left: left * 100 + '%', top: top * 100 + '%', transform: top > .7 ? 'translateY(-85%)' : undefined }}
        onSubmit={(e) => { e.preventDefault(); if (valid) save(draft) }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (busy || e.nativeEvent.isComposing) return
          if (e.key === 'Escape') change()
          if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            if (valid) save(draft)
          }
        }}
      >
        {multiline ? <Textarea {...props} autosize={{ minRows: 2, maxRows: 5 }} /> : <Input {...props} />}
        <div>
          <span>{multiline ? label : '仅修改报告中的' + label}</span>
          <Button type="button" variant="outline" size="small" disabled={busy} onClick={() => change()}>取消</Button>
          <Button type="submit" theme="primary" size="small" disabled={!valid} loading={busy}>保存</Button>
        </div>
      </form>
    )
  })
}
