import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SpatialReview } from '../review/types'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Alert, Button } from 'tdesign-react'
import { ChevronLeftIcon, ChevronRightIcon } from '../design-system/tdesign'

const headings = new Set(['分析来源', '材料与网格', '边界条件', '求解与工程说明', '应力与位移分布'])

type Sheet = {
  url: string
  page: number
  canvas: HTMLCanvasElement
  sections: { title: string; top: number }[]
}

// Keep the last completed sheet visible until the next one can be presented with its own markers.
export default function FeaReport({ url, open, review, close }: {
  url: string
  open: boolean
  review?: SpatialReview
  close: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const [source, setSource] = useState(open ? url : '')
  const [loaded, load] = useState<{ url: string; doc: PDFDocumentProxy }>()
  const [sheetInfo, setSheetInfo] = useState<Sheet>()
  const [requestedPage, setPage] = useState(1)
  const cache = useRef(new Map<number, Sheet>())
  const doc = loaded?.url === url ? loaded.doc : undefined
  const selected = review?.marks.find(mark => mark.id === review.selectedId)?.anchor
  const report = selected?.kind === 'fea' && selected.feaField === 'report' ? selected : undefined
  const section = report?.feaSection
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
    if (!section) {
      setPage(sheetInfo?.url === url ? sheetInfo.page : 1)
      return
    }
    let disposed = false
    const numberedPage = targetPage ?? Number(/^第\s*(\d+)\s*页$/.exec(section)?.[1])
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
        if (text.items.some(item => 'str' in item && item.str.trim() === section)) {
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
        const sections = (text?.items ?? []).flatMap(item => {
          if (!('str' in item) || !headings.has(item.str.trim())) return []
          const [, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5] + item.height)
          return [{ title: item.str.trim(), top: y / viewport.height }]
        }).sort((a, b) => b.top - a.top)
        const result = { url, page, canvas, sections }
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
  return (
    <section className="fea-pdf" aria-label="分析报告预览" aria-busy={!current}>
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
        <div className="fea-pdf-sheet" style={{ width: sheetInfo ? sheetInfo.canvas.width / sheetInfo.canvas.height * 100 + 'cqh' : 0 }}>
          <div ref={host} />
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
                review.onPick({ kind: 'fea', feaField: 'report', feaSection: title || '第 ' + page + ' 页', reportPoint: { page, x, y } })
              }}
            />
          )}
          {current && review?.marks.map(mark => {
            const point = mark.anchor.kind === 'fea' && mark.anchor.reportPoint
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
      </div>
      <div>
        {sheetInfo?.url !== url && !error && <span role="status">正在切换报告…</span>}
        {doc && sheetInfo?.url === url && (
          <>
            <Button
              variant="text"
              aria-label="上一页"
              icon={<ChevronLeftIcon />}
              disabled={!current || page <= 1}
              onClick={() => setPage(page - 1)}
            />
            {page} / {doc.numPages}
            <Button
              variant="text"
              aria-label="下一页"
              icon={<ChevronRightIcon />}
              disabled={!current || page >= doc.numPages}
              onClick={() => setPage(page + 1)}
            />
          </>
        )}
        <Button variant="text" theme="primary" onClick={close}>
          返回云图
        </Button>
      </div>
    </section>
  )
}
