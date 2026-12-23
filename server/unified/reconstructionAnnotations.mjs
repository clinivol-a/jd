import {Triangle,Vector3} from 'three';

const fail=message=>{throw Object.assign(Error(message),{status:422})};
const lengths={point:1,line:2,distance:2,angle:3};
const vector=point=>new Vector3().fromArray(point);

// Check new anchors against the exact archived binary STL, never a previous
// generation's triangle indices. Allow for float32 serialization at the surface.
function assertOnSurface(bytes,points){
 const pending=points.map(vector),face=new Triangle(),nearest=new Vector3();
 for(let at=96;pending.length&&at+36<=bytes.length;at+=50){
  for(const [i,v] of [face.a,face.b,face.c].entries()){
   const start=at+i*12;
   v.set(bytes.readFloatLE(start),bytes.readFloatLE(start+4),bytes.readFloatLE(start+8));
  }
  for(let i=pending.length-1;i>=0;i--){
   const p=pending[i],{a,b,c}=face;
   if(p.x<Math.min(a.x,b.x,c.x)-0.01||p.x>Math.max(a.x,b.x,c.x)+0.01)continue;
   if(face.closestPointToPoint(p,nearest).distanceToSquared(p)<=0.0001)pending.splice(i,1);
  }
 }
 if(pending.length)fail('标注位置不在当前模型表面，请重新定位。');
}

function measurement(type,points){
 const [a,b,c]=points.map(vector);
 if(type==='distance')return {value:a.distanceTo(b),unit:'mm'};
 if(type==='angle')return {value:a.sub(b).angleTo(c.sub(b))*180/Math.PI,unit:'°'};
 return {};
}

export function normalizeAnnotations(service,actor,saved,annotations){
 if(!Array.isArray(annotations)||annotations.length>256)fail('标注列表无效或超过 256 项。');
 const {row,bytes}=saved,{assetId,seriesId}=row.reconstruction,now=new Date(service.now()).toISOString();
 const prior=service.state.reconstructionAnnotations?.[row.id]?.items||[];
 const ids=new Set(),newPoints=[];
 const origin={taskId:row.taskId,assetId,seriesId,fileId:row.id,fileHash:row.sha256,units:'mm',coordinateSystem:'LPS'};
 const items=annotations.map(item=>{
  const {id,type,points,deliver}=item||{},name=typeof item?.name==='string'?item.name.trim():'';
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id)||ids.has(id)||!name||name.length>120||typeof deliver!=='boolean')fail('请核对标注标识、名称和交付状态。');
  ids.add(id);
  if(Object.entries(origin).some(([key,value])=>item[key]!==undefined&&item[key]!==value)||item.resultId!==undefined||item.resultVersion!==undefined)fail('标注与当前重建对象不匹配。');
  if(typeof type!=='string'||!Array.isArray(points)||(type==='boundary'?points.length<3||points.length>128:!Object.hasOwn(lengths,type)||points.length!==lengths[type]))fail('标注类型或点位数量无效。');
  if(!points.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))||new Set(points.map(p=>p.join(','))).size!==points.length)fail('标注点位无效或重复。');
  const old=prior.find(a=>a.id===id);
  const samePoints=!!old&&JSON.stringify(old.points)===JSON.stringify(points);
  if(!samePoints)newPoints.push(...points);
  const color=/^#[a-f0-9]{6}$/i.test(item.color)?item.color:undefined,note=typeof item.note==='string'?item.note.slice(0,500):undefined;
  if(samePoints&&old.color===color&&old.note===note&&old.name===name&&old.type===type&&old.deliver===deliver)return old;
  return {...origin,id,name,...(color?{color}:{}),...(note!==undefined?{note}:{}),type,points:structuredClone(points),deliver,...measurement(type,points),
   createdAt:old?.createdAt||now,createdBy:old?.createdBy||actor.id,updatedAt:now,updatedBy:actor.id};
 });
 if(items.reduce((total,item)=>total+item.points.length,0)>1024)fail('单个模型最多保存 1024 个标注点位。');
 if(newPoints.length)assertOnSurface(bytes,newPoints);
 return items;
}
