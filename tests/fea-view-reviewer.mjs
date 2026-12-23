// Run against the local Vite frontend only. Intercept every API request, including session.
// In-memory order and login fixture, actual CAD submission, solver, report, workflow and HTTP handlers.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createArtifactManager } from '../scripts/local-artifacts.mjs'
import { UnifiedBusinessService } from '../server/unified/service.mjs'
import { adminHandler } from '../server/admin/http.mjs'
import { ImagingService } from '../server/imaging/service.mjs'
import { reviewResult } from '../server/unified/professionalReview.mjs'
import { feaProject, feaSave } from '../server/unified/fea.mjs'
import { reviewCommentCommand, reviewCollaboration } from '../server/unified/reviewCollaboration.mjs'
import { deliveryWorldMesh } from '../src/cad/cadDelivery.mjs'
import { boxObject, prepareFeaOrder, solveAnalysis, runAnalysis } from './helpers/feaFixture.mjs'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const host = new URL(process.env.CLINIVOL_QA_LOCAL_URL || 'http://127.0.0.1:5278')
assert.ok(['127.0.0.1', 'localhost'].includes(host.hostname))
const doctor = {
  id: 'doctor',
  name: '医生',
  role: 'doctor',
  status: 'approved',
  permissions: ['professional:review'],
  reviewStages: [0, 1, 2, 3],
}
const reviewer = {
  ...doctor,
  id: 'expert',
  name: '工程审核员',
  role: 'member',
  reviewStages: [2],
  phone: '',
  email: '',
  avatar: '',
  department: '',
  employeeId: 'qa',
}
// --doctor exercises the case page and its three professional workspaces.
const doctorMode = process.argv.includes('--doctor')
const actor = doctorMode ? doctor : reviewer
const engineer = {
  id: 'analyst',
  name: '分析师',
  role: 'designer',
  status: 'approved',
  permissions: ['projects:own', 'fea'],
}
const designer = { ...engineer, id: 'original', permissions: ['projects:own', 'reconstruction', 'cad'] }
const printer = { ...engineer, id: 'print', permissions: ['projects:own', 'print3d'] }

