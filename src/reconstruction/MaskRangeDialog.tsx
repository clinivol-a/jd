import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {LayerPalette,useLayerPalette} from './LayerPalette'
import {Alert,Button,Checkbox,Dialog,Input,Radio,Select} from 'tdesign-react'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import {DialogHint} from './DialogHint'
import {layerColor} from './layerColor'
import {type Asset,type Bench,nameOf,unique} from './useBench'

type Numeric=number|''
const bonePreset=(name:string)=>name==='骨骼推荐'||name==='骨组织'
export function MaskRangeDialog({b}:{b:Bench}){
 const {dialog,selected,masks,limits}=b
 const palette=useLayerPalette()
 const create=dialog==='新建蒙版',grow=dialog==='区域生长',edit=dialog==='编辑阈值'
 const target=edit?selected:undefined,operation=target?.reconstruction?.operation
 const [sourceId,chooseSource]=useState(grow&&b.tab==='蒙版'?selected?.fileId??'':'')
 const source=masks.find(row=>row.fileId===sourceId)
 const [paused,pause]=useState(false),[neighbors,setNeighbors]=useState(6)
 useLayoutEffect(()=>{
   if(!grow)return
   b.setMaskPick({id:sourceId,paused})
   return ()=>b.setMaskPick(undefined)
 },[sourceId,paused,grow])
 const [keepSource,keep]=useState(true),[singleSlice,setSlice]=useState(false)
 const [name,setName]=useState(()=>target?nameOf(target):unique(create?'蒙版':grow?'生长蒙版':'阈值蒙版',masks))
 const [customColor,setColor]=useState<string>()
 const color=customColor||target?.style.color||(source&&layerColor('蒙版',source.style.color).toLowerCase()===layerColor('蒙版').toLowerCase()?layerColor('对象'):layerColor('蒙版'))
 const ct=b.volume?.modality==='CT'
 const [preset,setPreset]=useState(edit?'自定义':ct&&create?'骨骼推荐':ct&&limits[1]>=300?'骨组织':'全灰度')
 const [excludeSlab,setExclude]=useState(()=>edit?!!(operation&&'excludeSlab' in operation&&operation.excludeSlab):bonePreset(preset))
 const [lower,setLow]=useState<Numeric|undefined>(operation?.low),[upper,setHigh]=useState<Numeric|undefined>(operation?.high)
 const low=lower??(preset==='骨骼推荐'?226:preset==='骨组织'?300:limits[0]),high=upper??(preset==='骨骼推荐'?3071:limits[1])
 const [filter,setFilter]=useState(operation?.filter||'all')
 const [minVoxels,setMin]=useState<Numeric>(operation?.minVoxels??50)
 const [live,setLive]=useState(true),[retry,retryPreview]=useState(0)
 const [result,store]=useState<{key:string;asset?:Asset;error?:string}>()
 const invalid=!source&&(low===''||high===''?'请填写阈值范围。':low>high?'阈值下限不能大于上限。':
   filter==='minimum'&&minVoxels===''?'请填写最少体素数。':'')
 const args=grow?{tool:'grow',point:b.seed,singleSlice,neighbors:singleSlice?6:neighbors,...(source?{fileId:source.fileId,keepSource}:{low,high})}:
   {tool:'range',fileId:target?.fileId,low,high,excludeSlab,minVoxels:minVoxels||50,filter}
 const queue=useRef(Promise.resolve())
 const signature=JSON.stringify([args,b.g.revision,retry])
 const asset=result?.key===signature?result.asset:undefined
 const error=invalid||b.error||(result?.key===signature?result.error:'')
 const missing=grow&&!b.seed||edit&&!target||!name.trim()||!!invalid
 useEffect(()=>{
  let active=true
  store(undefined)
  b.setPreview(undefined)
  b.setError('')
  if(!live||missing)return
  const timer=setTimeout(()=>{
   queue.current=queue.current.then(async()=>{
    if(!active)return
    try{
     const asset=await b.api({...args,mode:'preview'})
     if(active)store({key:signature,asset})
    }catch(e){if(active)store({key:signature,error:(e as Error).message})}
   })
  },250)
  return ()=>{active=false;clearTimeout(timer)}
 },[signature,live,missing])
 useEffect(()=>{if(asset)b.setPreview({asset,color,replace:target?.fileId??source?.fileId})},[color,asset])
 const apply=()=>b.run('正在保存蒙版',async()=>{
  if(missing||live&&!asset||b.formal)return
  await queue.current
  const preview=asset??await b.api({...args,mode:'preview'})
  const updated=source&&!keepSource?source:target
  const result=await b.api({...args,mode:'apply',previewId:preview.previewId,
    style:{name:updated?nameOf(updated):name.trim(),color,opacity:updated?.style.opacity??.5}})
  palette.remember(color)
  b.refresh('蒙版',[result.fileId])
 })
 const limit=(label:string,n:Numeric,set:(value:Numeric)=>void)=>
   <label>{label}{ct?' (HU)':''}<ProfessionalInputNumber aria-label={label} value={n} min={-1e7} max={1e7}
     onChange={v=>{set(typeof v==='number'?v:'');setPreset('自定义')}}/></label>
 return <Dialog visible header={dialog} mode="modeless" draggable dialogClassName="reconstruction-parameters"
   placement="top" top="var(--bench-dialog-top, 128px)" width={460} className="bench-dialog" closeOnOverlayClick={false}
   onClose={()=>{if(!b.busy)b.close()}} onConfirm={apply}
   confirmBtn={{content:'确定',loading:!!b.busy,disabled:!!b.busy||missing||live&&!asset}}
   cancelBtn={{content:'取消',disabled:!!b.busy}}>
  <DialogHint>{grow?(source?'在二维切面或三维源蒙版上单击选取种子点。':'在二维切面单击选取种子点。'):
    create?'设置蒙版名称和灰度范围，预览选中的区域。':
    edit?'调整灰度范围，确认后更新当前蒙版。':'设置灰度上下限，将范围内的体素提取为蒙版。'}</DialogHint>
  {error&&<Alert theme="error" message={error} operation={invalid?undefined:<Button variant="text" onClick={()=>retryPreview(n=>n+1)}>重试</Button>}/>}
  <div className="bench-form" data-preview-ready={!!asset}>
   {create&&<label>名称<Input value={name} maxlength={80} onChange={setName}/></label>}
   {!grow&&<label>预设类型<Select options={[...(ct?['骨骼推荐','骨组织']:[]),'全灰度','自定义'].map(value=>({label:value,value}))}
     value={preset} onChange={v=>{setPreset(String(v));if(v!=='自定义'){setExclude(bonePreset(String(v)));setLow(v==='骨骼推荐'?226:v==='骨组织'?300:limits[0]);setHigh(v==='骨骼推荐'?3071:limits[1])}}}/></label>}
   {grow&&masks.length>0&&<label>生长来源<Select
     options={[{label:'影像灰度',value:'volume'},...masks.map(row=>({label:nameOf(row),value:row.fileId}))]}
     value={sourceId||'volume'} onChange={v=>{chooseSource(v==='volume'?'':String(v));keep(true);pause(false);b.setSeed(undefined)}}/></label>}
   {grow&&source&&<div className="bench-readout"><span>源蒙版颜色</span><span className="bench-source-swatch">
     <i style={{background:layerColor('蒙版',source.style.color)}}/>{layerColor('蒙版',source.style.color).toUpperCase()}</span></div>}
   <div className="bench-color-field" role="group" aria-label="颜色">{grow?'目标颜色':'颜色'}
     <LayerPalette compact palette={palette} value={color} onChange={setColor} disabled={!!b.busy}/></div>
   {!grow&&<GrayDistribution b={b} low={Number(low)} high={Number(high)}/>}
   {grow&&<div className="bench-seed">种子点<div className="mask-selection">
     <output aria-label="种子点坐标 X / Y / Z">{b.seed?b.seed.map(n=>n+1).join(' / '):'待选取'}</output>
     <div className="mask-stroke-actions"><Button theme="default" variant="outline" disabled={!!b.busy} onClick={()=>pause(!paused)}>{paused?'开始':'停止'}</Button>
     <Button theme="default" variant="outline" disabled={!b.seed||!!b.busy} onClick={()=>b.setSeed(undefined)}>清除</Button></div>
   </div></div>}
   {!source&&<>{limit('阈值下限',low,setLow)}{limit('阈值上限',high,setHigh)}</>}
   {grow?<label>生长范围<Radio.Group options={[{label:'多层',value:0},{label:'单层（轴状位）',value:1}]}
      value={Number(singleSlice)} onChange={v=>setSlice(v===1)}/></label>:
     <label>连通区域<Select options={[{value:'all',label:'保留全部'},{value:'largest',label:'最大连通区域'},{value:'minimum',label:'过滤碎片'}]} value={filter} onChange={v=>setFilter(String(v))}/></label>}
   {grow&&!singleSlice&&<label>邻域连接<Radio.Group value={neighbors} onChange={n=>setNeighbors(Number(n))}
     options={[6,18,26].map(value=>({value,label:String(value)}))}/></label>}
   {filter==='minimum'&&<label>最少体素<ProfessionalInputNumber min={2} decimalPlaces={0} max={192**3}
     value={minVoxels} onChange={v=>setMin(typeof v==='number'?v:'')}/></label>}
   <div className="bench-toggles">
     <Checkbox checked={live} onChange={setLive}>实时预览</Checkbox>
     {ct&&!grow&&<Checkbox checked={excludeSlab} onChange={setExclude}>自动排除扫描支架</Checkbox>}
     {source&&<Checkbox checked={keepSource} onChange={keep}>保留源蒙版</Checkbox>}
   </div>
  </div>
 </Dialog>
}

function GrayDistribution({b,low,high}:{b:Bench;low:number;high:number}){
 const {histogram:bins,limits}=b
 if(!bins.length)return null
 const [min,max]=limits
 const total=bins.reduce((sum,n)=>sum+n,0)
 const peak=Math.log1p(Math.max(...bins))
 const selected=(v:number)=>v>=low&&v<=high
 const format=(v:number)=>Number(v.toFixed(2))
 return <div className="bench-distribution" role="group" aria-label="灰度直方图">
  灰度分布
  {bins.length<=2?<div>{bins.map((n,i)=>{
   const share=n/total*100
   return <div key={i} className="bench-level">
    <span>{format(limits[i])}</span>
    <div><i data-selected={selected(limits[i])} style={{width:share+'%'}}/></div>
    <span>{share.toFixed(1)}%</span>
   </div>
  })}</div>:<div>
   <div className="bench-hist">{bins.map((n,i)=><i key={i} data-selected={selected(min+i*(max-min)/(bins.length-1))} style={{height:100*Math.log1p(n)/peak+'%'}}/>)}</div>
   <div className="bench-axis"><span>{format(min)}</span><span>{format(max)}</span></div>
  </div>}
 </div>
}
