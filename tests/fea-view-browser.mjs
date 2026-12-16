// Standalone viewport exercise. Synthetic block, actual Gmsh/elasticity worker, no case or account.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { createArtifactManager } from '../scripts/local-artifacts.mjs'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const positions = [0, 0, 0, 30, 0, 0, 30, 12, 0, 0, 12, 0, 0, 0, 12, 30, 0, 12, 30, 12, 12, 0, 12, 12]
const indices = [
  0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 4, 5, 6, 4, 6, 7, 0, 3, 2, 0, 2, 1,
]
const object = {
  objectId: 'part',
  fileId: 'cid',
  fileHash: 'a'.repeat(64),
  name: '非临床标准试件',
  model: { positions, indices },
}
const config = {
  objectId: 'part',
  solver: 'direct',
  size: 3,
  material: { name: '测试材料', E: 10000, nu: 0.3 },
  loads: [{ id: 'l', name: '表面力', type: 'force', direction: [0, 0, -1], value: 100, faces: [2, 3] }],
  supports: [{ id: 's', name: '固定约束', faces: [0, 1] }],
  name: '标准试件',
  purpose: '单元测试',
  notes: '',
}
const app = await build({
  stdin: {
    contents: `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import 'tdesign-react/es/style/index.css'
    import './src/design-system/tokens.css'
    import './src/review/review.css'
    import FeaViewport from './src/fea/FeaViewport'
    const root=createRoot(document.getElementById('root'))
    let props={onFaces:faces=>window.update({faces}),onObject:id=>window.selected=id,onHit:hit=>window.lastHit=hit}
    window.update=patch=>{
      props={...props,...patch}
      window.current=props
      root.render(<FeaViewport {...props}/>)
    }`,
    loader: 'tsx',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: 'iife',
  outdir: 'unused',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'silent',
  loader: { '.woff': 'dataurl', '.woff2': 'dataurl', '.png': 'dataurl', '.svg': 'dataurl' },
})
const near = (actual, expected, tolerance = 1e-5) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`)

await createArtifactManager().withRun('fea-view', async (run) => {
  function worker(action, payload = {}) {
    const input = join(run.directory, 'input.json'),
      output = join(run.directory, action + '.json')
    writeFileSync(input, JSON.stringify({ action, object, config, ...payload }))
    execFileSync(
      process.env.CV_FEA_PYTHON ||
        (process.platform === 'win32' ? '.local/fea-python/Scripts/python.exe' : '.local/fea-python/bin/python3'),
      ['-B', 'server/fea/worker.py', input, output],
      { stdio: 'inherit' },
    )
    return JSON.parse(readFileSync(output, 'utf8'))
  }
  const { mesh } = worker('mesh')
  const { solution } = worker('solve', { mesh })
  assert.ok(mesh.elements.length && solution.maxDisplacement > 0)
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 660 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    await page.setContent('<style>body{margin:0} #root{height:100vh; width:100vw}</style><div id="root"></div>')
    await page.addStyleTag({ content: app.outputFiles.find((o) => o.path.endsWith('.css')).text })
    await page.addScriptTag({ content: app.outputFiles.find((o) => o.path.endsWith('.js')).text })
    const frame = () =>
      page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    const set = async (patch) => {
      await page.evaluate((p) => window.update(p), patch)
      await frame()
    }
    const capture = async (name) => {
      if (!process.env.CLINIVOL_FEA_CAPTURE) return
      await page.screenshot({ path: join(run.directory, name + '.png') })
      run.keep(name + '.png')
    }
    const click = async (x, y) => {
      await page.mouse.click(x, y)
      await frame()
    }
    const read = () => page.evaluate(() => window.lastHit)
    const faces = () => page.evaluate(() => window.current.faces)
    const rotation = () => page.locator('.cv-viewcube').getAttribute('data-quaternion')
    const drag = async (button) => {
      await page.mouse.move(430, 320)
      await page.mouse.down({ button })
      await page.mouse.move(485, 345, { steps: 3 })
      await page.mouse.up({ button })
      await frame()
    }
    const pixel = (x, y) =>
      page.locator('.fea-view-canvas canvas').evaluate(
        (c, [x, y]) => {
          const ctx = document.createElement('canvas').getContext('2d')
          ctx.drawImage(c, x, y, 1, 1, 0, 0, 1, 1)
          return [...ctx.getImageData(0, 0, 1, 1).data]
        },
        [x, y],
      )
    await set({
      objects: [object],
      hidden: [],
      config,
      mesh,
      solution,
      faces: [],
      tool: 'select',
      projection: 'orthographic',
      deform: 0,
      showBC: true,
      display: 'geometry',
    })
    assert.deepEqual(errors, [])
    await page.waitForSelector('.fea-view-canvas canvas')
    await capture('conditions')
    await click(435, 342)
    assert.equal(await page.evaluate(() => window.selected), 'part')
    const initial = await rotation()
    await drag('right')
    assert.notEqual(await rotation(), initial)
    await drag('middle')
    await page.mouse.wheel(0, -120)
    await frame()
    await set({ command: { seq: 1, key: 'fit' }, display: 'mesh' })
    await set({ command: { seq: 2, key: 'iso' } })
    await capture('mesh')
    await page.locator('[data-face="前"]').click()
    await frame()
    await set({ tool: 'region', display: 'geometry', showBC: false })
    const plain = await pixel(400, 320)
    await page.mouse.move(400, 320)
    await frame()
    assert.notDeepEqual(await pixel(400, 320), plain)
    assert.deepEqual(await faces(), [])
    await page.mouse.move(60, 60)
    await frame()
    assert.deepEqual(await pixel(400, 320), plain)
    await click(400, 320)
    assert.deepEqual(await faces(), [4, 5])
    await click(400, 320)
    assert.deepEqual(await faces(), [])
    await set({ tool: 'face' })
    await click(400, 320)
    assert.deepEqual(await faces(), [5])
    await set({ tool: 'distance', faces: [] })
    await click(450, 330)
    await click(510, 330)
    near((await read()).value, (60 * Math.hypot(30, 12, 12) * 1.24) / 660)
    assert.equal((await read()).unit, 'mm')
    await set({ tool: 'angle' })
    await click(460, 330)
    await click(490, 330)
    await click(490, 360)
    near((await read()).value, 90)
    await set({ command: { seq: 3, key: 'clear' } })
    assert.equal(await page.locator('.fea-view-reading').count(), 0)
    await click(64, 75)
    await page.waitForSelector('.fea-view-error')
    await set({ display: 'stress', tool: 'probe' })
    const legend = page.locator('.fea-legend')
    const x = 488,
      y = 335
    for (const display of ['stress', 'displacement']) {
      await set({ display })
      const stress = display === 'stress'
      const [min, max] = stress
        ? [solution.minStress, solution.maxStress]
        : [solution.minDisplacement, solution.maxDisplacement]
      near(Number(await legend.getAttribute('data-max')), max)
      near(Number(await legend.getAttribute('data-min')), min)
      await capture(display)
      await click(x, y)
      const hit = await read()
      assert.equal(hit.unit, stress ? 'MPa' : 'mm')
      near(hit.point[1], 0)
      assert.ok(hit.value >= min && hit.value <= max)
      if (stress) assert.ok(solution.stress.includes(hit.value))
      // Independently check an actual WebGL pixel against the displayed quantitative ramp.
      const colors = ['313695', '4575b4', '74add1', 'fee090', 'fdae61', 'f46d43', 'a50026'].map((hex) =>
        hex.match(/../g).map((n) => parseInt(n, 16)),
      )
      const v = (6 * (hit.value - min)) / (max - min),
        i = Math.min(Math.floor(v), 5)
      const color = await pixel(x, y)
      for (let k = 0; k < 3; k++) near(color[k], colors[i][k] + (v - i) * (colors[i + 1][k] - colors[i][k]), 4)
      assert.equal(color[3], 255)
      assert.deepEqual(errors, [])
    }
    await set({ deform: 50, projection: 'perspective' })
    assert.match(await legend.textContent(), /变形 × 50/)
    await page.evaluate(() =>
      window.update({
        review: {
          placing: true,
          marks: [],
          focusRequest: 0,
          onPick: (anchor) => (window.anchor = anchor),
          onSelect: (id) => (window.pin = id),
        },
      }),
    )
    await frame()
    await click(x, y)
    const anchor = await page.evaluate(() => window.anchor)
    assert.equal(anchor.feaField, 'displacement')
    assert.equal(anchor.objectFileHash, object.fileHash)
    assert.ok([4, 5].includes(anchor.face))
    near(anchor.point[1], 0)
    near(
      anchor.barycentric.reduce((a, b) => a + b),
      1,
    )
    assert.equal(anchor.cameraView.projection, 'perspective')
    await page.evaluate(() =>
      window.update({
        review: {
          ...window.current.review,
          placing: false,
          marks: [{ id: 'a', label: 'A', status: '待修改', anchor: window.anchor }],
        },
      }),
    )
    await frame()
    await drag('right')
    await page.evaluate(() => window.update({ review: { ...window.current.review, selectedId: 'a', focusRequest: 1 } }))
    await frame()
    const pin = page.locator('.review-marker')
    const bounds = await pin.boundingBox()
    near(bounds.x + bounds.width / 2, x, 1)
    near(bounds.y + bounds.height / 2, y, 1)
    await capture('annotation')
    await pin.click()
    assert.equal(await page.evaluate(() => window.pin), 'a')
    await set({ hidden: ['part'] })
    assert.equal(await pin.count(), 0)
    assert.equal(await legend.count(), 0)
    await set({ hidden: [], solution: null })
    assert.equal(await legend.count(), 0)
    assert.deepEqual(errors, [])
    console.log('FEA viewport checks passed', {
      tetrahedra: mesh.elements.length / 4,
      maxStress: solution.maxStress,
      maxDisplacement: solution.maxDisplacement,
    })
  } finally {
    await browser.close()
  }
})
