import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {Alert, Button, Checkbox, Dialog, Input, InputNumber, Radio, Select, Slider} from 'tdesign-react'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import {nameOf, unique, type Asset, type Bench} from './useBench'
import {layerColor} from './layerColor'
import {DialogHint} from './DialogHint'
import './maskSegmentation.css'
import type {MaskMark} from './MaskDrawing'

const tools:Record<string,string> = {
  动态区域生长:'dynamicGrow', 编辑蒙版:'sliceBrush', '3D蒙版擦除':'eraseSphere', 多断层编辑:'sliceBrush',
  分离蒙版:'isolate', 布尔操作:'maskBoolean', 拆分蒙版:'split',
}
export const segmentationTools = Object.keys(tools)
export const seedTools = ['区域生长','动态区域生长','编辑蒙版','3D蒙版擦除','多断层编辑','分离蒙版']

type Preview = Asset & {seedIntensity?:number}
type Numeric = number | ''

export function SegmentationDialog({b}:{b:Bench}) {
  const {dialog,masks,seed,volume}=b
  const tool=tools[dialog]
  const grow=tool==='dynamicGrow', sphere=tool==='eraseSphere', brush=tool==='sliceBrush'
  const split=tool==='split', boolean=tool==='maskBoolean'
  const single=dialog==='编辑蒙版'
  const isolate=tool==='isolate',multi=brush&&!single
  const [shape,chooseShape]=useState<'point'|'lasso'|'rectangle'|'stroke'>('point')
  const drawing=shape!=='point'
  const needPoint=!drawing&&seedTools.includes(dialog)
  const [overwrite,setOverwrite]=useState(false)
  const [target,setTarget]=useState('')
  const [fillHoles,fill]=useState(false)
  const [diameter,resize]=useState(10),[influence,weight]=useState(0)
  const [remove,setRemove]=useState(false)
  const [marks,setMarks]=useState<MaskMark[]>([])
  const [drawingIssue,report]=useState('')
  const [auto,interpolate]=useState(true)
  const [once,interpolateOnce]=useState(false)
  const [threshold,limit]=useState(false)
  const [minimum,setMin]=useState<Numeric>(0),[maximum,setMax]=useState<Numeric>(3000)
  const lastMark=marks[marks.length-1]
  const keyCount=new Set(marks.map(m=>m.axis+':'+m.slice)).size
  const clear=()=>{setMarks([]);report('');interpolateOnce(false)}
  const derived=!sphere&&!brush&&!overwrite&&!target
  useLayoutEffect(()=>{
    if(!drawing||b.busy||b.formal)return
    b.setDrawing({marks,kind:sphere?'projected':shape,remove,diameter,append:mark=>{
      if(!split&&new Set(mark.points.map(p=>p.join(','))).size<3){
        report('请按住左键拖动，圈出有效区域。');return
      }
      if(single&&lastMark&&mark.slice!==lastMark.slice){
        report('编辑蒙版仅处理单个切片。请先应用本次选区或使用多断层编辑。');return
      }
      if(!split&&lastMark&&mark.axis!==lastMark.axis){
        report('跨层绘制请使用同一切面方向，或清空选区后切换。');return
      }
      if(marks.length>=(sphere?8:64)||marks.reduce((count,m)=>count+m.points.length,0)+mark.points.length>4096){
        report('选区笔迹过多，请撤销部分笔迹或先应用当前选区。');return
      }
      report('')
      interpolateOnce(false)
      setMarks([...marks,mark])
    }})
    return ()=>b.setDrawing(undefined)
  },[marks,shape,remove,diameter,b.busy,b.formal])

  const [resultName,setName]=useState(()=>unique(split?'拆分蒙版 A':dialog,masks))
  const [secondName,setSecondName]=useState(()=>unique('拆分蒙版 B',masks))
  const invalidName=derived&&(!resultName.trim()||split&&!secondName.trim())
  const duplicate=split&&!!resultName.trim()&&resultName.trim()===secondName.trim()
  const [id,setId]=useState((b.tab==='蒙版'&&b.selected||masks[0])?.fileId)
  const [other,setOther]=useState(masks.find(m=>m.fileId!==id&&b.ids.includes(m.fileId))?.fileId)
  const mask=masks.find(m=>m.fileId===(grow?target:id))
  const remaining=masks.filter(m=>m.fileId!==id)
  const otherId=remaining.find(m=>m.fileId===other)?.fileId??remaining[0]?.fileId
  const defaultTolerance=volume?.modality==='CT'?100:Math.round((b.limits[1]-b.limits[0])/10)
  const [lowTolerance,setLowTolerance]=useState<Numeric>(defaultTolerance)
  const [highTolerance,setHighTolerance]=useState<Numeric>(defaultTolerance)
  const [singleSlice,setSingleSlice]=useState(false)
  const [radius,setRadius]=useState<Numeric>(3)
  const [paint,setPaint]=useState(false)
  const [first,setFirst]=useState<Numeric>(1)
  const [last,setLast]=useState<Numeric>(volume?.z??1)
  const [axis,setAxis]=useState(0)
  const size=volume?[volume.x,volume.y,volume.z]:[1,1,1]
  const [cut,setCut]=useState<Numeric>(Math.floor(size[0]/2))
  const [method,setMethod]=useState('union')
  const [failure,setFailure]=useState('')
  const [retry,setRetry]=useState(0)
  const [result,setResult]=useState<{key:string;data:Preview}>()
  const invalid = !drawing&&((brush||sphere)&&radius===''||grow&&(lowTolerance===''||highTolerance==='')||split&&cut===''||brush&&(first===''||last===''))
    ? '请填写完整参数。'
    : !drawing&&brush&&Number(first)>Number(last)?'起始层不能大于结束层。'
    : drawing&&threshold&&(minimum===''||maximum===''||minimum>maximum)?'请输入有效的阈值范围。'
    : (!grow&&!mask)?'请先创建蒙版。':boolean&&!otherId?'请选择两个不同的蒙版。':''
  const incomplete=drawing&&(!marks.length||split&&(!marks.some(m=>m.remove)||!marks.some(m=>!m.remove)))
  const params = invalid||incomplete||needPoint&&!seed?undefined:{
    tool, fileId:grow?target||undefined:id, point:needPoint?seed:undefined,
    ...(drawing?{marks,paint,overwrite,influence,interpolate:!single&&(auto||once),threshold:threshold?[minimum,maximum]:undefined}:
      grow?{lowTolerance,highTolerance,singleSlice,fillHoles}:sphere?{radius}:brush?{radius,first:single?seed?.[2]:Number(first)-1,last:single?seed?.[2]:Number(last)-1,paint}:
      split?{axis,cut}:boolean?{otherId,method,overwrite}:{overwrite}),
  }
  const key=JSON.stringify([params,b.g.revision,retry])
  const preview=result?.key===key?result.data:undefined
  const color=layerColor('蒙版',!derived?mask?.style?.color:undefined)

  // Serialize previews. The backend accepts one running calculation per task.
  const queue=useRef(Promise.resolve())
  useEffect(()=>{
    let active=true
    b.setPreview(undefined)
    b.setError('')
    setFailure('')
    setResult(undefined)
    if(!params)return
    const timer=setTimeout(()=>{
      queue.current=queue.current.then(async()=>{
        if(!active)return
        try{
          const data=await b.api({...params,mode:'preview'}) as Preview
          if(active){
            setResult({key,data})
            b.setPreview({asset:data,color,replace:params.fileId,replaceOthers:boolean&&otherId?[otherId]:undefined})
          }
        }catch(e){
          if(active)setFailure((e as Error).message)
        }
      })
    },300)
    return ()=>{active=false;clearTimeout(timer)}
  },[key])

  const apply=()=>b.run('正在保存蒙版',async()=>{
    if(!params||!preview||b.formal||duplicate||invalidName)return
    const name=mask&&!derived?nameOf(mask):resultName.trim()
    const row=await b.api({...params,mode:'apply',previewId:preview.previewId,
      style:{name,color,opacity:!derived?mask?.style?.opacity??.5:.5},
      secondStyle:split?{name:secondName.trim(),color:layerColor('对象'),opacity:.5}:undefined})
    b.refresh('蒙版',[row.fileId])
  })
  const number=(label:string,value:Numeric,change:(n:Numeric)=>void,min:number,max:number,decimalPlaces=0)=>
    <label>{label}<ProfessionalInputNumber aria-label={label} value={value} disabled={!!b.busy}
      min={min} max={max} decimalPlaces={decimalPlaces} onChange={n=>change(typeof n==='number'?n:'')}/></label>
  const options=(rows:typeof masks)=>rows.map(m=>({value:m.fileId,label:nameOf(m)}))
  const title=sphere?'3D 蒙版擦除':dialog
  const help=drawing?(split?'在任一二维切面分别涂画区域 A 和 B。':
    sphere?'在三维视图圈选，沿当前视线贯穿擦除所选蒙版。':
    single?'在二维切面按住左键拖动，松开后闭合选区。':'在同一方向的切面绘制选区，可滚动切换关键切片。'):grow?'在二维切面单击选取种子点，按灰度容差生长。':
    sphere?'在二维切面单击选取擦除球心。':
    single?'单击选取画笔中心，仅编辑所选轴状层。':
    brush?'单击选取画笔中心，编辑指定范围内的轴状层。':
    tool==='isolate'?'在二维切面单击要分离的连通区域。':
    boolean?'选择两个蒙版，计算并集、差集或交集。':'选择切面方向和层号，将源蒙版拆分为两个区域。'
  const issue=invalid||drawingIssue||failure||b.error||(duplicate?'两份蒙版的名称不能相同。':'')
  const intensity=preview?.seedIntensity
  const units=volume?.modality==='CT'?' HU':''
  const suffix=units?' (HU)':''
  return <Dialog visible draggable dialogClassName="reconstruction-parameters" mode="modeless" placement="top" top="var(--bench-dialog-top, 128px)" header={title}
    width={460} className="bench-dialog" closeOnOverlayClick={false} onClose={()=>{if(!b.busy)b.close()}}
    cancelBtn={{content:'取消',disabled:!!b.busy}} onConfirm={apply} confirmBtn={{content:'确定',loading:!!b.busy||!!params&&!preview&&!issue,disabled:!preview||!!drawingIssue||!!b.busy||b.formal||!!invalidName||duplicate}}>
    <DialogHint>{help}</DialogHint>
    {issue&&<Alert theme="error" message={issue} operation={failure?<Button size="small" variant="text"
      onClick={()=>setRetry(n=>n+1)}>重试</Button>:undefined}/>}
    <div className="bench-form" data-preview-ready={!!preview}>
      {!grow&&<label>{boolean?'蒙版 A':'源蒙版'}<Select disabled={!!b.busy} value={id} options={options(masks)}
        onChange={v=>{setId(String(v));b.setSeed(undefined);clear()}}/></label>}
      {grow&&<label>目标蒙版<Select disabled={!!b.busy} value={target||'new'}
        options={[{label:'新建蒙版',value:'new'},...options(masks)]}
        onChange={v=>setTarget(v==='new'?'':String(v))}/></label>}
      {(brush||sphere||isolate||split)&&<label>{split?'拆分方式':'选区工具'}
        <Radio.Group disabled={!!b.busy} value={shape} onChange={v=>{
          chooseShape(v as typeof shape);b.setSeed(undefined);setRemove(false);limit(false);clear()
        }} options={split?[{label:'按切面',value:'point'},{label:'区域标记',value:'stroke'}]:[
          {label:sphere?'球形':isolate?'连通区':'画笔',value:'point'},{label:'套索',value:'lasso'},
          ...(!sphere?[{label:'矩形',value:'rectangle'}]:[])]}/>
      </label>}
      {drawing&&<>
        {split&&<>
          <label>标记区域<Radio.Group value={Number(remove)} onChange={v=>setRemove(v===1)}
            options={[{value:0,label:'区域 A'},{value:1,label:'区域 B'}]}/></label>
          <div className="bench-seed">画笔大小<div className="mask-drawing-slider"><Slider min={1} max={80}
            value={diameter} onChange={n=>resize(Number(n))}/><output>{diameter} px</output></div></div>
          <div className="bench-seed">种子距离影响<div className="mask-drawing-slider"><Slider min={0} max={1} step={.01}
            value={influence} onChange={n=>weight(Number(n))}/><output>{influence.toFixed(2)}</output></div></div>
        </>}
        {(multi||isolate)&&<>
          <label>绘制方式<Radio.Group value={Number(remove)} onChange={v=>setRemove(v===1)}
            options={[{value:0,label:'增加选区'},{value:1,label:'擦除选区'}]}/></label>
          <div className="bench-seed">输入视图<output>{lastMark?['轴状位','冠状位','矢状位'][lastMark.axis]:'未设置'} · {keyCount} 张关键切片</output></div>
          {shape==='rectangle'&&lastMark&&<div className="bench-seed">选区尺寸 (px)<div className="mask-drawing-size">
            {[0,1].map(i=>{
              const start=lastMark.points[0][i],end=lastMark.points[2][i]
              const length=i?size[lastMark.axis===0?1:2]:size[lastMark.axis===2?1:0]
              return <InputNumber key={i} aria-label={i?'高':'宽'} suffix={i?'高':'宽'} theme="column" decimalPlaces={0}
                min={2} max={end>=start?length-start:start+1} value={Math.abs(end-start)+1} onChange={v=>{
                 if(typeof v!=='number')return
                 const points=lastMark.points.map(p=>p.slice() as [number,number])
                 const next=start+(v-1)*Math.sign(end-start)
                 points[i?1:3][i]=next;points[2][i]=next
                 setMarks([...marks.slice(0,-1),{...lastMark,points}]);interpolateOnce(false)
                }}/>
            })}
          </div></div>}
          <div className="bench-seed">切片插值<div className="mask-stroke-actions">
            <Checkbox checked={auto} onChange={v=>{interpolate(v);interpolateOnce(false)}}>自动插值</Checkbox>
            <Button variant="outline" disabled={auto||once||keyCount<2} onClick={()=>interpolateOnce(true)}>插值</Button>
          </div></div>
        </>}
        <div className="bench-seed">{split?'标记':'选区'} · {marks.length} 笔<div className="mask-stroke-actions">
          <Button variant="outline" disabled={!marks.length} onClick={()=>{report('');setMarks(marks.slice(0,-1));interpolateOnce(false)}}>撤销</Button>
          <Button variant="outline" disabled={!marks.length&&!drawingIssue} onClick={clear}>清空选区</Button>
        </div></div>
      </>}
      {needPoint&&<div className="bench-seed">{grow?'种子点':sphere?'球心':brush?'画笔中心':'选取位置'}
        <div className="mask-selection">
          <output aria-label="选点坐标 X / Y / Z">{seed?seed.map(n=>n+1).join(' / '):'待选取'}</output>
          <Button variant="text" theme="primary" disabled={!seed||!!b.busy} onClick={()=>b.setSeed(undefined)}>清除选点</Button>
        </div>
      </div>}
      {boolean&&<>
        <label>运算方式<Select disabled={!!b.busy} value={method}
          options={[{value:'union',label:'并集'},{value:'subtract',label:'差集（A − B）'},{value:'intersection',label:'交集'}]}
          onChange={v=>setMethod(String(v))}/></label>
        <label>蒙版 B<Select disabled={!!b.busy} value={otherId} options={options(remaining)} onChange={v=>setOther(String(v))}/></label>
      </>}
      {grow&&<>
        <div className="bench-seed">种子灰度<output>{intensity==null?'—':Number(intensity.toFixed(2))+units}</output></div>
        {number('向下偏差'+suffix,lowTolerance,setLowTolerance,0,1e7,2)}
        {number('向上偏差'+suffix,highTolerance,setHighTolerance,0,1e7,2)}
        <div className="bench-seed">灰度范围<output>{intensity==null||lowTolerance===''||highTolerance===''?'—':
          [intensity-lowTolerance,intensity+highTolerance].map(n=>Number(n.toFixed(2))).join(' 至 ')+units}</output></div>
        <label>生长范围<Radio.Group disabled={!!b.busy} value={Number(singleSlice)} onChange={v=>setSingleSlice(v===1)}
          options={[{label:'多层（6 邻域）',value:0},{label:'单层（轴状位）',value:1}]}/></label>
        <Checkbox checked={fillHoles} onChange={fill}>填充空腔</Checkbox>
      </>}
      {brush&&<>
        <label>操作<Radio.Group disabled={!!b.busy} value={threshold?2:paint?1:0} onChange={v=>{setPaint(v===1);limit(v===2)}}
          options={[{value:0,label:'擦除'},{value:1,label:'涂抹'},...(multi&&drawing?[{value:2,label:'阈值'}]:[])]}/></label>
        {threshold&&number('阈值下限'+suffix,minimum,setMin,-1e7,1e7)}
        {threshold&&number('阈值上限'+suffix,maximum,setMax,-1e7,1e7)}
        {multi&&!drawing&&number('起始层',first,setFirst,1,size[2])}
        {multi&&!drawing&&number('结束层',last,setLast,1,size[2])}
      </>}
      {(boolean||isolate)&&<label>输出方式<Select value={overwrite?'overwrite':'new'} onChange={v=>setOverwrite(v==='overwrite')}
        options={[{label:'新建蒙版',value:'new'},{label:boolean?'替换蒙版 A':'替换源蒙版',value:'overwrite'}]}/></label>}
      {!drawing&&(sphere||brush)&&number('半径 (mm)',radius,setRadius,.01,10000,2)}
      {split&&!drawing&&<>
        <label>方向<Radio.Group disabled={!!b.busy} value={axis} options={['X','Y','Z'].map((label,value)=>({label,value}))}
          onChange={v=>{setAxis(Number(v));setCut(Math.floor(size[Number(v)]/2))}}/></label>
        {number('切面层',cut,setCut,1,size[axis]-1)}
      </>}
      {derived&&<label>{split?'区域 A 名称':'新蒙版名称'}<Input aria-label={split?'区域 A 名称':'新蒙版名称'}
        value={resultName} onChange={setName} maxlength={80} disabled={!!b.busy} placeholder="请输入名称"/></label>}
      {split&&<label>区域 B 名称<Input aria-label="区域 B 名称" value={secondName} onChange={setSecondName}
        maxlength={80} disabled={!!b.busy} placeholder="请输入名称"/></label>}
    </div>
  </Dialog>
}
