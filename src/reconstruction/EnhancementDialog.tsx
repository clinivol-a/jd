import {useState} from 'react'
import {ParameterSlider} from './ParameterSlider'
import {unifiedRequest} from '../business/unifiedClient'
import type {ImagingSeriesIndex} from '../imaging/model'
import type {SourceVolume} from './sourceImaging.mjs'
import {Alert,Button,Checkbox,Dialog,InputNumber,Select} from 'tdesign-react'
import {neutral,type Enhancement} from './displaySettings'
import {DialogHint} from './DialogHint'

export type EnhancementDraft=Enhancement&{center:number;width:number}
type Props={draft:EnhancementDraft;automatic:number[];ct:boolean;onChange:(draft:EnhancementDraft)=>void;onClose:()=>void;volume:SourceVolume;canDerive:boolean;fixed:boolean;onProcessing?:(v:boolean)=>void;apply:(fixed:boolean,entry?:ImagingSeriesIndex)=>void;preview:boolean;onPreview:(v:boolean)=>void}
export function EnhancementDialog({volume,canDerive,fixed,onProcessing,draft,automatic,ct,onChange,onClose,apply,preview,onPreview}:Props){
 const [pin,setPin]=useState(fixed)
 const [pending,setPending]=useState(false)
 const [error,setError]=useState('')
 const derive=canDerive&&volume.remote&&volume.z>1&&(draft.median||draft.diffusion)
 const submit=async()=>{
  if(pending)return
  setError('')
  try{
   if(!derive){apply(pin);return}
   setPending(true);onProcessing?.(true)
   const {median,radius,diffusion,iterations,edge,rate,post}=draft
   const {series}=await unifiedRequest<{series:ImagingSeriesIndex}>('reconstruction-derive',{
     ...volume.remote,operation:{tool:'denoise',median,radius,diffusion,iterations,edge,rate,post}
   })
   apply(pin,series)
  }catch(e){setError(e instanceof Error?e.message:'无法保存预处理结果')}
  finally{if(derive){setPending(false);onProcessing?.(false)}}
 }
 const [comparing,compare]=useState(false)
 const before=()=>{compare(true);onPreview(false)}
 const after=()=>{compare(false);onPreview(true)}
 const [preset,setPreset]=useState('custom')
 const set=(value:Partial<EnhancementDraft>)=>{setPreset('custom');onChange({...draft,...value})}
 const choose=(name:string)=>{
  setPreset(name)
  if(name==='custom')return
  const [center,width]=name==='lung'?[-600,1400]:automatic
  onChange({...neutral,center,width})
 }
 const control=(key:keyof EnhancementDraft,label:string,min:number,max:number,step=1,suffix='')=>{
  const value=Number(draft[key])
  const update=(n:number)=>set({[key]:n})
  return <div className="enhancement-slider" key={key}>
    <span>{label}</span>
    <ParameterSlider label={false} aria-label={label} min={min} max={max} step={step} value={value} onChange={n=>update(Number(n))}/>
    <InputNumber aria-label={label+'数值'} theme="column" suffix={suffix} value={value} min={min} max={max} step={step}
      onChange={n=>{if(typeof n==='number')update(n)}}/>
  </div>
 }
 return <Dialog visible header="图像高级预处理" mode="modeless" draggable dialogClassName="reconstruction-parameters" className="bench-dialog" width={552} placement="top" top="var(--bench-dialog-top, 128px)" closeBtn={!pending} closeOnEscKeydown={!pending} onClose={()=>{if(!pending)onClose()}}
  footer={<div className="source-filter-actions">
    <Button theme="default" variant="outline" disabled={pending} onClick={()=>choose('auto')}>恢复自动</Button>
    <Button theme="default" variant="outline" disabled={pending} onClick={onClose}>取消</Button>
    <Button theme="primary" loading={pending} onClick={submit}>应用</Button>
  </div>}>
  <DialogHint>{derive?'去噪将生成可用于分割的新序列，保留原始影像。':'调整切片显示，不修改原始灰度和分割数据。'}</DialogHint>
  {error&&<Alert theme="error" message={error}/>}
  <fieldset disabled={pending} style={{border:0,padding:0,margin:0,minWidth:0,pointerEvents:pending?'none':undefined}}>
  <div className="bench-form enhancement-fields">
   <label>预设<Select options={[{label:'序列默认',value:'auto'},...(ct?[{label:'肺部窗',value:'lung'}]:[]),{label:'自定义',value:'custom'}]}
     value={preset} onChange={v=>choose(String(v))}/></label>
   <div className="enhancement-compare">
    <Checkbox checked={preview} onChange={onPreview}>实时预览</Checkbox>
    <Button theme="default" variant="outline" disabled={!preview&&!comparing}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);before()}}
      onPointerUp={after} onPointerCancel={after} onBlur={()=>{if(comparing)after()}}
      onKeyDown={e=>{if(e.key===' ')before()}} onKeyUp={e=>{if(e.key===' ')after()}}>按住看原图</Button>
   </div>
   <strong>显示增强</strong>
   {control('brightness','亮度',-100,100,1,'%')}
   {control('contrast','对比度',10,250,1,'%')}
   {control('gamma','伽马',20,300,1,'%')}
   {control('width','窗宽',1,Math.max(4096,automatic[1],draft.width),1,ct?'HU':'')}
   {control('center','窗位',Math.min(-2048,draft.center),Math.max(3071,draft.center),1,ct?'HU':'')}
   <Checkbox checked={draft.multiscale} onChange={multiscale=>set({multiscale})}>多尺度显示增强</Checkbox>
   {draft.multiscale&&<>
     {control('detail','细节尺度',.1,3,.05,'mm')}
     {control('structure','结构尺度',.1,6,.05,'mm')}
     {control('strength','结构增强',0,2,.05)}
     {control('limit','最大增强幅度',.1,20,.1,'%')}
   </>}
   <strong>去噪</strong>
   <div className="enhancement-compare">
     <Checkbox checked={draft.median} onChange={median=>set({median})}>中值去噪</Checkbox>
     <Select disabled={!draft.median} value={draft.radius} options={[{value:1,label:'3 × 3 × 1'},{value:2,label:'5 × 5 × 1'}]} onChange={v=>set({radius:v===2?2:1})}/>
   </div>
   <Checkbox checked={draft.diffusion} onChange={diffusion=>set({diffusion})}>保边扩散去噪</Checkbox>
   {draft.diffusion&&<>
     {control('iterations','迭代次数',1,10)}
     {control('edge','边缘保护阈值',1,512,1,ct?'HU':'')}
     {control('rate','单次扩散强度',.01,.24,.01)}
     {control('post','后置平滑尺度',0,2,.1,'mm')}
   </>}
   <Checkbox checked={pin} onChange={setPin}>设为同类影像的默认参数</Checkbox>
  </div>
  </fieldset>
 </Dialog>
}
