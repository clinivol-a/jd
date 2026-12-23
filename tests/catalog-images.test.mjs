import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {UnifiedBusinessService} from '../server/unified/service.mjs'
import {prepareCatalogImages} from '../server/leader/catalogImages.mjs'
import {fixtureAttachments} from '../src/sales/orderFixtures.mjs'

const east='DEMO-R3-BUSINESS-east',south='DEMO-R3-BUSINESS-south'
const fixtureSource='isolated-review-r3'
const leader={id:'leader',role:'leader',status:'approved',hospitalIds:['h'],permissions:['orders:read','orders:review']}
function setup(t){
 const directory=mkdtempSync(join(tmpdir(),'cv-ct-')),shared=new UnifiedBusinessService({directory})
 t.after(()=>{shared.imaging.close();rmSync(directory,{recursive:true,force:true})})
 const order=id=>({id,ownerSalesId:'seller',leaderId:'leader',hospitalId:'h',version:1,status:'待审核',fixtureSource,
   source:'isolated-shared',materials:fixtureAttachments('seller',id,'2026-11-20T10:00:00Z').map(f=>({...f,synthetic:true,fixtureSource}))})
 shared.transaction(()=>{shared.state.orders=[order(east),order(south),order('SO-normal')]})
 return {shared,authService:{mode:'local',demoMode:true},now:Date.now}
}
function failed(s,id){
 const assetId=s.imaging.fingerprint(id),dir=join(s.imaging.orderDirectory(id),assetId)
 mkdirSync(dir,{recursive:true})
 for(const f of ['result.json','manifest.json'])writeFileSync(join(dir,f),JSON.stringify({id:assetId,orderId:id,status:'failed',usable:false,series:[]}))
 return {orderId:id,assetId}
}
test('repair pending catalog orders once, preserve user files and existing decisions, index and select actual volumes',async t=>{
 const a=setup(t),s=a.shared
 s.transaction(()=>s.state.orders[1].materials.push({category:'imaging',name:'scan.zip',id:'user-file',storage:'shared-order'}))
 const before=JSON.stringify(s.state.orders.slice(1)),bad=failed(s,east)
 assert.deepEqual(await prepareCatalogImages({...a,authService:{...a.authService,publicOrigin:'https://example.test'}}),[])
 assert.deepEqual(await prepareCatalogImages(a),[east])
 assert.deepEqual(await prepareCatalogImages(a),[])
 assert.equal(JSON.stringify(s.state.orders.slice(1)),before)
 assert.notEqual(s.imaging.fingerprint(east),bad.assetId)
 clearTimeout(s.imaging.timers.get(east))
 await s.imaging.run(east)
 const order=s.state.orders[0],index=s.imaging.guard(order)
 assert.deepEqual(index.series.map(x=>x.z),[15,15,15])
 assert.equal(index.instanceCount,45)
 assert.equal(index.attachments.length,2)
 const selected=index.series.filter(x=>!x.name.startsWith('B')).map(x=>x.id)
 assert.equal(selected.length,2)
 assert.deepEqual(s.imaging.confirmSelection(order,leader,{imagingAssetId:index.id,selectedSeriesIds:selected}).seriesIds,selected)
 assert.throws(()=>s.imaging.retry(leader,{orderId:east,assetId:index.id}),/仅解析失败/)
})
test('only the responsible reviewer can retry the failed pending source without modifying attachments',t=>{
 const {shared:s}=setup(t),input=failed(s,east),files=s.imaging.sources(east).map(f=>readFileSync(f.path))
 assert.throws(()=>s.imaging.retry({...leader,id:'different'},input),/权限/)
 assert.throws(()=>s.imaging.retry({...leader,permissions:['orders:read']},input),/尚未受理/)
 assert.throws(()=>s.imaging.retry(leader,{...input,assetId:'stale'}),/上传内容/)
 s.transaction(()=>s.state.orders[0].status='处理中')
 assert.throws(()=>s.imaging.retry(leader,input),/尚未受理/)
 s.transaction(()=>s.state.orders[0].status='待审核')
 assert.equal(s.imaging.retry(leader,input).status,'queued')
 assert.deepEqual(s.imaging.sources(east).map(f=>readFileSync(f.path)),files)
 assert.throws(()=>s.imaging.retry(leader,input),/仅解析失败/)
})
