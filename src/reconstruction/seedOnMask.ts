import {Matrix4,type Vector3} from 'three'
import type {SourceVolume} from './sourceImaging.mjs'
import type {Asset} from './useBench'

// Marching cubes places the hit between occupied and unoccupied cells.
// Search the adjoining grid centres for the nearest occupied mask sample.
export function seedOnMask(point:Vector3,asset:Asset,volume:SourceVolume){
 if(!asset.mask||!asset.data||!volume.affine)return
 const [x,y,z]=asset.mask.shape,step=asset.step??1
 const coord=point.set(-point.x,-point.y,point.z)
   .applyMatrix4(new Matrix4().fromArray(volume.affine.flat()).transpose().invert()).divideScalar(step)
 const bits=atob(asset.data)
 let best:number[]|undefined,dist=1.01
 for(let k=Math.floor(coord.z);k<=Math.ceil(coord.z);k++)
  for(let j=Math.floor(coord.y);j<=Math.ceil(coord.y);j++)
   for(let i=Math.floor(coord.x);i<=Math.ceil(coord.x);i++){
     if(i<0||j<0||k<0||i>=x||j>=y||k>=z)continue
     const id=i+x*(j+y*k),delta=Math.hypot(coord.x-i,coord.y-j,coord.z-k)
     if(delta<dist&&(bits.charCodeAt(id>>3)&(1<<(id&7)))){
       best=[i*step,j*step,k*step];dist=delta
     }
   }
 return best
}
