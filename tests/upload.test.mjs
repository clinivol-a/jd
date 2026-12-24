import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {checkStorage} from '../scripts/storage-check.mjs'
import {imagingHttp} from '../server/imaging/http.mjs'

test('sales archive flush uses a writable handle even on hosts permitting read-only fsync',async t=>{
  const handles=new Map()
  let merged=false
  const {openSync,closeSync,fsyncSync}=fs
  t.mock.method(fs,'openSync',(path,flags,...args)=>{
    const fd=openSync(path,flags,...args)
    if(String(path).endsWith('.partial'))handles.set(fd,flags)
    return fd
  })
  t.mock.method(fs,'closeSync',fd=>{handles.delete(fd);return closeSync(fd)})
  t.mock.method(fs,'fsyncSync',fd=>{
    if(handles.has(fd)){assert.equal(handles.get(fd),'r+');merged=true}
    return fsyncSync(fd)
  })
  syncBuiltinESMExports()
  try{assert.equal(await checkStorage(),15);assert.ok(merged)}
  finally{t.mock.restoreAll();syncBuiltinESMExports()}
})

test('archive errors retain stage and OS code without exposing private paths',async()=>{
  const uploads={complete(){throw Object.assign(Error('/private/path/image.zip'),{code:'EPERM',syscall:'fsync'})}}
  await assert.rejects(imagingHttp({imaging:{},uploads},{},'uploads/example/complete',{method:'POST'},{}),e=>{
    assert.match(e.message,/合并归档.*EPERM.*fsync/)
    assert.doesNotMatch(e.message,/private|image.zip/)
    return true
  })
})
