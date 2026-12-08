import type {SourceVolume} from '../reconstruction/sourceImaging.mjs';
import type {SpatialReview} from './types';

/** Keep every anchor in this series and view; selection must not filter the set. */
export function sliceReviewMarkers(marks:SpatialReview['marks'],volume:SourceVolume,axis:number,index:number){
  return marks.flatMap(mark=>{
    const a=mark.anchor;
    if(a.kind!=='slice'||a.axis!==axis||a.assetId!==volume.remote?.assetId||a.seriesId!==volume.remote?.seriesId)return [];
    const [x,y,z]=a.voxel,slice=a.voxel[[2,1,0][axis]];
    return [{...mark,u:(axis===2?y:x)/Math.max(1,(axis===2?volume.y:volume.x)-1),v:axis===0?y/Math.max(1,volume.y-1):1-z/Math.max(1,volume.z-1),slice,offSlice:slice!==index}];
  });
}

/** Separate overlapping labels, with leader lines back to the unchanged projection. */
export function separateReviewMarkers<T extends {x:number;y:number}>(marks:T[]){
  const placed:(T&{anchorX:number;anchorY:number})[]=[];
  for(const mark of marks){
    const next={...mark,anchorX:mark.x,anchorY:mark.y};
    let step=0;
    while(placed.some(other=>Math.hypot(next.x-other.x,next.y-other.y)<30)){
      next.x=mark.x+(++step)*30;
    }
    placed.push(next);
  }
  return placed;
}
