import test from 'node:test';
import assert from 'node:assert/strict';
import {sliceReviewMarkers,separateReviewMarkers} from '../src/review/sliceMarkers.ts';

const volume={x:11,y:21,z:31,remote:{assetId:'source',seriesId:'series'}};
const mark=(id,axis,voxel,extra={})=>({id,label:id,status:'待修改',anchor:{kind:'slice',assetId:'source',seriesId:'series',axis,voxel,center:40,width:200,...extra}});
test('different slices keep all issue IDs and exact anchor voxels; only off-slice indication changes',()=>{
  const marks=[mark('A',0,[3,4,5]),mark('B',0,[3,4,8])],before=structuredClone(marks);
  for(const slice of [5,8,12]){
    const pins=sliceReviewMarkers(marks,volume,0,slice);
    assert.deepEqual(pins.map(p=>p.id),['A','B']);
    assert.deepEqual(pins.map(p=>p.offSlice),[slice!==5,slice!==8]);
    assert.deepEqual(pins.map(p=>p.slice),[5,8]);
  }
  assert.deepEqual(marks,before);
});
test('each axis retains the correct projected voxel coordinates and source scope',()=>{
  const marks=[mark('A',0,[3,4,6]),mark('B',1,[3,4,6]),mark('C',2,[3,4,6]),mark('wrong-series',0,[1,2,3],{seriesId:'other'}),mark('wrong-asset',0,[1,2,3],{assetId:'other'})];
  for(const [axis,id,u,v]of [[0,'A',.3,.2],[1,'B',.3,.8],[2,'C',.2,.8]]){
    const pins=sliceReviewMarkers(marks,volume,axis,0);
    assert.equal(pins.length,1);assert.equal(pins[0].id,id);assert.equal(pins[0].u,u);assert.equal(pins[0].v,v);
  }
});
test('overlapping labels remain independently clickable with unchanged anchor positions',()=>{
  const original=[{id:'A',x:100,y:100},{id:'B',x:100,y:100},{id:'C',x:130,y:100}],pins=separateReviewMarkers(original);
  for(const [i,pin]of pins.entries()){
    assert.equal(pin.anchorX,original[i].x);assert.equal(pin.anchorY,original[i].y);
    for(const other of pins.slice(0,i))assert.ok(Math.hypot(pin.x-other.x,pin.y-other.y)>=30);
  }
  assert.deepEqual(original.map(p=>p.x),[100,100,130]);
});
