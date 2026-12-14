import InputNumber from '../professional/ProfessionalInputNumber'
import {useEffect,useRef,useState} from 'react'
import {Button,Input,Select,Slider,Textarea,Tooltip} from 'tdesign-react'
import {RollbackIcon,RollfrontIcon} from '../design-system/tdesign'
import type {MedicalTool} from './medicalCatalog'
import type {SurfaceSelection} from './medicalSelection'
import {inspectionTools} from './medicalGeometry'
import type {GeometryValues,GeometryResult,HollowBatchItem} from './medicalGeometry'
import {parseGeometryPoints} from './medicalGeometry'
import MedicalPatternInput from './MedicalPatternInput'
import {medicalPatternPresets} from './medicalPatterns'
import type {MedicalPattern} from './medicalPatterns'

import CadToolAlert from './CadToolAlert'
import {useHollowSizing} from './useHollowSizing'
import HollowBatchPanel from './HollowBatchPanel'
import {hollowInputError, type HollowOutline} from './hollowBatch'

export type MedicalToolPanelProps={initialValues?:GeometryValues;editing?:boolean;tool:MedicalTool;sourceName:string;targetName?:string;designName:string;selection:SurfaceSelection;diameter:number;onDiameter:(n:number)=>void;onClear:()=>void;onUndo:()=>void;onRedo:()=>void;onSave:()=>void;onCancel:()=>void;
 onCompute?:(values:GeometryValues,hollowBatch?:HollowBatchItem[])=>void;onOutlines?:(rows:HollowOutline[],hover?:GeometryValues)=>void;onApply?:()=>void;onInvalidate?:()=>void;busy?:boolean;result?:GeometryResult|null;error?:string;onPick?:(key:string)=>void;picked?:{key:string;points:number[][];normal:number[]}|null;picking?:string|null;onStopPick?:()=>void;curves?:{id:string;name:string;points?:number[][]}[];holes?:{id:string}[];patterns?:MedicalPattern[];targetId?:string;patternId?:string;onEditPattern?:(index?:number)=>void;onRemovePattern?:()=>void;removing?:boolean;unavailableReason?:string}
