import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {indexedPlane} from '../server/imaging/planes.mjs';
test('indexed views return exact canonical voxels, including reversed superior rows, without a decoder process',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'cv-plane-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const x=7,y=5,z=4,file='IS-'+ 'a'.repeat(32)+'.f32',bytes=Buffer.alloc(x*y*z*4);
 for(let k=0;k<z;k++)for(let j=0;j<y;j++)for(let i=0;i<x;i++)bytes.writeFloatLE(k*100+j*10+i,((k*y+j)*x+i)*4);
 writeFileSync(join(dir,file),bytes);const series={file,x,y,z};
 for(const axis of [0,1,2]){
  const index=1,chunks=[];for await(const chunk of indexedPlane(dir,series,axis,index))chunks.push(chunk);const result=Buffer.concat(chunks),expected=[];
  if(axis===0){for(let j=0;j<y;j++)for(let i=0;i<x;i++)expected.push(100+j*10+i);}
  else for(let k=z-1;k>=0;k--)for(let i=0;i<(axis===1?x:y);i++)expected.push(k*100+(axis===1?10+i:i*10+1));
  assert.deepEqual(Array.from({length:result.length/4},(_,i)=>result.readFloatLE(i*4)),expected);
 }
 writeFileSync(join(dir,file),bytes.subarray(0,8));await assert.rejects(async()=>{for await(const _ of indexedPlane(dir,series,0,0)){}},e=>e.status===409);
});
