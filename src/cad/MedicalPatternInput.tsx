import {useEffect,useRef,useState} from 'react'
import {Button,Select,Textarea} from 'tdesign-react'
import type {GeometryValues} from './medicalGeometry'
import {medicalPatternPresets,reuseMedicalPattern} from './medicalPatterns'
import type {MedicalPattern} from './medicalPatterns'

export default function MedicalPatternInput({values,patterns,tool,onChange,onError:setError,onLoadingChange,disabled=false}:{onError:(message:string)=>void;onLoadingChange?:(value:boolean)=>void;disabled?:boolean;values:GeometryValues;patterns:MedicalPattern[];tool:'label'|'hollow';onChange:(patch:GeometryValues)=>void}){
 const [loading,setLoading]=useState(false)
 const input=useRef<HTMLInputElement>(null),serial=useRef(0)
 useEffect(()=>()=>{serial.current++},[])
 useEffect(()=>{onLoadingChange?.(loading)},[loading,onLoadingChange])
 const choose=(patch:GeometryValues)=>{serial.current++;setLoading(false);setError('');onChange(patch)}
 const upload=async(file:File)=>{
  const id=++serial.current
  if(file.size>20*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)){setError('请选择20MB以内的PNG、JPEG或WebP图片。');return}
  setLoading(true);setError('')
  try{
   const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas');canvas.width=64;canvas.height=64
   const aspect=bitmap.width/bitmap.height
   const ctx=canvas.getContext('2d')!;try{ctx.drawImage(bitmap,0,0,64,64)}finally{bitmap.close()}
   const pixels=ctx.getImageData(0,0,64,64).data,transparent=Array.from({length:4096},(_,i)=>pixels[i*4+3]).some(a=>a<128)
   const mask=Array.from({length:4096},(_,i)=>{const k=i*4;return (transparent?pixels[k+3]>128:(pixels[k]+pixels[k+1]+pixels[k+2])/3<128)?'1':'0'}).join('')
   if(!mask.includes('1'))throw Error('图片没有可提取的轮廓，请使用深色图案或透明背景。')
   if(id===serial.current)onChange({_patternAspect:aspect,pattern:'mask:64:64:'+mask,_patternSource:'upload',_patternName:file.name,_patternRef:''})
  }catch(e){if(id===serial.current)setError(e instanceof Error?e.message:'无法读取图片，请更换文件。')}
  finally{if(id===serial.current)setLoading(false)}
 }
 const custom=values._patternSource==='custom'
 return <div className="cad-pattern-input">
  <div className="cad-pattern-presets" role="group" aria-label="预设图案">{medicalPatternPresets.map(p=>{
   const points=p.pattern.split(';').map(row=>row.trim().split(',').map(Number)),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),minX=Math.min(...xs),minY=Math.min(...ys),width=Math.max(...xs)-minX,height=Math.max(...ys)-minY
   return <button disabled={disabled} type="button" key={p.id} aria-pressed={values.pattern===p.pattern} onClick={()=>choose({pattern:p.pattern,_patternSource:p.id,_patternName:p.name,_patternRef:''})}><svg aria-hidden="true" viewBox="-2 -2 28 28"><polygon points={points.map(([x,y])=>[(x-minX)/width*24,24-(y-minY)/height*24].join(',')).join(' ')}/></svg><span>{p.name}</span></button>
  })}</div>
  {!!patterns.length&&<Select disabled={disabled} aria-label="选用工程图案" placeholder="选用工程图案" value="" options={patterns.map(p=>({label:`${p.name} · ${p.objectName}`,value:p.id}))} onChange={id=>{const p=patterns.find(p=>p.id===id);if(p)choose(reuseMedicalPattern(p,tool))}}/>}
  <div className="cad-pattern-source-actions"><Button disabled={disabled} tag="button" variant="outline" size="small" loading={loading} onClick={()=>input.current?.click()}>载入图案</Button><Button disabled={disabled} tag="button" variant="text" size="small" onClick={()=>choose({pattern:'',_patternSource:'custom',_patternName:'自定义轮廓',_patternRef:''})}>自定义轮廓</Button></div>
  <input disabled={disabled} ref={input} hidden aria-label="自定义图案" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value=''}}/>
  {values._patternName&&(!onLoadingChange||!medicalPatternPresets.some(p=>values.pattern===p.pattern))&&<span className="cad-tool-hint">{String(values._patternName)}</span>}
  {custom&&<Textarea disabled={disabled} value={String(values.pattern||'')} placeholder="每行 X, Y, 0" autosize={{minRows:2,maxRows:4}} onChange={pattern=>choose({pattern})}/>}
 </div>
}
