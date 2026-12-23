import assert from 'node:assert/strict'
import {join} from 'node:path'
import {withMultiOrder} from '../helpers/ct1221.mjs'
const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
try {
  await withMultiOrder(()=>{},{bench:async x=>{
    const {p,go,c}=await x.browserClient(browser,'engineer',{viewport:{width:1280,height:610}})
    await c.routeWebSocket('ws://127.0.0.1:5278/**',()=>{})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    const dialog=p.locator('.bench-dialog .t-dialog:visible'),rows=p.locator('.bench-row')
    const click=(label,root=p)=>root.getByRole('button',{name:label,exact:true}).first().click()
    const open=async label=>{
      await rows.first().click({button:'right'})
      await p.locator('.bench-layer-menu').getByRole('menuitem',{name:label,exact:true}).click()
      await dialog.waitFor()
    }
    const close=async(label='取消')=>{
      await click(label,dialog)
      await dialog.waitFor({state:'hidden'})
    }
    const ready=()=>dialog.locator('[data-preview-ready=true]').waitFor()
    const num=async(i,n)=>{
      const el=dialog.locator('.cv-professional-number input').nth(i)
      await el.focus() // TDesign removes trailing decimal zeros on focus.
      await el.fill(String(n))
      await el.blur()
    }
    const snap=async file=>{
      await p.mouse.move(5,5)
      await p.waitForTimeout(350)
      const name='dialog-'+file+'.png'
      await dialog.screenshot({path:join(x.run.directory,name),animations:'disabled'})
      x.run.keep(name)
      const ok=await dialog.evaluate(el=>{
        const r=el.getBoundingClientRect()
        return r.bottom<=innerHeight+1&&r.top>=0&&[...el.querySelectorAll('.bench-form,.t-dialog__body')].every(e=>e.scrollWidth<=e.clientWidth+1)
      })
      assert(ok,name)
      console.log(file)
    }
    p.setDefaultTimeout(12000)
    try{
      await go('workspace/'+x.recon.id)
      await p.locator('.view-0 .source-slice-canvas').waitFor()
      await click('新增蒙版')
      await ready()
      await close('确定')
      await open('计算零件')
      await snap('calculate')
      await close('确定')
      await p.locator('[data-working-model]').waitFor()
      await open('移动')
      await num(0,2)
      await num(1,-3)
      await num(2,1)
      await ready()
      await snap('move')
      await click('重置',dialog)
      await dialog.locator('.t-dialog__footer .t-button--theme-primary.t-is-disabled').waitFor()
      await num(0,2)
      await num(1,-3)
      await ready()
      await close('确定')
      await rows.nth(1).waitFor()
      const {models}=await x.status()
      const moved=models.find(m=>m.reconstruction.method==='移动'),base=models.find(m=>m.reconstruction.method==='compute')
      assert.deepEqual(moved.reconstruction.operation.vector,[2,-3,0])
      moved.reconstruction.bounds[0].forEach((n,i)=>assert(Math.abs(n-base.reconstruction.bounds[0][i]-[2,-3,0][i])<.001))
      for(const [label,file] of [['旋转','rotate'],['重新缩放','scale'],['镜像操作','mirror'],['光滑操作','smooth'],['减面操作','simplify'],['包裹操作','wrap'],['编辑轮廓','contour'],['3D 布尔操作','boolean']]){
        await open(label)
        if(file==='rotate')await num(2,15)
        if(file==='scale'){
          await num(0,1.2)
          assert.equal(Number(await dialog.locator('.cv-professional-number input').nth(4).inputValue()),1.2)
        }
        if(file==='smooth')await num(1,.5)
        if(file==='simplify')await dialog.getByText('公差',{exact:true}).click()
        await ready()
        await snap(file)
        await close()
      }
      // Exercise real directory handles with an isolated browser-owned directory,
      // substituting only the OS picker so no user files are read or written.
      await p.evaluate(()=>{
        window.showDirectoryPicker=async()=>window.testDirectory=await (await navigator.storage.getDirectory()).getDirectoryHandle('本地导出',{create:true})
      })
      const files=()=>p.evaluate(async()=>{
        const list=[]
        for await(const file of window.testDirectory.values()){
          const data=await (await file.getFile()).arrayBuffer()
          if(file.name.endsWith('.stl')&&84+50*new DataView(data).getUint32(80,true)!==data.byteLength)throw Error(file.name)
          list.push(file.name)
        }
        return list
      })
      const folder=async()=>{
        await click('选择目录',dialog)
        await dialog.getByText('本地导出').waitFor()
      }
      await open('导出 STL')
      await folder()
      await snap('single-stl')
      await close('开始导出')
      assert.equal((await files()).length,1)
      await rows.first().click()
      await rows.nth(1).click({modifiers:['Shift']})
      await open('批量导出 STL')
      await folder()
      await p.locator('.t-message:visible').first().waitFor({state:'hidden'})
      await snap('multi-stl')
      await close('开始导出')
      const results=await files()
      assert.equal(results.length,3)
      assert(results.some(name=>name.endsWith('_2.stl')))
      console.log('directory STL writes and conflict handling',results)
      await rows.first().click()
      await rows.nth(1).click({modifiers:['Shift']})
      await open('批量导出 STL')
      const [zip]=await Promise.all([p.waitForEvent('download'),close('开始导出')])
      assert(zip.suggestedFilename().endsWith('.zip'))
      assert.deepEqual(errors,[])
      console.log('geometry dialogs passed')
    }catch(err){
      console.log((await p.locator('body').innerText()).slice(-390))
      throw err
    }
  }})
}finally{await browser.close()}
