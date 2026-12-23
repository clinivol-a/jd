import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { withPrintOrder } from './helpers/printFlow.mjs'
import { installTestPrinter } from './helpers/printExecutionAdapter.mjs'
const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] })
const dir = '.local/qa-evidence/print-r2'
await mkdir(dir, { recursive: true })
try {
  await withPrintOrder(
    async (x) => {
      const taskId = x.tasks()[3].id
      const post = (action, params) => x.call('other', 'print-' + action, { taskId, ...params })
      const get = (action) => x.call('other', 'print-' + action + '?taskId=' + taskId)
      let pro = await get('project')
      pro.config.plans[0].settings.infill = 30
      pro = await post('save', { config: pro.config, revision: pro.revision })
      pro = await post('run', { action: 'slice', revision: pro.revision })
      const deadline = Date.now() + 120000
      while (pro.job.status === 'running' && Date.now() < deadline) {
        await delay(200)
        pro = await get('project')
      }
      assert.equal(pro.job.status, 'done')
      const plan = pro.config.plans[0]
      assert(pro.results[plan.id].report)
      const submitted = await post('submit', { revision: pro.revision })
      await x.review(x.results().at(-1), 'approved')
      assert.equal(submitted.resultId, (await get('execution')).resultId)
      const { p, go } = await x.browserClient(browser, 'other', { viewport: { width: 1440, height: 960 } })
      const errors = []
      p.on('pageerror', (err) => {
        errors.push(err.message)
        console.error(err.stack?.slice(0, 360))
      })
      p.on('response', (r) => {
        if (r.status() >= 400) console.error(r.status(), r.url().split('?')[0])
      })
      p.setDefaultTimeout(8500)
      const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }).first()
      const tree = p.locator('.print-tree')
      const toolbar = p.locator('.fea-toolbar')
      const dialog = p.locator('.t-dialog:visible')
      const panel = p.locator('.cad-inspector')
      const names = []
      const snap = async (n) => {
        await p.mouse.move(4, 6)
        await p.waitForTimeout(420)
        assert.match(await p.locator('body').innerText(), /测试模式/)
        await p.screenshot({ path: dir + '/' + n + '.png', animations: 'disabled' })
        names.push(n)
        console.log(n)
      }
      const primary = (label) => button(label, toolbar)
      const status = async (label) => {
        await tree.locator('[data-current=true] .print-job-status').filter({ hasText: label }).waitFor()
      }
      const jobs = async () => (await get('execution')).jobs
      const emit = async (evt) => x.printer.emit((await jobs())[0].id, evt)
      const selectDevice = async (label) => {
        await dialog.locator('.print-device-select .t-select').click()
        await p.locator('.t-select-option:visible').filter({ hasText: label }).first().click()
      }
      const create = async (label, first = false) => {
        await primary(label).click()
        await dialog.getByText('创建打印任务', { exact: true }).first().waitFor()
        if (first) {
          assert(await button('确认创建', dialog).isDisabled())
          await selectDevice('FDM-300')
          await dialog.locator('.t-alert--error').waitFor()
          assert(await button('确认创建', dialog).isDisabled())
          await snap('08b-incompatible')
        }
        await selectDevice('FDM-220')
        if (first) await snap('08-create')
        await button('确认创建', dialog).click()
        await status('待执行')
        await primary('开始打印').waitFor()
      }
      const start = async (first = false) => {
        await primary('开始打印').click()
        const confirm = button('确认打印', dialog)
        await confirm.waitFor()
        assert(await confirm.isDisabled())
        await dialog.locator('.t-checkbox').click()
        if (first) await snap('09-start')
        await confirm.click()
        await status('打印中')
      }
      try {
        await go('workspace/' + taskId)
        await primary('创建打印任务').waitFor()
        await p.locator('.global-header').getByText('陈屿', { exact: true }).first().waitFor()
        assert.equal(await tree.getByText('打印任务', { exact: true }).count(), 0)
        assert.equal(await button('移动', toolbar).count(), 0)
        await snap('07-approved')
        await create('创建打印任务', true)
        assert.equal(x.printer.commands.length, 0)
        await snap('10-job')
        const j = (await jobs())[0]
        await p.reload()
        await status('待执行')
        assert.equal((await jobs())[0].id, j.id)
        await start(true)
        await emit({ status: 'printing', percent: 18, elapsed: 150 })
        await panel.getByText('18%', { exact: true }).first().waitFor()
        assert.equal(await p.locator('[data-live-layer]').count(), 0)
        await emit({ status: 'printing', percent: 65, layer: 26, elapsed: 1398, remaining: 745 })
        await p.locator('[data-live-layer="26"]').waitFor()
        await snap('11-executing')
        await button('查看分层路径').click()
        await p.getByLabel('当前层', { exact: true }).fill('4')
        await p.getByLabel('当前层', { exact: true }).press('Enter')
        await p.locator('.print-scrub[data-layer="4"]').waitFor()
        await emit({ status: 'printing', percent: 68, layer: 27, elapsed: 1423, remaining: 720 })
        await panel.getByText('27 / 40 层', { exact: true }).first().waitFor()
        assert.equal(await p.locator('.print-scrub').getAttribute('data-layer'), '4')
        await snap('12-layer')
        await button('返回实时进度').click()
        await p.locator('[data-live-layer="27"]').waitFor()
        await button('暂停打印', panel).click()
        await status('已暂停')
        await snap('13-paused')
        await button('继续打印', panel).click()
        await status('打印中')
        await emit({ status: 'unknown', error: '连接中断，请等待设备重新同步。' })
        await status('执行状态待确认')
        await snap('14-disconnected')
        await emit({ status: 'printing', percent: 72, layer: 29 })
        await status('打印中')
        await button('取消打印', panel).click()
        await button('保留任务', dialog).click()
        await status('打印中')
        await emit({ status: 'failed', error: '设备报告供料异常，请检查耗材后重新打印。' })
        await status('打印失败')
        await snap('14b-failed')
        await create('重新打印')
        await start()
        await emit({ status: 'printing', percent: 90, layer: 36, elapsed: 1920, remaining: 223 })
        await p.locator('[data-live-layer="36"]').waitFor()
        await button('切换至深色模式').click()
        await snap('17-dark')
        await button('切换至浅色模式').click()
        await emit({
          status: 'completed',
          percent: 100,
          layer: 40,
          elapsed: 2143,
          remaining: 0,
          actualGrams: 13.12,
        })
        await status('已完成')
        await panel.getByText('打印结果', { exact: true }).waitFor()
        await snap('15-complete')
        await button('打印任务 1', tree).click()
        await status('打印失败')
        await snap('16-history')
        await button('打印任务 2', tree).click()
        await button('打印文件', toolbar).click()
        await panel.getByText('SHA-256', { exact: true }).waitFor()
        await snap('16b-file')
        await button('返回打印方案', toolbar).click()
        await primary('查看打印记录').click()
        await status('已完成')
        assert.deepEqual(
          (await jobs()).map((j) => j.status),
          ['completed', 'failed'],
        )
        const commands = x.printer.commands.length
        await button('重新打印', panel).click()
        await button('添加设备', dialog).click()
        await dialog.getByPlaceholder('字母、数字、下划线或短横线').fill('qa-local')
        await dialog.getByPlaceholder('请输入设备名称').fill('测试工位 3')
        await snap('08c-printer')
        await button('保存设备', dialog).click()
        await dialog.getByText('qa-local', { exact: true }).waitFor()
        await button('确认创建', dialog).click()
        await status('待执行')
        await panel
          .locator('.t-alert')
          .filter({ hasText: /未连接|尚未接入/ })
          .waitFor()
        assert.equal(await primary('开始打印').count(), 0)
        await snap('14c-offline')
        await button('取消打印', panel).click()
        await snap('14d-cancel')
        await button('确认取消打印', dialog).click()
        await status('已取消')
        assert.equal(x.printer.commands.length, commands)
        assert.deepEqual(
          (await jobs()).map((j) => j.status),
          ['cancelled', 'completed', 'failed'],
        )
        assert.deepEqual(errors, [])
        assert.equal(
          x.printer.service.state.orders.find((o) => o.id === x.orderId).production.status,
          'awaiting-production',
        )
        await writeFile(
          dir + '/browser.json',
          JSON.stringify(
            {
              orderId: x.orderId,
              designer: x.roles.other,
              mode: 'test',
              stats: pro.results[plan.id].stats,
              submitted: submitted.resultId,
              screens: names,
              errors,
              jobs: (await jobs()).map(
                ({ id, status, mode, version, events, percent, layer, elapsed, actualGrams, fileHash }) => ({
                  id,
                  status,
                  mode,
                  version,
                  events,
                  percent,
                  layer,
                  elapsed,
                  actualGrams,
                  fileHash,
                }),
              ),
            },
            null,
            2,
          ),
        )
      } catch (err) {
        console.error((await p.locator('body').innerText()).slice(-840))
        await p.screenshot({ path: dir + '/failure.png' })
        throw err
      }
    },
    { testDesigner: true, installPrinter: installTestPrinter },
  )
} finally {
  await browser.close()
}
