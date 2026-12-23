// Uses an ephemeral four-stage order, isolated accounts, and a disconnected printer profile.
import { withPrintOrder } from './helpers/printFlow.mjs'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { join } from 'node:path'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] })
const screenshot = process.argv.includes('--evidence')
async function capture(x, item, label) {
  if (!screenshot) return
  const file = 'roles-' + label + '.png'
  await item.screenshot({ path: join(x.run.directory, file), animations: 'disabled' })
  x.run.keep(file)
}
const errors = []
const card = '.project-stage[data-design-stage="3D打印"]'
const byName = (root, name) => root.getByRole('button', { name, exact: true })

async function screen(x, role, path, check) {
  const { p, c, go } = await x.browserClient(browser, role, { viewport: { width: 1440, height: 900 } })
  p.setDefaultTimeout(12000)
  p.on('pageerror', e => errors.push(e.message))
  try {
    await go(path)
    await check(p)
  } catch (error) {
    console.error(role, path.split('/')[0], (await p.locator(card).allInnerTexts()).join(' '), await p.locator('.t-dialog__footer button').allInnerTexts())
    throw error
  } finally {
    await c.close()
  }
}

async function enterWorkspace(p, label) {
  await byName(p.locator(card), label).click()
  const viewport = p.locator('.print-viewport canvas')
  const guard = byName(p, '保存并切换')
  await guard.or(viewport).first().waitFor()
  if (await guard.isVisible()) await guard.click()
  await viewport.waitFor()
}

async function changeGrant(x, enabled) {
  await screen(x, 'admin', 'admin/organizations', async p => {
    await p.getByText('成员管理', { exact: true }).click()
    await p.getByPlaceholder('搜索姓名').fill('陈屿')
    await byName(p.getByRole('row').filter({ hasText: '陈屿' }), '编辑').first().click()
    const toggle = p.locator('.admin-member-sections [aria-label="打印执行"]')
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-checked'), String(!enabled))
    await toggle.click()
    assert.equal(await toggle.getAttribute('aria-checked'), String(enabled))
    if (enabled) await capture(x, toggle.locator('..'), 'grant')
    await byName(p.locator('.admin-member-footer'), '保存').click()
    await p.locator('.member-authorization-content').getByText('打印执行', { exact: true }).waitFor()
    const save = p.locator('.member-authorization-dialog .t-dialog__footer .t-button--theme-primary')
    assert.equal(await save.getAttribute('disabled'), '')
    await p.getByPlaceholder('填写本次授权调整的原因').fill('隔离验证打印执行授权')
    const saved = p.waitForResponse(r => r.url().endsWith('/api/admin/command') && r.request().method() === 'POST')
    await byName(p, '确认保存').click()
    assert.equal((await saved).status(), 200)
  })
  await x.login('other')
}

try {
  await withPrintOrder(async x => {
    const { id: taskId, projectId } = x.tasks()[3]
    const path = 'project/' + projectId
    const project = () => x.call('other', 'print-project?taskId=' + taskId)
    const permission = async () => (await x.call('other', 'designer')).tasks.find(t => t.id === taskId).printExecution
    let snapshot = await project()
    snapshot = await x.call('other', 'print-run', { taskId, action: 'slice', revision: snapshot.revision })
    for (let i = 0; snapshot.job?.status === 'running' && i < 240; i++) {
      await delay(250)
      snapshot = await project()
    }
    assert(snapshot.results[snapshot.config.activeId].report)
    await x.call('other', 'print-submit', { taskId, revision: snapshot.revision })
    await x.review(x.results().at(-1), 'approved', '隔离验证打印方案审核及执行权限。')
    assert.equal((await permission()).canExecute, false)
    await x.call('other', 'print-execution', { taskId, action: 'create' }, 403)
    await screen(x, 'other', path, async p => {
      await p.locator(card).getByText('打印方案已通过，待打印').waitFor()
      await byName(p.locator(card), '查看成果').waitFor()
      assert.equal(await byName(p, '创建打印任务').count(), 0)
    })

    await changeGrant(x, true)
    assert.equal((await permission()).canExecute, true)
    await screen(x, 'other', path, async p => {
      const enter = byName(p.locator(card), '创建打印任务')
      await enter.waitFor()
      await capture(x, p.locator(card), 'create')
      await enterWorkspace(p, '创建打印任务')
      await p.locator('.t-dialog__header').filter({ hasText: '创建打印任务' }).waitFor()
      assert.equal(new URL(p.url()).hash, '#workspace/' + taskId)
      assert.equal((await x.call('other', 'print-execution?taskId=' + taskId)).jobs.length, 0)
    })

    const settings = snapshot.config.plans.find(plan => plan.id === snapshot.config.activeId).settings
    const deviceId = 'qa-offline'
    const view = await x.call('other', 'print-printer', {
      taskId, id: deviceId, name: '隔离验证设备', revision: 0, preset: settings.device,
      nozzle: settings.nozzle, materials: [settings.material],
    })
    assert(view.devices.find(d => d.id === deviceId).startBlocked)
    const created = await x.call('other', 'print-execution', {
      taskId, action: 'create', resultId: view.resultId, deviceId, expectedLastId: null,
    })
    assert.equal(created.jobs[0].status, 'pending')

    for (const [role, route] of [
      ['other', path], ['admin', 'admin/order/' + x.orderId], ['leader', 'leader/order/' + x.orderId],
      ['sales', 'sales/order/' + x.orderId], ['doctor', 'doctor/case/' + x.orderId],
    ]) {
      await screen(x, role, route, async p => {
        const stage = p.locator(card)
        await stage.getByText('打印任务待执行').waitFor()
        if (role === 'other') await byName(stage, '继续打印任务').waitFor()
        else assert.equal(await stage.getByRole('button', { name: /创建打印任务|继续打印任务|开始打印/ }).count(), 0)
        for (const width of [1440, 1366]) {
          await p.setViewportSize({ width, height: 900 })
          const heights = await p.locator('.project-stage').evaluateAll(cards =>
            cards.map(item => item.getBoundingClientRect().height))
          assert.equal(heights.length, role === 'other' ? 1 : 4)
          assert.equal(new Set(heights).size, 1, role + ' 阶段卡片高度 ' + heights)
          assert.equal(heights[0], ['other', 'doctor'].includes(role) ? 182 : 134)
          console.log(role, width, heights[0])
        }
        await capture(x, stage, role)
        if (role === 'other') {
          await enterWorkspace(p, '继续打印任务')
          await p.getByText('尚未启动', { exact: true }).first().waitFor()
          await p.getByText('隔离验证设备', { exact: true }).first().waitFor()
        }
      })
    }
    const { id: jobId, revision } = created.jobs[0]
    const cancelled = await x.call('other', 'print-execution', {
      taskId, action: 'cancel', jobId, revision, confirmed: true,
    })
    assert.equal(cancelled.jobs[0].status, 'cancelled')
    await screen(x, 'other', path, async p => {
      await enterWorkspace(p, '查看打印记录')
      await p.locator('.print-event').filter({ hasText: '已取消待执行任务' }).waitFor()
    })
    await changeGrant(x, false)
    assert.equal((await permission()).canExecute, false)
    await screen(x, 'other', path, async p => {
      await byName(p.locator(card), '查看成果').waitFor()
      await p.locator(card).getByText('打印已取消').waitFor()
    })
    assert.deepEqual(errors, [])
    console.log('执行授权、设计师入口及五端待执行状态通过，未发送设备指令。')
  }, { testDesigner: true })
} finally {
  await browser.close()
}
