// Opt-in integration. Downloads only the selected, hash-checked public CT.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {createArtifactManager} from '../../scripts/local-artifacts.mjs'
import {organModels,organPython,organWeights} from '../../server/imaging/organModels.mjs'
import {withCtOrder} from './reconstruction-ct-20261214.mjs'

const catalog=organModels({modality:'CT'})
assert.equal(new Set(catalog.map(m=>m.target)).size,10,'请先执行 pnpm run imaging:organs')
assert.equal(new Set(catalog.map(m=>m.value)).size,catalog.length)
assert.deepEqual(organModels({modality:'MR'}),[])
await createArtifactManager().withRun('organ-ct-fixture',async run=>{
 const script='tests/reconstruction-organ-inference.py'
 const chest=process.argv.includes('--chest')
 if(!chest)execFileSync('curl',['-fsSL','--max-time','90','https://raw.githubusercontent.com/wasserth/TotalSegmentator/master/tests/reference_files/example_ct.nii.gz','-o',join(run.directory,'example_ct.nii.gz')])
 if(process.argv.includes('--weights')||chest){
  if(chest)execFileSync('curl',['-fsSL','--max-time','180','https://github.com/Slicer/SlicerTestingData/releases/download/SHA256/4507b664690840abb6cb9af2d919377ffc4ef75b167cb6fd0f747befdb12e38e','-o',join(run.directory,'chest.nrrd')])
  const targets=chest?[['pulmonary',false],['airways',false]]:[['liver',true],['body',false],['liver',false]]
  for(const [id,fast] of targets){
   const {task,labels}=catalog.find(m=>m.value==='total:'+id)
   execFileSync(organPython,[script,run.directory,JSON.stringify({task,labels,fast}),id+(fast?'-fast':'')],{
    env:{...process.env,TOTALSEG_WEIGHTS_PATH:organWeights},stdio:'inherit',timeout:900000})
  }
  return
 }
 execFileSync(organPython,[script,run.directory,'--dicom'])
 process.env.CLINIVOL_QA_CT_ZIP=join(run.directory,'reference.zip')
 const {chromium}=await import(process.env.CLINIVOL_QA_PLAYWRIGHT||'playwright')
 const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']})
 try{
  await withCtOrder(async x=>{
   const {p,go,c}=await x.browserClient(browser,'engineer',{viewport:{width:1680,height:930}})
   await c.routeWebSocket(/^ws:\/\/127\.0\.0\.1:5278\//,()=>{})
   await c.route('**/api/admin/business/reconstruction-mask',async route=>{
    const response=await route.fetch({url:x.api+'/api/admin/business/reconstruction-mask',timeout:920000,maxRedirects:0})
    await route.fulfill({response})
   })
   const input={...x.input,library:true,revision:0}
   const send=(data,code=200)=>x.call('engineer','reconstruction-mask',{...input,...data},code)
   const {pretrained}=await send({mode:'models'})
   assert.deepEqual(pretrained.filter(m=>/^(total|fennec):/.test(m.value)).map(m=>m.value),catalog.map(m=>m.value))
   await send({mode:'preview',tool:'ai',modelId:'fennec:missing',resolution:1.5},422)
   await send({mode:'preview',tool:'ai',modelId:'fennec:foot',resolution:3},422)
   assert(pretrained.every(m=>!m.files&&!m.path&&!m.labels))
   await send({mode:'preview',tool:'ai',modelId:'total:missing',resolution:3},422)
   await send({mode:'preview',tool:'ai',modelId:'total:airways',resolution:3},422)
   await send({mode:'apply',tool:'ai',modelId:'total:liver',resolution:3,previewId:'invalid'},409)
   // A browser route.fetch proxy keeps a separate request alive after an abort.
   // Verify cancellation directly against the isolated server's HTTP connection.
   const abort=new AbortController()
   const cookie=(await c.cookies(x.origin)).map(({name,value})=>name+'='+value).join('; ')
   const request=fetch(x.api+'/api/admin/business/reconstruction-mask',{
    method:'POST',headers:{cookie,Origin:x.origin,'X-CliniVol-Request':'1','Content-Type':'application/json'},
    body:JSON.stringify({...input,mode:'preview',tool:'ai',modelId:'total:liver',resolution:3}),signal:abort.signal
   })
   const invalid=code=>send({mode:'preview',tool:'ai',modelId:'total:missing',resolution:3},code)
   try{
    await new Promise(resolve=>setTimeout(resolve,400))
    await invalid(429)
    assert.equal((await send({mode:'models'})).pretrained.length,pretrained.length)
   }finally{
    abort.abort()
    await assert.rejects(request,{name:'AbortError'})
   }
   await new Promise(resolve=>setTimeout(resolve,800))
   await invalid(422)
   assert.equal((await x.status()).masks.length,0)
   console.log('Cancelled inference released the worker without creating a mask')
   const button=(root,name)=>root.getByRole('button',{name,exact:true})
   const dialog=p.locator('.t-dialog:visible').last()
   const wait=mode=>p.waitForResponse(r=>r.url().endsWith('/reconstruction-mask')&&r.request().postDataJSON().mode===mode,{timeout:920000})
   await go('workspace/'+x.recon.id)
   await p.locator('.view-0 .source-slice-canvas').waitFor()
   await button(p.locator('.workspace-mode-group'),'重建').click()
   async function openTool(name,option){
    const inline=button(p.locator('.reconstruction-tool-slot[data-hidden=false]'),name)
    if(await inline.count()){
     await inline.click()
     if(option)await p.locator('.toolbar-dropdown-option:visible').filter({hasText:option}).first().click()
    }else{
     await p.locator('.toolbar-more').click()
     const menu=p.locator('.reconstruction-more:visible')
     await button(menu,name).click()
     if(option)await button(menu,option).click()
    }
   }
   for(const target of new Set(catalog.map(m=>m.target))){
    if(target==='血管'){
     await button(p.locator('.workspace-mode-group'),'分割').click()
     await p.locator('.reconstruction-tool-slot[data-hidden=false]').getByText('新建蒙版',{exact:true}).first().waitFor()
     await openTool('快速重建','血管重建')
    }else await openTool(target+'重建')
    await dialog.getByText(target+'重建',{exact:true}).waitFor()
    await button(dialog,'开始推理').waitFor()
    assert.equal(await button(dialog,'开始推理').isEnabled(),true,target)
    await button(dialog,'取消').click()
    await dialog.waitFor({state:'hidden'})
   }
   assert.equal((await x.status()).masks.length,0)
   console.log('All 10 CT entries opened with pretrained inference and cancelled cleanly')
   await button(p.locator('.workspace-mode-group'),'重建').click()
   await openTool('AI 分割')
   await dialog.getByText('已连接',{exact:true}).waitFor()
   const targetPicker=dialog.locator('.mask-preview-field').filter({hasText:'分割目标'}).locator('.t-select')
   assert.equal(await dialog.getByPlaceholder('请输入名称').inputValue(),'肝脏蒙版')
   await targetPicker.click()
   const choices=p.locator('.t-select-option:visible')
   await choices.filter({hasText:'肺静脉 · 肺血管'}).waitFor()
   await choices.filter({hasText:'肺静脉 · 血管'}).waitFor()
   const options=choices.first().locator('..').locator(':scope > .t-select-option')
   const entries=await options.allTextContents()
   assert.equal(entries.length,catalog.length, JSON.stringify(catalog.filter(m=>!entries.some(item=>item===m.label||item.startsWith(m.label+' · '))).map(m=>m.value)))
   assert.equal(new Set(entries).size,entries.length)
   await dialog.getByText('AI 分割',{exact:true}).first().click()
   await choices.first().waitFor({state:'hidden'})
   console.log('Verified '+entries.length+' unique CT target labels including both pulmonary vein models')
   const preview=wait('preview')
   await button(dialog,'推理').click()
   const response=await preview
   const data=await response.json()
   assert(response.ok(),data.error)
   assert.equal(data.algorithm,'totalsegmentator-total')
   assert(data.mask.voxels>0&&data.triangles>0)
   assert.equal((await x.status()).masks.length,0)
   await button(dialog,'应用蒙版').waitFor()
   await dialog.getByText(/已推理 ·/).waitFor()
   assert(Number.isInteger(data.slice)&&data.slice<x.series.z)
   await dialog.getByText('第 '+(data.slice+1)+' / '+x.series.z+' 层').waitFor()
   await p.waitForFunction(()=>{
    const canvas=document.querySelector('.mask-workbench-frame canvas')
    if(!canvas)return false
    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
    return pixels.some((r,i)=>i%4===0&&pixels[i+1]>r+12)
   })
   await dialog.screenshot({path:join(x.run.directory,'organ-ai.png'),animations:'disabled'})
   x.run.keep('organ-ai.png')
   const applied=wait('apply')
   await button(dialog,'应用蒙版').click()
   const saved=await (await applied).json()
   assert(saved.fileId,saved.error)
   await dialog.waitFor({state:'hidden'})
   const first=(await x.status()).masks.find(m=>m.fileId===saved.fileId).reconstruction
   assert.equal(first.mask.sha256,data.mask.sha256)
   assert.equal(first.operation.modelId,'total:liver')
   await send({revision:saved.revision,mode:'apply',tool:'ai',modelId:'total:liver',resolution:3,previewId:data.previewId},409)
   const mesh=await send({revision:saved.revision,mode:'apply',fileId:saved.fileId,tool:'compute',quality:'medium'})
   const after=await x.status()
   assert(after.models.some(m=>m.fileId===mesh.fileId))
   console.log('Public CT',data.device,first.operation.modelLabel,data.mask.voxels,'voxels',data.triangles,'triangles. Preview, save, replay prevention and mesh passed.')
  },{inspect:bytes=>({source:{size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),dicomCount:112}})})
 }finally{await browser.close()}
})
