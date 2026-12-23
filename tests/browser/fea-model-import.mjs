// Local Vite only. All API traffic stays in this process, with no runtime directory or saved accounts.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { readFileSync } from 'node:fs'
import { BoxGeometry, Mesh } from 'three'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { createArtifactManager } from '../../scripts/local-artifacts.mjs'
import { adminHandler } from '../../server/admin/http.mjs'
import { localFea } from '../../server/unified/feaLocal.mjs'
import { feaProject } from '../../server/unified/fea.mjs'
import { UnifiedBusinessService } from '../../server/unified/service.mjs'
import { deliveryStl, deliveryWorldMesh } from '../../src/cad/cadDelivery.mjs'
import { boxObject, axialConfig, prepareFeaOrder } from '../helpers/feaFixture.mjs'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const host = new URL(process.env.CLINIVOL_QA_LOCAL_URL || 'http://127.0.0.1:5278')
assert.ok(['127.0.0.1', 'localhost'].includes(host.hostname))
const analyst = (id, ...stages) => ({
  id,
  name: '测试设计师',
  role: 'designer',
  status: 'approved',
  permissions: ['projects:own', ...stages],
  designPermissions: stages,
})
const engineer = analyst('analyst', 'fea')
const doctor = {
  id: 'doctor',
  name: '测试医生',
  role: 'doctor',
  status: 'approved',
  permissions: ['professional:review'],
  reviewStages: [0, 1, 2, 3],
}
const service = new UnifiedBusinessService({
  directoryProvider: () => ({
    hospitals: [{ id: 'h', name: '测试机构', status: '已启用' }],
    doctors: [{ id: 'd', hospitalId: 'h', status: '审核通过' }],
    people: [{ ...doctor, role: '医生', status: '已启用' }],
  }),
})
function addOrder() {
  service.state.doctorBindings = [
    {
      id: 'binding',
      doctorId: 'd',
      hospitalId: 'h',
      accountId: doctor.id,
      status: 'verified',
      verifiedBy: 'super',
      verifiedAt: new Date().toISOString(),
    },
  ]
  return prepareFeaOrder(service, {
    doctor,
    engineer,
    designer: analyst('designer', 'reconstruction', 'cad'),
    printer: analyst('printer', 'print3d'),
  })
}

