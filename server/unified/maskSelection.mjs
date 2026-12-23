// Only accept bounded source-grid strokes. All rasterization happens on the
// same validated grid as the saved mask. Ignore unrecognized client fields.
const invalid=()=>{throw Object.assign(Error('选区数据无效，请清除选区后重画。'),{status:422})}
export function maskSelection(input,series){
 const {tool,marks,paint,threshold,interpolate,influence}=input
 const projected=tool==='eraseSphere',split=tool==='split'
 if(!input.fileId||!['isolate','sliceBrush','eraseSphere','split'].includes(tool)
    ||!Array.isArray(marks)||!marks.length||marks.length>(projected?8:64))invalid()
 let total=0
 const checked=marks.map(mark=>{
  if(!mark||typeof mark!=='object')invalid()
  const {axis,slice,points,projection,diameter,remove}=mark
  if(!projected&&(![0,1,2].includes(axis)||!Number.isSafeInteger(slice)||slice<0||slice>=[series.z,series.y,series.x][axis]
      ||!split&&axis!==marks[0].axis))invalid()
  const width=projected?1024:axis===2?series.y:series.x
  const height=projected?1024:axis===0?series.y:series.z
  if(!Array.isArray(points)||points.length<(split?1:3)||points.length>512||(total+=points.length)>4096||
    !points.every(p=>Array.isArray(p)&&p.length===2&&p.every((n,i)=>Number.isSafeInteger(n)&&n>=0&&n<(i?height:width))))invalid()
  if(projected){
   if(!Array.isArray(projection)||projection.length!==16||!projection.every(n=>Number.isFinite(n)&&Math.abs(n)<1e12))invalid()
   return {points,projection}
  }
  if(split&&(!Number.isSafeInteger(diameter)||diameter<1||diameter>80))invalid()
  return {axis,slice,points,remove:remove===true,...(split?{diameter}:{})}
 })
 if(split){
  if(!Number.isFinite(influence)||influence<0||influence>1||!checked.some(m=>m.remove)||!checked.some(m=>!m.remove))invalid()
  return {tool,marks:checked,influence}
 }
 if(projected)return {tool,marks:checked}
 if(tool==='isolate')return {tool,marks:checked,interpolate:interpolate===true,overwrite:input.overwrite===true}
 if(threshold!==undefined&&(!Array.isArray(threshold)||threshold.length!==2||!threshold.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7)||threshold[0]>threshold[1]))invalid()
 return {tool,marks:checked,interpolate:interpolate===true,paint:paint===true,...(threshold?{threshold}:{})}
}
