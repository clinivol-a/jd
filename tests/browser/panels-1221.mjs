// Run with CLINIVOL_CT_PACKAGES pointing to the directory containing both authorized synthetic CT ZIP files.
// No real accounts or persistent orders are used. Vite serves only the application code.
import assert from 'node:assert/strict'
import { mirror, solve } from '../helpers/printFlow.mjs'
import { withMultiOrder } from '../helpers/ct1221.mjs'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const stages = ['reconstruction', 'cad', 'fea', 'print']

async function verify(x, stage) {
  const i = stages.indexOf(stage)
  const role = ['engineer', 'cad', 'fea', 'other'][i]
  const task = x.tasks()[i]
  const { p, c, go } = await x.browserClient(browser, role, { viewport: { width: 1600, height: 980 }, reducedMotion: 'reduce' })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.setDefaultTimeout(8000)
  const button = name => p.getByRole('button', {name, exact:true})
  const right = p.locator(i ? '.cad-inspector' : '.workspace-right-panel')
  const tree = p.locator(i ? '.cad-tree-panel' : '.workspace-left-panel')
  const close = right.locator('button[aria-label^="收起"]').first()
  const open = p.locator('.panel-edge-handle-right')
  const canvas = p.locator(['[data-working-model] canvas', '.cad-webgl-host canvas', '.fea-view-canvas canvas', '.fea-view-canvas canvas'][i]).first()
  const firstModel = i === 0 ? (await x.status()).model : undefined
  const otherModel = i === 0 ? (await x.second.status()).model : undefined
  const object = [
    tree.locator('[data-work-id="'+firstModel?.fileId+'"] button').first(),
    tree.locator('[data-node-kind="object"]:not([data-object-id="jaw"]) .cad-tree-select').first(),
    tree.locator('.fea-node').filter({hasText: '中心孔拉伸试件'}).first(),
    tree.locator('.fea-node').filter({hasText: '中心孔拉伸试件'}).last(),
  ][i]
  const other = [
    tree.locator('.series-option').first(),
    tree.locator('[data-node-kind="object"][data-object-id="jaw"] .cad-tree-select'),
    tree.locator('.fea-node').filter({hasText: '塑料'}).first(),
    tree.locator('.fea-node').filter({hasText: '中心孔拉伸试件'}).first(),
  ][i]
  const mainLabel = ['分割方法', '设计实体', 'CAD 正式成果', '打印数量'][i]
  const nextLabel = ['影像序列', '参考网格', '杨氏模量', '添加到打印方案'][i]
  async function check(label = mainLabel) {
    await right.waitFor()
    await right.getByText(label, {exact:true}).first().waitFor()
  }
  const settle = () => p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  async function point(x,y) {
    const box = await canvas.boundingBox()
    return [box.x + box.width*x, box.y + box.height*y]
  }
  async function hit() {
    for (const x of [.56,.45,.54,.48,.6,.52]) {
      await p.mouse.click(...await point(x, .5))
      await settle()
      if (await close.isVisible()) return check()
    }
    throw Error('No object hit in ' + stage)
  }
  async function compareView() {
    await p.mouse.move(...await point(.5,.5))
    await p.mouse.wheel(0,-85)
    await p.waitForTimeout(260)
    const snap = async () => {
      await p.mouse.move(38, 40)
      await settle()
      const box = await canvas.boundingBox()
      return p.screenshot({clip:{x:box.x + box.width/2 - 100, y:box.y + box.height/2 - 74, width:200, height:148}})
    }
    const before = await snap()
    await close.click()
    await open.waitFor()
    await settle()
    await open.click()
    await check()
    const after = await snap()
    assert(before.equals(after), stage + ' zoomed center region changed after collapse and reopen')
  }
  try {
    await go('workspace/' + task.id)
    await canvas.waitFor()
    await object.waitFor()
    for (const theme of ['light','dark']) {
      if (theme === 'dark') await button('切换至深色模式').click()
      await p.locator('html[data-theme="'+theme+'"]').waitFor()
      if (await close.isVisible()) await close.click()
      await open.waitFor()
      await object.click()
      await check()
      await close.click()
      await object.click()
      await check()
      await other.click()
      await check(nextLabel)
      if (i === 0) {
        await tree.locator('[data-work-id="'+otherModel.fileId+'"] button').first().click()
        await p.locator('[data-working-model="'+otherModel.fileId+'"] canvas').waitFor()
        await check()
        await check(otherModel.reconstruction.triangles.toLocaleString())
      }
      await object.click()
      if (i === 0) {
        await p.locator('[data-working-model="'+firstModel.fileId+'"] canvas').waitFor()
        await check(firstModel.reconstruction.triangles.toLocaleString())
      }
      await check()
      await compareView()
      await close.click()
      await p.mouse.click(...await point(.09,.85))
      await open.waitFor()
      const start = await point(.56,.5)
      await p.mouse.move(...start)
      await p.mouse.down()
      await p.mouse.move(start[0]+50, start[1]+30, {steps:6})
      await p.mouse.move(...start, {steps:6})
      await p.mouse.up()
      await settle()
      assert(await open.isVisible(), 'drag returning to the object must not select')
      await hit()
      await close.click()
      await hit()
      await p.mouse.click(...await point(.09,.85))
      await settle()
      assert(await close.isVisible(), 'blank click must not collapse')
      if (i === 0) {
        assert.equal(await tree.locator('[data-work-id].series-delivery-selected').count(),0)
        await check('影像序列')
      } else if (i === 1) await check('请选择对象查看属性')
      else if (i === 2) assert.equal(await right.getByText(mainLabel,{exact:true}).count(),0)
      else await check('方案名称')
      await object.click()
      await check()
      if (i === 0) {
        await p.getByRole('tab', {name:'测量',exact:true}).click()
        await button('测量距离').click()
        await p.locator('.engineering-instructions').waitFor()
      } else {
        await button('测量').click()
        await p.locator('.t-dropdown__item:visible').getByText('两点距离',{exact:true}).first().click()
        await p.locator(['','.cad-command-panel','.fea-viewport[data-tool="distance"]','.print-viewport[data-picking="true"]'][i]).waitFor()
      }
      const active = p.locator('.engineering-instructions,.cad-command-panel,.fea-viewport[data-tool="distance"],.print-viewport[data-picking="true"]')
      await close.click()
      await open.click()
      await active.waitFor()
      await p.keyboard.press('Escape')
      await settle()
      assert(await close.isVisible(), 'Escape must not collapse')
      assert.equal(await active.count(),0)
      await tree.locator('button[aria-label="'+(i ? '收起模型树' : '收起影像与模型')+'"]').click()
      await close.click()
      const controls = await p.locator('.panel-edge-handle:visible').evaluateAll(items => items.map(el => {
        const box=el.getBoundingClientRect(), icon=el.querySelector('svg').getBoundingClientRect()
        return [box.width,box.height,icon.width,icon.height,getComputedStyle(el).color]
      }))
      assert.equal(controls.length,2)
      assert.deepEqual(controls[0],controls[1])
      assert.deepEqual(controls[0].slice(0,4),[23,44,16,16])
      async function styles(button) {
        const read = () => button.evaluate(el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color])
        await button.hover()
        const hover = await read()
        await p.mouse.down()
        const pressed = await read()
        await p.mouse.move(38,40)
        await p.mouse.up()
        return [hover, pressed]
      }
      assert.deepEqual(await styles(p.locator('.panel-edge-handle-left')),await styles(open))
      await p.locator('.panel-edge-handle-left').click()
      await open.click()
      await close.waitFor()
      console.log(stage, theme, 'ok')
    }
    assert.deepEqual(errors,[])
    assert.equal(x.tasks()[i].status,task.status)
  } catch (error) {
    console.error(stage, errors, (await right.innerText()).slice(0,250))
    throw error
  } finally { await c.close() }
}

try {
  await withMultiOrder(async x => {
    x.schedule = x.assign
    const { object } = await mirror(x, x.approved, x.model)
    await verify(x, 'cad')
    await solve(x, object)
    await verify(x, 'fea')
    await verify(x, 'print')
  }, { beforeSubmit: x => verify(x,'reconstruction') })
} finally { await browser.close() }
