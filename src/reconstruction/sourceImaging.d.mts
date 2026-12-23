export type SourceVolume = {
  remote?:{orderId:string;taskId?:string;assetId:string;seriesId:string};previewShape?:number[];
  x:number; y:number; z:number; values:Float32Array; invert:boolean; format:string; modality:string;
  affine?:number[][]; spacing:number[]; orientation:number[]; position:number[]; thickness?:number; studyId?:string;
  seriesId?:string; instanceId?:string; description?:string; studyDate?:string; windowCenter?:number; windowWidth?:number;
};
export function decodeDicom(buffer:ArrayBuffer):SourceVolume;
export function decodeNifti(buffer:ArrayBuffer):SourceVolume;
export function combineDicomInstances(instances:SourceVolume[]):SourceVolume;
export function displayWindow(volume:SourceVolume):number[];
export function slicePixels(volume:SourceVolume,axis:number,index:number,center:number,width:number):{width:number;height:number;pixels:Uint8ClampedArray<ArrayBuffer>};