const errors = []
const responses = new Map()
function pauseNext(action) {
  const { promise, resolve } = Promise.withResolvers()
  responses.set('/api/admin/business/' + action, promise)
  return resolve
}
async function actorPage(browser, user) {
  const auth = {
    mode: 'local',
    demoMode: true,
    device: (id) => ({ id }),
    require: () => user,
    audit: [{ id: 'login', type: 'login', accountId: user.id, deviceId: 'isolated' }],
  }
  const handle = adminHandler(auth, { shared: service }, { origin: host.origin })
  async function api(route) {
    const r = route.request()
    const url = new URL(r.url())
    const pause = responses.get(url.pathname)
    if (pause) {
      responses.delete(url.pathname)
      await pause
    }
    if (url.pathname === '/api/auth/session')
      return route.fulfill({
        json: { user, accounts: [user], locked: false, capabilities: { mode: 'local' } },
      })
    if (!url.pathname.startsWith('/api/admin/business/'))
      return route.fulfill({ status: 404, json: { error: 'Not part of this fixture' } })

    const req = Object.assign(Readable.from(r.postDataBuffer() || []), {
      method: r.method(),
      url: url.pathname + url.search,
      headers: { ...r.headers(), cookie: 'cv_auth_device=isolated' },
    })
    const headers = {}
    let body
    const res = {
      statusCode: 200,
      setHeader: (key, value) => (headers[key] = String(value)),
      end: (data) => {
        body = data
      },
    }
    await handle(req, res)
    const expectedFailure = url.pathname.endsWith('/fea-local-import') && r.postDataJSON().name === '损坏.stl'
    if (
      (expectedFailure ? res.statusCode < 400 || res.statusCode >= 500 : res.statusCode !== 200) ||
      (r.method() === 'POST' && !url.pathname.includes('/fea-local-') && !url.pathname.endsWith('/fea-case'))
    )
      errors.push([req.url, res.statusCode, String(body).slice(0, 100)])
    await route.fulfill({ status: res.statusCode, headers, body })
  }

  const page = await browser.newPage({
    viewport: { width: 1600, height: 960 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().route('**/api/**', api)
  return page
}

await createArtifactManager().withRun('fea-model-import', async (run) => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const page = await actorPage(browser, engineer)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const inspector = page.locator('.cad-inspector-scroll')
  const tree = page.locator('.cad-tree-panel')
  const toolbar = page.getByLabel('有限元专业工具栏')
  const saved = toolbar.locator('.workspace-persistence-state')
  const submit = toolbar.getByRole('button', { name: '提交审核', exact: true })
  const analysis = page.getByRole('group', { name: 'A区分析工具' })
  const action = (name) => analysis.getByRole('button', { name, exact: true })
  const common = page.getByRole('group', { name: 'B区固定通用工具' })
  const node = (name) => tree.locator('.fea-tree-row').getByText(name, { exact: true })
  const load = tree.getByRole('button', { name: '载入模型', exact: true })
  const canvas = page.locator('.fea-view-canvas canvas')
  const status = (text) => page.locator('.cad-status-left').getByText(text).waitFor({ timeout: 30000 })
  const capture = async (name) => {
    await page.screenshot({ path: join(run.directory, name), animations: 'disabled' })
  }
  async function checkButton() {
    await load.waitFor()
    const search = await tree.getByRole('button', { name: '搜索', exact: true }).boundingBox()
    const box = await load.boundingBox()
    assert.ok(box.x + box.width <= search.x && Math.abs(box.y - search.y) < 2)
    const remove = await tree.getByRole('button', { name: '移除模型', exact: true }).boundingBox()
    assert.ok(remove.x + remove.width <= box.x)
    await load.hover()
    await page
      .locator('.t-tooltip:visible')
      .filter({ hasText: /^载入模型$/ })
      .waitFor()
  }
  async function choose(name, buffer) {
    const [dialog] = await Promise.all([page.waitForEvent('filechooser'), load.click()])
    assert.equal(await dialog.element().getAttribute('aria-label'), '载入STL模型')
    await dialog.setFiles({ name, mimeType: 'model/stl', buffer })
    await page.mouse.move(1, 1)
  }
  async function checkImported(name) {
    await tree.locator('.fea-node').filter({ hasText: name }).waitFor()
    await canvas.waitFor()
    await submit.waitFor()
    assert.match(await saved.innerText(), /\d\d:\d\d 已保存/)
    await tree.getByText('本地模型', { exact: true }).waitFor()
    await tree.getByText('提交成果', { exact: true }).waitFor()
    assert.equal(await tree.getByText('CAD 正式成果').count(), 0)
  }

  try {
    const restricted = await actorPage(browser, analyst('restricted', 'cad'))
    await restricted.goto(host.origin + '/#fea-local')
    await restricted.getByRole('alert').filter({ hasText: '未获有限元分析权限' }).waitFor()
    assert.equal(await restricted.getByRole('button', { name: '载入模型' }).count(), 0)
    assert.equal(await restricted.locator('input[type=file]').count(), 0)
    await restricted.close()

    // No task, no source artifact. Load a binary STL and use the actual Python geometry and meshing jobs.
    await page.goto(host.origin + '/#fea-local')
    await checkButton()
    assert.equal(await page.getByRole('button', { name: /开始求解|重新求解/ }).count(), 0)
    assert.equal(await page.locator('.fea-toolbar .t-select').count(), 0)
    await capture('standalone-empty.png')
    await choose('测试样件.stl', Buffer.from(deliveryStl([deliveryWorldMesh(boxObject())])))
    await checkImported('测试样件')
    const localId = await page.evaluate(() => sessionStorage.getItem('clinivol-fea-local:analyst:standalone'))
    const project = () => localFea(service, engineer, 'GET', 'fea-local-project', { taskId: localId })
    // A stalled upload must be cancellable without losing the current model or locking later imports.
    let pendingImport
    const stalledImport = (route) => { pendingImport = route }
    await page.route('**/api/admin/business/fea-local-import', stalledImport)
    await choose('等待样件.stl', Buffer.from(deliveryStl([deliveryWorldMesh(boxObject())])))
    await button('取消载入').waitFor()
    await button('取消载入').click()
    await page.locator('.fea-import-busy').waitFor({ state: 'hidden' })
    await checkImported('测试样件')
    assert.equal(await page.evaluate(() => sessionStorage.getItem('clinivol-fea-local:analyst:standalone')), localId)
    await pendingImport?.abort().catch(() => {})
    await page.unroute('**/api/admin/business/fea-local-import', stalledImport)
    const commonX = (await common.boundingBox()).x
    async function checkCommonTools(expectedX = commonX) {
      assert.equal(await toolbar.locator('.t-select').count(), 0)
      assert.deepEqual(
        await common.getByRole('button').evaluateAll((items) => items.map((b) => b.getAttribute('aria-label'))),
        ['撤销', '重做', '选区', '测量', '视图', '显示', '网格信息'],
      )
      assert.ok(Math.abs((await common.boundingBox()).x - expectedX) < 1, 'B 区不应随专业工具切换而移动')
    }
    await checkCommonTools()
    assert.deepEqual(await tree.locator('.fea-tree-row[data-child=true] .fea-node span').allTextContents(),
      ['几何检查', '材料', '计算网格', '载荷', '约束', '求解设置'])
    assert.ok(await submit.isDisabled())
    assert.match(await action('开始求解').getAttribute('class'), /t-button--variant-outline/)
    await node('几何检查').click()
    await button('检查几何').waitFor()
    assert.equal(project().job, undefined)
    await button('收起线性静力分析').click()
    assert.equal(await node('计算网格').count(), 0)
    await button('展开线性静力分析').click()
    await node('求解设置').click()
    await page.locator('.fea-fields').getByText('线性求解器').waitFor()
    assert.equal(await tree.locator('.fea-tree-state[data-state="待配置"]').count(), 5)
    await tree.locator('.fea-tree-row[data-current=true] .fea-tree-state[data-state="已完成"]').waitFor()
    await inspector.locator('.fea-preflight[data-ready=false]').waitFor()
    await node('线性静力分析').click()
    await page.locator('.fea-fields').getByText('工况名称').waitFor()
    assert.ok(await action('开始求解').isDisabled())
    // The disabled control's wrapper must still accept hover and explain how to proceed.
    const box = await action('开始求解').boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    const missing = page.locator('.t-tooltip:visible').filter({ hasText: '几何检查' })
    await missing.waitFor()
    for (const item of ['材料', '网格', '载荷', '约束']) assert.ok((await missing.textContent()).includes(item))
    await capture('missing-conditions.png')
    await page.mouse.move(1, 1)
    assert.equal(localFea(service, engineer, 'GET', 'fea-local-status', { taskId: localId }).job, null)
    assert.equal(await toolbar.getByText('本地测试', { exact: true }).count(), 0)
    assert.equal(await button('返回分析工程').count(), 0)
    await page.setViewportSize({ width: 1280, height: 600 })
    const headerY = await page.locator('.cad-inspector > header').evaluate((e) => e.getBoundingClientRect().top)
    assert.ok(await inspector.evaluate((e) => e.scrollHeight > e.clientHeight))
    await inspector.hover()
    await page.mouse.wheel(0, 600)
    await page.waitForFunction(() => document.querySelector('.cad-inspector-scroll').scrollTop > 0)
    assert.equal(await page.locator('.cad-inspector > header').evaluate((e) => e.getBoundingClientRect().top), headerY)
    assert.equal(await page.evaluate(() => scrollY), 0)
    await capture('inspector-scroll.png')
    await page.setViewportSize({ width: 1600, height: 960 })
    await action('几何检查').click()
    await status('几何检查通过')
    const checkedRevision = project().revision
    await node('线性静力分析').click()
    await node('几何检查').click()
    await button('重新检查').waitFor()
    assert.equal(project().revision, checkedRevision)
    await node('计算网格').click()
    await button('生成网格').click()
    await status('网格已生成')
    await button('隐藏网格').waitFor()
    await capture('local-mesh.png')
    assert.ok(await action('开始求解').isDisabled())
    // Complete the axial test on screen, including picking opposite ends of the STL.
    const axial = axialConfig(project().config.objectId)
    const fill = async (label, value) => {
      const input = page.locator('.fea-fields label').filter({ hasText: label }).locator('input').first()
      await input.fill(String(value))
      await input.blur()
    }
    const endFace = async (direction) => {
      await common.getByRole('button', { name: '视图', exact: true }).click()
      await page.locator('.cad-tool-menu:visible').getByText(direction, { exact: true }).click()
      await page.waitForTimeout(550)
      await canvas.click()
      await page.locator('.fea-range').getByText(/2 面 · 80/).waitFor()
    }
    await node('材料').click()
    await page.locator('.fea-fields .t-select').click()
    await page.locator('.t-select-option:visible').getByText(axial.material.name, { exact: true }).click()
    await fill('杨氏模量', axial.material.E)
    await fill('泊松比', axial.material.nu)
    await saved.filter({ hasText: '未保存' }).waitFor()
    await page.route('**/api/admin/business/fea-local-save', (route) =>
      route.fulfill({ status: 409, json: { error: '模拟保存失败' } }), { times: 1 })
    await button('应用').click()
    await saved.filter({ hasText: '保存失败' }).waitFor()
    assert.equal(project().config.material, null)
    const resumeSave = pauseNext('fea-local-save')
    await button('应用').click()
    await saved.filter({ hasText: '保存中' }).waitFor()
    resumeSave()
    await node(axial.material.name).waitFor()
    assert.match(await saved.innerText(), /\d\d:\d\d 已保存/)
    await node('载荷').click()
    await fill('总力', axial.loads[0].value)
    assert.ok(await button('施加载荷').isDisabled())
    await endFace('右视图')
    await canvas.click()
    assert.ok(await button('施加载荷').isDisabled())
    await canvas.click()
    await button('施加载荷').click()
    await tree.locator('.fea-tree-row[data-current=true]').getByText('表面力', { exact: true }).waitFor()
    await page.locator('.fea-range').getByText(/2 面 · 80/).waitFor()
    assert.ok(await button('应用').isDisabled())
    assert.ok(await action('开始求解').isDisabled())
    await node('约束').click()
    assert.ok(await button('施加约束').isDisabled())
    await endFace('左视图')
    await button('施加约束').click()
    await tree.locator('.fea-tree-row[data-current=true]').getByText('固定约束', { exact: true }).waitFor()
    await page.locator('.fea-range').getByText(/2 面 · 80/).waitFor()
    assert.ok(await button('应用').isDisabled())
    assert.deepEqual(project().config.loads[0].faces.toSorted(), axial.loads[0].faces)
    assert.deepEqual(project().config.supports[0].faces.toSorted(), axial.supports[0].faces)
    assert.ok(await action('开始求解').isEnabled())
    await page.reload()
    await checkImported('测试样件')
    await status('网格已生成')
    assert.ok(await action('开始求解').isEnabled())
    await node('求解设置').click()
    await inspector.locator('.fea-preflight[data-ready=true]').waitFor()
    assert.match(await inspector.innerText(), /TET4/)
    assert.equal(await tree.locator('.fea-tree-state[data-state="已完成"]').count(), 6)
    // Keep the running UI visible even when the small fixture solves in under a second.
    const resumePolling = pauseNext('fea-local-status')
    await action('开始求解').click()
    await page.waitForFunction(() => {
      const group = document.querySelector('[aria-label="A区分析工具"]')
      return (
        group?.textContent.includes('求解中') &&
        group.textContent.includes('取消计算') &&
        !/开始求解|重新求解/.test(group.textContent) &&
        document.querySelector('.cad-inspector h3')?.textContent.includes('计算日志')
      )
    })
    await checkCommonTools()
    const cancel = action('取消计算')
    assert.ok(await cancel.isEnabled())
    const logButton = action('计算日志')
    assert.equal(await logButton.getAttribute('aria-pressed'), 'true')
    assert.equal(await logButton.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(232, 245, 240)')
    assert.ok((await analysis.locator('.fea-job-tools').boundingBox()).width < 250)
    await capture('solving.png')
    await button('切换至深色模式').click()
    await page.waitForFunction(() =>
      getComputedStyle(document.querySelector('.fea-job-tools .cad-tool')).backgroundColor === 'rgb(15, 45, 36)')
    await checkCommonTools()
    await button('切换至浅色模式').click()
    resumePolling()
    await status('求解完成')
    await page.locator('.fea-legend').waitFor()
    await action('生成报告').waitFor()
    assert.equal(await analysis.getByRole('button', { name: /开始求解|重新求解/ }).count(), 0)
    await checkCommonTools()
    const solved = project()
    assert.ok(Math.abs(solved.solution.maxStress - 1) < 1e-6)
    assert.ok(Math.abs(solved.solution.maxDisplacement - 0.03) < 1e-6)
    assert.equal(await inspector.getByText('下载计算数据').count(), 0)
    await capture('automatic-results.png')
    const resultSection = (title) =>
      inspector.locator('.fea-section').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
    const sectionStyle = (section) => section.evaluate((el) => ({
      background: getComputedStyle(el).backgroundColor,
      title: getComputedStyle(el.closest('.fea-section').querySelector('h3')).color,
      shadow: getComputedStyle(el).boxShadow,
    }))
    assert.deepEqual(await inspector.locator('.fea-section h3').allTextContents(), [
      '分析对象', '结果概览', '变形显示', '结果查询', '求解信息',
    ])
    const overview = resultSection('结果概览')
    const normal = await sectionStyle(overview)
    const checkHighlight = async (section) => {
      const style = await sectionStyle(section)
      assert.notEqual(style.background, normal.background)
      assert.equal(style.title, normal.title)
      assert.equal(style.shadow, 'none')
    }
    const waitForFade = (section) =>
      section.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished.then(() => true))))
    const deformation = resultSection('变形显示')
    const scale = deformation.locator('.t-input-number input')
    const deformSwitch = deformation.getByRole('switch', { name: '显示变形' })
    const preset = (value) => deformation.getByRole('button', { name: value === 1 ? '实际比例' : value + '倍', exact: true })
    const checkScale = async (value) => {
      await page.locator('.fea-legend').getByText(value ? '变形 × ' + value : '原始形状', { exact: true }).waitFor()
      await deformation.locator(`.t-input-number input[value="${value || 1}"]`).waitFor()
      assert.equal(await scale.inputValue(), String(value || 1))
      assert.equal(await scale.isEnabled(), value > 0)
      assert.equal(await deformSwitch.getAttribute('aria-checked'), String(value > 0))
      for (const multiplier of [1, 10, 50, 100]) {
        assert.equal(await preset(multiplier).isEnabled(), value > 0)
        assert.equal(await preset(multiplier).getAttribute('aria-pressed'), String(value === multiplier))
      }
      assert.equal(await action('变形显示').getAttribute('aria-pressed'), String(value > 0))
    }
    await checkScale(0)
    for (const label of ['最大总位移', '最小总位移', '最小等效应力', '最大等效应力']) {
      await button('定位' + label).click()
      await page.locator('.fea-view-reading').filter({ hasText: label.endsWith('位移') ? /节点.*mm/ : /单元中心.*MPa/ }).waitFor()
      await resultSection('结果查询').getByText(label, { exact: true }).waitFor()
    }
    await deformSwitch.click()
    await checkScale(1)
    for (const multiplier of [10, 50, 100, 1]) {
      await preset(multiplier).click()
      await checkScale(multiplier)
    }
    await button('自动倍率').click()
    const bounds = solved.check.bounds
    const diagonal = Math.hypot(...bounds.slice(3).map((n,i) => n - bounds[i]))
    await checkScale(Number((0.08 * diagonal / solved.solution.maxDisplacement).toPrecision(3)))
    await button('原始轮廓').click()
    assert.equal(await button('原始轮廓').getAttribute('aria-pressed'), 'true')
    await button('播放演示').click()
    await page.locator('.fea-legend').getByText(/静力演示/).waitFor()
    await button('停止演示').click()
    await scale.fill('25')
    await scale.blur()
    await checkScale(25)
    await deformSwitch.click()
    await checkScale(0)
    assert.equal(project().revision, solved.revision)
    const query = resultSection('结果查询')
    const defaultHint = query.getByText('单击云图查看数值，开启「结果查询」可悬停预览。', { exact: true })
    await defaultHint.waitFor()
    const stress = overview.getByRole('group', { name: '等效应力' })
    const displacement = overview.getByRole('group', { name: '总位移' })
    for (const [name, target, other] of [
      ['总位移', displacement, stress],
      ['等效应力', stress, displacement],
    ]) {
      assert.deepEqual(await target.locator('.fea-prop > span').allTextContents(), ['最大' + name, '最小' + name])
      await action(name).click()
      await checkHighlight(target)
      assert.deepEqual(await sectionStyle(other), normal)
      assert.deepEqual(await sectionStyle(overview), normal)
    }
    await action('变形显示').click()
    assert.deepEqual(await sectionStyle(stress), normal)
    await checkScale(1)
    await checkHighlight(deformation)
    assert.deepEqual(await sectionStyle(query), normal)
    await action('结果查询').click()
    assert.equal(await action('结果查询').getAttribute('aria-pressed'), 'true')
    await page.locator('.fea-legend').getByText('变形 × 1').waitFor()
    await query.getByText('悬停预览数值，单击固定读数', { exact: true }).waitFor()
    await checkHighlight(query)
    assert.deepEqual(await sectionStyle(deformation), normal)
    await waitForFade(query)
    assert.deepEqual(await sectionStyle(query), normal)
    await canvas.hover()
    await page.locator('.fea-probe-preview').getByText(/MPa/).waitFor()
    await canvas.click()
    await page.mouse.move(1, 1)
    await query.getByText('坐标 / mm').waitFor()
    assert.deepEqual(await sectionStyle(query), normal)
    await page.locator('.fea-view-reading').getByText(/MPa/).waitFor()
    await action('总位移').click()
    await checkHighlight(displacement)
    assert.equal(await action('结果查询').getAttribute('aria-pressed'), 'true')
    await page.locator('.fea-legend').getByText('变形 × 1').waitFor()
    await canvas.hover()
    await page.locator('.fea-probe-preview').getByText(/mm/).waitFor()
    await action('结果查询').click()
    assert.equal(await action('结果查询').getAttribute('aria-pressed'), 'false')
    await defaultHint.waitFor()
    await resultSection('求解信息').getByText('求解方法', { exact: true }).waitFor()
    await checkHighlight(query)
    assert.equal(await action('变形显示').getAttribute('aria-pressed'), 'true')
    await action('变形显示').click()
    await checkScale(0)
    await checkHighlight(deformation)
    assert.deepEqual(await sectionStyle(query), normal)
    await waitForFade(deformation)
    assert.deepEqual(await sectionStyle(deformation), normal)
    assert.equal(await page.locator('.fea-view-reading').count(), 0)
    assert.equal(project().revision, solved.revision)
    await action('生成报告').click()
    await button('下一页').waitFor({ timeout: 30000 })
    const actions = page.locator('.fea-report-actions')
    const reportLink = actions.getByRole('link', { name: '查看 PDF 报告' })
    const dataLink = actions.getByRole('link', { name: '下载计算数据' })
    assert.equal(await reportLink.getAttribute('target'), '_blank')
    const primary = await button('重新生成报告').boundingBox()
    const pdfBox = await reportLink.boundingBox()
    const dataBox = await dataLink.boundingBox()
    assert.ok(Math.abs(pdfBox.y - dataBox.y) < 2 && pdfBox.x < dataBox.x && primary.y > pdfBox.y && primary.width > dataBox.width)
    await capture('report-download.png')
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), dataLink.click()])
    assert.match(download.suggestedFilename(), /\.json$/)
    const json = JSON.parse(readFileSync(await download.path(), 'utf8'))
    assert.equal(json.solution.maxStress, solved.solution.maxStress)
    const archived = project()
    assert.ok(archived.report?.fileHash)
    assert.ok(await submit.isEnabled())
    await page.reload()
    await checkImported('测试样件')
    await page.locator('.fea-legend').waitFor()
    await action('查看报告').click()
    await button('下一页').waitFor()
    await button('返回云图').click()
    await node(axial.material.name).click()
    await action('查看结果').click()
    await page.locator('.fea-legend').waitFor()
    await node('计算网格').click()
    await button('隐藏网格').waitFor()
    await node('求解设置').click()
    await button('计算日志').click()
    const log = inspector.locator('pre').first()
    await log.waitFor()
    assert.deepEqual(await log.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).lineHeight]), ['14px', '22px'])
    assert.match(await log.innerText(), /^\d{2}:\d{2}:\d{2} · 读取分析工程/)
    await node('求解结果').click()
    await page.locator('.fea-legend').waitFor()
    assert.equal(project().revision, archived.revision, '查看结果及报告不应触发计算')
    await action('总位移').click()
    await button('工况对比').click()
    await button('设为对比基准').click()
    await button('色标设置').click()
    await page.getByText('锁定范围', { exact: true }).click()
    await page.locator('.t-dialog:visible').getByRole('button', { name: '应用' }).click()
    await node(axial.material.name).click()
    await checkCommonTools()
    const modulus = page.locator('.fea-fields label').filter({ hasText: '杨氏模量' }).locator('input')
    await modulus.fill('2000')
    await modulus.blur()
    await node('求解结果').click()
    await page.locator('.fea-warning').getByText('请先应用或取消当前修改。').waitFor()
    assert.equal(project().revision, archived.revision)
    await button('应用').click()
    await action('重新求解').waitFor()
    assert.ok(await submit.isDisabled())
    const changed = project()
    assert.equal(changed.config.material.E, 2000)
    assert.ok(changed.stale && !changed.solution && !changed.report)
    await tree.locator('.fea-tree-state[data-state="已失效"]').waitFor()
    assert.equal(await action('查看报告').count(), 0)
    await action('重新求解').click()
    await status('求解完成')
    await page.locator('.fea-legend').waitFor()
    await action('生成报告').waitFor()
    const recalculated = project()
    assert.ok(!recalculated.stale && !recalculated.report)
    assert.ok(Math.abs(recalculated.solution.maxDisplacement - 0.015) < 1e-6)
    const legend = page.locator('.fea-legend')
    await legend.getByText('色标 · 自动').waitFor()
    await action('总位移').click()
    await legend.getByText('色标 · 锁定').waitFor()
    assert.equal(Number(await legend.getAttribute('data-max')), solved.solution.maxDisplacement)
    await legend.getByText(/工况对比/).click()
    await page.locator('.fea-compare-canvas canvas').waitFor()
    assert.match(await page.locator('.fea-compare-pair').innerText(), /0\.03 mm[\s\S]*0\.015 mm/)
    await button('清除基准').click()
    await action('等效应力').click()
    await checkCommonTools()
    // The action is outside the collapse button, and stays visible without hover.
    const heading = tree.getByRole('button', { name: '分析模型', exact: true })
    const add = tree.getByRole('button', { name: '新建分析', exact: true })
    const dialog = page.locator('.t-dialog:visible').filter({ hasText: '新建分析' })
    const titleBox = await heading.boundingBox()
    const addBox = await add.boundingBox()
    assert.ok(addBox.x >= titleBox.x + titleBox.width - 1 && Math.abs(addBox.y - titleBox.y) < 5)
    await heading.click()
    await add.click()
    await dialog.waitFor()
    assert.equal(await heading.getAttribute('aria-expanded'), 'false')
    await dialog.getByText('线性静力分析', { exact: true }).waitFor()
    assert.deepEqual(await dialog.locator('.t-radio').allTextContents(), ['线性静力分析', '非线性静力分析'])
    const nameInput = dialog.locator('input[type=text]')
    assert.equal(await nameInput.inputValue(), '线性静力分析 2')
    await dialog.getByText('非线性静力分析', { exact: true }).click()
    assert.equal(await nameInput.inputValue(), '非线性静力分析')
    assert.equal(await dialog.getByText(/暂不支持求解和提交审核/).count(), 0)
    await nameInput.fill('第二组拉伸')
    await dialog.getByText('线性静力分析', { exact: true }).click()
    assert.equal(await nameInput.inputValue(), '第二组拉伸')
    await capture('new-analysis.png')
    await dialog.getByRole('button', { name: '创建' }).click()
    await node('第二组拉伸').waitFor()
    await status('未开始')
    assert.equal(project().config.analysisType, 'linear-static')
    assert.ok(await action('开始求解').isDisabled())
    assert.equal(await node('材料').count(), 1)
    assert.ok(await button('撤销').isDisabled())
    await checkCommonTools()
    await page.locator('.fea-fields textarea').first().fill('试验目的')
    await add.click()
    await page.locator('.fea-warning').getByText('请先应用或取消当前修改。').waitFor()
    await button('应用').click()
    await page.locator('.fea-editor[data-revision="' + (recalculated.revision + 2) + '"]').waitFor()
    await page.reload()
    await node('第二组拉伸').waitFor()
    assert.equal(await page.locator('.fea-fields textarea').first().inputValue(), '试验目的')
    await node('线性静力分析').click()
    await page.locator('.fea-legend').waitFor()
    assert.deepEqual(project().solution, recalculated.solution)
    await action('生成报告').click()
    await button('下一页').waitFor({ timeout: 30000 })
    const initialReport = project()
    const caseValue = page.locator('.fea-report-value[aria-label^="编辑工况，"]')
    const titleValue = page.locator('.fea-report-value[aria-label^="编辑报告标题，"]')
    await caseValue.waitFor()
    const editableLabels = () => page.locator('.fea-report-value').evaluateAll(
      rows => rows.map(row => row.getAttribute('aria-label').split('，')[0]),
    )
    assert.deepEqual(await editableLabels(), ['编辑报告标题', '编辑工况', '编辑分析目的', '编辑参考标准', '编辑是否简化及说明'])
    assert.match(await page.locator('.fea-pdf').innerText(), /1\s*\/\s*4/)
    const checkFooter = async (editable) => {
      // Wait for the new paper width and the footer's container query after resize.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const paper = await page.locator('.fea-pdf-sheet canvas').boundingBox()
      const back = await button('返回云图').boundingBox()
      const arrow = async (name) => {
        const control = page.locator(`.fea-pdf-footer [aria-label="${name}"]`)
        const box = await control.boundingBox()
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        const icon = await control.locator('svg').boundingBox()
        assert.ok(Math.abs(icon.x + icon.width / 2 - box.x - box.width / 2) < 1)
        assert.ok(Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2) < 1)
        return box
      }
      const prev = await arrow('上一页')
      const next = await arrow('下一页')
      assert.ok(Math.abs(back.x - paper.x) < 1 && back.y >= paper.y + paper.height)
      assert.ok(Math.abs(next.x + next.width - paper.x - paper.width) < 1)
      const hint = page.locator('.fea-report-tip')
      assert.equal(await hint.innerText(), '双击下划线文字编辑')
      assert.equal(await hint.getAttribute('aria-disabled'), String(!editable))
      const tip = await hint.boundingBox()
      assert.ok(tip && tip.x > back.x + back.width && tip.x + tip.width < prev.x)
      assert.ok(tip.height <= next.height && prev.x - tip.x - tip.width <= 13)
      return tip.x
    }
    await page.setViewportSize({ width: 1280, height: 600 })
    await checkFooter(true)
    await page.setViewportSize({ width: 1600, height: 960 })
    const hintX = await checkFooter(true)
    await caseValue.dblclick()
    const inline = page.locator('.fea-report-inline')
    const inlineInput = inline.locator('input')
    assert.equal(await inlineInput.inputValue(), initialReport.config.name)
    await inlineInput.fill('轴向载荷复核')
    await capture('report-inline.png')
    run.keep('report-inline.png')
    await inlineInput.press('Enter')
    await inline.waitFor({ state: 'hidden', timeout: 30000 })
    await caseValue.waitFor()
    assert.equal(project().reportFields.caseName, '轴向载荷复核')
    assert.deepEqual(project().config, initialReport.config)
    assert.notEqual(project().report.fileHash, initialReport.report.fileHash)
    assert.deepEqual(project().solution, initialReport.solution)
    await capture('report-inline-updated.png')
    run.keep('report-inline-updated.png')
    await titleValue.dblclick()
    await inlineInput.fill('取消后不保留')
    await inlineInput.press('Escape')
    await inline.waitFor({ state: 'hidden' })
    assert.equal(project().reportFields.title, initialReport.reportFields.title)
    await page.reload()
    await action('查看报告').click()
    await caseValue.waitFor()
    assert.equal(await caseValue.getAttribute('aria-label'), '编辑工况，轴向载荷复核')
    const textField = inline.locator('textarea')
    await page.locator('.fea-report-value[aria-label^="编辑参考标准，"]').dblclick()
    assert.equal(await textField.inputValue(), '')
    await textField.fill('仅测试取消')
    await textField.press('Escape')
    await inline.waitFor({ state: 'hidden' })
    assert.equal(project().reportFields.references, '')
    for (const n of [2, 3, 4]) {
      await button('下一页').click()
      await page.locator('.fea-pdf canvas[aria-label="报告第 ' + n + ' 页"]').waitFor()
      assert.ok(Math.abs(await checkFooter(n === 4) - hintX) < 1, '翻页时编辑提示应保持原位')
      if (n < 4) assert.deepEqual(await editableLabels(), [], '计算条件和结果必须只读')
    }
    assert.deepEqual((await editableLabels()).sort(), ['编辑工程说明', '编辑结论与建议'].sort())
    const conclusion = page.locator('.fea-report-value[aria-label^="编辑结论与建议，"]')
    await conclusion.dblclick()
    assert.equal(await textField.inputValue(), '')
    await textField.fill('请复核固定区域和载荷方向。')
    await textField.press('Control+Enter')
    await inline.waitFor({ state: 'hidden', timeout: 30000 })
    await conclusion.waitFor()
    assert.equal(await conclusion.getAttribute('aria-label'), '编辑结论与建议，请复核固定区域和载荷方向。')
    assert.equal(await page.locator('.fea-pdf canvas').getAttribute('aria-label'), '报告第 4 页')
    assert.deepEqual(project().solution, initialReport.solution)
    const beforeSubmit = structuredClone(service.state)
    const snapshot = project()
    await submit.click()
    const review = page.locator('.t-dialog:visible').filter({ hasText: '确认提交成果' })
    await review.getByText(/仅模拟提交/).waitFor()
    await review.getByText('应力与位移结果').click()
    assert.ok(await button('确认提交审核').isDisabled())
    await review.getByRole('button', { name: '取消', exact: true }).click()
    await review.waitFor({ state: 'hidden' })
    assert.ok(await submit.isEnabled())
    await submit.click()
    await page.route('**/api/admin/business/fea-local-project?*', (route) =>
      route.fulfill({ json: { ...snapshot, revision: snapshot.revision + 1 } }), { times: 1 })
    await button('确认提交审核').click()
    await review.getByText(/分析成果已变更/).waitFor()
    await button('确认提交审核').click()
    const pending = toolbar.getByText('待审核（模拟）', { exact: true })
    await pending.waitFor()
    assert.doesNotMatch(await toolbar.innerText(), /只读|V\d+/)
    assert.equal(await submit.count(), 0)
    assert.deepEqual(project(), snapshot)
    await review.waitFor({ state: 'hidden' })
    // The read-only toolbar includes 计算条件 and uses its own compact width.
    await analysis.getByText('计算条件', { exact: true }).waitFor()
    const reviewX = (await common.boundingBox()).x
    await node('应力与位移结果').click()
    await page.locator('.fea-legend').waitFor()
    await page.reload()
    await pending.waitFor()
    await node('静力分析报告').click()
    await button('下一页').waitFor()
    assert.equal(await page.locator('.fea-report-value').count(), 0)
    await checkCommonTools(reviewX)
    await node('应力与位移结果').click()
    await page.locator('.fea-legend').waitFor()
    await checkCommonTools(reviewX)
    await capture('local-review.png')
    await node('第二组拉伸').click()
    await submit.waitFor()
    assert.ok(await submit.isDisabled())
    assert.equal(await node('静力分析报告').count(), 0)
    await node('线性静力分析').click()
    await pending.waitFor()
    assert.deepEqual(service.state, beforeSubmit)
    await capture('switch-analysis.png')
    await add.click()
    await nameInput.fill('第二组拉伸')
    await dialog.getByRole('button', { name: '创建' }).click()
    await dialog.getByText('分析名称已存在。').waitFor()
    await nameInput.fill('弯曲试算')
    await dialog.getByRole('button', { name: '创建' }).click()
    await node('弯曲试算').waitFor()
    assert.ok(!project().solution && !project().config.material && !project().mesh)
    assert.ok(await action('开始求解').isDisabled())
    const deleteAction = page.getByRole('menuitem', { name: '删除分析', exact: true })
    const confirmation = page.locator('.t-dialog:visible').filter({ hasText: '删除分析' })
    const confirmDelete = confirmation.getByRole('button', { name: '删除', exact: true })
    const openDelete = async (name) => {
      await node(name).click({ button: 'right' })
      await deleteAction.click()
      await confirmation.getByText('确认删除「' + name + '」', { exact: false }).waitFor()
    }
    const pendingId = snapshot.caseId
    await node('线性静力分析').click({ button: 'right' })
    assert.ok(await page.getByRole('menuitem', { name: /待审核/ }).isDisabled())
    await page.keyboard.press('Escape')
    await openDelete('第二组拉伸')
    await confirmation.getByRole('button', { name: '取消' }).click()
    await confirmation.waitFor({ state: 'hidden' })
    assert.equal(project().cases.length, 3)
    const activeId = project().caseId
    await openDelete('第二组拉伸')
    await confirmDelete.click()
    await node('第二组拉伸').waitFor({ state: 'detached' })
    assert.equal(project().caseId, activeId)
    await add.click()
    await dialog.getByText('非线性静力分析', { exact: true }).click()
    await dialog.getByRole('button', { name: '创建' }).click()
    await status('分析草稿')
    assert.equal(project().config.analysisType, 'nonlinear-static')
    await openDelete('非线性静力分析')
    await confirmDelete.click()
    await status('未开始')
    assert.equal(project().caseId, activeId)
    await node('弯曲试算').click({ button: 'right' })
    await deleteAction.waitFor()
    await capture('delete-analysis.png')
    await deleteAction.click()
    await confirmDelete.click()
    await pending.waitFor()
    await page.reload()
    await pending.waitFor()
    assert.equal(project().caseId, pendingId)
    assert.equal(project().cases.length, 1)
    assert.deepEqual(project().solution, snapshot.solution)
    await button('移除模型').click()
    await tree.getByText('测试样件.stl').waitFor({ state: 'hidden' })
    assert.equal(await page.evaluate(() => sessionStorage.getItem('clinivol-fea-local:analyst:standalone:record')), null)
    const dense = process.env.CLINIVOL_QA_FEA_STL
      ? readFileSync(process.env.CLINIVOL_QA_FEA_STL)
      : Buffer.from(new STLExporter().parse(new Mesh(new BoxGeometry(24, 12, 6, 80, 80, 80)), { binary: true }).buffer)
    await choose('密集样件.stl', dense)
    await checkImported('密集样件')
    assert.equal(await tree.getByText('分析模型', { exact: true }).count(), 1)
    assert.ok(await action('几何检查').isEnabled())
    assert.equal(await page.locator('.fea-warning').count(), 0)
    await action('几何检查').click()
    await status('几何检查通过')
    await capture('dense-analysis.png')
    await button('移除模型').click()
    await tree.getByText('密集样件.stl').waitFor({ state: 'hidden' })
    assert.equal(service.state.tasks.length, 0)
    assert.equal(service.state.artifacts.length, 0)

    // The same user now owns an editable project. A test import must never replace its approved CAD input.
    await page.goto('about:blank')
    const { taskId } = addOrder()
    service.state.catalogMode = 'linked-only'
    // A full account cache must not block live status updates or a direct link to the approved CAD.
    await page.addInitScript(() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key.endsWith(':unified-linked-designer-v1')) {
          window.catalogWriteBlocked = true
          throw new DOMException('full', 'QuotaExceededError')
        }
        return original.call(this, key, value)
      }
    })
    await page.goto(host.origin + '/#workspace/' + taskId)
    await canvas.waitFor()
    await tree.getByText('拉伸试件', { exact: true }).waitFor()
    assert.ok(await page.evaluate(() => window.catalogWriteBlocked))
    const original = structuredClone(feaProject(service, engineer, { taskId }))
    const originalState = structuredClone(service.state)
    await checkButton()
    await capture('project-import.png')
    const ascii = new STLExporter().parse(new Mesh(new BoxGeometry(24, 12, 6)))
    await choose('文本样件.stl', Buffer.from(ascii))
    await checkImported('文本样件')
    await choose('损坏.stl', Buffer.alloc(120))
    await page
      .locator('[role=alert], .t-alert, .t-message--error')
      .filter({ hasText: /STL|模型/ })
      .first()
      .waitFor()
    await checkImported('文本样件')
    // The top error must not intercept the action to return to the project.
    await button('移除模型').click()
    await tree.getByText('拉伸试件', { exact: true }).waitFor()
    await canvas.waitFor()
    assert.equal(await page.locator('.fea-editor').getAttribute('data-task-id'), taskId)
    assert.deepEqual(feaProject(service, engineer, { taskId }), original)
    assert.deepEqual(service.state, originalState)
    await add.click()
    await nameInput.fill('第二项静力试算')
    await dialog.getByRole('button', { name: '创建' }).click()
    await node('第二项静力试算').waitFor()
    assert.equal(feaProject(service, engineer, { taskId }).config.analysisType, 'linear-static')
    assert.ok(await button('提交审核').isDisabled())
    await openDelete('第二项静力试算')
    await confirmDelete.click()
    await node('第二项静力试算').waitFor({ state: 'detached' })
    await node(original.config.name).click({ button: 'right' })
    assert.ok(await page.getByRole('menuitem', { name: '至少保留一项分析' }).isDisabled())
    await page.keyboard.press('Escape')
    await action('开始求解').waitFor()
    assert.deepEqual(feaProject(service, engineer, { taskId }).config, original.config)
    assert.deepEqual(errors, [])
    run.keep('delete-analysis.png')
    run.keep('report-download.png')
    run.keep('new-analysis.png')
    run.keep('switch-analysis.png')
    run.keep('missing-conditions.png')
    run.keep('automatic-results.png')
    run.keep('inspector-scroll.png')
    run.keep('dense-analysis.png')
    run.keep('standalone-empty.png')
    run.keep('local-mesh.png')
    run.keep('local-review.png')
    run.keep('solving.png')
    run.keep('project-import.png')
    console.log(
      'PASS: setup tree, save failure/retry, solve and logs, PDF, reload, re-solve, simulated review and read-only result, fixed B tools, Light/Dark, inspector scroll, STL check/mesh, permissions and business isolation',
    )
  } catch (error) {
    console.error(page.url(), errors, (await page.locator('body').innerText()).slice(0, 850))
    throw error
  } finally {
    await browser.close()
  }
})
