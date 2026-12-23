// Only replace the two untouched catalog orders' legacy format samples.
// Never mix synthetic scans with sales uploads or alter an accepted source.
import {createHash,randomUUID} from 'node:crypto'
import {mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {demoCT} from '../admin/localDemo.mjs'
import {publicFile} from '../unified/files.mjs'
import {isImaging} from '../../src/sales/orderRules.mjs'

const source='isolated-review-r3'
const ids=['DEMO-R3-BUSINESS-east','DEMO-R3-BUSINESS-south']
function eligible(state,o){
  if(!o||!ids.includes(o.id)||o.fixtureSource!==source||o.source!=='isolated-shared'||
    o.status!=='待审核'||o.version!==1||o.projectId||o.imagingSelection||o.imagingAssetId||
    state.tasks.some(t=>t.orderId===o.id)||state.files?.some(f=>f.orderId===o.id))return false
  const files=o.materials.filter(isImaging)
  return files.length===2&&[[0,'影像资料.nii'],[3,'CT影像.dcm']].every(([i,name])=>
    files.some(f=>f.id===o.id+':fixture-file:'+i&&f.synthetic===true&&f.name===name&&
      f.storage==='demo-fixture'&&f.fixtureSource===source&&f.uploadedBy===o.ownerSalesId))
}
export async function prepareCatalogImages(admin){
  const {shared,authService:auth}=admin
  if(auth?.mode!=='local'||!auth.demoMode||auth.publicOrigin||process.env.NODE_ENV==='production'||
    process.env.VERCEL||!shared?.imaging||!shared.directory)return []
  shared.reload()
  if(!shared.state.orders.some(o=>eligible(shared.state,o)))return []
  const archives=await Promise.all(['AB','C'].map(async key=>{
    const bytes=Buffer.from((await demoCT(key)).archive,'base64')
    return {bytes,key,sha256:createHash('sha256').update(bytes).digest('hex')}
  }))
  const dir=join(shared.directory,'files'),created=[],changed=[]
  mkdirSync(dir,{recursive:true,mode:0o700})
  try{
    shared.transaction(()=>{
      for(const o of shared.state.orders){
        if(!eligible(shared.state,o))continue
        const now=new Date(admin.now()).toISOString()
        const original=o.materials.filter(isImaging)
        const samples=archives.map(({bytes,key,sha256},i)=>{
          const row={id:randomUUID(),orderId:o.id,ownerId:o.ownerSalesId,uploadedByName:original[i].uploadedByName,
            name:'合成CT-序列'+key+'.zip',type:'application/zip',size:bytes.length,sha256,category:'imaging',
            purpose:'order',taskId:null,linked:true,synthetic:true,fixtureSource:source,uploadedAt:original[i].uploadedAt,
            originalAttachmentId:original[i].id}
          const path=join(dir,row.id+'.bin')
          writeFileSync(path,bytes,{mode:0o600,flag:'wx'})
          created.push(path)
          ;(shared.state.files||=[]).push(row)
          return {...publicFile(row),category:'imaging',synthetic:true,fixtureSource:source}
        })
        o.materials=[...samples,...o.materials.filter(f=>!isImaging(f))]
        o.version++
        o.updated=now
        shared.event({id:'system:demo',name:'系统',role:'system'},o,'演示订单已更新合成 CT 样例','demo-catalog-ct',
          {synthetic:true,before:{materials:original},after:{materials:samples}})
        changed.push(o.id)
      }
    })
  }catch(error){for(const p of created)rmSync(p,{force:true});throw error}
  for(const id of changed)shared.imaging.schedule(id)
  return changed
}
