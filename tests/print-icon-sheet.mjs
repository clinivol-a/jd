// Render the actual Vite module on an isolated page. No account, order or API needed.
import { mkdir } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ headless: true })
try {
  const p = await browser.newPage({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 })
  await p.route('**/api/**', (r) => r.abort())
  await p.route('http://127.0.0.1:5278/icons-preview', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"></head><body><main></main></body></html>',
    }),
  )
  await p.goto('http://127.0.0.1:5278/icons-preview')
  const count = await p.evaluate(async () => {
    const { default: Refresh } = await import('/@react-refresh')
    Refresh.injectIntoGlobalHook(window)
    window.$RefreshReg$ = () => {}
    window.$RefreshSig$ = () => (type) => type
    window.__vite_plugin_react_preamble_installed__ = true
    const { symbols } = await import('/src/print/PrintTools.tsx')
    const main = document.querySelector('main')
    const sheet = document.createElement('style')
    sheet.textContent =
      'body{margin:0;background:#fff;color:#191919;font:14px -apple-system,sans-serif}main{padding:40px 54px}header,article{display:flex;align-items:center;justify-content:space-between}header{font-size:24px;font-weight:600;padding-bottom:22px}header span{color:#0d7a5d;font-size:15px}h2{margin:0;padding:14px 0 6px;border-top:1px solid #e0e6e3;font-size:16px;font-weight:500}article{gap:8px;padding:14px 0 26px}section{display:grid;flex:1;place-items:center;gap:14px}svg{display:block}footer{margin-top:8px;display:flex;align-items:center;border-radius:8px;border:1px solid #e4e7e6;overflow:hidden}aside{flex:1;display:flex;align-items:center;justify-content:center;gap:12px;padding:16px 12px}aside svg{width:20px;height:20px}'
    document.head.appendChild(sheet)
    function icon(n) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      const path = document.createElementNS(svg.namespaceURI, 'path')
      for (const [k, v] of Object.entries({
        viewBox: '0 0 24 24',
        width: '36',
        height: '36',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.5',
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }))
        svg.setAttribute(k, v)
      path.setAttribute('d', symbols[n])
      svg.append(path)
      return svg
    }
    const title = document.createElement('header')
    title.textContent = '3D 打印 · 专业工具图标'
    const spec = document.createElement('span')
    spec.textContent = '24 × 24 画布  /  1.5 px 描边  /  实际显示 20 px'
    title.append(spec)
    main.append(title)
    const entries = Object.keys(symbols)
    for (const [i, group] of [
      [0, '打印准备'],
      [9, '支撑处理'],
      [17, '切片预览'],
      [26, '打印任务与设备'],
      [34, '设备操作'],
    ]) {
      const heading = document.createElement('h2')
      heading.textContent = group
      main.append(heading)
      const row = document.createElement('article')
      for (const n of i === 34
        ? ['暂停', ...entries.slice(i)]
        : entries.slice(i, i === 0 ? 9 : i === 9 ? 17 : i === 17 ? 26 : 34)) {
        const tile = document.createElement('section')
        tile.append(icon(n), document.createTextNode(n))
        row.append(tile)
      }
      main.append(row)
    }
    const footer = document.createElement('footer')
    for (const [n, fg, bg] of [
      ['默认', '#191919', '#fff'],
      ['悬停', '#0d7a5d', '#e7f5f1'],
      ['选中', '#fff', '#0d7a5d'],
      ['禁用', '#bbb', '#fff'],
      ['深色', '#f2f3f5', '#24292d'],
    ]) {
      const tile = document.createElement('aside')
      tile.style.color = fg
      tile.style.background = bg
      tile.append(icon('打印任务'), icon('打印进度'), icon('打印记录'), document.createTextNode(n))
      footer.append(tile)
    }
    main.append(footer)
    return entries.length
  })
  assert.equal(count, 37)
  const dir = '.local/qa-evidence/print-r2'
  await mkdir(dir, { recursive: true })
  await p.locator('main').screenshot({ path: dir + '/18-icons.png' })
  console.log(count + ' symbols rendered')
} finally {
  await browser.close()
}