const service = new UnifiedBusinessService({
  directoryProvider: () => ({
    hospitals: [{ id: 'h', name: '测试机构', status: '已启用' }],
    doctors: [{ id: 'd', hospitalId: 'h', status: '审核通过' }],
    people: [
      { ...doctor, role: '医生', status: '已启用' },
      { ...reviewer, status: '已启用' },
    ],
  }),
})
service.transaction(
  () =>
    (service.state.doctorBindings = [
      {
        id: 'bind',
        doctorId: 'd',
        hospitalId: 'h',
        accountId: doctor.id,
        status: 'verified',
        verifiedBy: 'super',
        verifiedAt: new Date().toISOString(),
      },
    ]),
)
const { taskId, printTaskId } = prepareFeaOrder(service, { doctor, engineer, designer, printer })
const task = () => service.state.tasks.find((t) => t.id === taskId)
service.transaction(() => {
  task().reviewerId = actor.id
})
function submit(p, id) {
  const result = service.taskCommand(
    engineer,
    { id: taskId, action: 'submit', artifact: { id, version: 'server' }, version: task().version },
    { requireFile: true, feaRevision: p.revision },
  )
  assert.equal(service.state.artifacts.at(-1).reviewerId, actor.id)
  return { taskId, resultId: result.resultId, version: result.resultVersion }
}
const v1 = submit(await solveAnalysis(service, engineer, taskId), 'first')
await createArtifactManager().withRun('fea-reviewer', async (run) => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const errors = []
  // Reconstruction autosaves use the real project handler and an isolated file store.
  // Keep the CAD/FEA artifacts in memory, as in the rest of this fixture.
  const reconstruction = Object.create(service)
  reconstruction.directory = run.directory
  reconstruction.imaging = new ImagingService(reconstruction)
  reconstruction.imaging.fingerprint = () => 'fixture'
  reconstruction.imaging.view = () => ({
    id: 'fixture', status: 'completed',
    series: [{ id: 'one', name: 'Synthetic CT - Test', format: 'DICOM', modality: 'CT', spacing: [1, 1, 1],
      x: 32, y: 32, z: 32, usable: true, attachmentIds: [], windowWidth: 800, windowCenter: 80,
      studyId: '2.25.123456789', studyDate: '20261215', seriesUid: 'series' }],
  })
  async function openSession(actor, longHistory = false) {
    const auth = {
      mode: 'local',
      demoMode: true,
      device: (id) => ({ id }),
      require: () => actor,
      audit: [{ id: 'login', type: 'login', accountId: actor.id, deviceId: 'isolated' }],
    }
    const handle = adminHandler(auth, { shared: service }, { origin: host.origin })
    const saveProject = adminHandler(auth, { shared: reconstruction }, { origin: host.origin })
    const page = await browser.newPage({
      viewport: { width: 1600, height: 940 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/api/**', async (route) => {
      const r = route.request(),
        url = new URL(r.url())
      if (doctorMode && url.pathname === '/api/admin/business/imaging')
        return route.fulfill({ json: reconstruction.imaging.view() })
      if (doctorMode && url.pathname === '/api/admin/business/reconstruction-status')
        return route.fulfill({json: {model: {fileId: 'working-box', name: '工程样件.stl'}}})
      if (doctorMode && url.pathname === '/api/admin/business/reconstruction-model') {
        const {positions, indices} = deliveryWorldMesh(boxObject())
        return route.fulfill({json: {model: {
          kind: 'stl', resultKey: 'working-box', variant: 0, positions: Array.from(positions), indices: Array.from(indices),
        }}})
      }
      if (doctorMode && url.pathname === '/api/admin/business/imaging-plane')
        return route.fulfill({ headers: { 'X-Image-Width': '32', 'X-Image-Height': '32', 'Content-Type': 'application/octet-stream' },
          body: Buffer.from(new Float32Array(1024).fill(100).buffer) })
      if (url.pathname === '/api/auth/session')
        return route.fulfill({
          json: {
            user: actor,
            accounts: [actor],
            locked: false,
            capabilities: { mode: 'local' },
          },
        })
      if (!url.pathname.startsWith('/api/admin/business/'))
        return route.fulfill({ status: 404, json: { error: 'Not part of this fixture' } })
      const req = {
        method: r.method(),
        url: url.pathname + url.search,
        headers: { ...r.headers(), cookie: 'cv_auth_device=isolated' },
        async *[Symbol.asyncIterator]() {
          const data = r.postDataBuffer()
          if (data) yield data
        },
      }
      const headers = {}
      let body
      const res = {
        statusCode: 200,
        setHeader: (k, v) => (headers[k] = String(v)),
        end: (data) => {
          body = data
        },
      }
      if (url.pathname === '/api/admin/business/reconstruction-project-save') {
        // Pin the synthetic CT for view saves. The submitted standalone STL from
        // prepareFeaOrder has no reconstruction job and is not a working CT model.
        reconstruction.state = {
          ...service.state,
          tasks: service.state.tasks.map(t => t.stage === 0 ? { ...t, imagingAssetId: 'fixture' } : t),
        }
        await saveProject(req, res)
      } else await handle(req, res)
      if (longHistory && /\/(review-collaboration|review-comment)$/.test(url.pathname) && res.statusCode === 200) {
        const response = JSON.parse(body)
        if (response.textReviews?.length) {
          response.textReviews = Array.from({ length: 6 }, (_, i) => ({
            ...response.textReviews[0], reviewId: 'history-' + i, note: '多轮审核意见 ' + i,
          }))
          body = JSON.stringify(response)
        }
      }
      if (res.statusCode !== 200) errors.push([req.url, res.statusCode, String(body).slice(0, 120)])
      await route.fulfill({ status: res.statusCode, headers, body })
    })
    return page
  }
  const page = await openSession(actor)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const capture = async (name) => {
    if (!process.env.CLINIVOL_FEA_CAPTURE) return
    await page.screenshot({ path: join(run.directory, name + '.png') })
    run.keep(name + '.png')
  }
  const selectedNode = page.locator('.fea-tree-row[data-current="true"] .fea-node')
  async function checkResultDisplay(view, historicalVersion) {
    assert.doesNotMatch(await view.locator('.fea-tree').innerText(), /只读|V\d+/)
    const toolbar = view.locator('.review-workspace-context, .fea-actions')
    const text = (await toolbar.allInnerTexts()).join('\n')
    if (historicalVersion) {
      const label = '历史成果 · ' + historicalVersion
      assert.ok(await toolbar.getByText(label, { exact: true }).isVisible())
      assert.doesNotMatch(text.replace(label, ''), /只读|历史成果|V\d+/)
    } else {
      assert.doesNotMatch(text, /只读|历史成果|V\d+/)
    }
  }
  async function checkReport(version) {
    await page.locator(`[data-result-version="${version}"] .fea-pdf`).waitFor()
    await page.locator('.fea-pdf-sheet canvas').waitFor()
    assert.equal(await selectedNode.textContent(), '静力分析报告')
    assert.equal(await page.locator('.fea-phase').getAttribute('data-read-only'), 'true')
    assert.equal(await page.locator('.fea-report-value').count(), 0)
    await checkResultDisplay(page)
  }
  async function open() {
    await page.goto(host.origin + '/#reviewer/pending')
    await button('查看详情').click()
    await button('审核分析成果').click()
    await page.waitForSelector('.fea-view-canvas canvas')
  }
  async function checkTreeRows(container, rows) {
    const offsets = await page.locator(container).evaluate((panel, selector) => {
      const left = panel.getBoundingClientRect().left + panel.clientLeft
      return Array.from(panel.querySelectorAll(selector), row => {
        const bounds = row.getBoundingClientRect()
        return [bounds.left - left, left + panel.clientWidth - bounds.right]
      })
    }, rows)
    assert.ok(offsets.length >= 2)
    for (const pair of offsets) assert.deepEqual(pair.map(Math.round), [8, 8], container + ' ' + offsets)
    const row = page.locator(container).locator(rows).first()
    await row.hover()
    const hoverColor = await row.evaluate(el => {
      const probe = document.createElement('span')
      probe.style.background = 'var(--td-bg-color-container-hover)'
      el.append(probe)
      const color = getComputedStyle(probe).backgroundColor
      probe.remove()
      return color
    })
    await page.waitForFunction(({ el, color }) => getComputedStyle(el).backgroundColor === color,
      { el: await row.elementHandle(), color: hoverColor })
  }
  async function checkPlacementCursor(locator) {
    await locator.hover()
    assert.equal(await locator.evaluate(el => getComputedStyle(el).cursor), 'crosshair')
  }
  async function checkSelectionBar(view) {
    const active = view.locator('.review-issue-active')
    assert.equal(await active.count(), 1)
    assert.ok(await active.evaluate(el => {
      const bar = getComputedStyle(el).boxShadow
      const swatch = document.createElement('span')
      swatch.style.color = 'var(--td-brand-color)'
      el.append(swatch)
      const color = getComputedStyle(swatch).color
      swatch.remove()
      return bar.includes(color) && bar.includes('3px 0px 0px 0px inset')
    }), '选中意见左侧应有 3px 品牌色竖条')
  }
  async function checkLongHistory(view) {
    const panel = view.locator('.review-comments-panel')
    for (const height of [940, 768, 720, 1024]) {
      await view.setViewportSize({width: 1440, height})
      const sizes = await panel.evaluate(async el => {
        for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve))
        const list = el.querySelector('.review-issue-list')
        const history = el.querySelector('.shared-text-review-opinions')
        history.scrollTop = history.scrollHeight
        const footer = el.querySelector('.review-action-dock')
        const active = el.querySelector('.review-issue-active').getBoundingClientRect()
        const bounds = list.getBoundingClientRect()
        return { height: el.clientHeight, list: list.clientHeight, history: history.clientHeight,
          selectedVisible: active.top >= bounds.top - 1 && active.bottom <= bounds.bottom + 1,
          scrolled: history.scrollTop > 0, footer: footer.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom }
      })
      console.log('Review panel', JSON.stringify(sizes))
      assert.ok(sizes.selectedVisible && sizes.scrolled && sizes.footer && sizes.list >= (height >= 940 ? 168 : 112), JSON.stringify(sizes))
    }
    const divider = view.getByRole('separator', { name: '调整意见列表和讨论区域高度' })
    const list = view.locator('.review-issue-list')
    const before = await list.evaluate(el => el.clientHeight)
    await divider.press('ArrowUp')
    await view.waitForFunction(h => document.querySelector('.review-issue-list').clientHeight === h - 16, before)
    await divider.press('ArrowDown')
  }
  async function checkModelOpinions(view, index, designerMode) {
    const toggle = view.locator('.review-opinion-trigger')
    const panel = view.locator('.review-comments-panel')
    const canvas = view.locator(index ? '.cad-webgl-host canvas' : '.view-3 canvas').first()
    const close = view.getByRole('button', { name: '关闭审核意见' })
    const stage = (designerMode ? 'Designer ' : 'Doctor ') + (index ? 'CAD' : '3D')
    const selected = view.locator('.review-marker.is-selected')
    const captureView = () => view.evaluate(() => {
      const node = document.querySelector('.cad-viewport, .medical-view.view-3')
      const marker = node.querySelector('.review-marker.is-selected')
      return {
        bounds: node.getBoundingClientRect().toJSON(),
        marker: marker && [marker.textContent, marker.style.left, marker.style.top],
        layout: document.querySelector('.view-grid')?.className,
      }
    })
    await toggle.waitFor()
    await canvas.waitFor()
    const initialCanvas = await canvas.elementHandle()
    if (!index) {
      const restore = view.locator('.view-grid-focused .view-3 .view-label button')
      if (await restore.isVisible()) await restore.click()
      await view.locator('.view-0 .view-label button').click()
      await view.locator('.view-3.medical-view-hidden').waitFor({state:'attached'})
    }
    const initial = await captureView()
    await toggle.click()
    await panel.waitFor()
    assert.equal(await panel.locator('.review-issue-active').count(), 0, stage)
    assert.deepEqual(await captureView(), initial, stage)
    assert.ok(await initialCanvas.evaluate(el => el.isConnected), stage)
    if (designerMode) {
      await close.click()
      await panel.waitFor({state:'detached'})
      assert.deepEqual(await captureView(), initial, stage)
      assert.ok(await initialCanvas.evaluate(el => el.isConnected), stage)
      await toggle.click()
    }
    for (const face of [1, 0, 4]) {
      const row = panel.locator('.review-issue-select').filter({hasText: '建议位置' + face})
      await row.click()
      await selected.filter({hasText: String.fromCharCode(65 + face)}).waitFor()
      assert.equal(await row.getAttribute('aria-pressed'), 'true')
      await checkSelectionBar(view)
    }
    if (!index) {
      await view.locator('.view-3 .view-label button').press('Enter')
      await view.locator('.view-grid:not(.view-grid-focused)').waitFor()
    }
    // Wait for the marker to be projected in the current viewport before testing the panel.
    await view.waitForFunction(() => {
      const el = document.querySelector('.review-marker.is-selected')
      if (!el) return false
      const bounds = el.parentElement.getBoundingClientRect()
      const point = el.getBoundingClientRect()
      return point.width > 0 && point.left >= bounds.left && point.right <= bounds.right
        && point.top >= bounds.top && point.bottom <= bounds.bottom
    })
    if (designerMode) {
      await checkLongHistory(view)
      const layer = view.locator(index ? '[data-node-kind=delivery].cad-tree-selected'
        : '[data-tree-group=delivery] .series-delivery-selected')
      const original = await canvas.elementHandle()
      if(index)assert.ok(await initialCanvas.evaluate(el=>el.isConnected),stage)
      for (const exit of [close, toggle]) {
        await layer.waitFor()
        const previous = await captureView()
        const row = await layer.elementHandle()
        assert.equal(await view.getByText('返回 CAD 工程').count(), 0)
        await exit.click()
        await panel.waitFor({state:'detached'})
        await view.evaluate(() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
        assert.deepEqual(await captureView(), {...previous,marker:null}, stage)
        assert.ok(await original.evaluate(el=>el.isConnected),stage)
        assert.ok(await row.evaluate(el=>el.isConnected),stage)
        assert.equal(await layer.count(),1,stage)
        assert.equal(await view.locator('.review-marker').count(),0,stage)
        await toggle.click()
        await panel.waitFor()
        assert.equal(await panel.locator('.review-issue-active').count(), 0, stage)
        if (exit === close) {
          await panel.locator('.review-issue-select').filter({hasText:'建议位置0'}).click()
          await selected.filter({hasText:'A'}).waitFor()
        }
      }
    } else {
      const previous = await captureView()
      const original = await canvas.elementHandle()
      await close.click()
      await panel.waitFor({state:'detached'})
      assert.deepEqual(await captureView(), previous, stage)
      await toggle.click()
      await panel.locator('.review-issue-active').filter({hasText:'建议位置4'}).waitFor()
      assert.deepEqual(await captureView(), previous, stage)
      assert.ok(await original.evaluate(el => el.isConnected), stage)
    }
    if(designerMode&&!index){
      await panel.locator('.review-issue-select').filter({hasText:'核对切片'}).click()
      await view.locator('.view-0 .review-marker.is-selected').waitFor()
      await view.locator('.series-option.series-selected').waitFor()
      const slice=view.locator('.view-0 .source-slice-controls span').first()
      assert.equal(await slice.innerText(),'7 / 32')
      const sliceCanvas=await view.locator('.view-0 .source-slice-canvas').elementHandle()
      await toggle.click()
      await panel.waitFor({state:'detached'})
      assert.equal(await slice.innerText(),'7 / 32')
      assert.ok(await sliceCanvas.evaluate(el=>el.isConnected))
      assert.equal(await view.locator('.series-option.series-selected').count(),1)
      assert.equal(await view.locator('.review-marker').count(),0)
    }else{
      await toggle.click()
      await panel.waitFor({ state: 'detached' })
    }
    if(designerMode){
      if(index){
        const object=view.locator('[data-node-kind=object][data-object-id=body]')
        await object.locator('.cad-tree-select').click()
        await view.locator('[data-node-kind=object].cad-tree-selected[data-object-id=body]').waitFor()
        assert.ok(await initialCanvas.evaluate(el=>el.isConnected),stage)
        await view.locator('.cad-task-actions').getByText('提交审核', {exact:true}).waitFor()
      }else{
        await view.locator('.series-option').first().click()
        await view.locator('.series-option.series-selected').waitFor()
        await view.locator('.view-3 [data-working-model] canvas').waitFor()
        assert.ok(await initialCanvas.evaluate(el=>el.isConnected),stage)
      }
    }
    console.log(stage + ' panel and markers passed')
  }
  async function checkUpstreamOpinions() {
    for (const index of [0, 1]) {
      const orderId = 'cursor-' + index
      prepareFeaOrder(service, { doctor, engineer, designer, printer, orderId, businessNo: 'CV-2026-801' + index, pendingStage: index })
      const result = service.state.artifacts.at(-1)
      for (const face of [0, 1, 2, 3, 4]) {
        reviewCommentCommand(service, doctor, {
          action: 'create', resultId: result.id, version: result.version,
          requestId: orderId + '-' + face, content: '建议位置' + face,
          anchor: { kind: 'model', objectId: 'body', face, barycentric: [0.3, 0.3, 0.4],
            camera: [20, 30, 40], target: [0, 0, 0] },
        })
      }
      if(!index){
        const imaging=service.imaging
        service.imaging={snapshot:()=>({id:'fixture',series:[{id:'one',usable:true,x:32,y:32,z:32}]})}
        reviewCommentCommand(service, doctor, {
          action:'create',resultId:result.id,version:result.version,requestId:'slice',content:'核对切片',
          anchor:{kind:'slice',assetId:'fixture',seriesId:'one',axis:0,voxel:[16,16,6],center:80,width:800},
        })
        service.imaging=imaging
      }
      await page.goto('about:blank')
      await page.goto(host.origin + '/#doctor/case/' + orderId)
      await page.locator('.doctor-stage-card[data-stage="' + index + '"]').getByText('审核成果').click()
      const canvas = page.locator(index ? '.cad-webgl-host canvas' : '.view-3 canvas').first()
      await canvas.waitFor()
      await checkModelOpinions(page, index, false)
      await button('添加建议').click()
      await checkPlacementCursor(canvas)
      if (!index) {
        await page.locator('.series-tree .series-delivery-heading').click()
        await page.locator('.series-option').first().click()
        await checkPlacementCursor(page.locator('.source-slice-canvas').first())
      }
      await page.locator('.review-add-suggestion').click()
      assert.notEqual(await canvas.evaluate(el => getComputedStyle(el).cursor), 'crosshair')
      await page.goto('about:blank')
      reviewResult(service, doctor, {
        id: result.id, resultVersion: result.version, version: 1, result: 'returned', reason: '请检查模型',
      }, { authenticationEventId: 'isolated-fixture-auth' })
      const view = await openSession(designer, true)
      try {
        await view.goto(host.origin + (index ? '/#cad/' : '/#workspace/') + result.taskId)
        await checkModelOpinions(view, index, true)
      } catch (err) {
        console.log('Designer', index, view.url(), (await view.locator('body').innerText()).slice(0, 340).replaceAll('\n',' '))
        throw err
      } finally {
        await view.close()
      }
    }
  }
  async function checkOpinionSwitches(view) {
    const item = name => view.locator('.review-issue-select').filter({ hasText: name })
    const a = item('请复核报告云图'), b = item('请复核材料'), c = item('请复核第一页')
    const sheet = view.locator('.fea-pdf-sheet')
    const verify = async (letter, number) => {
      await sheet.locator('.review-marker.is-selected').filter({ hasText: letter }).waitFor()
      assert.equal(await sheet.locator('canvas').getAttribute('aria-label'), '报告第 ' + number + ' 页')
      const selected = view.locator('.review-issue-active')
      await selected
        .filter({ hasText: number === 1 ? '请复核第一页' : '请复核报告云图' }).waitFor()
      await checkSelectionBar(view)
    }
    await a.click()
    await verify('A', 3)
    await view.evaluate(() => {
      const editor = document.querySelector('.fea-editor')
      const panel = document.querySelector('.review-comments-panel')
      const stats = window.switchStats = { blank: 0, remounted: 0, frame: 0 }
      const sample = () => {
        if (!editor.isConnected || !panel.isConnected) stats.remounted++
        if (document.querySelector('.fea-pdf')?.getBoundingClientRect().width &&
            !document.querySelector('.fea-pdf-sheet canvas')?.getBoundingClientRect().width) stats.blank++
        stats.frame = requestAnimationFrame(sample)
      }
      sample()
    })
    await c.click()
    await verify('C', 1)
    await item('请复核位移云图').click()
    await view.locator('.fea-viewport[data-display=displacement] .review-marker.is-selected').filter({hasText:'D'}).waitFor()
    await checkSelectionBar(view)
    await b.click()
    await view.locator('.fea-section[data-linked=true]').filter({ hasText: '材料参数' }).waitFor()
    await a.click()
    await verify('A', 3)
    for (const row of [c, b, a, c]) await row.evaluate(el => el.click())
    await verify('C', 1)
    const stats = await view.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const { frame, ...stats } = window.switchStats
      cancelAnimationFrame(frame)
      return stats
    })
    assert.deepEqual(stats, { blank: 0, remounted: 0 })
    await verify('C', 1)
  }
  async function openOpinionsWithoutMoving(view) {
    const toggle = view.locator('.fea-actions .review-opinion-trigger')
    await toggle.waitFor()
    await view.evaluate(() => {
      const editor = document.querySelector('.fea-editor')
      const canvas = document.querySelector('.fea-pdf-sheet canvas') || document.querySelector('.fea-view-canvas canvas')
      const read = () => JSON.stringify([
        editor.isConnected, canvas.isConnected, canvas.getBoundingClientRect(), canvas.getAttribute('aria-label'),
        document.querySelector('.fea-tree-row[data-current=true] .fea-node')?.textContent,
        document.querySelector('.fea-viewport')?.dataset.display,
      ])
      const start = read()
      const stats = window.toggleStats = { start, changed: null }
      const check = () => {
        const now = read()
        if (now !== start) stats.changed = now
        stats.frame = requestAnimationFrame(check)
      }
      check()
    })
    await toggle.click()
    await view.locator('.review-comments-panel').waitFor()
    const stats = await view.evaluate(async () => {
      for (let i = 0; i < 6; i++) await new Promise(resolve => requestAnimationFrame(resolve))
      const { frame, ...result } = window.toggleStats
      cancelAnimationFrame(frame)
      return result
    })
    assert.equal(stats.changed, null, JSON.stringify(stats))
  }
  async function checkDesignerLocation() {
    const designerPage = await openSession(engineer)
    await designerPage.goto(host.origin + '/#workspace/' + taskId)
    await openOpinionsWithoutMoving(designerPage)
    await designerPage.locator('.review-issue-select').filter({ hasText: '请复核报告云图' }).click()
    const marker = designerPage.locator('.fea-pdf-sheet .review-marker.is-selected')
    const verifyPosition = async () => {
      await marker.waitFor()
      assert.equal(await designerPage.locator('.fea-pdf canvas').getAttribute('aria-label'), '报告第 3 页')
      assert.equal(await designerPage.locator('.fea-tree-row[data-current=true] .fea-node').innerText(), '静力分析报告')
      const {reportPoint} = service.state.reviewComments.find(c => c.content === '请复核报告云图').anchor
      const position = await marker.evaluate(el => {
        const frame = el.parentElement.getBoundingClientRect(), mark = el.getBoundingClientRect()
        return [(mark.left + mark.width/2 - frame.left)/frame.width, (mark.top + mark.height/2 - frame.top)/frame.height]
      })
      assert.ok(Math.abs(position[0]-reportPoint.x) < 0.001 && Math.abs(position[1]-reportPoint.y) < 0.001)
    }
    await verifyPosition()
    const item = name => designerPage.locator('.review-issue-select').filter({ hasText: name })
    await item('请复核材料').click()
    await designerPage.locator('.fea-section[data-linked=true]').filter({hasText:'材料参数'}).waitFor()
    await item('请复核报告云图').click()
    await verifyPosition()
    await designerPage.getByRole('button', {name:'上一页'}).click()
    await item('请复核报告云图').click()
    await verifyPosition()
    await checkOpinionSwitches(designerPage)
    const close = designerPage.getByRole('button', {name:'关闭审核意见'})
    const toggle = designerPage.locator('.fea-actions .review-opinion-trigger')
    const current = designerPage.locator('.fea-tree-row[data-current=true] .fea-node')
    const exitReview = async (exit, label) => {
      assert.equal(await designerPage.getByText('返回分析工程').count(), 0)
      const canvas = await designerPage.locator(label === '静力分析报告' ? '.fea-pdf canvas' : '.fea-view-canvas canvas').elementHandle()
      await exit.click()
      await designerPage.locator('.review-comments-panel').waitFor({state:'detached'})
      assert.ok(await canvas.evaluate(el => el.isConnected))
      assert.equal(await designerPage.getByText('返回分析工程').count(), 0)
      assert.equal(await current.innerText(), label)
      assert.equal(await designerPage.locator('.review-marker').count(), 0)
    }
    await exitReview(close, '静力分析报告')
    await designerPage.locator('.fea-pdf canvas[aria-label="报告第 1 页"]').waitFor()
    await openOpinionsWithoutMoving(designerPage)
    assert.equal(await designerPage.locator('.review-issue-active').count(), 0)
    await item('请复核报告云图').click()
    await verifyPosition()
    await exitReview(toggle, '静力分析报告')
    await designerPage.locator('.fea-pdf canvas[aria-label="报告第 3 页"]').waitFor()
    await openOpinionsWithoutMoving(designerPage)
    await item('请复核位移云图').click()
    await designerPage.locator('.fea-viewport[data-display=displacement] .review-marker.is-selected').waitFor()
    await exitReview(close, '应力与位移结果')
    await designerPage.locator('.fea-viewport[data-display=displacement] canvas').first().waitFor()
    const canvas = await designerPage.locator('.fea-view-canvas canvas').elementHandle()
    const before = feaProject(service, engineer, { taskId })
    const step = label => designerPage.locator('.fea-tree .fea-node').filter({ hasText: label })
    await step('几何检查').click()
    await designerPage.locator('.fea-actions').getByText('提交审核', {exact:true}).waitFor()
    await designerPage.locator('.fea-view-canvas canvas').waitFor()
    assert.equal(await current.innerText(), '几何检查')
    for (const label of ['计算网格', '求解设置', '求解结果', '几何检查']) {
      await step(label).click()
      assert.equal(await current.innerText(), label)
      assert.ok(await canvas.evaluate(el => el.isConnected))
      assert.doesNotMatch(await designerPage.locator('.fea-tree').innerText(), /已失效/)
    }
    assert.deepEqual(feaProject(service, engineer, { taskId }), before)
    await openOpinionsWithoutMoving(designerPage)
    await close.click()
    assert.equal(await current.innerText(), '几何检查')
    await designerPage.close()
  }
  async function checkReportSuggestion() {
    const sheet = page.locator('.fea-pdf-sheet')
    const panel = page.locator('.review-comments-panel')
    await button('下一页').click()
    await button('下一页').click()
    await page.locator('canvas[aria-label="报告第 3 页"]').waitFor()
    await button('添加建议').click()
    assert.equal(await button('在此建议').count(), 0)
    const pick = button('在报告第 3 页添加建议')
    await pick.waitFor()
    await checkPlacementCursor(pick)
    await page.locator('.fea-pdf-frame').hover({ position: { x: 4, y: 20 } })
    assert.equal(await page.locator('.fea-pdf-frame').evaluate(el => getComputedStyle(el).cursor), 'crosshair')
    await page.locator('.review-add-suggestion').click()
    await pick.waitFor({ state: 'detached' })
    assert.notEqual(await sheet.evaluate(el => getComputedStyle(el).cursor), 'crosshair')
    await button('添加建议').click()
    await pick.waitFor()
    const bounds = await pick.boundingBox()
    await pick.click({ position: { x: bounds.width * 0.31, y: bounds.height * 0.47 } })
    await page.locator('textarea[aria-label="修改建议"]').fill('请复核报告云图')
    await button('发送建议').click()
    await panel.locator('.review-issue-select').first().waitFor()
    const saved = service.state.reviewComments.find(row => row.content === '请复核报告云图').anchor
    assert.equal(saved.feaSection, '应力与位移分布')
    assert.equal(saved.reportPoint.page, 3)
    assert.ok(Math.abs(saved.reportPoint.x - 0.31) < 0.01 && Math.abs(saved.reportPoint.y - 0.47) < 0.01)
    assert.equal(await panel.evaluate(el => Math.round(el.parentElement.getBoundingClientRect().right - el.getBoundingClientRect().right)), 8)
    await button('关闭审核意见').click()
    await button('上一页').click()
    await button('上一页').click()
    await page.locator('canvas[aria-label="报告第 1 页"]').waitFor()
    await openOpinionsWithoutMoving(page)
    await panel.locator('.review-issue-select').first().click()
    const marker = sheet.locator('.review-marker.is-selected')
    await marker.waitFor()
    await page.setViewportSize({ width: 1100, height: 950 })
    await page.waitForFunction(() => document.querySelector('.fea-pdf-sheet').getBoundingClientRect().right
      <= document.querySelector('.review-comments-panel').getBoundingClientRect().left)
    await button('关闭审核意见').click()
    await openOpinionsWithoutMoving(page)
    const point = await marker.evaluate(el => {
      const frame = el.parentElement.getBoundingClientRect(), mark = el.getBoundingClientRect()
      return [(mark.left + mark.width / 2 - frame.left) / frame.width, (mark.top + mark.height / 2 - frame.top) / frame.height]
    })
    assert.ok(Math.abs(point[0] - 0.31) < 0.01 && Math.abs(point[1] - 0.47) < 0.01)
    await page.setViewportSize({ width: 1600, height: 940 })
    await button('关闭审核意见').click()
    await button('计算条件').click()
    await button('添加建议').click()
    await page.locator('.fea-section').filter({ hasText: '材料参数' }).getByText('在此建议').click()
    await page.locator('textarea[aria-label="修改建议"]').fill('请复核材料')
    await button('发送建议').click()
    await panel.locator('.review-issue-active').filter({ hasText: '请复核材料' }).waitFor()
    const linked = page.locator('.fea-section[data-linked=true]')
    await linked.waitFor()
    assert.match(await linked.innerText(), /材料参数/)
    await page.waitForFunction(() => document.querySelector('.fea-section[data-linked=true]').getBoundingClientRect().right
      <= document.querySelector('.review-comments-panel').getBoundingClientRect().left)
    await button('关闭审核意见').click()
    await page.getByText('静力分析报告', { exact: true }).first().click()
    await page.locator('.fea-pdf-sheet canvas').waitFor()
    await button('上一页').click()
    await button('上一页').click()
    await page.locator('canvas[aria-label="报告第 1 页"]').waitFor()
    await button('添加建议').click()
    await button('在报告第 1 页添加建议').click({ position: { x: 70, y: 110 } })
    await page.locator('textarea[aria-label="修改建议"]').fill('请复核第一页')
    await button('发送建议').click()
    await panel.locator('.review-issue-active').filter({ hasText: '请复核第一页' }).waitFor()
    await button('关闭审核意见').click()
    await button('返回云图').click()
    await button('总位移').click()
    await button('添加建议').click()
    await page.locator('.fea-view-canvas canvas').click()
    await page.locator('textarea[aria-label="修改建议"]').fill('请复核位移云图')
    await button('发送建议').click()
    await panel.locator('.review-issue-active').filter({ hasText: '请复核位移云图' }).waitFor()
    await checkOpinionSwitches(page)
    await button('关闭审核意见').click()
  }
  async function resubmit() {
    const draft = feaProject(service, engineer, { taskId })
    assert.ok(!draft.stale && draft.returnedSolution && draft.solution && draft.report)
    const config = structuredClone(draft.config)
    config.material.E = 2000
    let updated = feaSave(service, engineer, { taskId, revision: draft.revision, config })
    assert.ok(updated.stale && !updated.solution && !updated.report)
    for (const action of ['solve', 'report']) updated = await runAnalysis(service, engineer, updated, action)
    for (const c of reviewCollaboration(service, engineer, v1).comments)
      reviewCommentCommand(service, engineer, { ...v1, action: 'modified', id: c.id, revision: c.revision })
    const v2 = submit(updated, 'second')
    assert.equal(v2.version, 'V02')
    return v2
  }
  async function checkHistorySwitches() {
    const v2 = await resubmit()
    reviewCommentCommand(service, actor, {
      ...v2, action: 'create', requestId: 'second-section', content: '新版分析来源',
      anchor: { kind: 'fea', feaField: 'report', feaSection: '分析来源' },
    })
    reviewResult(service, actor, {
      id: v2.resultId, resultVersion: v2.version, version: 1, result: 'returned', reason: '复核第二版',
    }, { authenticationEventId: 'isolated-fixture-auth' })
    const view = await openSession(engineer, true)
    await view.emulateMedia({ reducedMotion: 'no-preference' })
    await view.goto(host.origin + '/#workspace/' + taskId)
    await view.locator('.fea-actions button').filter({ hasText: '审核意见' }).click()
    const first = view.locator('.review-issue-select').filter({ hasText: '请复核报告云图' })
    const second = view.locator('.review-issue-select').filter({ hasText: '新版分析来源' })
    await second.click()
    await view.locator('.fea-pdf-section').waitFor()
    const panel = await view.locator('.review-comments-panel').elementHandle()
    const editor = await view.locator('.fea-editor').elementHandle()
    const section = view.locator('.fea-pdf-section')
    await checkLongHistory(view)
    await first.click()
    await view.locator('.fea-pdf-sheet .review-marker.is-selected').filter({ hasText: 'A' }).waitFor()
    await second.click()
    await section.waitFor()
    await first.click()
    await second.click()
    await section.waitFor()
    const editorRevision = () => editor.getAttribute('data-revision')
    assert.equal(await editorRevision(), String(feaProject(service, engineer, v2).revision))
    assert.equal(await view.locator('.fea-phase').getAttribute('data-read-only'), 'true')
    await checkResultDisplay(view)
    assert.equal(await view.locator('.fea-pdf canvas').getAttribute('aria-label'), '报告第 1 页')
    assert.match(await view.locator('.review-issue-active').innerText(), /新版分析来源/)
    assert.ok(await editor.evaluate(el => el.isConnected))
    assert.ok(await panel.evaluate(el => el.isConnected))
    await first.click()
    await view.locator('.fea-pdf-sheet .review-marker.is-selected').filter({ hasText: 'A' }).waitFor()
    await view.getByRole('button', {name:'关闭审核意见'}).click()
    assert.equal(await editorRevision(), String(feaProject(service, engineer, v1).revision))
    assert.equal(await view.locator('.fea-phase').getAttribute('data-read-only'), 'true')
    await checkResultDisplay(view, v1.version)
    assert.equal(await view.locator('.fea-pdf canvas').getAttribute('aria-label'), '报告第 3 页')
    await view.locator('.fea-tree .fea-node').filter({hasText:'求解设置'}).click()
    await view.locator('.fea-actions').getByText('提交审核', {exact:true}).waitFor()
    const working = feaProject(service, engineer, { taskId })
    assert.equal(working.report.fileHash, feaProject(service, engineer, v2).report.fileHash)
    assert.equal(await editorRevision(), String(working.revision))
    assert.equal(await view.locator('.fea-phase').getAttribute('data-read-only'), 'false')
    await checkResultDisplay(view)
    assert.equal(await view.locator('.fea-tree-row[data-current=true] .fea-node').innerText(), '求解设置')
    assert.ok(await editor.evaluate(el => el.isConnected))
    assert.doesNotMatch(await view.locator('.fea-tree').innerText(), /已失效/)
    await view.close()
  }
  async function checkDoctorStages() {
    const stage = i => page.locator('.doctor-stage-card[data-stage="' + i + '"]')
    const main = page.locator('.platform-main')
    await page.goto(host.origin + '/#doctor/case/' + task().orderId)
    await stage(0).waitFor()
    await page.locator('.doctor-materials-card').waitFor()
    await main.evaluate(el => new Promise(resolve => requestAnimationFrame(() => {
      el.scrollTop = 260
      resolve()
    })))
    const y = await main.evaluate(el => el.scrollTop)
    assert.ok(y > 0)
    async function back() {
      await button('返回病例详情').click()
      await stage(0).waitFor()
      await page.locator('.doctor-materials-card').waitFor()
      await main.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await page.waitForFunction(top => document.querySelector('.platform-main').scrollTop === top, y)
    }
    async function view(i) {
      await stage(i).getByText('查看成果').click()
      const a = service.state.artifacts.find(a => a.taskId === task().orderId + '-t' + i)
      await page.locator('.professional-review-workspace[data-result-id="' + a.id + '"][data-result-version="' + a.version + '"]').waitFor()
      assert.equal(await page.locator('.review-workspace-actions button').count(), 0)
      await page.getByRole('button', { name: /^审核意见/ }).first().click()
      await page.locator('.shared-text-review-opinions').getByText(i === 2 ? '请复核' : '隔离测试核对样件').waitFor()
      if (i === 2) {
        await page.locator('.review-issue-select').filter({ hasText: '请复核报告云图' }).click()
        await page.locator('.fea-pdf-sheet .review-marker.is-selected').waitFor()
      }
      await button('关闭审核意见').click()
    }
    await view(0)
    const delivery = page.locator('[data-tree-group=delivery] [aria-current=true]')
    await delivery.waitFor()
    await page.locator('.view-grid-focused .view-3').waitFor()
    assert.equal(await page.locator('[data-tree-group=segmentation]').count(), 0)
    assert.equal(await button('分割').count(), 0)
    const source = page.locator('.series-tree .series-delivery-heading')
    assert.equal(await source.getAttribute('aria-expanded'), 'false')
    await source.click()
    const series = page.locator('.series-option').first()
    await series.waitFor()
    await checkTreeRows('.series-panel', '.tree-row, .series-option, .series-delivery-row')
    assert.equal(await page.locator('.series-load-state, .series-index').count(), 0)
    assert.match(await page.locator('.series-tree').innerText(), /检查 · 2026-12-15/)
    assert.doesNotMatch(await page.locator('.series-tree').innerText(), /2\.25\.123456789|序列 · 1 组/)
    assert.equal(await series.locator('span').innerText(), '合成 CT - Test')
    assert.equal(await series.locator('small').innerText(), '32 层')
    assert.equal(await page.locator('.reconstruction-properties > strong').count(), 0)
    await series.click()
    await page.locator('.view-grid:not(.view-grid-focused) .source-canvas-area canvas[width="32"]').nth(2).waitFor()
    await page.locator('[data-tree-group=delivery] .series-delivery-row button').first().click()
    await page.locator('.view-grid-focused .view-3').waitFor()
    await back()
    await view(1)
    await page.locator('[data-node-kind=delivery].cad-tree-selected').waitFor()
    assert.equal(await page.locator('.cad-tree-group-title').count(), 2)
    assert.equal(await page.locator('.cad-tool-scheme, .cad-medical-specific').count(), 0)
    const ref = page.locator('.cad-tree-group-title').filter({ hasText: '参考模型' })
    assert.equal(await ref.getAttribute('aria-expanded'), 'false')
    await ref.click()
    await checkTreeRows('.cad-tree-scroll', '.cad-tree-group-title, .cad-tree-row')
    await page.locator('[data-node-kind=object] button[aria-label^=显示]').first().click()
    await page.locator('[data-node-kind=object] button[aria-label^=隐藏]').first().click()
    await back()
    await stage(2).getByText('审核成果').click()
    await checkReport('V01')
    await checkTreeRows('.fea-tree', '.fea-tree-heading, .fea-tree-row')
    const divider = page.locator('.fea-toolbar .cad-ab-divider')
    const gap = await divider.evaluate(el => {
      const box = el.getBoundingClientRect()
      const left = el.closest('.fea-palette').querySelector('.fea-view-helpers').getBoundingClientRect()
      return [box.left - left.right, el.nextElementSibling.getBoundingClientRect().left - box.right]
    })
    assert.ok(Math.min(...gap) >= 7 && Math.abs(gap[0] - gap[1]) <= 1, '工具分隔间距 ' + gap)
    assert.ok(await button('审核通过').isEnabled())
    await checkReportSuggestion()
    await button('审核退回').click()
    await page.locator('textarea[aria-label="审核意见"]').fill('请复核')
    await button('确认退回').click()
    await button('审核通过').waitFor({ state: 'detached' })
    await back()
    await view(2)
    await checkReport('V01')
    await page.locator('.fea-pdf-sheet .review-marker').filter({hasText:'A'}).waitFor()
    await page.locator('.fea-pdf-sheet .review-marker').click()
    await page.locator('.review-issue-active').filter({ hasText: '请复核报告云图' }).waitFor()
    await button('关闭审核意见').click()
    await button('返回云图').click()
    assert.equal(await selectedNode.textContent(), '应力与位移结果')
    await back()
    await checkDesignerLocation()
    await checkHistorySwitches()
    await checkUpstreamOpinions()
    assert.deepEqual(errors, [])
    console.log('Doctor/designer A–D positioning, V01/V02 history, stable frames, selection bars and stage navigation passed')
  }
  try {
    if (doctorMode) return await checkDoctorStages()
    await open()
    await checkReport('V01')
    const iconGap = (el) => {
      const text = document.createRange()
      text.selectNodeContents(el.querySelector('.t-button__text'))
      return text.getBoundingClientRect().left - el.querySelector('svg').getBoundingClientRect().right
    }
    const gap = await button('审核意见').evaluate(iconGap)
    assert.equal(gap, await button('添加建议').evaluate(iconGap))
    assert.equal(gap, 8)
    await button('返回成果详情').click()
    await button('审核分析成果').click()
    await checkReport('V01')
    await page.getByText('应力与位移结果', { exact: true }).click()
    await page.waitForSelector('.fea-legend')
    assert.equal(await selectedNode.textContent(), '应力与位移结果')
    const analysis = page.getByRole('group', { name: 'A区分析工具' })
    assert.equal(await page.getByRole('button', { name: '新建分析' }).count(), 0)
    assert.equal(await analysis.getByRole('button', { name: /开始求解|重新求解|生成报告|取消计算/ }).count(), 0)
    await analysis.getByRole('button', { name: '计算条件' }).click()
    await page.locator('.cad-inspector').getByText('线性静力分析', { exact: true }).waitFor()
    await analysis.getByRole('button', { name: '查看报告' }).click()
    await checkReport('V01')
    await button('返回云图').click()
    assert.equal(await selectedNode.textContent(), '应力与位移结果')
    await button('总位移').click()
    await button('添加建议').click()
    const canvas = page.locator('.fea-view-canvas canvas')
    assert.equal(await canvas.evaluate((c) => getComputedStyle(c).cursor), 'crosshair')
    await canvas.click()
    await page.locator('textarea[aria-label="修改建议"]').fill('请复核材料参数')
    await button('发送建议').click()
    await page.waitForSelector('.review-issue-select')
    const panel = page.locator('.review-comments-panel')
    assert.equal(await panel.evaluate((el) => getComputedStyle(el).position), 'absolute')
    await capture('review')
    assert.equal(service.state.reviewComments[0].authorRole, 'reviewer')
    assert.equal(service.state.reviewComments[0].anchor.feaField, 'displacement')
    await button('关闭审核意见').click()
    await button('审核退回').click()
    await page.locator('textarea[aria-label="审核意见"]').fill('请调整材料参数并重新计算')
    await button('确认退回').click()
    await button('查看分析成果').waitFor()
    assert.equal(task().status, '审核退回')
    const v2 = await resubmit()
    await page.reload()
    await open()
    await checkReport('V02')
    await page.locator('.fea-actions button[aria-expanded="false"]').click()
    const samePanel = await panel.elementHandle()
    await page.locator('.review-issue-select').click()
    await page.waitForSelector('[data-result-version="V01"] .fea-viewport[data-display=displacement] .review-marker.is-selected')
    await checkResultDisplay(page, v1.version)
    await checkSelectionBar(page)
    assert.ok(await samePanel.evaluate(el => el.isConnected))
    await page.getByPlaceholder('回复设计师…').fill('已核对')
    await button('发送回复').click()
    await page.locator('.review-thread-message').filter({ hasText: '专业审核人' }).waitFor()
    await button('确认此项已修改').click()
    await page.locator('.review-issue-status').filter({ hasText: '审核通过' }).waitFor()
    await button('关闭审核意见').click()
    await checkReport('V02')
    await button('审核通过').click()
    await page.locator('textarea[aria-label="审核意见"]').fill('已复核工况及分析结果')
    await button('确认通过').click()
    await button('查看分析成果').waitFor()
    assert.equal(task().status, '已完成')
    assert.equal(service.state.artifacts.at(-1).locked, true)
    assert.equal(service.state.tasks.find((t) => t.id === printTaskId).inputArtifact.id, v2.resultId)
    await button('查看分析成果').click()
    await checkReport('V02')
    for (const label of ['添加建议', '审核通过', '审核退回']) assert.ok(await button(label).isDisabled())
    assert.deepEqual(errors, [])
    await capture('approved')
    console.log('Isolated assigned reviewer passed V01 return, V02 confirmation, lock, and print handoff')
  } catch (err) {
    console.log(page.url(), errors, (await page.locator('body').innerText()).slice(0, 480))
    await capture('failure')
    throw err
  } finally {
    await browser.close()
  }
})
