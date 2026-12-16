import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import test from 'node:test'
import {createArtifactManager} from '../scripts/local-artifacts.mjs'

const python=process.env.CV_IMAGING_PYTHON || resolve('.local/imaging-python/bin/python3')
const world=(affine,point)=>affine.slice(0,3).map(row=>point.reduce((sum,v,i)=>sum+row[i]*v,row[3]))
const value=(x,y,z)=>10000*z+100*y+x
const range=n=>Array.from({length:n},(_,i)=>i)
const fixture=(label,body)=>test(label,()=>createArtifactManager().withRun('derive',({directory})=>{
  const id='IS-'+'a'.repeat(32)
  const source={id,file:id+'.f32',usable:true,x:99,y:4,z:8,format:'DICOM',modality:'CT',
    affine:[[-0.5,0,0,34],[0,-2,0,17],[0,0,3,-7],[0,0,0,1]],spacing:[0.5,2,3],
    affineCoordinateSystem:'RAS',units:'mm',attachmentIds:['synthetic']}
  const values=Float32Array.from({length:source.x*source.y*source.z},(_,i)=>
    value(i%source.x,Math.floor(i/source.x)%source.y,Math.floor(i/(source.x*source.y))))
  writeFileSync(join(directory,source.file),values)
  let count=0
  function run(operation,parent={series:source,dir:directory},valid=true){
    const id='IS-'+String(++count).padStart(32,'0')
    const dir=join(directory,id)
    mkdirSync(dir)
    const input=join(dir,'request.json')
    writeFileSync(input,JSON.stringify({sourceDirectory:parent.dir,series:parent.series,id,operation}))
    const proc=spawnSync(python,['server/imaging/derive.py',input],{encoding:'utf8'})
    assert.equal(proc.status,valid?0:2,proc.error?.message||proc.stderr)
    const result=JSON.parse(readFileSync(join(dir,'result.json'),'utf8'))
    assert.equal(result.ok,valid,result.error)
    if(!valid)return assert.ok(result.error)
    const {series}=result
    assert.equal(series.id,id)
    assert.equal(series.file,id+'.f32')
    assert.deepEqual(series.attachmentIds,source.attachmentIds)
    return {dir,series}
  }
  function check({series,dir},ax,ay,az){
    const dims=[ax.length,ay.length,az.length]
    assert.deepEqual([series.x,series.y,series.z],dims)
    assert.equal(series.slices,az.length)
    assert.equal(series.instanceCount,az.length)
    assert.equal(series.byteLength,4*ax.length*ay.length*az.length)
    assert.deepEqual(series.spacing,[0.5,2,3*Math.abs(az[1]-az[0])])
    const expected=az.flatMap(z=>ay.flatMap(y=>ax.map(x=>value(x,y,z))))
    const bytes=readFileSync(join(dir,series.file))
    assert.deepEqual(bytes,Buffer.from(Float32Array.from(expected).buffer))
    assert.equal(series.min,Math.min(...expected))
    assert.equal(series.max,Math.max(...expected))
    const [px,py,pz]=[ax,ay,az].map(axis=>axis.filter((_,i)=>i%Math.ceil(axis.length/96)===0))
    assert.deepEqual(series.previewShape,[px.length,py.length,pz.length])
    const preview=pz.flatMap(z=>py.flatMap(y=>px.map(x=>value(x,y,z))))
    assert.deepEqual(readFileSync(join(dir,series.id+'.preview')),Buffer.from(Float32Array.from(preview).buffer))
    for(const p of [[0,0,0],[1,1,1],dims.map(n=>n-1)]){
      assert.deepEqual(world(series.affine,p),world(source.affine,[ax[p[0]],ay[p[1]],az[p[2]]]))
    }
  }
  body(run,check)
  assert.deepEqual(readFileSync(join(directory,source.file)),Buffer.from(values.buffer))
}))

fixture('derive physical coordinates and preview for XYZ flips, crop and chained reversed stride',(run,check)=>{
  const oriented=run({tool:'orient',flip:[true,true,true]})
  check(oriented,range(99).reverse(),[3,2,1,0],range(8).reverse())
  const crop=run({tool:'crop',min:[2,1,1],max:[6,3,7]},oriented)
  check(crop,[96,95,94,93,92],[2,1,0],[6,5,4,3,2,1,0])
  const selected=run({tool:'organize',start:1,end:6,stride:2,reverse:true},crop)
  check(selected,[96,95,94,93,92],[2,1,0],[1,3,5])
})

fixture('derive preserves unselected axes and non-reversed regular slice spacing',(run,check)=>{
  check(run({tool:'orient',flip:[false,true,false]}),range(99),[3,2,1,0],range(8))
  check(run({tool:'organize',start:2,end:7,stride:3,reverse:false}),range(99),range(4),[2,5])
})

fixture('derive rejects malformed selections, no changes, invalid ranges and single layers',run=>{
  for(const operation of [
    {tool:'orient',flip:[false,false,false]},
    {tool:'orient',flip:[1,false,true]},
    {tool:'crop',min:[0,0,0],max:[99,3,7]},
    {tool:'crop',min:[0,2,0],max:[98,2,7]},
    {tool:'crop',min:[0,0,0],max:[98,3,7]},
    {tool:'organize',start:0,end:7,stride:1,reverse:false},
    {tool:'organize',start:2,end:7,stride:6,reverse:true},
    {tool:'organize',start:0,end:7,stride:0,reverse:true},
    {tool:'organize',start:0,end:7,stride:1.5,reverse:true},
  ])run(operation,undefined,false)
})
