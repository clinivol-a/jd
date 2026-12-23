// Local browser acceptance with the two designated synthetic archives. Set CLINIVOL_CT_PACKAGES.
import assert from 'node:assert/strict'
import { withMultiOrder } from '../helpers/ct1221.mjs'
import { canDesignStage } from '../../src/auth/designPermissions.mjs'
import { businessDay, dashboardCounts, leaderNotifications } from '../../src/leader/leaderRules.mjs'

const { chromium } = await import(process.env.CLINIVOL_QA_PLAYWRIGHT || 'playwright')
const browser = await chromium.launch({ args:['--enable-unsafe-swiftshader'] })
async function verify(x) {
  // The second order has both ZIPs but no other attachments, and no prefilled assignments.
  const id = x.noOtherId
  const read = () => x.call('leader','leader')
  const count = data => dashboardCounts(data.orders,data.tasks,data.asOf).unassigned
  const first = await read(), baseline = count(first)
  const order = first.orders.find(o => o.id === id)
  const index = await x.call('leader','imaging?orderId=' + id)
  const selectedSeriesIds = index.series.filter(s => ['A - Original Hole','C - Small Hole'].includes(s.name)).map(s => s.id)
  assert.equal(selectedSeriesIds.length,2)
  const today = businessDay(first.asOf)
  await x.call('leader','leader-command',{
    action:'review-order', id, version:order.version, result:'approved',
    confirmedDeliveryDate:new Date(Date.parse(today)+86400000*10).toISOString().slice(0,10),
    imagingAssetId:index.id, selectedSeriesIds,
  })

  const {p,c,go} = await x.browserClient(browser,'leader',{viewport:{width:1440,height:900},reducedMotion:'reduce'})
  const errors = []
  p.on('pageerror',e => errors.push(e.message))
  p.setDefaultTimeout(8000)
  const button = name => p.getByRole('button',{name,exact:true})
  const dialog = p.locator('.leader-order-assignment')
  const confirm = dialog.locator('.leader-command-buttons .t-button').filter({hasText:'确认分配'})
  const row = i => dialog.locator('.leader-assignment-row[data-stage="'+i+'"]')
  const owner = i => row(i).locator('input').first()
  const date = i => row(i).locator('input').nth(1)
  const reason = dialog.locator('label').filter({hasText:'分配调整原因'}).locator('input')
  const candidates = i => first.engineers.filter(e => canDesignStage({...e,status:e.status||'已启用'},i,order.hospitalId))
  const primary = candidates(0).find(e => e.id === x.roles.engineer)
  const alternate = candidates(0).find(e => e.id !== primary.id && e.id !== x.roles.cad)
  const cad = candidates(1).find(e => e.id === x.roles.cad)
  assert(primary && alternate && cad)
  async function choose(i,engineer) {
    await owner(i).click()
    const options = p.locator('.t-select-option:visible')
    await options.getByText(engineer.name,{exact:true}).waitFor()
    assert.deepEqual((await options.allTextContents()).map(name=>name.trim()).sort(),candidates(i).map(e => e.name).sort())
    await options.getByText(engineer.name,{exact:true}).click()
    await options.first().waitFor({state:'hidden'})
    assert.equal(await owner(i).inputValue(),engineer.name)
  }
  async function save(stages) {
    const reply = p.waitForResponse(r => r.url().endsWith('/leader-command') && r.request().method() === 'POST')
    await confirm.click()
    const res = await reply
    assert.equal(res.status(),200)
    const body = res.request().postDataJSON()
    assert.equal(body.action,'assign-order')
    assert.equal(body.id,id)
    assert.deepEqual(body.assignments.map(a=>a.id),stages)
    await p.getByText('任务分配已保存。',{exact:true}).first().waitFor()
    await dialog.waitFor({state:'hidden'})
  }
  async function check(expected,owners,dates) {
    const data = await read()
    const tasks = data.tasks.filter(t => t.orderId === id).sort((a,b)=>a.stage-b.stage)
    const pending = expected ? [tasks[0].id] : []
    assert.equal(count(data),baseline + expected)
    assert.deepEqual(tasks.filter(t=>t.assignmentPending).map(t=>t.id),pending)
    const notices = leaderNotifications(data.orders,data.tasks,data.events,data.asOf,data.actor.id)
    assert.deepEqual(notices.filter(n=>n.type==='pending-assignment' && n.orderId===id).map(n=>n.taskId),pending)
    assert.deepEqual(tasks.map(t=>t.assignee||null),[...owners,null,null])
    assert.deepEqual(tasks.map(t=>t.plannedDate||''),[...dates,'',''])
    assert(tasks.every(t=>t.status==='未开始'))
    assert(tasks[0].upstreamReady && tasks.slice(1).every(t=>!t.upstreamReady))
    await go('leader/home')
    await button('待分配任务 '+(baseline+expected)).waitFor()
    return tasks
  }
  async function open(owners,dates) {
    await go('leader/order/'+id)
    await p.locator('.leader-trial-stage').nth(3).waitFor()
    for (const [width,height] of [[1366,768],[1920,1080],[1440,900]]) {
      await p.setViewportSize({width,height})
      await p.evaluate(() => document.fonts.ready)
      const overflow = await p.locator('.leader-stage-trial .project-stages, .leader-trial-stage, .leader-trial-stage .project-stage-title, .leader-trial-stage .admin-stage-progress').evaluateAll(elements =>
        elements.filter(e=>e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+1).map(e=>[e.className,e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight]))
      assert.deepEqual(overflow,[], 'stage overflow at ' + width + ' ' + JSON.stringify(overflow))
    }
    await button('分配任务').click()
    await row(3).waitFor()
    for(let i=0;i<4;i++) {
      assert.equal(await owner(i).inputValue(), owners[i]?.name||'')
      assert.equal(await date(i).inputValue(), dates[i]||'')
    }
    assert(await confirm.evaluate(el=>el.matches(':disabled,.t-is-disabled,[aria-disabled=true]')))
  }
  try {
    const [a,b] = await check(1,[null,null],['',''])
    const home=p.locator('.leader-home-grid .dashboard-card').filter({hasText:'待分配任务'})
    const list=p.locator('.project-list-card')
    const headers=scope=>scope.locator('thead').first().locator('th').allTextContents()
    const expand=async scope=>{
      const tr=scope.locator('tbody tr').filter({hasText:order.businessNo}).first()
      await tr.locator('.leader-expand-button').click()
      const detail=scope.locator('.leader-task-rows').first()
      await detail.getByText('上游执行条件',{exact:true}).first().waitFor()
      assert.equal(await detail.locator('tbody tr').count(),4)
      return detail
    }
    const homeHeaders=await headers(home)
    assert(homeHeaders.includes('分配进度')&&homeHeaders.includes('创建时间'))
    const detail=await expand(home)
    await home.evaluate(el=>el.scrollIntoView({block:'center'}))
    const assignButton=detail.getByRole('button',{name:'分配任务'})
    const box=await assignButton.boundingBox()
    assert(box.x+box.width<=p.viewportSize().width)
    await home.screenshot({path:x.run.directory+'/schedule.png'})
    x.run.keep('schedule.png')
    await assignButton.click()
    await dialog.locator('[data-focus=true]').waitFor()
    for (const width of [600,880,1440]) {
      await p.setViewportSize({width,height:900})
      const bounds=await dialog.locator('[data-focus=true]').evaluate(el=>{
        const body=el.closest('.t-dialog__body'),box=body.getBoundingClientRect(),r=el.getBoundingClientRect()
        return {left:r.left-box.left,right:box.left+body.clientWidth-r.right,extra:body.scrollWidth-body.clientWidth,outline:getComputedStyle(el).outlineStyle}
      })
      assert.equal(bounds.outline,'none')
      assert(bounds.left>=-1&&bounds.right>=-1&&bounds.extra<=1,JSON.stringify({width,bounds}))
    }
    await dialog.locator('.t-dialog').screenshot({path:x.run.directory+'/assign.png'})
    x.run.keep('assign.png')
    await dialog.getByText('取消',{exact:true}).click()
    await dialog.waitFor({state:'hidden'})
    await home.getByText('查看全部',{exact:true}).click()
    await expand(list)
    assert.deepEqual(await headers(list),homeHeaders)
    await p.locator('.business-nav').getByText('任务调度',{exact:true}).click()
    await list.locator('.leader-task-rows').waitFor({state:'hidden'})
    await expand(list)
    assert.deepEqual(await headers(list),homeHeaders)
    const firstOrder=list.locator('tbody tr').first()
    assert((await firstOrder.innerText()).includes(order.businessNo))
    const secondPage=list.locator('.t-pagination__number').filter({hasText:/^2$/}).first()
    if(await secondPage.isVisible()){
      await secondPage.click()
      await p.locator('.business-nav').getByText('工作台',{exact:true}).click()
      await button('待分配任务 '+(baseline+1)).click()
      await expand(list)
      assert.deepEqual(await headers(list),homeHeaders)
    }
    await open([],[])
    await choose(0,primary)
    await choose(1,cad)
    await save([a.id,b.id])
    await check(0,[primary.id,cad.id],['',''])
    await open([primary,cad],[])
    await date(1).click()
    const currentDay = p.locator('.t-date-picker__cell--now:visible .t-date-picker__cell-inner')
    await currentDay.click()
    await currentDay.waitFor({state:'hidden'})
    assert.equal(await date(1).inputValue(),today)
    await save([b.id])
    await check(0,[primary.id,cad.id],['',today])
    await open([primary,cad],['',today])
    await choose(0,alternate)
    await confirm.click()
    await dialog.getByText('请填写分配调整原因。',{exact:true}).waitFor()
    await reason.fill('核对未开始任务的人员调整')
    await save([a.id])
    await check(0,[alternate.id,cad.id],['',today])
    await open([alternate,cad],['',today])
    await owner(0).hover()
    await row(0).locator('.t-input__suffix-clear:visible').click()
    await reason.fill('待组长重新确认三维重建负责人')
    await save([a.id])
    await check(1,[null,cad.id],['',today])
    await open([null,cad],['',today])
    await choose(0,primary)
    await save([a.id])
    await check(0,[primary.id,cad.id],['',today])
    assert.deepEqual(errors,[])
    console.log({partial:true,restored:true,onlyCadDate:today,changed:true,clear:true,pending:[1,0,0,0,1,0],widths:[1366,1440,1920],baseline})
  } catch(error) {
    console.error(errors,(await p.locator('body').innerText()).slice(-310))
    throw error
  } finally {await c.close()}
}
try {await withMultiOrder(verify)} finally {await browser.close()}
