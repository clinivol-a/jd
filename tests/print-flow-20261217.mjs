// CLINIVOL_QA_CT_ZIP must point to the original, authorized nonclinical tensile specimen.
// --browser records actual UI screenshots using Vite only for client assets.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { withPrintOrder } from './helpers/printFlow.mjs'
import { verifyPrint } from './helpers/printFlowCases.mjs'
const record = process.argv.includes('--evidence')
const captureUI = process.argv.includes('--browser')
const testDesigner = process.argv.includes('--designer')
const upstreamOnly = process.argv.includes('--upstream-only')
assert(!record || !upstreamOnly, '生成证据需完成全部阶段。可选 --browser 记录上游界面。')
const browser = captureUI
  ? await (
      await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
    ).chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] })
  : null
const evidence = new Map()
async function capture(x, stage) {
  if (!browser) return
  const role = stage === 'reconstruction' ? 'engineer' : stage
  const { go, p, c } = await x.browserClient(browser, role, { viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.stack?.slice(0, 500) || e.message))
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  p.setDefaultTimeout(18000)
  const snap = async (name) => {
    await p.mouse.move(1, 1)
    await p.waitForTimeout(900)
    evidence.set(name + '.png', await p.screenshot({ animations: 'disabled' }))
    console.log(name)
  }
  try {
    if (stage === 'reconstruction') {
      await go('workspace/' + x.recon.id)
      await p.locator('[data-working-model] canvas').first().waitFor()
      await p.locator('.source-slice-canvas:visible').nth(2).waitFor()
      assert.equal(
        await p.locator('[data-working-model]').getAttribute('data-working-model'),
        (await x.status()).model.fileId,
      )
      await snap('01-dicom')
      await p.locator('.view-3 > .view-label button').first().click()
      await p.locator('.view-grid-focused').waitFor()
      await snap('02-reconstruction')
    } else if (stage === 'cad') {
      await go('cad/' + x.cad.id)
      await p.locator('.cad-webgl-host canvas').first().waitFor()
      await p.locator('.cad-load-overlay').waitFor({ state: 'hidden' })
      await p.getByText('保存中', { exact: true }).first().waitFor({ state: 'hidden' })
      await p.getByText('中心孔拉伸试件', { exact: true }).first().waitFor()
      await snap('03-cad')
    } else {
      await go('workspace/' + x.fea.id)
      await p.locator('.fea-view-canvas canvas').waitFor()
      await p.locator('.fea-legend').waitFor()
      await p.locator('.cv-cube-top').press('Enter')
      await snap('04-stress')
      await p.getByRole('button', { name: '总位移', exact: true }).first().click()
      await p
        .locator('.fea-legend')
        .getByText(/总位移/)
        .waitFor()
      await p.keyboard.press('Escape')
      await snap('05-displacement')
    }
    assert.deepEqual(errors, [])
  } catch (error) {
    console.error('UI', stage, errors, (await p.locator('body').innerText()).slice(0, 740))
    throw error
  } finally {
    await c.close()
  }
}
try {
  await withPrintOrder(
    async (x) => {
      console.log('Upstream verified', x.summary.orderId, x.summary.cad.span, x.summary.fea.maxStressMPa)
      evidence.set('fea.pdf', x.feaPdf)
      evidence.set('upstream.json', JSON.stringify(x.summary, null, 2))
      if (!upstreamOnly) await verifyPrint(x, evidence)
      if (!record) return
      // Local reruns must never silently replace a published evidence set.
      for (const [name, data] of evidence) {
        writeFileSync(resolve(x.run.directory, name), data, { flag: 'wx' })
        x.run.keep(name)
      }
      console.log('Evidence saved under .local/qa-evidence/print-flow-20261217 for', x.orderId)
    },
    { capture, testDesigner },
  )
} finally {
  await browser?.close()
}
