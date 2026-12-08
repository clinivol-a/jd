import {createCanvas} from '@napi-rs/canvas';
import {previewModel} from './previewModel.mjs';
const cache=new Map();
/** Static derivative of the same named display asset used by the isolated professional viewer. No approval or publication is created. */
export function linkedResultImage({task,artifact}) {
 if(task.workspace?.assetId!=='shared-jaw-demonstration'||!artifact.synthetic)return null;
 const key=artifact.id+':'+artifact.version;if(cache.has(key))return cache.get(key);
 const bytes=renderShareModel(previewModel(key));cache.set(key,bytes);return bytes;
}
/** Rasterize the supplied result geometry; never substitute another result's model. */
export function renderShareModel(model){
 const pts=[];
 for(let i=0;i<model.positions.length;i+=3){const[x,y,z]=model.positions.slice(i,i+3);pts.push([x*.86-y*.5,z+y*.3,y*.86+x*.5]);}
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,lo=Infinity,hi=-Infinity;
 for(const [x,y,z] of pts){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);lo=Math.min(lo,z);hi=Math.max(hi,z);}
 const scale=Math.min(540/(maxX-minX||1),350/(maxY-minY||1));
 const c=createCanvas(640,480),ctx=c.getContext('2d');ctx.fillStyle='#f5f7f9';ctx.fillRect(0,0,640,480);
 const faces=[];for(let i=0;i<model.indices.length;i+=3){const p=model.indices.slice(i,i+3).map(n=>pts[n]);faces.push(p)}faces.sort((a,b)=>a.reduce((s,p)=>s+p[2],0)-b.reduce((s,p)=>s+p[2],0));
 for(const p of faces){const shade=Math.round(110+110*(p.reduce((s,v)=>s+v[2],0)/3-lo)/(hi-lo||1));ctx.fillStyle=`rgb(${shade},${shade},${Math.max(0,shade-9)})`;ctx.beginPath();p.forEach((v,i)=>ctx[i?'lineTo':'moveTo'](320+(v[0]-(minX+maxX)/2)*scale,235-(v[1]-(minY+maxY)/2)*scale));ctx.closePath();ctx.fill();}
 return c.toBuffer('image/png');
}
