import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {isDemoReconstruction} from '../src/reconstruction/demoTasks.mjs'
import {imagingPython} from '../server/imaging/python.mjs'
import {reconstructionProjectCommand,reconstructionService} from '../server/unified/reconstructionProjects.mjs'
import {withToolbarFixture} from './helpers/reconstructionToolbarFixture.mjs'
import {loadTsModule} from './helpers/loadTsModule.mjs'

test('only known local reconstruction tasks open an editable sample',()=>{
  const example={id:'P301-1',taskType:'三维重建'}
  assert.equal(isDemoReconstruction(example),true)
  for(const change of [{id:'P301-2'},{id:'unlisted'},{taskType:'CAD 设计'},{dataOrigin:'production'},{sharedBusiness:true,dataOrigin:'demo'}])
    assert.equal(isDemoReconstruction({...example,...change}),false)
})

test('indexing and Mesh use the environment installed by imaging:setup',()=>{
  assert.equal(imagingPython('win32',''),resolve('.local/imaging-python/Scripts/python.exe'))
  assert.equal(imagingPython('darwin',''),resolve('.local/imaging-python/bin/python3'))
  assert.equal(imagingPython('linux','/custom/python'),'/custom/python')
})

const {createLocalProject,openDemoProject}=await loadTsModule('src/reconstruction/projectFiles.ts')

test('演示任务首次生成合成影像、蒙版和模型，按任务及账号独立保存，不写入业务订单',async()=>{
  await withToolbarFixture(async ({apiOrigin,headers,shared,designer,task,directory})=>{
    const database=()=>readFileSync(join(shared.directory,'state.json'))
    const before=database()
    const parentTaskId='P301-1'
    const demoAs=(actor,parent=parentTaskId)=>{
      const req=[Buffer.from(JSON.stringify({parentTaskId:parent}))]
      req.method='POST'
      return reconstructionProjectCommand(shared,actor,'reconstruction-project-demo',req)
    }
    const originalFetch=globalThis.fetch
    globalThis.fetch=(url,options={})=>originalFetch(apiOrigin+url,{...options,headers:{...options.headers,...headers}})
    const request=async (path,input,expected=200)=>{
      const response=await fetch('/api/admin/business/'+path,input?{method:'POST',body:JSON.stringify(input)}:{})
      assert.equal(response.status,expected,response.status===expected?'':await response.text())
      return response.headers.get('content-type').includes('json')?response.json():Buffer.from(await response.arrayBuffer())
    }
    const status=id=>request('reconstruction-status?taskId='+id)
    const demo=()=>openDemoProject(parentTaskId)
    try{
      for(const parent of [task.id,'P301-2','005','../001',null])
        await request('reconstruction-project-demo',{parentTaskId:parent},403)
      await assert.rejects(demoAs({...designer,permissions:['projects:own']}),{status:403})
      await assert.rejects(demoAs({...designer,role:'sales'}),{status:403})
      const python=shared.imaging.python
      shared.imaging.python=join(directory,'missing-python')
      try{await request('reconstruction-project-demo',{parentTaskId},503)}
      finally{shared.imaging.python=python}
      assert.deepEqual(readdirSync(join(shared.directory,'reconstruction-projects')),[])

      const [initial,concurrent]=await Promise.all([demo(),demo()])
      const {id}=initial
      assert.match(id,/^CVP-/)
      assert.equal(concurrent.id,id)
      assert.equal(initial.demo,true)
      assert.equal(initial.view.mode,'segment')
      const {series:[series],id:assetId}=await request('imaging?orderId='+id)
      assert.deepEqual([series.format,series.modality,series.x,series.y,series.z],['DICOM','CT',128,128,48])
      const scope={taskId:id,assetId,seriesId:series.id}
      const plane=await request('imaging-plane?'+new URLSearchParams({...scope,orderId:id,axis:0,index:24}))
      assert.equal(plane.length,128*128*4)
      assert.equal(plane.readFloatLE((60*128+51)*4),300)
      const {masks,models,revision,canUndo}=await status(id)
      assert.equal(masks.length,1)
      assert.equal(models.length,1)
      assert.ok(models[0].reconstruction.triangles>0)
      assert.equal(models[0].reconstruction.sourceMaskId,masks[0].reconstruction.maskId)
      assert.equal(canUndo,false)
      const edit={...scope,library:true,revision,fileId:masks[0].fileId,mode:'style',style:{name:'修改后的蒙版'}}
      await request('reconstruction-mask',edit)
      const view={...initial.view,mode:'image',slices:[11,22,33]}
      await request('reconstruction-project-save',{taskId:id,view})
      const reopened=await demo()
      assert.equal(reopened.id,id)
      assert.deepEqual(reopened.view,view)
      assert.equal((await status(id)).revision,revision+1)
      const document=await request('reconstruction-project-export',{taskId:id,name:'副本',view})
      const copy=await request('reconstruction-project-open',{parentTaskId,document})
      assert.notEqual(copy.id,id)
      assert.equal((await status(copy.id)).model.key,models[0].key)
      const file=new File([readFileSync(join(directory,'volume.nii'))],'volume.nii')
      const other=await createLocalProject(parentTaskId,'nifti',[file])
      assert.ok(!other.demo)
      assert.equal((await demo()).id,id)
      await request('reconstruction-submit',{id,artifact:{}},403)
      await request('reconstruction-project-resume',{id,parentTaskId:'001'},403)
      const second=await openDemoProject('001')
      assert.notEqual(second.id,id)
      assert.equal((await status(second.id)).revision,revision)
      const colleague={...designer,id:'another-designer'}
      assert.throws(()=>reconstructionService(shared,colleague,id),{status:403})
      assert.notEqual((await demoAs(colleague)).id,id)
      assert.deepEqual(database(),before)
      shared.transaction(()=>{shared.state.catalogMode='linked-only'})
      await request('reconstruction-project-demo',{parentTaskId},403)
      await request('reconstruction-status?taskId='+id,undefined,403)
    }finally{
      globalThis.fetch=originalFetch
    }
  })
})
