import test from 'node:test';
import assert from 'node:assert/strict';
import {dicomCTFixture} from '../src/sales/dicomFixture.mjs';
import {decodeDicom,decodeNifti,combineDicomInstances,slicePixels,displayWindow} from '../src/reconstruction/sourceImaging.mjs';
const source=()=>decodeDicom(dicomCTFixture().buffer);
test('DICOM preserves real dimensions, signed/rescaled pixels, geometry and window values',()=>{
 const v=source();assert.deepEqual([v.x,v.y,v.z],[128,128,1]);assert.equal(v.values[0],-1000);assert.equal(v.values[64*128+64],8);
 assert.deepEqual(v.orientation,[1,0,0,0,1,0]);assert.deepEqual(v.spacing,[1,1,1]);assert.deepEqual(displayWindow(v),[300,1800]);
 assert.throws(()=>decodeDicom(new ArrayBuffer(100)),/DICOM/);
 const bytes=dicomCTFixture();assert.throws(()=>decodeDicom(bytes.buffer.slice(0,bytes.length-1000)),/像素|完整|解析/);
});
test('multiple DICOM slices sort by physical position; different series, repeated or missing layers cannot be merged',()=>{
 const v=source(),a={...v,position:[0,0,2],values:new Float32Array(v.values.length).fill(20)},b={...v,position:[0,0,0],values:new Float32Array(v.values.length).fill(10)};
 const merged=combineDicomInstances([a,b]);assert.equal(merged.z,2);assert.equal(merged.values[0],10);assert.equal(merged.values[v.values.length],20);assert.deepEqual(merged.spacing,[1,1,2]);assert.equal(a.z,1);
 assert.throws(()=>combineDicomInstances([a,{...b,seriesId:'other'}]),/不一致/);
 assert.throws(()=>combineDicomInstances([a,{...b,studyId:'other'}]),/不一致/);
 assert.throws(()=>combineDicomInstances([a,{...b,position:[0,0,2]}]),/重复/);
 assert.throws(()=>combineDicomInstances([a,b,{...b,position:[0,0,5]}]),/缺失/);
});
test('rendered native-axis pixels sample the correct voxels and apply the actual window and photometric inversion',()=>{
 const v={x:2,y:2,z:2,values:new Float32Array([0,1,2,3,4,5,6,7]),invert:false};
 const gray=image=>Array.from(image.pixels).filter((_,i)=>i%4===0);
 assert.deepEqual(gray(slicePixels(v,0,1,3.5,7)),[146,182,219,255]);
 assert.deepEqual(gray(slicePixels(v,1,1,3.5,7)),[73,109,219,255]);
 assert.deepEqual(gray(slicePixels(v,2,1,3.5,7)),[36,109,182,255]);
 assert.equal(slicePixels({...v,invert:true},0,0,3.5,7).pixels[0],255);
 assert.throws(()=>slicePixels(v,0,2,0,1),/位置/);
});
test('NIfTI parser reads bytes without fabricating geometry and rejects truncated or oversized data',()=>{
 const b=new ArrayBuffer(368),d=new DataView(b);d.setInt32(0,348,true);d.setInt16(40,3,true);for(const at of [42,44,46])d.setInt16(at,2,true);d.setInt16(70,4,true);d.setFloat32(108,352,true);new Uint8Array(b).set([110,43,49,0],344);for(let i=0;i<8;i++)d.setInt16(352+i*2,i,true);
 const v=decodeNifti(b);assert.equal(v.z,2);assert.deepEqual(Array.from(v.values),[0,1,2,3,4,5,6,7]);assert.deepEqual(v.orientation,[]);
 assert.throws(()=>decodeNifti(b.slice(0,366)),/不完整/);d.setInt16(42,32767,true);assert.throws(()=>decodeNifti(b),/不完整|上限/);
});
