// Workspace display transforms run on a windowed copy, before mask compositing.
export type Enhancement={
 contrast:number;brightness:number;gamma:number
 multiscale:boolean;detail:number;structure:number;strength:number;limit:number
 median:boolean;radius:1|2;diffusion:boolean;iterations:number;edge:number;rate:number;post:number
}
export const neutral:Enhancement={
 contrast:100,brightness:0,gamma:100,multiscale:false,detail:.45,structure:1,strength:.25,limit:1.3,
 median:false,radius:1,diffusion:false,iterations:4,edge:25,rate:.1,post:0,
}
export const layouts=['三位四窗','多平面重建','三维主视图（上下）','三维主视图（左右）']
export const palettes=['灰色','全谱','锯齿','三角']
export const shadows=['半','全','活动','二元']

export function displayPixels(pixels:Uint8ClampedArray,palette=0,enhancement=neutral){
 if(!palette&&enhancement===neutral)return
 const {contrast,brightness,gamma}=enhancement
 const lut=new Uint8ClampedArray(256*3)
 for(let i=0;i<256;i++){
  const t=Math.max(0,Math.min(1,(i/255-.5)*contrast/100+.5+brightness/100))**(100/gamma)
  for(let j=0;j<3;j++){
   const phase=t*3+j/3
   const f=phase-Math.floor(phase)
   const value=palette===1?1.5-Math.abs(4*t-(3-j)):palette===2?f:palette===3?1-Math.abs(2*f-1):t
   lut[i*3+j]=255*value
  }
 }
 for(let i=0;i<pixels.length;i+=4){
  const idx=3*pixels[i]
  pixels[i]=lut[idx];pixels[i+1]=lut[idx+1];pixels[i+2]=lut[idx+2]
 }
}
