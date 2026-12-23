import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {basename,join} from 'node:path'
import {once} from 'node:events'
import {createArtifactManager} from '../../scripts/local-artifacts.mjs'
import {adminHandler} from '../../server/admin/http.mjs'
import {UnifiedBusinessService} from '../../server/unified/service.mjs'
import {uploadBusinessFile} from '../../server/unified/files.mjs'

const designer={id:'designer',name:'测试设计师',role:'designer',status:'approved',permissions:['projects:own','reconstruction']}
const sales={id:'seller',role:'sales',status:'approved',permissions:['sales:landing']}
const parent='test-task'
const origin='http://127.0.0.1:5278'

// Exercise real imaging and business handlers with a single isolated test
// identity. The 64×64×8 volume has an 8×8 hole centered on each axial slice.
export async function withToolbarFixture(callback,{largeCT=false,sourceFiles}={}){
  return createArtifactManager().withRun('reconstruction-files',async run=>{
    const {directory}=run
    const shared=new UnifiedBusinessService({directory:join(directory,'business')})
    let server
    try{
      if(!sourceFiles)execFileSync(shared.imaging.python,['tests/helpers/imaging-fixtures.py',directory,'8','--toolbar'])
      const materials=(sourceFiles||[join(directory,'complete-series.zip')]).map(path=>({
        ...uploadBusinessFile(shared,sales,{orderId:'order',file:{name:basename(path),content:readFileSync(path).toString('base64')}}),
        category:'imaging',
      }))
      const now=new Date().toISOString()
      shared.transaction(()=>{
        shared.state.orders.push({id:'order',projectId:'project',status:'处理中',name:'合成工程试件',businessNo:'CV-2026-9001',
          patientIdentityRef:'合成体模',patientName:'合成体模',created:now,materials})
        shared.state.projects.push({id:'project',orderId:'order',createdAt:now,taskIds:[parent]})
        shared.state.tasks.push({id:parent,stage:0,status:'进行中',projectId:'project',orderId:'order',
          assignee:designer.id,version:1,updatedAt:now,plannedDate:'2026-12-31',review:[]})
      })
      await shared.imaging.run('order')
      const index=shared.imaging.view('order')
      if(index.status!=='completed'||!index.usable)throw Error(index.error||'测试影像解析失败')
      const auth={mode:'local',demoMode:true,device:id=>({id}),require:()=>designer,audit:[]}
      server=createServer(adminHandler(auth,{shared},{origin}))
      server.listen(0,'127.0.0.1')
      await once(server,'listening')
      const headers={Origin:origin,Cookie:'cv_auth_device=isolated','X-CliniVol-Request':'1'}
      const apiOrigin='http://127.0.0.1:'+server.address().port
      const [task]=shared.designerSnapshot(designer).tasks
      return await callback({task,apiOrigin,directory,headers,shared,designer,run})
    }finally{
      server?.closeAllConnections()
      if(server?.listening)await new Promise(resolve=>server.close(resolve))
      shared.imaging.close()
    }
  },largeCT?{allowLargeFixture:true,maxBytes:320*1024**2}:undefined)
}
