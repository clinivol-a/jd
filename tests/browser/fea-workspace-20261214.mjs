// Local only. The app uses a fresh order and isolated authenticated HTTP service.
import { withCtOrder } from './reconstruction-ct-20261214.mjs'
import { prepareFea, caseFor } from './fea-ct-20261214.mjs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] })
const options = { viewport: { width: 1600, height: 1000 } }
async function test(x) {
  const input = await prepareFea(x),
    config = caseFor(input.models[0])
  const taskId = x.fea.id,
    read = () => x.call('fea', 'fea-project?taskId=' + taskId)
  const designer = await x.browserClient(browser, 'fea', options),
    doctor = await x.browserClient(browser, 'doctor', options)
  const errors = []
  let p = designer.p
  for (const { p } of [designer, doctor]) {
    p.setDefaultTimeout(12000)
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log('error', e.message.slice(0, 250))
    })
    p.on('response', (r) => {
      if (r.status() >= 400) console.log('HTTP', r.status(), r.url().split('?')[0])
    })
  }
  const shot = async (name) => {
    await p.mouse.move(1, 1)
    await p.waitForTimeout(1000)
    await p.screenshot({ path: join(x.run.directory, name + '.png'), animations: 'disabled' })
    x.run.keep(name + '.png')
    console.log(name)
  }
  const button = (name) => p.getByRole('button', { name, exact: true }).first()
  const click = (name) => button(name).click()
  const analysis = () => p.getByRole('group', { name: 'A区分析工具' })
  const action = (name) => analysis().getByRole('button', { name, exact: true })
  const txt = (name) => p.getByText(name, { exact: true }).first()
  const fill = async (label, value) => {
    const el = p.locator('fieldset label').filter({ hasText: label }).locator('input').first()
    await el.click()
    await el.selectText()
    await el.fill(String(value))
    await el.blur()
    assert.equal(Number.isFinite(+value) ? Number(await el.inputValue()) : await el.inputValue(), value)
  }
  const poll = async (fn) => {
    const deadline = Date.now() + 18000
    do {
      const project = await read()
      if (project.job?.status === 'failed') throw Error(project.job.error)
      if (fn(project)) {
        await p.waitForTimeout(1000)
        return project
      }
      await p.waitForTimeout(350)
    } while (Date.now() < deadline)
    throw Error('等待工程状态超时')
  }
  try {
    await designer.go('home')
    await p.locator('tr').filter({ hasText: x.businessNo }).getByText('查看详情').first().click()
    await click('开始分析')
    await p.locator('.fea-view-canvas canvas').waitFor()
    await p.locator('.fea-tree-row').getByText('线性静力分析', { exact: true }).waitFor()
    assert.ok(await action('开始求解').isDisabled())
    await shot('01-workspace')
    await action('材料').click()
    await p.locator('.fea-warning').getByText('请先完成所选实体的几何检查。').waitFor()
    await action('几何检查').click()
    await poll((q) => q.check?.valid)
    await action('材料').click()
    await p.locator('.fea-fields .t-select').click()
    await p.locator('.t-select-option:visible').getByText(config.material.name, { exact: true }).click()
    await fill('杨氏模量', 1000)
    await fill('泊松比', 0.25)
    await action('网格').click()
    await p.locator('.fea-warning').getByText('请先应用或取消当前修改。').waitFor()
    await click('应用')
    await poll((q) => q.config.material?.nu === 0.25)
    await shot('02-material')
    await action('网格').click()
    await fill('目标单元尺寸', 1)
    await click('生成网格')
    await poll((q) => q.mesh && q.config.size === 1)
    await shot('03-mesh')
    await action('载荷').click()
    await p.mouse.click(901, 640)
    await fill('总力', 1)
    await shot('04-load')
    await click('施加载荷')
    await poll((q) => q.config.loads.length === 1)
    await action('约束').click()
    await p.mouse.click(461, 563)
    await shot('05-support')
    await click('施加约束')
    const saved = await poll((q) => q.config.supports.length === 1)
    assert(saved.config.loads[0].faces.length && saved.config.supports[0].faces.length)
    await shot('06-bcs')
    assert.ok(await action('开始求解').isEnabled())
    await action('开始求解').click()
    const first = await poll((q) => q.solution)
    assert(first.solution.maxStress > 0 && first.solution.maxDisplacement > 0)
    await shot('06b-interactive-solve')
    // Reproduce the independent HTTP acceptance test with the same two 30-face regions.
    const basis = {
      ...config,
      size: config.size / 4,
      notes: config.notes + '不同尺寸下峰值有波动，当前未证实网格收敛。',
    }
    const updated = await x.call('fea', 'fea-save', { taskId, revision: first.revision, config: basis })
    if (!updated.mesh) {
      await x.call('fea', 'fea-run', { taskId, revision: updated.revision, action: 'mesh' })
      await poll((q) => q.mesh)
    }
    await p.reload()
    await p.locator('.fea-view-canvas canvas').waitFor()
    assert.ok(await action('重新求解').isEnabled())
    await shot('07-recompute')
    await action('重新求解').click()
    const solved = await poll((q) => q.solution)
    assert(Math.abs(solved.solution.maxStress - 4.33858) < 0.001)
    const toolbar = () => p.locator('.fea-toolbar')
    const selectedTools = (name) => toolbar().getByRole('group', { name }).getByRole('button', { pressed: true })
    assert.equal(await selectedTools('云图切换').getAttribute('aria-label'), '等效应力')
    await shot('08-stress')
    await click('切换至深色模式')
    await shot('08b-dark')
    await click('切换至浅色模式')
    await action('结果查询').click()
    await action('总位移').click()
    assert.equal(await selectedTools('云图切换').getAttribute('aria-label'), '总位移')
    assert.equal(await selectedTools('辅助工具').getAttribute('aria-label'), '结果查询')
    await action('结果查询').click()
    await p.mouse.click(912, 617)
    await shot('09-displacement')
    await action('生成报告').click()
    await poll((q) => q.report)
    await button('下一页').waitFor()
    await p.locator('.fea-report-value[aria-label^="编辑项目名称，"]').waitFor()
    await click('下一页')
    await click('下一页')
    await p.locator('.fea-pdf canvas[aria-label="报告第 3 页"]').waitFor()
    assert.equal(await p.locator('.fea-report-value').count(), 0)
    await shot('10-report')
    await click('提交审核')
    await shot('10-submit')
    await click('确认提交审核')
    const expectSubmitted = async () => {
      await toolbar().locator('.fea-phase[data-read-only="true"]').waitFor()
      assert.doesNotMatch(await toolbar().innerText(), /只读|V\d+/)
      assert.equal(await toolbar().getByRole('button', { name: '提交审核' }).count(), 0)
    }
    await expectSubmitted()
    const treeGroups = () => p.locator('.fea-tree .cad-tree-group-title strong').allTextContents()
    assert.deepEqual(await treeGroups(), ['CAD 正式成果', '分析模型', '提交成果'])
    for (const name of ['查看报告', '撤销', '重做'])
      assert.equal(await toolbar().getByRole('button', { name, exact: true }).count(), 1)
    const result = x.results().at(-1)
    assert.equal(result.version, 'V01')
    p = doctor.p
    await doctor.go('doctor/review/' + result.id + '/' + result.version)
    await button('下一页').waitFor()
    assert.equal(await p.locator('.fea-report-value').count(), 0)
    assert.deepEqual(await treeGroups(), ['提交成果'])
    assert.deepEqual(await p.locator('.fea-tree .fea-node span').allTextContents(), ['静力分析报告', '应力与位移结果'])
    const selectedNode = p.locator('.fea-tree-row[data-current="true"] .fea-node')
    assert.equal(await selectedNode.textContent(), '静力分析报告')
    assert.doesNotMatch(await p.locator('.fea-actions').innerText(), /只读|V\d+/)
    assert.equal(await analysis().getByRole('button', { name: /开始求解|重新求解|生成报告/ }).count(), 0)
    assert.equal(await toolbar().getByRole('button', { name: /查看报告|撤销|重做/ }).count(), 0)
    await shot('11-review')
    await txt('应力与位移结果').click()
    await p.locator('.fea-legend').waitFor()
    assert.equal(await selectedNode.textContent(), '应力与位移结果')
    await action('结果查询').click()
    await action('变形显示').click()
    await action('总位移').click()
    assert.equal(await selectedTools('云图切换').getAttribute('aria-label'), '总位移')
    assert.equal(await selectedTools('辅助工具').count(), 2)
    await action('结果查询').click()
    assert.equal(await selectedTools('辅助工具').getAttribute('aria-label'), '变形显示')
    await action('变形显示').click()
    await p.locator('.fea-tree').getByText('静力分析报告').click()
    await button('下一页').waitFor()
    await action('等效应力').click()
    await p.locator('.fea-pdf').waitFor({ state: 'detached' })
    await click('添加建议')
    await p.locator('.fea-viewport[data-picking=true]').waitFor()
    await p.locator('.fea-view-canvas canvas').click({ position: { x: 508, y: 392 } })
    await p.locator('.t-dialog:visible textarea').fill('请复核此处应力和载荷方向。')
    await click('发送建议')
    await p.locator('.review-comments-panel').waitFor()
    await shot('12-review-issue')
    await click('审核退回')
    await p.locator('.t-dialog:visible textarea').fill('请将总力调整为 2 N 后复核。')
    await click('确认退回')
    await poll((q) => q.stale && !q.report && !q.solution)
    p = designer.p
    await p.reload()
    await p.locator('.fea-view-canvas canvas').waitFor()
    assert(await button('提交审核').isDisabled())
    await shot('13-stale')
    await click('端部总力')
    await fill('总力', 2)
    await click('应用')
    await poll((q) => q.config.loads[0].value === 2)
    await action('重新求解').click()
    const second = await poll((q) => q.solution)
    assert(Math.abs(second.solution.maxStress / solved.solution.maxStress - 2) < 1e-6)
    await shot('14-v02-stress')
    await action('总位移').click()
    await shot('15-v02-displacement')
    await action('生成报告').click()
    await poll((q) => q.report)
    await button('下一页').waitFor()
    await shot('16-v02-pdf')
    await click('审核意见 1')
    await p.locator('.review-issue-select').first().click()
    await p.locator('.review-comments-panel textarea').fill('已调整为 2 N，完成重算。')
    await click('发送回复')
    await click('标记当前问题已修改')
    await txt('已修改 · 待复核').waitFor()
    await shot('17-response')
    await click('关闭审核意见')
    await click('提交审核')
    await click('确认提交审核')
    await expectSubmitted()
    const v2 = x.results().at(-1)
    assert.equal(v2.version, 'V02')
    p = doctor.p
    await doctor.go('doctor/review/' + v2.id + '/' + v2.version)
    await click('添加建议')
    await click('审核意见 1')
    await p.locator('.review-issue-select').first().click()
    await p.locator('[data-result-version="V01"] .review-marker').waitFor()
    assert.equal(await p.locator('.professional-review-workspace.review-placing').count(), 0)
    await click('确认此项已修改')
    await p.locator('.review-issue-item').getByText('审核通过').first().waitFor()
    await click('关闭审核意见')
    await p.locator('[data-result-version="V02"] .fea-pdf').waitFor()
    await click('审核通过')
    await click('确认通过')
    await p.waitForTimeout(1200)
    assert.equal(x.tasks()[2].status, '已完成')
    assert.equal(x.tasks()[3].status, '进行中')
    const print = await x.browserClient(browser, 'other', options)
    p = print.p
    await print.go('workspace/' + x.tasks()[3].id)
    await p.locator('.finite-element-model canvas').waitFor()
    await p.locator('.finite-element-input').scrollIntoViewIfNeeded()
    await shot('18-print')
    for (const a of [result, v2]) {
      const pdf = await x.call(
        'doctor',
        'fea-file?' + new URLSearchParams({ taskId, resultId: a.id, version: a.version, kind: 'report' }),
      )
      assert.equal(createHash('sha256').update(pdf).digest('hex'), a.fileHash)
      const name = 'FEA-UI-' + a.version + '.pdf'
      writeFileSync(join(x.run.directory, name), pdf)
      x.run.keep(name)
    }
    const proof = {
      interactive: {
        meshMm: first.config.size,
        loadFaces: first.config.loads[0].faces.length,
        fixedFaces: first.config.supports[0].faces.length,
        maxStress: first.solution.maxStress,
        maxDisplacement: first.solution.maxDisplacement,
      },
      cad: input.source.fileHash,
      v1: solved.solution.maxStress,
      v2: second.solution.maxStress,
      mm: second.solution.maxDisplacement,
      stages: x.tasks().map((t) => t.status),
      review: x.results().map((a) => [a.stage, a.version, a.reviewStatus, a.fileHash]),
    }
    writeFileSync(join(x.run.directory, 'ui-record.json'), JSON.stringify(proof, null, 2))
    x.run.keep('ui-record.json')
    assert.deepEqual(errors, [])
  } catch (e) {
    console.log('BODY', (await p.locator('body').innerText()).slice(0, 570))
    await shot('debug')
    throw e
  }
}
try {
  await withCtOrder(test, { separateCad: true, includePrint: true })
} finally {
  await browser.close()
}
