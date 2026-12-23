import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SpatialReview } from '../review/types'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Alert, Button } from 'tdesign-react'
import { ChevronLeftIcon, ChevronRightIcon } from '../design-system/tdesign'
import { FeaReportFields, reportRegions, reportRuns, type ReportEditor } from './FeaReportFields'

const headings = new Set([
  '分析来源', '材料与网格', '边界条件', '求解与工程说明', '应力与位移分布',
  '有限元分析目标', '分析软件', '参考标准', '几何结构', '网格模型', '材料参数', '输出结果', '网格敏感性验证', '结论与建议',
])

// Keep the section name stable across legacy PDFs and numbered Appendix A headings.
const sectionName = (text: string) => text.trim().replace(/^A\.\s*\d+\s*/, '')
function reportHeading(item: { str: string; transform: number[]; height: number }, page: number) {
  const [, , , , x, y] = item.transform
  // Never interpret a user-entered title, text row or table cell as a review anchor.
  if (Math.abs(x - 41) > 1 || item.height < 11 || (page === 1 && Math.abs(y - 730) < 1)) return
  const title = sectionName(item.str)
  if (headings.has(title)) return title
}

type Sheet = {
  url: string
  page: number
  canvas: HTMLCanvasElement
  regions: ReturnType<typeof reportRegions>
  sections: { title: string; top: number }[]
}

