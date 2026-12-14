export type CadScale={millimeters:number;pixels:number;pixelsPerMillimeter:number;label:string;perspective:boolean}
/** Choose a readable physical interval, then derive its exact screen length. */
export function cadScale(pixelsPerMillimeter:number,perspective=false,targetPixels=112):CadScale|null{
 if(!Number.isFinite(pixelsPerMillimeter)||pixelsPerMillimeter<=0)return null
 const approximate=targetPixels/pixelsPerMillimeter,decade=10**Math.floor(Math.log10(approximate))
 const candidates=[1,2,5,10].map(n=>n*decade)
 const millimeters=candidates.reduce((best,n)=>Math.abs(Math.log(n/approximate))<Math.abs(Math.log(best/approximate))?n:best)
 const value=millimeters>=10?millimeters/10:millimeters,unit=millimeters>=10?'cm':'mm'
 return {millimeters,pixels:millimeters*pixelsPerMillimeter,pixelsPerMillimeter,label:`${Number(value.toPrecision(6))} ${unit}`,perspective}
}
