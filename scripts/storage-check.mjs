// Run the same chunk, merge, fsync, indexing and readback paths used by sales.
// No customer accounts or orders. The sandbox is removed even after failure.
import {createHash} from 'node:crypto'
import {Readable} from 'node:stream'
import {createArtifactManager} from './local-artifacts.mjs'
import {UnifiedBusinessService} from '../server/unified/service.mjs'
import {demoCT} from '../server/admin/localDemo.mjs'
import {indexedPlane} from '../server/imaging/planes.mjs'
import {join} from 'node:path'

export async function checkStorage(){
  return createArtifactManager().withRun('ct',async ({directory})=>{
    const service=new UnifiedBusinessService({directory})
    const actor={id:'sample',role:'sales',status:'approved',permissions:['sales:landing']}
    const orderId='local-ct-check'
    try{
      const bytes=Buffer.from((await demoCT('C')).archive,'base64')
      const sha256=createHash('sha256').update(bytes).digest('hex')
      const upload=await service.uploads.initialize(actor,{ownerId:actor.id,orderId,name:'自检.zip',size:bytes.length,sha256,category:'imaging'})
      const req=Readable.from([bytes])
      req.headers={'content-length':String(bytes.length),'x-chunk-sha256':sha256}
      await service.uploads.chunk(actor,upload.id,0,req)
      const receipt=await service.uploads.complete(actor,upload.id)
      clearTimeout(service.imaging.timers.get(orderId))
      await service.imaging.run(orderId)
      const index=service.imaging.view(orderId,{schedule:false})
      const series=index.series?.[0]
      if(!series?.usable||series.z!==15||index.attachments[0].sha256!==receipt.sha256)
        throw Error(index.error||'演示影像未正确解析。')
      let size=0
      for await(const chunk of indexedPlane(join(service.imaging.orderDirectory(orderId),index.id),series,0,7))size+=chunk.length
      if(size!==series.x*series.y*4)throw Error('影像预览切片校验未通过。')
      return series.z
    }finally{service.imaging.close()}
  })
}