// Keep the last completed sheet visible until the next one can be presented with its own markers.
export default function FeaReport({ url, open, review, close, print=false, editor }: {
  url: string
  open: boolean
  review?: SpatialReview
  print?: boolean
  close: () => void
  editor?: ReportEditor
}) {
  const host = useRef<HTMLDivElement>(null)
  const [source, setSource] = useState(open ? url : '')
  const [loaded, load] = useState<{ url: string; doc: PDFDocumentProxy }>()
  const [sheetInfo, setSheetInfo] = useState<Sheet>()
  const [requestedPage, setPage] = useState(1)
  const cache = useRef(new Map<number, Sheet>())
  const doc = loaded?.url === url ? loaded.doc : undefined
  const selected = review?.marks.find(mark => mark.id === review.selectedId)?.anchor
  const report = selected?.kind === 'fea' && selected.feaField === 'report' ? selected : selected?.kind === 'print' && selected.field === 'report' ? {reportPoint:selected.reportPoint,feaSection:undefined} : undefined
  const section = report?.feaSection && sectionName(report.feaSection)
  const targetPage = report?.reportPoint?.page
  const [error, setError] = useState(''),
    [attempt, retry] = useState(0)
  useLayoutEffect(() => {
    if (open) setSource(url)
  }, [open, url])
  useEffect(() => {
    if (!source) return
    let disposed = false,
      cleanup: (() => void) | undefined
    setError('')
    load(undefined)
    cache.current.clear()
    void import('pdfjs-dist')
      .then(async pdf => {
        if (disposed) return
        pdf.GlobalWorkerOptions.workerSrc = workerUrl
        const task = pdf.getDocument({ url: source, withCredentials: true })
        cleanup = () => void task.destroy()
        const next = await task.promise
        if (!disposed) load({ url: source, doc: next })
      })
      .catch(() => {
        if (!disposed) setError('报告读取失败，请检查访问权限或重新加载。')
      })
    return () => {
      disposed = true
      cleanup?.()
    }
  }, [source, attempt])

  // Resolve older, section-only anchors before rendering. A late scan must not undo a newer click.
  useLayoutEffect(() => {
    if (!open || !doc) return
    setError('')
    if (!section && !targetPage) {
      // An inline save replaces the PDF. Keep the edited page, even if a shorter
      // description removes the last continuation sheet.
      setPage(sheetInfo && (editor || sheetInfo.url === url) ? Math.min(sheetInfo.page, doc.numPages) : 1)
      return
    }
    let disposed = false
    const numberedPage = targetPage ?? Number(/^第\s*(\d+)\s*页$/.exec(section || '')?.[1])
    if (numberedPage) {
      if (numberedPage <= doc.numPages) setPage(numberedPage)
      else setError('报告页码超出范围，请核对报告版本')
      return
    }
    const known = [...cache.current.values()].find(s => s.url === url && s.sections.some(item => item.title === section))
    if (known) {
      setPage(known.page)
      return
    }
    setPage(0)
    void (async () => {
      for (let i = 1; i <= doc.numPages && !disposed; i++) {
        const sheet = await doc.getPage(i)
        const text = await sheet.getTextContent()
        if (reportRuns(text.items.filter(item => 'str' in item)).some(item => reportHeading(item, i) === section)) {
          if (!disposed) setPage(i)
          return
        }
      }
      if (!disposed) setError('报告章节定位失败，请在 PDF 中核对。')
    })().catch(() => {
      if (!disposed) setError('报告章节定位失败，请在 PDF 中核对。')
    })
    return () => { disposed = true }
  }, [open, doc, section, targetPage, review?.focusRequest])

  useLayoutEffect(() => {
    if (!open || !doc || !requestedPage || requestedPage > doc.numPages) return
    const page = requestedPage
    const cached = cache.current.get(page)
    if (cached && cached.url === url) {
      setSheetInfo(cached)
      return
    }
    let disposed = false,
      render: RenderTask | undefined
    void doc.getPage(page)
      .then(async sheet => {
        if (disposed) return
        const canvas = document.createElement('canvas')
        const viewport = sheet.getViewport({ scale: 2 })
        canvas.width = viewport.width
        canvas.height = viewport.height
        canvas.setAttribute('aria-label', '报告第 ' + page + ' 页')
        render = sheet.render({ canvas, viewport })
        const [, text] = await Promise.all([render.promise, sheet.getTextContent().catch(() => null)])
        if (disposed) return
        const runs = reportRuns((text?.items ?? []).filter(item => 'str' in item))
        const sections = runs.flatMap(item => {
          const title = reportHeading(item, page)
          if (!title) return []
          const [, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5] + item.height)
          return [{ title, top: y / viewport.height }]
        }).sort((a, b) => b.top - a.top)
        const regions = print ? [] : reportRegions(runs, page, viewport.width / viewport.scale, viewport.height / viewport.scale)
        const result = { url, page, canvas, sections, regions }
        const pages = cache.current
        if (pages.size >= 2) pages.delete(pages.keys().next().value!)
        pages.set(page, result)
        setSheetInfo(result)
      })
      .catch(() => {
        if (!disposed) setError('报告页面加载失败，请重新加载。')
      })
    return () => {
      disposed = true
      render?.cancel()
    }
  }, [doc, requestedPage, open, url])

  useLayoutEffect(() => {
    if (open && sheetInfo) host.current?.replaceChildren(sheetInfo.canvas)
  }, [open, sheetInfo])
  if (!open) return null
  if (!sheetInfo && !error) {
    return <section className="fea-pdf" role="status" aria-busy="true">正在加载分析报告…</section>
  }
  const page = sheetInfo?.page ?? 1
  const current = sheetInfo?.url === url && page === requestedPage && !!doc && !error
  const canEditPage = current && editor && !editor.busy && sheetInfo.regions.some(({ key }) => editor.values[key] !== undefined)
  // Fit the paper and its controls to the same width, even beside the review panel.
  const sheetWidth = sheetInfo
    ? `calc((100cqh - var(--fea-footer-height) - var(--fea-footer-gap)) * ${sheetInfo.canvas.width / sheetInfo.canvas.height})`
    : '100%'
  const back = (
    <Button variant="text" theme="primary" onClick={close} disabled={!!editor?.draft}>
      {print ? '返回打印视图' : '返回云图'}
    </Button>
  )
  return (
    <section className="fea-pdf" aria-label={print?'打印报告预览':'分析报告预览'} aria-busy={!current}>
      {error ? (
        <Alert
          message={error}
          theme="error"
          operation={
            <Button variant="text" onClick={() => retry((n) => n + 1)}>
              重试
            </Button>
          }
        />
      ) : null}
      <div className="fea-pdf-frame">
        <div className="fea-pdf-sheet" style={{ width: sheetWidth }}>
          <div ref={host} />
          {current && editor && !review && !print && <FeaReportFields regions={sheetInfo.regions} editor={editor} />}
          {current && !targetPage && section && sheetInfo.sections.map(item =>
            item.title === section && <span key={item.title} className="fea-pdf-section" style={{ top: item.top * 100 + '%' }} />
          )}
          {current && review?.placing && (
            <button
              type="button"
              className="fea-pdf-pick"
              aria-label={'在报告第 ' + page + ' 页添加建议'}
              onClick={event => {
                const rect = event.currentTarget.getBoundingClientRect()
                const x = event.detail ? (event.clientX - rect.left) / rect.width : 0.5
                const y = event.detail ? (event.clientY - rect.top) / rect.height : 0.5
                if (x < 0 || x > 1 || y < 0 || y > 1) return
                const title = sheetInfo.sections.find(item => item.top <= y)?.title
                review.onPick(print ? {kind:'print',field:'report',reportPoint:{page,x,y}} : { kind: 'fea', feaField: 'report', feaSection: title || '第 ' + page + ' 页', reportPoint: { page, x, y } })
              }}
            />
          )}
          {current && review?.marks.map(mark => {
            const point = (mark.anchor.kind === 'fea'||mark.anchor.kind==='print') && mark.anchor.reportPoint
            if (!point || point.page !== page) return null
            return (
              <button
                key={mark.id}
                type="button"
                aria-label={'定位建议 ' + mark.label}
                className={'review-marker' + (review.selectedId === mark.id ? ' is-selected' : '')}
                style={{ left: point.x * 100 + '%', top: point.y * 100 + '%' }}
                onClick={() => review.onSelect(mark.id)}
              >{mark.label}</button>
            )
          })}
        </div>
        <div
          className={print ? 'fea-pdf-footer' : 'fea-pdf-footer fea-analysis-footer'}
          style={print ? undefined : { width: sheetWidth }}
        >
          {!print && back}
          {sheetInfo?.url !== url && !error && <span role="status">正在切换报告…</span>}
          {editor && !review && !print && (
            <span className="fea-report-tip" aria-disabled={!canEditPage}>
              {editor.draft ? 'Esc 取消' : '双击下划线文字编辑'}
            </span>
          )}
          {doc && sheetInfo?.url === url && (
            <>
              <Button
                variant="text"
                aria-label="上一页"
                icon={<ChevronLeftIcon />}
                disabled={!current || !!editor?.draft || page <= 1}
                onClick={() => setPage(page - 1)}
              />
              <span className="fea-pdf-count">
                <span style={{ minWidth: String(doc.numPages).length + 'ch' }}>{page}</span> / {doc.numPages}
              </span>
              <Button
                variant="text"
                aria-label="下一页"
                icon={<ChevronRightIcon />}
                disabled={!current || !!editor?.draft || page >= doc.numPages}
                onClick={() => setPage(page + 1)}
              />
            </>
          )}
          {print && back}
        </div>
      </div>
    </section>
  )
}
