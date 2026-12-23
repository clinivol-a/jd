import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { withMultiOrder } from '../helpers/ct1221.mjs'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] })
try {
  await withMultiOrder(() => {}, { bench: async x => {
    const { p, go, c } = await x.browserClient(browser, 'engineer', { viewport: { width: 1680, height: 1000 } })
    await c.routeWebSocket(/^ws:\/\/127\.0\.0\.1:5278\//, () => {})
    p.setDefaultTimeout(10000)
    const errors = []
    p.on('pageerror', e => errors.push(e.message))
    p.on('response', r => { if (!r.ok() && r.url().includes('/api/')) errors.push([r.status(),r.url()]) })
    const tab = name => p.getByRole('tab', { name, exact: true }).click()
    const button = name => p.getByRole('button', { name, exact: true }).first()
    const row = p.locator('.bench-row').first()
    const dialog = p.locator('.t-dialog:visible').last()
    const saved = () => dialog.waitFor({ state: 'hidden' })
    const more = async (cmd, right = false) => {
      if (right) await row.click({ button: 'right' })
      else await row.getByRole('button', { name: /^更多操作/ }).click()
      await p.locator('.bench-menu').getByRole('menuitem', { name: cmd, exact: true }).click()
    }
    const confirm = async () => { await dialog.locator('.t-dialog__footer button').last().click(); await saved() }
    const data = async name => {
      const { models, masks } = await x.status()
      if (name === '测量') return models[0]?.annotations[0]
      return (name === '蒙版' ? masks : models)[0]?.style
    }
    const checkOpacity = async (name, percent, action) => {
      const saved = p.waitForResponse(r => r.url().endsWith('/reconstruction-mask') &&
        r.request().postDataJSON().mode === 'style' &&
        Math.abs(r.request().postDataJSON().style.opacity - (1 - percent / 100)) < .011)
      await action()
      assert((await saved).ok())
      const actual = Math.round(100 * (1 - (await data(name)).opacity))
      assert(Math.abs(actual - percent) <= 1)
      await dialog.getByText('透明度 ' + actual + '%', { exact: true }).waitFor()
      console.log('透明度已保存', name, actual + '%')
      return actual
    }
    try {
      await go('workspace/' + x.recon.id)
      await p.locator('.view-0 .source-slice-canvas').waitFor()
      await button('重建').click()
      await button('快速重建').click()
      const canvas = p.locator('.business-model-viewer canvas:not(.bench-ruler)').first()
      await canvas.waitFor()
      await row.getByText(/快速蒙版/).waitFor()
      await p.locator('.bench-progress').waitFor({ state: 'hidden' })
      await tab('测量')
      await button('新增测量').click()
      await dialog.getByText('距离测量').click()
      await p.locator('.bench-hint').filter({ hasText: '请在模型表面选点' }).waitFor()
      const box = await canvas.boundingBox()
      for (const dx of [.38,.62]) {
        await p.mouse.click(box.x+box.width*dx, box.y+box.height/2)
        await p.waitForTimeout(200)
      }
      await row.getByText('距离测量').waitFor()
      const names = ['蒙版','模型','测量']
      const colors = {}, opacity = {}
      for (const name of names) {
        console.log('编辑', name)
        await tab(name)
        await more('重命名')
        await dialog.locator('input').first().fill('复核' + name)
        await confirm()
        await row.getByText('复核' + name, { exact: true }).waitFor()
        assert.equal((await data(name)).name, '复核' + name)
        await more('更改颜色', true)
        const panel = dialog.locator('.t-color-picker__panel')
        await panel.waitFor()
        if(name==='蒙版'){
          const format=panel.locator('input').first()
          for(const text of ['RGB','HSV','HEX']){
            await format.click()
            await p.locator('.t-select-option:visible').getByText(text,{exact:true}).click()
            await p.waitForTimeout(220)
            assert.equal(await format.inputValue(),text)
          }
          await dialog.screenshot({path:x.run.directory+'/dialog-color.png',animations:'disabled'})
          x.run.keep('dialog-color.png')
        }else {
          const previous=name==='模型'?'蒙版':'模型'
          const saved=dialog.getByRole('group',{name:'最近使用'}).locator('button').first()
          assert.equal(await saved.evaluate(el=>el.style.backgroundColor),colors[previous])
          assert(await dialog.getByRole('group',{name:'自定义颜色'}).locator('button').count()>=1)
        }
        const swatch = p.locator('.t-color-picker__swatches--item__inner:visible').nth(15 + names.indexOf(name))
        await swatch.hover()
        const rgb = colors[name] = await swatch.evaluate(el => el.style.backgroundColor)
        const hex = '#' + rgb.match(/\d+/g).map(n => (+n).toString(16).padStart(2, '0')).join('')
        await swatch.click()
        assert.equal((await dialog.locator('output').textContent()).toLowerCase(),hex)
        if(name==='蒙版'){
          await dialog.getByRole('button',{name:'添加到自定义颜色'}).click()
          await dialog.getByRole('button',{name:'恢复原色'}).click()
          await dialog.getByRole('group',{name:'自定义颜色'}).locator('button').first().click()
        }
        await dialog.locator('.t-dialog__header').click()
        await confirm()
        assert.equal((await data(name)).color.toLowerCase(), hex)
        await p.waitForFunction(expected => getComputedStyle(document.querySelector('.bench-row i')).backgroundColor === expected, rgb)
        console.log('重命名及颜色已保存', name, hex)
        if (name === '测量') continue
        await more(name === '蒙版' ? '蒙版透明度' : '模型透明度')
        const slider = dialog.locator('.t-slider')
        await slider.hover()
        const track = await slider.boundingBox()
        await checkOpacity(name, 28, () => p.mouse.click(track.x + track.width * .28, track.y + track.height / 2))
        const initial = await dialog.boundingBox()
        opacity[name] = await checkOpacity(name, 65, async () => {
          const bounds = await slider.boundingBox()
          await slider.locator('.t-slider__button-wrapper').first().hover()
          await p.mouse.down()
          await p.mouse.move(bounds.x + bounds.width * .65, bounds.y + bounds.height / 2, { steps: 12 })
          await p.mouse.up()
        })
        assert.deepEqual(await dialog.boundingBox(), initial)
        await dialog.locator('.t-dialog__close').click()
        await saved()
      }
      await p.reload()
      await canvas.waitFor()
      for (const name of names) {
        await tab(name)
        await row.getByText('复核' + name, { exact: true }).waitFor()
        assert.equal(await row.locator('i').evaluate(el => getComputedStyle(el).backgroundColor), colors[name])
        if (name !== '测量') {
          await row.click()
          await p.locator('.bench-fields').getByText('透明度 ' + opacity[name] + '%').waitFor()
        }
      }
      const download = p.waitForEvent('download')
      await more('导出测量结果')
      await button('开始导出').click()
      const csv=await download
      assert.equal(csv.suggestedFilename(),'复核测量.csv')
      assert((await readFile(await csv.path(),'utf8')).includes('复核测量'))
      await saved()
      await p.evaluate(()=>{
        window.showDirectoryPicker=async()=>window.testDirectory=await (await navigator.storage.getDirectory()).getDirectoryHandle('测量导出',{create:true})
      })
      await more('导出测量结果')
      await button('选择目录').click()
      await dialog.getByText('测量导出').waitFor()
      await button('开始导出').click()
      await dialog.waitFor({state:'hidden'})
      const savedCsv=await p.evaluate(async()=>await (await (await window.testDirectory.getFileHandle('复核测量.csv')).getFile()).text())
      assert(savedCsv.includes('复核测量'))
      console.log('测量 CSV 目录导出成功')
      await more('导出测量结果')
      await dialog.locator('.t-select').click()
      await p.getByText('JSON 数据 (.json)',{exact:true}).last().click()
      const [file] = await Promise.all([p.waitForEvent('download'),button('开始导出').click()])
      const item = JSON.parse(await readFile(await file.path(), 'utf8'))
      assert.equal(item.name, '复核测量')
      assert(item.value > 0)
      for (const name of ['测量', '蒙版', '模型']) {
        await tab(name)
        await more(name === '模型' ? '删除模型' : '删除')
        await dialog.getByText('复核' + name, { exact: false }).waitFor()
        await confirm()
        await row.waitFor({ state: 'detached' })
        assert.equal(await data(name), undefined)
        console.log('删除已保存', name)
      }
      assert.deepEqual(errors, [])
    } catch (error) {
      console.log(errors, (await p.locator('body').innerText()).slice(-500))
      throw error
    }
  } })
} finally { await browser.close() }
