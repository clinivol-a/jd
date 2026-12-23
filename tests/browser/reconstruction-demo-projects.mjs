// Run against the local 5278 UI. withCtOrder routes every API request to a
// disposable service and browser profile. No uploaded CT or business order.
import assert from 'node:assert/strict'
import {withCtOrder} from './reconstruction-ct-20261214.mjs'

const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const projects=[
  ...Array.from({length:8},(_,i)=>['CV26110'+(2-i%2)+'-0'+(301+i),'P'+(301+i)+'-1']),
  ['CV260910-0184','001'],['CV260908-0172','002'],['CV260907-0168','003'],
  ['CV261019-0211','004'],['CV261020-0226','006']
]
const editedName='隔离测试蒙版'

await withCtOrder(async x=>{
  const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
  try {
    const {p,c,go,call}=await x.browserClient(browser,'designer',{viewport:{width:1840,height:1150}})
    await c.routeWebSocket('ws://127.0.0.1:5278/**',()=>{})
    // Fix the dashboard's default quarter to the sample dates.
    await p.clock.setFixedTime(new Date('2026-12-23T04:00:00Z'))
    p.setDefaultTimeout(30000)
    const errors=[]
    p.on('pageerror',err=>errors.push(err.message))
    p.on('response',res=>{
      if(res.status()>=400&&res.url().includes('/api/'))errors.push(res.status()+' '+new URL(res.url()).pathname)
    })
    const button=(name,root=p)=>root.getByRole('button',{name,exact:true}).first()
    const dialog=p.locator('.t-dialog:visible').last()
    const preview=()=>dialog.locator('[data-preview-ready=true]').waitFor()
    const mode=name=>button(name,p.locator('.workspace-mode-group')).click()
    async function tool(name) {
      const inline=button(name,p.locator('.reconstruction-tool-slot[data-hidden=false]'))
      if(await inline.isVisible())return inline.click()
      await p.locator('.toolbar-more').click()
      await button(name,p.locator('.reconstruction-more:visible')).click()
    }
    async function confirm(name) {
      await button(name,dialog.locator('.t-dialog__footer')).click()
      await dialog.waitFor({state:'hidden'})
    }
    async function checkDialog(name) {
      await tool(name)
      await dialog.locator('.t-dialog__header').filter({hasText:name}).waitFor()
      const hint=dialog.locator('.reconstruction-dialog-hint')
      await hint.waitFor()
      assert((await hint.innerText()).trim())
      if(name==='组织图像'){
        assert.deepEqual(await hint.evaluate(el=>[
          getComputedStyle(el.parentElement).paddingTop,
          getComputedStyle(el).marginBottom,
          getComputedStyle(el.nextElementSibling).paddingTop
        ]),['8px','16px','0px'])
      }
      await confirm('取消')
    }
    async function checkTools() {
      await tool('阈值分割')
      await dialog.locator('.bench-distribution').waitFor()
      assert.equal(await dialog.locator('.cv-professional-number').count(),2)
      await preview()
      await confirm('取消')
      await tool('区域生长')
      await dialog.locator('.bench-seed').getByText('待选取').waitFor()
      await dialog.locator('.t-dialog__footer .t-button--theme-primary.t-is-disabled').waitFor()
      // The synthetic phantom has a 300 HU cylinder at (76,60) on the middle axial slice.
      const pick=async (canvas,x,y)=>{
        const box=await canvas.boundingBox()
        await canvas.click({position:{x:(x+.5)*box.width/128,y:(y+.5)*box.height/128}})
      }
      await pick(p.locator('.view-0 .source-slice-canvas'),76,60)
      await preview()
      await confirm('取消')
      await mode('视图')
      await checkDialog('快速定位')
      await checkDialog('蒙版体积与统计')
      await mode('图像')
      await checkDialog('组织图像')
      await mode('文件')
      await checkDialog('新 DICOM 项目')
      await checkDialog('历史文件')
      await mode('重建')
      await tool('AI 辅助分割')
      const canvas=dialog.locator('.mask-workbench-frame canvas')
      await p.waitForFunction(()=>document.querySelector('.mask-workbench-frame canvas')?.style.cursor==='crosshair')
      await pick(canvas,76,60)
      await dialog.getByText('背景 0',{exact:true}).click()
      await pick(canvas,2,2)
      await button('计算预览',dialog).click()
      await dialog.locator('.t-dialog__footer .t-button--theme-primary:not(.t-is-disabled)').waitFor()
      await confirm('取消')
      await checkDialog('AI 分割')
      await checkDialog('骨骼重建')
      await tool('Mesh 编辑')
      const mesh=p.locator('.mesh-full:visible')
      await mesh.locator('.mesh-content').waitFor()
      assert.equal(await mesh.locator('.reconstruction-dialog-hint').count(),0)
      assert.equal(await mesh.evaluate(el=>el.querySelector('.mesh-content').getBoundingClientRect().top -
        el.querySelector('.t-dialog__header').getBoundingClientRect().bottom),0)
      await button('光滑操作',mesh).click()
      await button('下一步',mesh).click()
      await dialog.locator('.t-dialog__header').filter({hasText:'光滑操作'}).waitFor()
      await preview()
      await confirm('确定')
    }

    const status=id=>call('reconstruction-status?taskId='+id)
    const ids=new Set()
    const baseline=x.business()
    async function open([order,task],path='projects') {
      await go(path==='home'?'home':'projects')
      if(path==='tasks')await p.getByText('任务视角',{exact:true}).first().click()
      const row=p.locator('.project-data-table tr').filter({hasText:order})
      if(path==='detail')await button('查看详情',row).click()
      const root=path==='detail'?p.locator('#project-stage-'+task):row
      const [res]=await Promise.all([
        p.waitForResponse(r=>r.url().endsWith('/reconstruction-project-demo')&&r.request().postDataJSON().parentTaskId===task),
        (async()=>{
          await button('进入重建',root).click()
          const save=button('保存并切换')
          await save.or(p.locator('.workspace-shell')).first().waitFor()
          if(await save.isVisible())await save.click()
        })()
      ])
      const project=await res.json()
      assert(res.ok()&&project.demo,project.error||order)
      assert.match(project.id,/^CVP-/)
      await p.locator('.view-0 .source-slice-canvas').waitFor()
      await p.locator('.bench[aria-label="对象管理"]').waitFor()
      assert.deepEqual(await p.locator('.bench-tabs [role=tab]').allTextContents(),['蒙版','模型','测量'])
      await p.locator('[data-working-model]').waitFor()
      assert.equal(await button('提交审核').isEnabled(),false)
      assert.match(await p.locator('.workspace-status').innerText(),/48 张/)
      assert.match(await p.locator('.view-0').innerText(),/128 × 128/)
      assert.doesNotMatch(await p.locator('.workspace-shell').innerText(),/演示|体验重建|专业处理能力待接入/)
      assert.match(await p.locator('.workspace-status').innerText(),/合成 CT/)
      return project.id
    }

    for(const [i,sample] of projects.entries()) {
      const id=await open(sample,i===0?'home':i===1?'detail':'projects')
      assert(!ids.has(id),'不同任务复用了同一个工程')
      ids.add(id)
      const state=await status(id)
      assert.equal(state.masks.length,1)
      assert.equal(state.models.length,1)
      assert(state.masks[0].reconstruction.mask.voxels>0)
      await mode('分割')
      await tool('新建蒙版')
      await preview()
      if(i===0) {
        await dialog.locator('input').first().fill(editedName)
        await confirm('确定')
        await p.locator('.bench-layer-name').filter({hasText:editedName}).waitFor()
        assert.equal((await status(id)).masks.length,2)
        await checkTools()
        assert.equal((await status(id)).models.length,2)
        await mode('文件')
        const [saved]=await Promise.all([
          p.waitForResponse(r=>r.url().endsWith('/reconstruction-project-save')&&r.request().postDataJSON().taskId===id),
          tool('保存项目')
        ])
        assert(saved.ok()&&(await saved.json()).savedAt)
      }else await confirm('取消')
      console.log(sample.join(' '),'合成 CT、模型、新建蒙版预览通过')
    }
    const first=await open(projects[0],'tasks')
    assert.equal(first,[...ids][0])
    await p.locator('.bench-tabs').getByRole('tab',{name:'蒙版'}).click()
    await p.locator('.bench-layer-name').filter({hasText:editedName}).waitFor()
    const restored=await status(first)
    assert.equal(restored.masks.length,2)
    assert.equal(restored.models.length,2)
    // Hold just the first request so even a fast local CT job shows the overlay.
    await mode('重建')
    let release
    const gate=new Promise(resolve=>{release=resolve})
    await p.route('**/reconstruction-mask',async route=>{
      await gate
      await route.fallback()
    })
    const loading=p.locator('.quick-reconstruction-loading')
    try {
      await tool('快速重建')
      await loading.waitFor()
      assert.match(await loading.innerText(),/正在快速重建/)
      assert.equal(await p.locator('.bench-progress').count(),0)
      const box=await loading.boundingBox(),screen=p.viewportSize()
      assert(Math.abs(box.x+box.width/2-screen.width/2)<1)
      assert(Math.abs(box.y+box.height/2-screen.height/2)<1)
    } finally { release() }
    await loading.waitFor({state:'hidden'})
    assert.equal((await status(first)).models.length,3)
    assert.deepEqual(x.business(),baseline)
    assert.deepEqual(errors,[])
    console.log(ids.size,'个演示工程独立，弹窗、区域生长、AI 辅助预览、Mesh 光滑、保存恢复和业务隔离通过')
  } finally {
    await browser.close()
  }
},{
  source:{},
  async customCreate(client,shared) {
    client.roles.designer='chen-yu'
    await client.login('designer')
    return {business() {
      shared.reload()
      const {orders,tasks,artifacts}=shared.state
      return structuredClone({orders,tasks,artifacts})
    }}
  }
})