const selectionHints:Record<string,string>={brush:'拖动涂选 · Ctrl/Cmd 擦除 · Shift 包含背面',lasso:'拖动圈选 · Ctrl/Cmd 擦除 · Shift 包含背面',contour:'逐点取点，点击起点闭合 · 拖动调整 · Delete 删点'}
export default function MedicalToolPanel(props:MedicalToolPanelProps){
 return props.tool.id==='hollow'&&!props.editing ? <HollowBatchPanel {...props}/> : <SingleToolPanel {...props}/>
}
function SingleToolPanel({initialValues,onOutlines,editing=false,tool,sourceName,targetName,designName,selection,diameter,onDiameter,onClear,onUndo,onRedo,onSave,onCancel,onCompute,onApply,onInvalidate,busy=false,result,error,onPick,picked,picking,onStopPick,curves=[],holes=[],patterns=[],targetId,patternId,onEditPattern,onRemovePattern,removing=false,unavailableReason=''}:MedicalToolPanelProps){
 const [values,setValues]=useState<GeometryValues>({name:['fit-body','insole','repair-body','plate-body'].includes(tool.id)?designName:tool.name,offset:0,rotation:0,relief:'凸起',kind:'其他',pattern:medicalPatternPresets[0].pattern,_patternSource:'rectangle',_patternName:'矩形',...initialValues})
 const panelRef=useRef<HTMLElement>(null)
 const patch=(values:GeometryValues)=>{onInvalidate?.();setValues(v=>({...v,...values}))}
 const [patternError,setPatternError]=useState('')
 const sizing=useHollowSizing(values,patch)
 const change=(key:string,value:string|number)=>{
  if(tool.id==='hollow'&&(key==='length'||key==='width')) sizing.setSize(key,typeof value==='number'?value:'')
  else patch({[key]:value})
 }
 useEffect(()=>{panelRef.current?.querySelectorAll<HTMLElement>('[data-cad-param]').forEach(field=>{(field.querySelector('textarea')||field.querySelector('input:not([type="file"])'))?.setAttribute('aria-label',field.dataset.cadParam!)})})
 useEffect(()=>{if(!picked)return;const format=(p:number[])=>p.map(n=>Number(n.toFixed(4))).join(', ');setValues(v=>({...v,[picked.key]:picked.points.map(format).join('\n'),...(picked.key==='position'?{axis:format(picked.normal)}:{})}));onInvalidate?.()},[picked])
 useEffect(()=>{
  if(tool.id!=='hollow'||!editing)return
  onOutlines?.(!result?.mesh&&!hollowInputError(values)?[{id:String(values._featureId||'editing'),enabled:true,active:true,values}]:[])
  return ()=>onOutlines?.([])
 },[values,tool.id,editing,result,onOutlines])
 const selecting=tool.id in selectionHints,sourceTarget=!editing&&(tool.target==='source'||tool.target==='region'),checking=inspectionTools.has(tool.id)
 const incomplete=!removing&&tool.parameters.some(f=>{const v=values[f.id];if(f.input==='curve'&&!v&&['adjust-contour','surface-repair'].includes(tool.id))return false;if(v===''||v===undefined)return true;if(f.kind==='number')return !Number.isFinite(Number(v))||Math.abs(Number(v))>10000||!!f.positive&&Number(v)<=0;if(['points','vector','curve'].includes(f.input||'')){if(f.input==='curve'&&curves.some(c=>c.id===v))return false;try{const p=parseGeometryPoints(v);return !p.length||f.input==='vector'&&(p.length!==1||p[0].every(n=>n===0))}catch{return true}}return false})
 const locked=busy||removing
 const blocked=unavailableReason||(incomplete?'请填写完整且有效的参数。':'')
 return <section ref={panelRef} className="cad-medical-panel" aria-label={tool.name+'参数'}>
  <CadToolAlert message={patternError||error||unavailableReason||(selecting?selection.error:removing?'确认后移除此图案的浮雕几何。已有镂空保留其切削参数，可通过撤销恢复。':'')}
    theme={patternError||error||unavailableReason?'error':'warning'}/>
  <div className="cad-medical-content">
   <dl className="cad-tool-context"><div><dt>{sourceTarget?'源模型':'当前操作对象'}</dt><dd>{sourceTarget?sourceName:targetName||'请选择设计实体'}</dd></div>
    {!editing&&(selecting||tool.target==='region')&&<div><dt>当前选区</dt><dd>{tool.id==='fit-body'&&!selection.faces.length?'参考模型全部表面':`${selection.faces.length.toLocaleString()} 个面`}{selection.points.length?` · ${selection.points.length} 个控制点`:''}</dd></div>}
   </dl>
   {selecting?<div className="cad-medical-fields">
    {tool.id==='brush'&&<div className="cad-tool-parameter" data-cad-param="笔刷直径"><label>笔刷直径 / mm</label><InputNumber value={diameter} min={.01} max={500} step={.5} onChange={n=>onDiameter(Number(n)||10)}/><Slider aria-label="笔刷直径滑块" value={Math.min(50,Math.max(.5,diameter))} min={.5} max={50} step={.5} onChange={n=>onDiameter(Number(n))}/></div>}
    <p className="cad-tool-hint">{selectionHints[tool.id]}</p>
    {tool.id==='contour'&&<p className="cad-tool-hint">{selection.closed?'轮廓已闭合':'至少3点后闭合轮廓'}</p>}
    <div className="cad-selection-actions" role="group" aria-label="选区辅助操作"><Tooltip overlayClassName="cad-passive-tooltip" content="撤销"><Button tag="button" variant="text" shape="square" aria-label="撤销选区操作" disabled={!selection.canUndo} icon={<RollbackIcon size={20}/>} onClick={onUndo}/></Tooltip><Tooltip overlayClassName="cad-passive-tooltip" content="重做"><Button tag="button" variant="text" shape="square" aria-label="重做选区操作" disabled={!selection.canRedo} icon={<RollfrontIcon size={20}/>} onClick={onRedo}/></Tooltip><Button tag="button" variant="text" disabled={!selection.faces.length&&!selection.points.length} onClick={onClear}>重新开始</Button></div>
   </div>:<div className="cad-medical-fields">
    {tool.id==='label'&&onEditPattern&&<div className="cad-pattern-manager"><div className="cad-parameter-label"><label>模型图案</label><Button tag="button" size="small" variant="text" theme="primary" disabled={busy||removing} onClick={()=>onEditPattern()}>新增图案</Button></div><Select aria-label="编辑模型图案" placeholder="新增图案" value={patternId||''} disabled={busy} options={patterns.filter(p=>p.objectId===targetId).map(p=>({label:p.name,value:p.id}))} onChange={id=>{const p=patterns.find(p=>p.id===id);if(p)onEditPattern(p.stepIndex)}}/>{editing&&<Button tag="button" theme="danger" variant="text" size="small" disabled={busy||removing} onClick={onRemovePattern}>移除当前图案</Button>}</div>}
    <fieldset disabled={locked} className="cad-parameter-fields">
    {tool.parameters.map(f=><div className="cad-tool-parameter" data-cad-param={f.name} key={f.id}>
     <div className="cad-parameter-label"><label>{f.name}{f.unit?' / '+f.unit:''}</label>{tool.id==='hollow'&&f.input==='pattern'&&sizing.toggle(locked)}{['points','vector','curve'].includes(f.input||'')&&<Button disabled={locked} tag="button" size="small" variant="text" theme="primary" onClick={()=>picking===f.id?onStopPick?.():onPick?.(f.id)}>{picking===f.id?'结束取点':'模型取点'}</Button>}</div>
     {f.kind==='number'?<InputNumber disabled={locked} placeholder="请输入" min={f.positive ? .001 : -10000} max={10000} step={.1} decimalPlaces={3} value={typeof values[f.id]==='number'?values[f.id] as number:''} onChange={n=>change(f.id,typeof n==='number'&&Number.isFinite(n)?n:'')}/>:f.kind==='choice'?<Select disabled={locked} value={values[f.id]||''} options={f.options!.map(v=>({label:v,value:v}))} onChange={n=>change(f.id,String(n))}/>:f.input==='hole'?<Select disabled={locked} placeholder="请选择孔" value={values[f.id]||''} options={holes.map((h,i)=>({label:'孔'+(i+1),value:h.id}))} onChange={n=>change(f.id,String(n))}/>:f.input==='pattern'?<MedicalPatternInput disabled={locked} values={values} patterns={patterns} tool={tool.id==='hollow'?'hollow':'label'} onError={setPatternError} onChange={tool.id==='hollow'?sizing.selectPattern:patch}/>:f.input?<>{f.input==='vector'&&curves.some(c=>(c.points?.length||0)>=2)&&<Select disabled={locked} aria-label="选用已保存轴线" placeholder="选用已保存轴线" value="" options={curves.filter(c=>(c.points?.length||0)>=2).map(c=>({label:c.name,value:c.id,disabled:c.points![0].every((n,i)=>Math.abs(n-c.points!.at(-1)![i])<1e-8)}))} onChange={id=>{const c=curves.find(c=>c.id===id);if(c?.points)change(f.id,c.points.at(-1)!.map((n,i)=>n-c.points![0][i]).join(', '))}}/>}{f.input==='curve'&&curves.length>0&&<Select disabled={locked} placeholder="选用已保存路径" value={curves.some(c=>c.id===values[f.id])?values[f.id]:''} clearable options={curves.map(c=>({label:c.name,value:c.id}))} onChange={n=>change(f.id,String(n||''))}/>}{!(f.input==='curve'&&curves.some(c=>c.id===values[f.id]))&&<Textarea disabled={locked} value={String(values[f.id]??'')} placeholder={f.input==='vector'?'X, Y, Z（方向向量）':'每行 X, Y, Z'} autosize={{minRows:1,maxRows:4}} onChange={n=>change(f.id,String(n))}/>}</>:<Input disabled={locked} value={String(values[f.id]??'')} maxlength={200} placeholder="请输入" onChange={n=>change(f.id,String(n))}/>}
    </div>)}
    </fieldset>
    {picking&&<p className="cad-tool-hint" role="status">在模型表面取点，完成后点击“结束取点”。</p>}
    {result?.report&&<dl className="cad-values cad-inspection-results" aria-label="检查结果">{result.report.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    {result?.mesh&&<p className="cad-tool-hint" role="status">预览已更新，确认后写入工程。</p>}
    {result?.note&&<p className="cad-tool-hint">{result.note}</p>}
   </div>}
  </div>
  <footer className="cad-tool-footer"><Button tag="button" variant="outline" onClick={onCancel}>{checking?'关闭':'取消'}</Button>{selecting?<Button tag="button" theme="primary" disabled={!selection.faces.length||!!selection.error} onClick={onSave}>保存选区</Button>:<Tooltip content={blocked}><span><Button tag="button" theme={removing?'danger':'primary'} loading={busy} disabled={busy||!onCompute||!!blocked} onClick={()=>result?.mesh?onApply?.():onCompute?.(values)}>{result?.mesh?(removing?'确认移除':editing?'确认修改':'确认生成'):checking?(result?'重新检查':'开始检查'):'生成预览'}</Button></span></Tooltip>}</footer>
 </section>
}
