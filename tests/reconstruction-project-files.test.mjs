import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {reconstructionService} from '../server/unified/reconstructionProjects.mjs'
import {withToolbarFixture} from './helpers/reconstructionToolbarFixture.mjs'
import {loadTsModule} from './helpers/loadTsModule.mjs'

const {createLocalProject,openLocalProject,resumeLocalProject,saveProject}=await loadTsModule('src/reconstruction/projectFiles.ts')

test('工程文件导入、保存、另存及恢复不覆盖业务任务',async()=>{
 await withToolbarFixture(async ({task:{id:parent},directory,apiOrigin,headers,shared,designer})=>{
  const bytes=name=>readFileSync(join(directory,name))
  const file=name=>new File([bytes(name)],name)
  const database=()=>bytes('business/state.json')
  const before=database()
  const originalFetch=globalThis.fetch
  const remote=(url,options={})=>originalFetch(apiOrigin+url,{...options,headers:{...options.headers,...headers}})
  const request=async (path,data,expectedStatus=200)=>{
    const response=await remote('/api/admin/business/'+path,data?{method:'POST',body:JSON.stringify(data)}:{})
    assert.equal(response.status,expectedStatus,response.status===expectedStatus?'':await response.text())
    return response.headers.get('content-type').includes('json')?response.json():Buffer.from(await response.arrayBuffer())
  }
  globalThis.fetch=remote
  const exportFile=async(taskId,view)=>{
    const data=await request('reconstruction-project-export',{taskId,view,name:'保存的副本'})
    return new File([JSON.stringify(data)],'新的名称.cvp')
  }
  try{
    await assert.rejects(createLocalProject(parent,'dicom',[file('corrupt.zip')]),/ZIP/)
    await assert.rejects(createLocalProject(parent,'nifti',[new File(['bad'],'broken.nii')]),/NIfTI/)
    for(const name of ['volume.nii','volume.nii.gz']){
      const {id}=await createLocalProject(parent,'nifti',[file(name)])
      const info=await request('imaging?orderId='+id)
      const [s]=info.series
      assert.deepEqual([s.x,s.y,s.z,s.format,s.spacing],[48,40,12,'NIfTI',[1,1,1.25]])
      assert.equal(s.affine[0][0],-1)
      const query=new URLSearchParams({orderId:id,taskId:id,seriesId:s.id,assetId:info.id,axis:0,index:1})
      const plane=await request('imaging-plane?'+query)
      assert.equal(plane.length,s.x*s.y*4)
      assert.equal(plane.readFloatLE(0),1)
    }
    const single=await createLocalProject(parent,'dicom',[file('reversed-0001.dcm')])
    const singleIndex=await request('imaging?orderId='+single.id)
    assert.equal(singleIndex.series[0].z,1)
    assert.equal(singleIndex.usable,false)
    await saveProject(single.id,single.view)
    const list=Array.from({length:8},(_,n)=>file('reversed-000'+(n+1)+'.dcm'))
    const group=await createLocalProject(parent,'dicom',list)
    assert.equal((await request('imaging?orderId='+group.id)).series[0].z,8)
    const {id}=await createLocalProject(parent,'dicom',[file('complete-series.zip')])
    const index=await request('imaging?orderId='+id)
    const seriesId=index.defaultSeriesId
    const view={activeSeries:index.id+':'+seriesId,mode:'ai',slices:[3,5,7],zoom:1.2}
    const task={taskId:id,assetId:index.id,seriesId}
    const status=taskId=>request('reconstruction-status?'+new URLSearchParams({taskId,seriesId}))
    const started=await request('reconstruction-generate',{...task,method:'bone',threshold:250})
    assert.equal(started.job.status,'processing')
    for(let i=0;i<500&&shared.imaging.reconstructionJobs.size;i++)await delay(50)
    const {model,job}=await status(id)
    assert.ok(model,job?.error)
    assert.equal(model.reconstruction.threshold,250)
    const geometry=await request('reconstruction-model?'+new URLSearchParams({taskId:id,fileId:model.fileId}))
    const points=[geometry.model.positions.slice(0,3)]
    const annotation={id:'a',type:'point',name:'模型标注',points,deliver:true}
    const annotating={taskId:id,fileId:model.fileId,annotationRevision:0,annotations:[annotation]}
    await request('reconstruction-annotations',annotating)
    const {savedAt}=await saveProject(id,view)
    assert.ok(Number.isFinite(Date.parse(savedAt)))
    await assert.rejects(saveProject(id,{...view,activeSeries:'stale'}),/不匹配/)
    assert.deepEqual((await resumeLocalProject(parent,id)).view,view)
    const exported=await exportFile(id,view)
    await request('reconstruction-annotations',{...annotating,annotations:[],annotationRevision:1})
    const restored=await openLocalProject(parent,exported)
    assert.notEqual(restored.id,id)
    assert.deepEqual(restored.view,view)
    const {model:copied}=await status(restored.id)
    assert.equal(copied.annotations[0].name,annotation.name)
    assert.equal(copied.annotations[0].taskId,restored.id)
    assert.equal(copied.key,model.key)
    assert.equal(copied.reconstruction.threshold,250)
    const currentMask=await request('reconstruction-mask',{...task,taskId:restored.id,mode:'read',fileId:model.fileId,annotationRevision:1})
    assert.equal(currentMask.mask.sha256,model.reconstruction.mask.sha256)
    const fill={...task,taskId:restored.id,tool:'fill',point:[32,32,3],fileId:model.fileId,annotationRevision:1}
    const preview=await request('reconstruction-mask',{...fill,mode:'preview'})
    assert.equal(preview.added,64)
    const applied=await request('reconstruction-mask',{...fill,mode:'apply',previewId:preview.previewId})
    const edited=await openLocalProject(parent,await exportFile(restored.id,view))
    assert.equal((await status(edited.id)).model.fileId,applied.fileId)
    await request('reconstruction-mask',{...task,taskId:edited.id,mode:'restore',fileId:applied.fileId,annotationRevision:0})
    assert.equal((await status(edited.id)).model.annotations[0].name,annotation.name)
    assert.equal((await status(restored.id)).model.fileId,applied.fileId)
    assert.equal((await status(id)).model.annotations.length,0)
    await request('reconstruction-submit',{id,artifact:{}},403)
    const raw=JSON.parse(await exported.text())
    for(const [partial,pattern] of [[{name:'tampered'},/完整性/],[{version:0},/版本/],[{parentTaskId:'other'},/不匹配/]]){
      await assert.rejects(openLocalProject(parent,new File([JSON.stringify({...raw,...partial})],'invalid.cvp')),pattern)
    }
    const formalIndex=await request('imaging?orderId=order')
    const formalView={activeSeries:formalIndex.id+':'+formalIndex.defaultSeriesId,mode:'view'}
    await saveProject(parent,formalView)
    const formalCopy=await openLocalProject(parent,await exportFile(parent,formalView))
    assert.notEqual(formalCopy.id,parent)
    assert.deepEqual(formalCopy.view,formalView)
    assert.equal((await request('imaging?orderId='+formalCopy.id)).id,formalIndex.id)
    assert.deepEqual(before,database())
    const sourceFolder=reconstructionService(shared,designer,id).imaging.orderDirectory(id)
    for(const extension of ['.f32','.preview']){
      const target=join(sourceFolder,index.id,seriesId+extension)
      const valid=readFileSync(target),corrupt=Buffer.from(valid)
      corrupt[0]^=1
      writeFileSync(target,corrupt)
      await assert.rejects(resumeLocalProject(parent,id),/损坏/)
      await assert.rejects(resumeLocalProject(parent,restored.id),/损坏/)
      await request('reconstruction-project-export',{taskId:id,view,name:'损坏的工程'},409)
      writeFileSync(target,valid)
      assert.equal((await resumeLocalProject(parent,restored.id)).id,restored.id)
    }
    const path=join(shared.directory,'reconstruction-projects',id,'files',model.fileId+'.bin')
    writeFileSync(path,Buffer.from([0]))
    await assert.rejects(openLocalProject(parent,exported),/校验/)
    assert.equal((await status(edited.id)).model.key,model.key)
    const changedVolume=join(shared.imaging.orderDirectory('order'),formalIndex.id,formalIndex.series[0].id+'.f32')
    const reference=await exportFile(parent,formalView)
    const voxels=readFileSync(changedVolume)
    voxels[0]^=1
    writeFileSync(changedVolume,voxels)
    await assert.rejects(openLocalProject(parent,reference),/损坏/)
    await assert.rejects(resumeLocalProject(parent,formalCopy.id),/损坏/)
    shared.transaction(()=>{shared.state.tasks[0].status='待审核'})
    await assert.rejects(saveProject(id,view),/不可修改/)
    await assert.rejects(openLocalProject(parent,exported),/不可修改/)
  }finally{
    globalThis.fetch=originalFetch
  }
 })
})
