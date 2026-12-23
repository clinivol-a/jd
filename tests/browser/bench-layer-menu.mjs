import assert from 'node:assert/strict'
const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ headless: true })
try {
  const p = await browser.newPage({ viewport: { width: 1200, height: 450 } })
  p.setDefaultTimeout(5000)
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.route('**/src/main.tsx*', r => r.fulfill({ contentType: 'application/javascript', body: '' }))
  await p.goto(process.env.CLINIVOL_QA_ORIGIN || 'http://127.0.0.1:5278/')
  await p.evaluate(async () => {
    const [react, dom, { BenchPanel }] = await Promise.all([
      '/node_modules/.vite/deps/react.js', '/node_modules/.vite/deps/react-dom_client.js', '/src/reconstruction/BenchPanel.tsx',
    ].map(path => import(path)))
    for (const sheet of ['/node_modules/tdesign-react/es/style/index.css', '/src/index.css', '/src/design-system/tokens.css', '/src/design-system/components.css']) await import(sheet)
    const { createElement: h, useState } = react.default
    const noop = () => {}
    const rows = ['a', 'b'].map(fileId => ({ fileId, name: fileId, style: {} }))
    function Panel() {
      const [selection, select] = useState({ tab: '蒙版', ids: [] })
      const b = {
        ...selection, g: { masks: rows }, masks: rows, models: rows, hidden: [],
        controls: { annotations: [{ id: 'm', type: 'distance', name: '距离', value: 12 }], select: noop },
        select: (tab, ids = []) => select({ tab, ids }),
        open: cmd => { document.body.dataset.command = cmd },
      }
      return h('div', { style: { width: 330, height: '100vh', marginLeft: 'auto' } }, h(BenchPanel, { b, collapse: noop }))
    }
    dom.default.createRoot(document.getElementById('root')).render(h(Panel))
  })
  const menu = p.locator('.bench-menu[role=menu]')
  const more = p.getByRole('button', { name: /^更多操作/ }).first()
  const rows = p.locator('.bench-row')
  const chosen = p.locator('.bench-row[aria-selected=true]')
  const command = name => menu.getByRole('menuitem', { name, exact: true })
  const closed = () => menu.waitFor({ state: 'detached' })
  const inside = async () => {
    const { x, y, width, height } = await menu.boundingBox()
    assert(x >= 4 && y >= 4 && x + width <= 1196 && y + height <= 446, JSON.stringify({ x, y, width, height }))
  }
  for (const tab of ['蒙版', '模型', '测量']) {
    await p.getByRole('tab', { name: tab }).click()
    await more.click()
    const row = menu.locator('.t-dropdown__item').first()
    await row.hover({ position: { x: 4, y: 10 } })
    await inside()
    const metrics = await row.evaluate(el => {
      const style = getComputedStyle(el)
      return [style.paddingLeft, style.paddingRight, style.fontSize, style.lineHeight, el.clientWidth, el.matches(':hover')]
    })
    console.log(tab, metrics)
    assert.deepEqual(metrics, ['12px', '12px', '14px', '22px', 160, true])
    await p.keyboard.press('Escape')
    await closed()
    assert(await more.evaluate(el => document.activeElement === el))
    await rows.first().click({ button: 'right' })
    await command('重命名').click()
    await closed()
    assert.equal(await p.locator('body').getAttribute('data-command'), '重命名')
    await p.evaluate(() => delete document.body.dataset.command)
  }
  await p.getByRole('tab', { name: '模型' }).click()
  await more.click()
  await menu.waitFor()
  await more.click()
  await closed()
  await more.click()
  assert(await command('批量导出 STL').isDisabled())
  await command('批量导出 STL').click({ force: true })
  assert(await menu.isVisible())
  assert.equal(await p.locator('body').getAttribute('data-command'), null)
  await command('删除模型').scrollIntoViewIfNeeded()
  assert(await menu.locator('.t-dropdown__menu').evaluate(el => el.scrollTop > 0))
  await inside()
  await p.mouse.click(20, 20)
  await closed()
  await rows.nth(1).click({ modifiers: ['Shift'] })
  await more.click()
  assert.equal(await chosen.count(), 2)
  assert(await command('批量导出 STL').isEnabled())
  assert(await command('重命名').isDisabled())
  await p.waitForFunction(() => document.activeElement?.matches('.bench-layer-menu'))
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter')
  await closed()
  assert.equal(await p.locator('body').getAttribute('data-command'), '3D 布尔操作')
  assert.equal(await chosen.count(), 2)
  assert.deepEqual(errors, [])
} finally { await browser.close() }
