import { withPrintOrder } from './helpers/printFlow.mjs'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] })
const evidence = process.argv.includes('--evidence')
const dir = '.local/qa-evidence/print-feedback-1217'
const errors = [],
  records = []
if (evidence) await mkdir(dir, { recursive: true })
try {
  await withPrintOrder(
    async (x) => {
      const taskId = x.tasks()[3].id
      const { p, c, go } = await x.browserClient(browser, 'other', { viewport: { width: 1440, height: 900 } })
      p.setDefaultTimeout(12000)
      const monitor = (page) => {
        page.on('pageerror', (e) => {
          errors.push(e.message)
          console.error(e.stack?.slice(0, 600))
        })
        page.on('response', (r) => {
          if (r.status() >= 400) console.error(r.status(), r.url().split('?')[0])
        })
        page.on('console', (m) => {
          if (m.type() === 'error') console.error(m.text().slice(0, 240))
        })
      }
      monitor(p)
      const runActions = [],
        layerRequests = []
      p.on('request', (request) => {
        const url = new URL(request.url())
        if (url.pathname.endsWith('/print-run')) runActions.push(request.postDataJSON().action)
        if (url.pathname.endsWith('/print-file') && url.searchParams.get('kind') === 'layers')
          layerRequests.push(url.searchParams.get('layersHash'))
      })
      const snap = async (name, page = p) => {
        await page.mouse.move(2, 2)
        await page.waitForTimeout(720)
        if (evidence) await page.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
        console.log(name)
      }
      const button = (name, page = p) => page.getByRole('button', { name, exact: true }).first()
      const tool = (name) => p.locator('.fea-toolbar').getByRole('button', { name, exact: true }).click()
      const checkPhase = async (last) => {
        const group = p.locator('.fea-toolbar .fea-phase')
        const buttons = group.locator('button')
        assert.equal(await buttons.first().getAttribute('aria-label'), '返回打印准备')
        assert.equal(await buttons.last().getAttribute('aria-label'), last)
        const end = await buttons.last().boundingBox()
        const divider = await p.locator('.fea-toolbar .cad-ab-divider').boundingBox()
        const next = await p.locator('.fea-toolbar .cad-medical-common button').first().boundingBox()
        const left = divider.x - (end.x + end.width)
        const right = next.x - (divider.x + divider.width)
        assert(Math.abs(left - right) <= 1, `分隔线间距 ${left} / ${right}`)
      }
      const activePhase = () =>
        p
          .locator('.fea-phase button[aria-pressed="true"]')
          .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))
      const ready = () => p.locator('.print-viewport canvas').waitFor()
      const idle = () =>
        p.waitForFunction(
          () =>
            !document.querySelector('.fea-running,.workspace-persistence-saving,.workspace-persistence-unsaved'),
        )
      const project = () => x.call('other', 'print-project?taskId=' + taskId)
      try {
        await go('workspace/' + taskId)
        await ready()
        await p.locator('.global-header').getByText('陈屿', { exact: true }).first().waitFor()
        const fast = process.argv.includes('--fast')
        const enter = async (label, v, index = 0) => {
          const input = p.locator('.cad-inspector label').filter({ hasText: label }).locator('input').nth(index)
          await input.focus()
          await input.selectText()
          await input.pressSequentially(String(v), { delay: 40 })
          assert.equal(await input.inputValue(), String(v))
          await input.press('Enter')
          await input.press('Tab')
          await p.waitForTimeout(850)
          await idle()
        }
        if (fast) {
          let snapshot = await project()
          snapshot = await x.call('other', 'print-run', { taskId, revision: snapshot.revision, action: 'slice' })
          while (snapshot.job?.status === 'running') {
            await p.waitForTimeout(300)
            snapshot = await project()
          }
          assert(snapshot.results[snapshot.config.activeId].report)
          await x.call('other', 'print-submit', { taskId, revision: snapshot.revision })
          await p.reload()
          await ready()
        } else {
          await snap('06-first')
          const tree = p.locator('.print-tree')
          assert.equal(await tree.getByText('工程说明', { exact: true }).count(), 0)
          assert.equal(await p.locator('.print-bed-name').count(), 0)
          await button('静力分析报告', tree).click()
          await p.locator('.fea-pdf canvas').waitFor()
          await button('应力与位移结果', tree).click()
          const summary = await p.locator('.cad-inspector').innerText()
          assert.match(summary, /2\.3593 MPa/)
          assert.match(summary, /0\.060535 mm/)
          await snap('fea-results')
          await button('打印方案 1', tree).click()
          for (const [width, height] of [
            [1920, 1080],
            [1280, 800],
            [1366, 768],
            [1440, 900],
          ]) {
            await p.setViewportSize({ width, height })
            await p.waitForTimeout(250)
            const layout = await p.evaluate(() =>
              ['.fea-toolbar', '.fea-viewport', '.cad-status'].map((sel) => {
                const a = document.querySelector(sel)
                return [a.clientWidth, a.scrollWidth, a.clientHeight, a.scrollHeight]
              }),
            )
            console.log(width, layout)
            records.push({ width, height, layout })
            assert(layout[0][0] + 1 >= layout[0][1])
            if (width === 1280) await snap('07-prepare')
          }
          for (const side of ['模型树', '属性']) {
            const a = side === '模型树' ? 'left' : 'right'
            await button('收起' + side).click()
            await button('展开' + side).click()
            const r = await p.locator('.cad-resizer-' + a).boundingBox()
            const original = await p.locator('.fea-viewport').boundingBox()
            await p.mouse.move(r.x + r.width / 2, r.y + 80)
            await p.mouse.down()
            await p.mouse.move(r.x + 22, r.y + 80, { steps: 4 })
            await p.mouse.up()
            assert.notEqual((await p.locator('.fea-viewport').boundingBox()).width, original.width)
          }
          await tool('移动')
          await snap('08-move')
          const active = async () => {
            const { config } = await project()
            return config.plans.find((t) => t.id === config.activeId)
          }
          if (!process.argv.includes('--review-only')) {
            const canvas = await p.locator('.print-viewport canvas').boundingBox()
            const cx = canvas.x + canvas.width / 2,
              cy = canvas.y + canvas.height / 2
            await p.mouse.move(cx + 61, cy + 24)
            await p.mouse.down()
            await p.mouse.move(cx + 95, cy + 37, { steps: 7 })
            await p.mouse.up()
            await p.waitForTimeout(800)
            await idle()
            const afterDrag = (await active()).instances[0].position
            console.log('X drag', afterDrag)
            assert(afterDrag[0] > 111 && afterDrag[1] === 110)
            await tool('撤销')
            await p.waitForTimeout(750)
            assert.equal((await active()).instances[0].position[0], 110)
            await enter(/^X/, 115)
            assert.equal((await active()).instances[0].position[0], 115)
            await tool('撤销')
            await p.waitForTimeout(750)
            assert.equal((await active()).instances[0].position[0], 110)
            await tool('重做')
            await p.waitForTimeout(750)
            assert.equal((await active()).instances[0].position[0], 115)
            await tool('撤销')
            await p.waitForTimeout(750)
            await enter(/打印数量/, 2)
            assert.equal((await active()).instances.length, 2)
            await snap('08b-instances')
            await enter(/打印数量/, 1)
            await tool('自动排版')
            await tool('方向建议')
            assert.equal(await p.locator('.print-orientation').count(), 6)
            await tool('放置')
            await button('放置到底面').click()
            await button('新建方案').click()
            await p.waitForTimeout(850)
            assert.equal((await project()).config.plans.length, 2)
            const more = button('打印方案 2更多操作', tree)
            await button('打印方案 2', tree).hover()
            await more.hover()
            const box = await more.boundingBox()
            assert.equal(box.width, 24)
            assert.equal(box.height, 24)
            await button('打印方案 2', tree).dblclick()
            const rename = tree.getByRole('textbox', { name: '打印方案名称' })
            await rename.fill('备选方案')
            await rename.press('Enter')
            await p.waitForTimeout(850)
            assert.equal((await active()).name, '备选方案')
            await button('备选方案', tree).dblclick()
            await rename.fill('取消改名')
            await rename.press('Escape')
            await button('备选方案', tree).waitFor()
            const plansGroup = button('打印方案', tree)
            await plansGroup.click()
            await p.keyboard.press('F2')
            const modalRename = p.locator('.t-dialog input').filter({ visible: true })
            await modalRename.waitFor()
            assert.equal(await modalRename.inputValue(), '备选方案')
            await button('取消', p.locator('.t-dialog')).click()
            await modalRename.waitFor({ state: 'hidden' })
            await plansGroup.click()
            await p
              .locator('.fea-node')
              .filter({ hasText: /^打印方案 1$/ })
              .click()
            await p.waitForTimeout(800)
            assert.equal((await active()).name, '打印方案 1')
          }

          await tool('旋转')
          await snap('09-rotate')
          await tool('模型检查')
          await idle()
          await snap('10-check')
          const candidate = p.locator('.print-issue[data-level="info"]').first()
          assert.match(await candidate.innerText(), /可能需要支撑/)
          await candidate.click()
          await snap('10b-locate')
          await p.keyboard.press('f')
          await tool('打印设置')
          await enter(/填充密度/, 30)
          assert.equal((await active()).settings.infill, 30)
          await p.locator('.cad-inspector h3').first().scrollIntoViewIfNeeded()
          await snap('11-settings')
          if (!process.argv.includes('--review-only')) {
            await tool('旋转')
            await enter(/^X/, 20, 1)
            assert.equal((await active()).instances[0].rotation[0], 20)
          }
          await tool('支撑')
          await idle()
          await tool('自动支撑')
          await idle()
          await snap('12-support')
          await checkPhase('清空支撑')
          await tool('清空支撑')
          await idle()
          await tool('返回打印准备')
          if (!process.argv.includes('--review-only')) {
            await tool('旋转')
            await button('恢复初始位置').click()
            await p.waitForTimeout(850)
            assert.equal((await active()).instances[0].rotation[0], 0)
          }
          const runCount = runActions.length
          await tool('开始切片')
          await p.locator('.fea-running').waitFor()
          await p.locator('.print-scrub').waitFor({ timeout: 30000 })
          const status = p.locator('.cad-inspector [role="status"]')
          if (evidence && (await status.innerText()) === '生成中')
            await p.screenshot({ path: dir + '/13-pending.png', animations: 'disabled' })
          await status.filter({ hasText: '已生成' }).waitFor()
          assert.deepEqual(runActions.slice(runCount), ['slice'])
          await p.waitForFunction(() =>
            [...document.querySelectorAll('.fea-toolbar button')].some(
              (b) => b.innerText.includes('提交审核') && !b.disabled,
            ),
          )
          await snap('13-automatic')
          await checkPhase('打印报告')
          await tool('单层显示')
          await p.locator('.print-viewport canvas').hover()
          await p.mouse.wheel(0, -650)
          await tool('下一层')
          assert.equal(await p.locator('.print-scrub').getAttribute('data-layer'), '2')
          await tool('上一层')
          assert.equal(await p.locator('.print-scrub').getAttribute('data-layer'), '1')
          const layer = p.locator('[aria-label="当前层"]')
          await layer.fill('20')
          await layer.press('Enter')
          assert.equal(await p.locator('.print-scrub').getAttribute('data-layer'), '20')
          await tool('显示方式')
          const fill = p.locator('.cad-tool-menu .t-dropdown__item:visible').filter({ hasText: '填充' })
          await fill.waitFor()
          await snap('display-options')
          await fill.click()
          const toggle = p.locator('.print-kind').filter({ hasText: '填充' }).locator('.t-switch').first()
          await p.waitForFunction(() =>
            [...document.querySelectorAll('.cad-inspector .print-kind')].some(
              (el) => el.textContent.includes('填充') && !el.querySelector('.t-is-checked'),
            ),
          )
          await toggle.click()
          assert.equal(await p.locator('.print-scrub').getAttribute('data-layer'), '20')
          await tool('路径预览')
          await snap('15-play')
          await tool('暂停')
          await tool('路径预览')
          await button('切换至深色模式').click()
          await snap('18-dark')
          await button('切换至浅色模式').click()
          await p.locator('.print-viewport canvas').hover()
          await p.mouse.wheel(0, -900)
          await snap('14-layer')
          await tool('打印报告')
          await p.locator('.fea-pdf canvas').waitFor()
          await snap('16-report')
          assert.deepEqual(await activePhase(), ['打印报告'])
          await button('返回打印视图').click()
          assert.deepEqual(await activePhase(), ['单层显示'])
          await tool('累计显示')
          await tool('路径预览')
          await tool('打印报告')
          await p.locator('.fea-pdf canvas').waitFor()
          assert.deepEqual(await activePhase(), ['打印报告'])
          await button('返回打印视图').click()
          assert.deepEqual(await activePhase(), ['累计显示', '路径预览'])
          await button('提交审核').click()
          await p.locator('.fea-submit').waitFor()
          assert.match(await p.locator('.fea-submit').innerText(), /尚未适配实际设备/)
          assert.doesNotMatch(await p.locator('.fea-submit').innerText(), /开发验证/)
          await snap('17-confirm')
          await button('取消').click()
          const saved = await project()
          await p.reload()
          await ready()
          const current = await project()
          assert.equal(saved.revision, current.revision)
          const plan = await active()
          assert.equal(current.results[plan.id].report, true)
          await p.locator('.fea-node').filter({ hasText: '切片结果' }).click()
          await p.locator('.print-scrub').waitFor()
          const [download] = await Promise.all([
            p.waitForEvent('download'),
            p.getByRole('link', { name: '导出 G-code' }).click(),
          ])
          assert.equal(await download.failure(), null)
          await snap('file-actions')
          const bytes = await (await import('node:fs/promises')).readFile(await download.path(), 'utf8')
          assert(bytes.includes('G1 ') && bytes.includes('PrusaSlicer'))
          const [pdf] = await Promise.all([
            p.waitForEvent('download'),
            p.getByRole('link', { name: '下载打印准备报告' }).click(),
          ])
          const document = await (await import('node:fs/promises')).readFile(await pdf.path())
          assert.equal(document.subarray(0, 4).toString(), '%PDF')
          console.log('download', download.suggestedFilename())
          assert.equal(await button('准备打印任务').count(), 0)
          await tool('返回打印准备')
          await tool('打印设置')
          const reportNote = '核定本次打印的材料和方向。'
          const savedNotes = p.waitForResponse((response) => {
            if (!response.url().endsWith('/print-save') || !response.ok()) return false
            return response.request().postDataJSON()?.config?.plans?.[0]?.notes === reportNote
          })
          await p.locator('.cad-inspector textarea').fill(reportNote)
          const reporting = await (await savedNotes).json()
          assert.equal(reporting.job?.action, 'report')
          await p.waitForFunction(
            (rev) => Number(document.querySelector('.print-editor')?.dataset.revision) > rev,
            reporting.revision,
          )
          await p.locator('.cad-inspector textarea:enabled').waitFor()
          const refreshed = await project()
          assert.equal(refreshed.config.plans[0].notes, reportNote)
          assert.equal(refreshed.job.action, 'report')
          assert(refreshed.results[plan.id].report)
          const hash = current.results[plan.id].layersHash
          assert.match(hash, /^[0-9a-f]{64}$/)
          assert.equal(refreshed.results[plan.id].layersHash, hash)
          assert(layerRequests.length && layerRequests.every((value) => value === hash))
          assert.deepEqual(runActions.slice(runCount), ['slice'])
          await p.locator('.fea-node').filter({ hasText: '切片结果' }).click()
          await p.locator('.print-scrub').waitFor()
          await button('提交审核').click()
          await button('确认提交审核').click()
          await p.locator('.fea-node').filter({ hasText: '最终成果' }).waitFor()
        }
        const a = x.results().at(-1)
        assert.equal(a.stage, 3)
        console.log('submitted', a.version)
        const d = await x.browserClient(browser, 'doctor', { viewport: { width: 1440, height: 900 } })
        const doctor = d.p
        monitor(doctor)
        doctor.setDefaultTimeout(12000)
        try {
          await d.go('doctor/review/' + a.id + '/' + a.version)
          await doctor.locator('.print-viewport canvas').waitFor()
          await snap('19-review', doctor)
          const start = async () => {
            await button('添加建议', doctor).click()
            assert.equal(
              await doctor.locator('.print-viewport canvas').evaluate((el) => getComputedStyle(el).cursor),
              'crosshair',
            )
          }
          const send = async (text) => {
            await doctor.locator('.t-dialog:visible textarea').fill(text)
            await button('发送建议', doctor).click()
            await doctor.locator('.review-issue-list').getByText(text, { exact: false }).first().waitFor()
          }
          await start()
          const rect = await doctor.locator('.print-viewport canvas').boundingBox()
          await doctor.mouse.click(rect.x + rect.width / 2 + 60, rect.y + rect.height / 2 + 22)
          await send('复核孔缘')
          await doctor.locator('.fea-node').filter({ hasText: '切片结果' }).click()
          await doctor.locator('.print-scrub').waitFor()
          const dl = doctor.locator('[aria-label="当前层"]')
          await dl.fill('20')
          await dl.press('Enter')
          await start()
          await doctor.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
          await send('核对中层')
          await doctor.locator('.fea-node').filter({ hasText: '打印准备报告' }).click()
          await doctor.locator('.fea-pdf canvas').waitFor()
          await button('下一页', doctor).click()
          await doctor.locator('.fea-pdf').filter({ hasText: '2 / 2' }).waitFor()
          await start()
          await doctor.locator('.fea-pdf-pick').click({ position: { x: 150, y: 200 } })
          await send('检查路径图')
          const exercise = async (page, name) => {
            const list = page.locator('.review-issue-list')
            const view = page.locator('.print-viewport canvas')
            const original = await view.boundingBox()
            await view.evaluate((el) => (window.originalPrintCanvas = el))
            for (const note of ['复核孔缘', '核对中层', '检查路径图']) {
              await list.getByText(note, { exact: false }).first().click()
              if (note === '复核孔缘') await page.locator('.print-viewport .review-marker.is-selected').waitFor()
              if (note === '核对中层') await page.locator('.print-scrub[data-layer="20"]').waitFor()
              if (note === '检查路径图') {
                await page.locator('.fea-pdf .review-marker.is-selected').waitFor()
                assert.match(await page.locator('.fea-pdf').innerText(), /2\s*\/\s*2/)
              }
              assert.deepEqual(await view.boundingBox(), original)
              assert(await view.evaluate((el) => el === window.originalPrintCanvas))
            }
            await snap(name, page)
          }
          await exercise(doctor, '20-comments')
          await x.review(a, 'returned', '调整中层填充')
          await p.reload()
          await ready()
          await p.locator('.fea-toolbar .review-opinion-trigger').click()
          await exercise(p, '21-returned')
          await p.locator('.fea-toolbar .review-opinion-trigger').click()
          await p.locator('.review-comments-panel').waitFor({ state: 'hidden' })
          assert.match(await p.locator('.fea-pdf').innerText(), /2\s*\/\s*2/)
          await p.locator('.fea-node').filter({ hasText: '打印设置' }).click()
          assert.equal((await project()).results[(await project()).config.activeId].report, true)
          assert.equal(await button('重新提交').count(), 1)
          await enter(/填充密度/, 60)
          const updated = await project(),
            stale = updated.results[updated.config.activeId]
          assert.equal(updated.config.plans.find((t) => t.id === updated.config.activeId).settings.infill, 60)
          assert(stale.stale && !stale.report && !stale.stats)
          await snap('22-stale')
        } catch (err) {
          console.error('review', (await doctor.locator('body').innerText()).slice(-600))
          await snap('doctor-error', doctor)
          throw err
        }
        if (evidence)
          await writeFile(
            dir + '/checks.json',
            JSON.stringify(
              {
                orderId: x.orderId,
                designer: x.roles.other,
                geometry: x.summary.cad,
                records,
                errors,
                runActions,
                layerRequests,
                submitted: a.version,
              },
              null,
              2,
            ),
          )
        assert.deepEqual(errors, [])
      } catch (err) {
        console.error((await p.locator('body').innerText()).slice(-720))
        await snap('error')
        throw err
      }
      await c.close()
    },
    { testDesigner: true },
  )
} finally {
  await browser.close()
}
