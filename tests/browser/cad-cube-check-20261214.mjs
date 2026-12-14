import {Quaternion, Vector3} from 'three'

// Run inside the existing CAD QA session with a visible, non-empty model.
export async function checkCube(p, check, shot) {
  const viewport = p.locator('.cad-viewport:visible')
  const cube = viewport.locator('.cad-view-cube')
  const canvas = viewport.locator('.cad-webgl-host canvas')
  const viewMenu = p.locator('.cad-medical-common:visible').getByRole('button', {name: '视图', exact: true})
  const orientation = async () => new Quaternion(...(await cube.getAttribute('data-quaternion')).split(',').map(Number)).normalize()
  const settle = async () => {
    // The animation takes 240 ms. Allow React to paint its last update even on software WebGL.
    await p.waitForTimeout(270)
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    return orientation()
  }
  const menu = async label => {
    await viewMenu.click()
    await p.locator('.t-dropdown__item:visible').filter({hasText: new RegExp('^' + label + '$')}).click()
    return settle()
  }
  const turn = async (action, shift = false, times = 1) => {
    const button = cube.locator('button.cv-cube-' + action)
    for (let i = 0; i < times; i++) await button.click({modifiers: shift ? ['Shift'] : []})
    return settle()
  }
  const projection = () => viewport.getAttribute('data-projection')
  const capture = async name => {
    await p.mouse.move(16, 12)
    await shot(name)
  }
  // ViewCube exposes world → camera orientation. Track a point on the right
  // or front of the model, measured relative to the starting screen axes.
  const project = (point, from, to) => new Vector3(...point).applyQuaternion(from.clone().invert()).applyQuaternion(to)
  const aligned = (q, normal) => new Vector3(...normal).normalize().applyQuaternion(q).z > .999999
  const faces = {前:[0,0,1], 后:[0,0,-1], 左:[-1,0,0], 右:[1,0,0], 上:[0,1,0], 下:[0,-1,0]}
  for (const [mode, label, start] of [['orthographic','正交','前视图'], ['perspective','透视','等轴测']]) {
    if (await projection() !== mode) await menu('透视视图.*')
    const initial = await menu(start)
    check(label + ' B 区切换投影和' + start, await projection() === mode && aligned(initial, start === '前视图' ? faces.前 : [1,1,1]))
    await menu('适配全部可见模型')
    if (mode === 'orthographic') await capture('cube-front')
    for (const [action, reverse, sign, direction] of [['roll-left','roll-right',1,'逆时针'], ['roll-right','roll-left',-1,'顺时针']]) {
      const marker = project([1,0,0], initial, await turn(action, true))
      check(label + ' ' + direction + ' 90°', sign * marker.y > .999999)
      if (mode === 'orthographic') await capture('cube-' + action + '-90')
      check(label + ' ' + direction + ' 后反向恢复', initial.angleTo(await turn(reverse, true)) < .001)
    }
    check(label + ' 连点四次 90° 复原', initial.angleTo(await turn('roll-left', true, 4)) < .001)
    for (const [action, axis, sign] of [['left','x',-1], ['right','x',1], ['up','y',1], ['down','y',-1]]) {
      const before = await orientation()
      const marker = project([0,0,1], before, await turn(action))
      check(label + ' 三角 ' + action + ' 移动 15°', Math.abs(marker[axis] - sign * Math.sin(Math.PI / 12)) < .001 && Math.abs(marker.z - Math.cos(Math.PI / 12)) < .001)
    }
    check(label + ' 四个三角操作后复原', initial.angleTo(await orientation()) < .001)
    for (const [name, normal] of Object.entries(faces)) {
      const target = await menu(name + '视图')
      const offAxis = await turn('right')
      await cube.locator('.cv-cube-face[data-face="' + name + '"] .cv-cube-panel').click()
      const restored = await settle()
      check(label + ' 点击' + name + '面恢复标准方向', aligned(restored, normal) && target.angleTo(offAxis) > .2 && target.angleTo(restored) < .001)
    }
  }

  await menu('透视视图.*')
  const front = await menu('前视图')
  await menu('适配全部可见模型')
  const {x, y, width, height} = await canvas.boundingBox()
  const drag = async button => {
    await p.mouse.move(x + width / 2, y + height / 2)
    await p.mouse.down({button})
    await p.mouse.move(x + width / 2 + 36, y + height / 2 + 16, {steps: 6})
    await p.mouse.up({button})
    return settle()
  }
  // Measure the drawn model itself, excluding DOM overlays such as the ruler.
  const footprint = () => canvas.evaluate(el => {
    const raster = document.createElement('canvas')
    const w = raster.width = Math.round(el.clientWidth / 2)
    const h = raster.height = Math.round(el.clientHeight / 2)
    const ctx = raster.getContext('2d')
    ctx.drawImage(el, 0, 0, w, h)
    const pixels = ctx.getImageData(0, 0, w, h).data
    let area = 0, sum = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.abs(pixels[i] - pixels[0]) + Math.abs(pixels[i+1] - pixels[1]) + Math.abs(pixels[i+2] - pixels[2]) < 30) continue
      area++
      sum += (i / 4) % w
    }
    return {area, x: sum / area}
  })
  const original = await footprint()
  const panned = await drag('middle')
  check('中键右拖，画面右移且朝向不变', (await footprint()).x > original.x + 2 && front.angleTo(panned) < .001)
  await p.mouse.wheel(0, -220)
  const zoomed = await settle()
  check('滚轮放大模型且朝向不变', original.area > 0 && (await footprint()).area > original.area * 1.02 && front.angleTo(zoomed) < .001)
  check('右键拖动旋转且不弹出菜单', front.angleTo(await drag('right')) > .01 && !await p.locator('.cad-context-menu').isVisible())
  await menu('前视图')
  await menu('适配全部可见模型')
  check('B 区恢复正交前视图', await projection() === 'orthographic' && front.angleTo(await orientation()) < .001)
}
