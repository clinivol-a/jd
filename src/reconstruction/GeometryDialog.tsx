import {useEffect, useState} from 'react'
import {Alert, Button, Checkbox, Dialog, Input, Radio, Select} from 'tdesign-react'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import {MeshWorkspace} from './MeshWorkspace'
import {DialogHint} from './DialogHint'
import {nameOf, unique, type Asset, type Bench} from './useBench'
import {layerColor} from './layerColor'

export const geometry = ['移动','旋转','镜像操作','重新缩放','编辑轮廓','光滑操作','减面操作','包裹操作','3D 布尔操作']
const axes=['X','Y','Z']
const methods=[{label:'并集',value:'add'},{label:'差集（A − B）',value:'subtract'},{label:'交集',value:'intersect'}]
const planes=['矢状面','冠状面','轴状面']
type NumberField=number|''
type GeometryPreview=Asset&{wrap?:{detail:number;gap:number;protect:boolean}}
const format=(n:number)=>Number(n.toFixed(4))

export function GeometryDialog({b}:{b:Bench}){
  const {dialog:tool,models,busy}=b
  const boolean=tool==='3D 布尔操作',move=tool==='移动',rotate=tool==='旋转',scale=tool==='重新缩放'
  const smooth=tool==='光滑操作',reduce=tool==='减面操作',wrap=tool==='包裹操作',cut=tool==='编辑轮廓'
  const [id,choose]=useState(b.ids[0])
  const [others,setOthers]=useState(()=>b.ids.slice(1).length?b.ids.slice(1):[models.find(row=>row.fileId!==id)?.fileId].filter(Boolean) as string[])
  const model=models.find(m=>m.fileId===id)
  const [method,setMethod]=useState('add')
  const [axis,setAxis]=useState(0)
  const [value,setValue]=useState<NumberField>(scale?1:cut?0:reduce?50:2)
  const [factor,setFactor]=useState<NumberField>(.45)
  const [tolerance,setTolerance]=useState<NumberField>(.03)
  const [reduction,setReduction]=useState('比例')
  const [angle,setAngle]=useState<NumberField>(15)
  const [passes,setPasses]=useState<NumberField>(10)
  const [unit,setUnit]=useState('mm')
  const [uniform,setUniform]=useState(true)
  const [factors,setFactors]=useState<NumberField[]>([1,1,1])
  const [localWrap,setLocalWrap]=useState(true)
  const [autoDetail,setAutoDetail]=useState(true)
  const adaptive=wrap&&localWrap&&autoDetail
  const [detail,setDetail]=useState<NumberField>(.5)
  const [gap,setGap]=useState<NumberField>(.5)
  const [protect,setProtect]=useState(true)
  const [sculpt,setSculpt]=useState(false)
  const edge=reduce&&reduction==='边缘',byTolerance=reduce&&reduction!=='比例'
  const [vector,setVector]=useState<NumberField[]>([0,0,0])
  const [live,setLive]=useState(true)
  const [showOriginal,setShowOriginal]=useState(false)
  const [customName,rename]=useState<string>()
  const [result,setResult]=useState<{key:string;asset?:GeometryPreview;error?:string}>()
  const [retry,refresh]=useState(0)
  const modelLabel=model?nameOf(model):''
  const action=boolean?methods.find(m=>m.value===method)!.label.split('（')[0]:tool
  const name=customName??unique(modelLabel.slice(0,65)+' · '+action,models)
  const bounds=model?.reconstruction?.bounds
  const lengths=bounds?.[1].map((n,i)=>n-bounds[0][i])
  const options=models.map(m=>({value:m.fileId,label:nameOf(m)}))
  const args={mode:'geometry',tool,ids:boolean?[id,...others]:[id],axis,value,showOriginal,
    method:boolean?method:undefined,vector:move||rotate?vector:undefined,factor:smooth?factor:undefined,
    tolerance:byTolerance?tolerance:undefined,edge:edge?{angle,passes}:undefined,unit:move?unit:undefined,
    factors:scale&&!uniform?factors:undefined,wrap:wrap&&localWrap?{detail:adaptive ? 0.5 : detail,gap,protect,auto:adaptive}:undefined}
  const identity=(move||rotate)&&!vector.some(n=>n!==0)||scale&&(uniform?value===1:factors.every(n=>n===1))
  const incomplete=!model||sculpt||value===''||scale&&!uniform&&factors.includes('')||edge&&(angle===''||passes==='')||
    wrap&&localWrap&&(!adaptive&&detail===''||gap==='')||smooth&&factor===''||reduce&&byTolerance&&tolerance===''||
    (move||rotate)&&vector.includes('')||boolean&&(!others.length||others.length>11)
  const key=JSON.stringify([args,b.g.revision,retry])
  const preview=result?.key===key?result.asset:undefined
  const issue=b.error||(result?.key===key?result.error:'')
  const ready=!incomplete&&!identity
  useEffect(()=>{
    let active=true
    b.setPreview(undefined)
    b.setError('')
    setResult(undefined)
    if(!ready||!live&&!adaptive)return
    const timer=setTimeout(async()=>{
      try{
        const asset:GeometryPreview=await b.api({...args,preview:true})
        if(active){
          if(adaptive&&!asset.wrap)throw Error('未能读取自动包裹参数，请重试。')
          setResult({key,asset})
          if(live)b.setPreview({asset,replace:showOriginal?undefined:id,
            replaceOthers:boolean?others:undefined,color:model?.style.color||layerColor('对象')})
        }
      }catch(e){if(active)setResult({key,error:(e as Error).message})}
    },240)
    return ()=>{active=false;clearTimeout(timer)}
  },[key,live,ready])
  const disabled=!!busy||!ready||!name.trim()||(live||adaptive)&&!preview
  const apply=()=>b.run('正在处理模型',async()=>{
    if(disabled||b.formal)return
    // Freeze the exact grid used by the accepted preview, even after an automatic retry.
    const chosenWrap=adaptive&&preview?.wrap?{...preview.wrap,auto:false}:args.wrap
    const row=await b.api({...args,wrap:chosenWrap,style:{name:name.trim(),color:model?.style.color}})
    b.refresh('对象',[row.fileId])
  })
  const number=(label:string,v:NumberField,change:(n:NumberField)=>void,min=-10000,max=10000,step=1,precision=2)=>
    <ProfessionalInputNumber aria-label={label} value={v} disabled={!!busy} min={min} max={max} step={step}
      decimalPlaces={precision} onChange={n=>change(typeof n==='number'?n:'')}/>
  const hint=cut?'按所选方向裁切，保留正向一侧并封口。':wrap&&!localWrap?'凸包包裹会封闭孔洞并移除凹陷。':
    wrap?'调整细节尺寸和间隙，预览包裹后的模型。':
    scale?(uniform?'等比缩放，修改任一方向的尺寸会同步更新其余方向。':'分别设置各轴的缩放倍率或目标尺寸。'):
    move?'选择位移单位，设置模型沿各轴移动的距离。':
    rotate?'设置模型绕各坐标轴旋转的角度。':
    boolean?'选择参与运算的模型，计算并集、差集或交集。':
    smooth?'调整迭代次数和光滑系数，预览表面变化。':
    reduce?'选择减面方式，预览减少三角面后的模型。':
    '选择镜像平面，预览对称翻转后的模型。'
  const reset=()=>{setVector([0,0,0]);setValue(scale?1:2);setFactors([1,1,1])}
  if(sculpt)return <MeshWorkspace b={b} initial={id} brush/>
  return <Dialog visible className="bench-dialog" dialogClassName="reconstruction-parameters" header={tool}
    width={scale?576:480} draggable mode="modeless" placement="top" top="var(--bench-dialog-top, 128px)"
    closeOnOverlayClick={false} onClose={()=>{if(!busy)b.close()}} onConfirm={apply}
    confirmBtn={{content:'确定',disabled,loading:!!busy}} cancelBtn={{content:'取消',disabled:!!busy}}>
    <DialogHint>{hint}</DialogHint>
    {issue&&<Alert theme="error" message={issue} operation={<Button variant="text" onClick={()=>refresh(n=>n+1)}>重试</Button>}/>}
    <div className="bench-form" data-preview-ready={!!preview}>
      <label>{boolean?'模型 A':'三维模型'}<Select options={options} value={id} disabled={!!busy}
        onChange={v=>{
          const next=String(v)
          if(boolean)setOthers(others.map(item=>item===next?id:item))
          choose(next)
        }}/></label>
      {boolean&&<>
        <label>运算<Select value={method} options={methods} onChange={v=>setMethod(String(v))}/></label>
        <label>模型 B<Select multiple minCollapsedNum={2} max={11} value={others}
          options={options.filter(o=>o.value!==id)} onChange={v=>setOthers(v as string[])}/></label>
      </>}
      {move&&<label>位移单位<Radio.Group value={unit} options={[{label:'毫米',value:'mm'},{label:'像素',value:'pixel'}]}
        onChange={v=>{setUnit(String(v));reset()}}/></label>}
      {(move||rotate)&&axes.map((axis,i)=>{
        const label=axis+(move?(unit==='mm'?' 轴位移 (mm)':' 轴位移 (px)'):' 轴旋转 (°)')
        return <label key={axis}>{label}{number(label,vector[i],n=>setVector(current=>current.map((v,j)=>j===i?n:v)))}</label>
      })}
      {scale&&<div className="bench-scale">
        <span>方向</span><span>倍率</span><span>尺寸 (mm)</span>
        {axes.map((axis,i)=>{
          const length=lengths?.[i],ratio=uniform?value:factors[i]
          const update=(n:NumberField)=>uniform?setValue(n):setFactors(a=>a.map((old,j)=>i===j?n:old))
          return <div key={axis}><span>{axis}</span>
            {number(axis+' 轴倍率',ratio,update,.0001,10000,.01,4)}
            {length?number(axis+' 轴尺寸',ratio===''?'':format(length*ratio),n=>update(n===''?'':n/length),length*.0001,length*10000,1,4):<span>—</span>}
          </div>
        })}
      </div>}
      {scale&&<Checkbox checked={uniform} onChange={yes=>{
        if(yes)setValue(factors[0])
        else{setFactors([value,value,value]);setValue(1)}
        setUniform(yes)
      }}>均匀缩放</Checkbox>}
      {tool==='镜像操作'&&<label>镜像平面<Radio.Group options={planes.map((label,value)=>({label,value}))}
        value={axis} onChange={v=>setAxis(Number(v))}/></label>}
      {cut&&<>
        <div className="bench-readout"><span>局部编辑</span><Button theme="default" variant="outline"
          disabled={!model||!!busy} onClick={()=>{b.setPreview(undefined);b.setError('');setSculpt(true)}}>打开轮廓画笔</Button></div>
        <label>裁切方向<Radio.Group value={axis} options={axes.map((label,value)=>({label,value}))} onChange={v=>setAxis(Number(v))}/></label>
        <label>距中心 (mm){number('距中心',value,setValue)}</label>
      </>}
      {smooth&&<>
        <label>迭代次数{number('迭代次数',value,setValue,1,20,1,0)}</label>
        <label>光滑系数{number('光滑系数',factor,setFactor,.01,1,.05)}</label>
      </>}
      {reduce&&<>
        <label>减面方式<Radio.Group value={reduction} onChange={v=>setReduction(String(v))}
          options={['比例','公差','边缘']}/></label>
        {byTolerance?<label>公差 (mm){number('公差',tolerance,setTolerance,.001,10000,.01,3)}</label>:
          <label>保留比例 (%){number('保留比例',value,setValue,1,99,1,0)}</label>}
      </>}
      {edge&&<>
        <label>边缘角度 (°){number('边缘角度',angle,setAngle,0,180,1,1)}</label>
        <label>迭代次数{number('迭代次数',passes,setPasses,1,20,1,0)}</label>
      </>}
      {wrap&&<>
        <label>包裹方式<Radio.Group value={Number(localWrap)} onChange={v=>setLocalWrap(!!v)}
          options={[{label:'间隙闭合',value:1},{label:'凸包',value:0}]}/></label>
        {localWrap&&<>
          <label>最小细节 (mm)<ProfessionalInputNumber aria-label="最小细节"
            value={adaptive?preview?.wrap?.detail??'':detail} placeholder={adaptive&&!issue?'计算中':'请输入'}
            disabled={!!busy} min={.01} max={100} step={.1} decimalPlaces={2}
            onChange={n=>{setAutoDetail(false);setDetail(typeof n==='number'?n:'')}}/></label>
          <label>闭合距离 (mm){number('间隙闭合距离',gap,setGap,0,100,.1)}</label>
          <div className="bench-toggles">
            <Checkbox checked={autoDetail} disabled={!!busy} onChange={yes=>{
              if(!yes&&preview?.wrap)setDetail(preview.wrap.detail)
              setAutoDetail(yes)
            }}>自动调整细节</Checkbox>
            <Checkbox checked={protect} disabled={!!busy} onChange={setProtect}>保护薄壁</Checkbox>
          </div>
        </>}
      </>}
      {(wrap||reduce)&&<div className="bench-readout"><span>三角面数</span><output>
        {model?.reconstruction?.triangles.toLocaleString()??'—'} → {preview?.triangles.toLocaleString()??'—'}
      </output></div>}
      <label>新模型名称<Input maxlength={80} value={name} onChange={rename}/></label>
      <div className="bench-toggles">
        <Checkbox checked={live} onChange={setLive}>实时预览</Checkbox>
        {!boolean&&<Checkbox checked={showOriginal} onChange={setShowOriginal}>保持原件</Checkbox>}
        {(move||rotate||scale)&&<Button theme="default" variant="outline" onClick={reset}>重置</Button>}
      </div>
    </div>
  </Dialog>
}
