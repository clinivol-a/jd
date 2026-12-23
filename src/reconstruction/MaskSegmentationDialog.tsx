import {layerColor} from './layerColor'
import {BenchContext,nameOf,unique} from './useBench'
import {useContext,useEffect, useMemo, useRef, useState, type PointerEvent} from 'react'
import {Alert, Button, Checkbox, Dialog, Input, Popconfirm, Select, Slider} from 'tdesign-react'
import {unifiedRequest} from '../business/unifiedClient'
import {displayWindow, type SourceVolume} from './sourceImaging.mjs'
import {usePlane} from './usePlane'
import {objectLabel} from './engineeringAnnotations'
import type {Generation} from './AutomaticReconstruction'
import {ViewSwitch} from '../design-system/ViewSwitch'
import {DialogHint} from './DialogHint'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import {inferenceGrid,inferenceMessage,inferenceModes,isAnatomyModel,useLocalClassifiers} from './useLocalClassifiers'
import './maskSegmentation.css'

type Tool = 'assist' | 'ai' | 'fill' | 'maskFilter'
type Props = {tool:Tool; taskId:string; volume:SourceVolume; generation:Generation; onClose:()=>void; blocked?:boolean; onBusy?:(busy:boolean)=>void}
type Point = [number,number,number]
type Mark = {voxel:Point; foreground:boolean; path?:Point[]}
type ToolMode='point'|'lasso'|'view'|'mark'|'erase'
type Mask = {mask:{shape:number[];voxels:number};step:number;data:string}
type Preview = Mask & {previewId:string; slice?:number; device?:string;surface:string;triangles:number;fileId:string;revision:number}
const titles={assist:'AI 辅助分割',ai:'AI 分割',fill:'智能填充',maskFilter:'过滤蒙版'}
const filters=[
 {value:'median',label:'中值平滑'},
 {value:'largest',label:'仅保留最大连通区'},
 {value:'minimum',label:'移除小连通区'},
]
const nearest=(value:number,step:number,count:number)=>Math.min(count-1,Math.round(value/step))

function contains(mask:Mask,bits:string,x:number,y:number,z:number){
 const [w,h,d]=mask.mask.shape,step=mask.step
 const i=(nearest(z,step,d)*h+nearest(y,step,h))*w+nearest(x,step,w)
 return (bits.charCodeAt(i>>3)&(1<<(i%8)))!==0
}

export default function MaskSegmentationDialog({tool,taskId,volume,generation,onClose,blocked,onBusy}:Props){
 const bench=useContext(BenchContext)
 const editsMask=tool==='fill'||tool==='maskFilter'
 const [maskId,selectMask]=useState(tool==='assist'?'':bench?.masks.find(m=>m.fileId===bench.selected?.fileId)?.fileId||bench?.masks[0]?.fileId)
 const classifier=useLocalClassifiers(bench,tool==='ai'||tool==='assist')
 const [chosenGroup,chooseGroup]=useState('')
 const [chosenModel,selectModel]=useState('')
 const [preferred,setPreferred]=useState(3)
 const anatomy=classifier.models.filter(isAnatomyModel)
 const local=classifier.models.filter(m=>!isAnatomyModel(m))
 const categories=[...new Set(anatomy.flatMap(m=>m.target?[m.target]:[]))]
 const groups=[
  ...(anatomy.length?[{label:'全部预训练目标',value:'all'},...categories.map(target=>({label:'预训练 · '+target,value:'target:'+target}))]:[]),
  ...(local.length?[{label:'本地模型',value:'local'}]:[]),
  {label:'灰度聚类',value:'mixture'},
 ]
 const checking=tool==='ai'&&classifier.state==='loading'
 const group=groups.find(g=>g.value===chosenGroup)?.value||(anatomy.length?'all':'mixture')
 const eligible=tool!=='ai'?[]:group==='local'?local:group==='all'?anatomy:anatomy.filter(m=>'target:'+m.target===group)
 // A shared name can represent different models (e.g. pulmonary veins).
 // Qualify only collisions in the combined list, keeping the original output name.
 const labelCounts=new Map<string,number>()
 if(group==='all')for(const m of eligible)labelCounts.set(m.label,(labelCounts.get(m.label)||0)+1)
 const modelOptions=eligible.map(m=>m.target&&(labelCounts.get(m.label)||0)>1?{...m,label:m.label+' · '+m.target}:m)
 const inference=eligible.find(m=>m.value===chosenModel)||eligible[0]
 const trainedId=inference?.value
 const resolution=inferenceGrid(inference,preferred)
 const automatic=isAnatomyModel(inference)
 const operation=useRef<AbortController|null>(null)
 const [trainingId,selectLabel]=useState(bench?.masks[0]?.fileId)
 const [trainedSamples,setSamples]=useState(0)
 const [drawMode,setDrawMode]=useState<ToolMode>(tool==='fill'?'mark':'point')
 const [draft,draw]=useState<Point[]>([])
 const [fillMode,setFillMode]=useState('local')
 const [protect,setProtect]=useState(true)
 const [diameter,setDiameter]=useState(12)
 const [gap,setGap]=useState(2)
 const [prior,setPrior]=useState<{preview:Preview;marks:Mark[]}>()
 const [linked,setLinked]=useState(false)
 const globalFill=tool==='fill'&&fillMode==='global'
 const fill=tool==='fill'
 const source=bench?.masks.find(row=>row.fileId===maskId)
 const model=bench?(editsMask||tool==='assist'?source:undefined):generation.model
 const matches=fill&&model&&bench?.models.filter(row=>row.reconstruction?.sourceMaskId===model.reconstruction?.maskId)
 const linkedObject=matches&&matches[0]
 const [customName,setName]=useState<string>()
 const name=customName??unique((automatic&&tool==='ai'?inference!.label+'蒙版':titles[tool]),bench?.masks||[])
 const [index,setIndex]=useState(Math.floor(volume.z/2))
 const [target,setTarget]=useState('bright'),[foreground,setForeground]=useState(true)
 const [filter,setFilter]=useState('median'),[minVoxels,setMinVoxels]=useState<number|''>(64)
 const [unchanged,setUnchanged]=useState(false)
 const [marks,setMarks]=useState<Mark[]>([]),[show,setShow]=useState(true)
 const [base,setBase]=useState<Mask>(),[preview,setPreview]=useState<Preview>()
 const [error,setError]=useState(''),[pending,setPending]=useState('')
 useEffect(()=>{
  if(!pending)return
  onBusy?.(true)
  return ()=>onBusy?.(false)
 },[!!pending,onBusy])
 const canvas=useRef<HTMLCanvasElement>(null)
 const plane=usePlane(volume,index)
 const scope=JSON.stringify({taskId,assetId:volume.remote?.assetId,seriesId:volume.remote?.seriesId,
  library:!!bench,revision:generation.revision,fileId:model?.fileId,annotationRevision:model?.annotationRevision})
 const busy=!!pending||!!blocked||generation.busy
 const cancellable=!pending||pending==='计算预览'||pending==='读取蒙版'
 const close=()=>{
  if(!cancellable)return
  operation.current?.abort()
  onClose()
 }
 useEffect(()=>{
  setPending('')
  return ()=>{operation.current?.abort();operation.current=null}
 },[scope])
 const canSelect=(tool==='assist'||fill&&!globalFill&&drawMode!=='view'&&!!base)&&!busy&&!!plane.values
 const [showAdded,toggleAdded]=useState(true)
 const setPreview3d=bench?.setPreview
 const [show3d,toggle3d]=useState(false)
 useEffect(()=>{
  if(!show3d||!setPreview3d||!preview?.surface)return
  setPreview3d({asset:preview,color:layerColor('蒙版'),replace:model?.fileId})
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')toggle3d(false)}
  window.addEventListener('keydown',escape)
  return ()=>{window.removeEventListener('keydown',escape);setPreview3d(undefined)}
 },[show3d,setPreview3d,preview,model?.fileId])
 const active=preview||base
 const maskBits=useMemo(()=>active?atob(active.data):'',[active])
 const baseBits=useMemo(()=>base?atob(base.data):'',[base])
 const step=editsMask?base?.step||model?.reconstruction?.samplingStep||1:1
 const count=Math.ceil(volume.z/step)
 const selected=nearest(index,step,count)
 const [attempt,setAttempt]=useState(0)
 useEffect(()=>{
  setPreview(undefined);setBase(undefined);setMarks([]);setError('');setUnchanged(false);setShow(true)
  setPrior(undefined);toggle3d(false);setLinked(false);draw([])
  if(!editsMask&&!(tool==='assist'&&model))return
  const abort=new AbortController()
  setPending('读取蒙版')
  // Delay one tick so a StrictMode remount cannot start two legacy replays.
  const timer=setTimeout(()=>{
   void unifiedRequest<Mask>('reconstruction-mask',{...JSON.parse(scope),mode:'read'},{signal:abort.signal})
    .then(data=>{if(!abort.signal.aborted){setBase(data);setIndex(n=>nearest(n,data.step,data.mask.shape[2])*data.step)}})
    .catch(e=>{if(!abort.signal.aborted)setError((e as Error).message)})
    .finally(()=>{if(!abort.signal.aborted)setPending('')})
  },0)
  return ()=>{clearTimeout(timer);abort.abort()}
 },[tool,scope,attempt])

 useEffect(()=>{
  const node=canvas.current
  if(!node||!plane.values)return
  const ctx=node.getContext('2d')
  if(!ctx)return
  const {x:w,y:h}=volume
  const [center,width]=displayWindow(volume)
  const image=ctx.createImageData(w,h)
  for(let i=0;i<plane.values.length;i++){
   const gray=Math.max(0,Math.min(255,(plane.values[i]-center+width/2)/Math.max(1,width)*255))
   const g=volume.invert?255-gray:gray
   const x=i%w,y=Math.floor(i/w)
   const overlay=fill&&!showAdded?base:active
   const painted=show&&overlay&&contains(overlay,overlay===base?baseBits:maskBits,x,y,index)
   const wasPainted=show&&base&&preview&&contains(base,baseBits,x,y,index)
   const added=painted&&preview&&base&&!wasPainted
   const removed=wasPainted&&!painted
   const green=added&&fill
   const offset=i*4
   image.data[offset]=removed?g*.40+149:painted?g*.48+(green?0:added?132:7):g
   image.data[offset+1]=removed?g*.40+33:painted?g*.48+(green?130:added?85:118):g
   image.data[offset+2]=removed?g*.40+44:painted?g*.48+(green?20:added?12:90):g
   image.data[offset+3]=255
  }
  ctx.putImageData(image,0,0)
 },[plane.values,volume,active,base,preview,index,maskBits,baseBits,show,showAdded,fill])

 const expand=(fg:boolean)=>marks.filter(m=>m.foreground===fg&&!m.path).map(m=>m.voxel)
 const positive=expand(true),negative=expand(false)
 const regions=marks.filter(m=>m.path).map(m=>({label:m.foreground?'foreground':'background',slice:m.voxel[2],nodes:m.path!.map(p=>p.slice(0,2))}))
 const marked=(fg:boolean)=>marks.filter(m=>m.foreground===fg).length
 const validSize=typeof minVoxels==='number'&&Number.isSafeInteger(minVoxels)&&minVoxels>=2&&minVoxels<=192**3
 const ready=tool==='assist'?!!(marked(true)&&marked(false)):
  tool==='maskFilter'?!!base&&(filter!=='minimum'||validSize):tool==='ai'?!checking&&(group==='mixture'||!!trainedId):!!(base&&(globalFill||positive.length))
 const change=(next:Mark[])=>{setMarks(next);setPreview(undefined);setUnchanged(false);setError('')}
 const train=async()=>{
  if(!trainingId||busy||classifier.state!=='online')return
  const controller=new AbortController()
  operation.current=controller
  setPending('训练');change([]);setSamples(0)
  try{
   const result=await classifier.train(trainingId,controller.signal)
   if(controller.signal.aborted)return
   chooseGroup('local');selectModel(result.fileId);setSamples(result.samples)
  }catch(e){if(!controller.signal.aborted)setError((e as Error).message)}
  finally{if(!controller.signal.aborted)setPending('')}
 }
 const drawStroke=(event:PointerEvent<HTMLCanvasElement>)=>{
  if(!canSelect)return
  const rect=event.currentTarget.getBoundingClientRect()
  const x=Math.floor((event.clientX-rect.left)*volume.x/rect.width)
  const y=Math.floor((event.clientY-rect.top)*volume.y/rect.height)
  if(x<0||y<0||x>=volume.x||y>=volume.y)return
  const voxel:Point=[x,y,index]
  if(event.type==='pointerdown'){
   if(event.button!==0)return
   event.currentTarget.setPointerCapture(event.pointerId)
   draw([voxel]);return
  }
  if(!event.currentTarget.hasPointerCapture(event.pointerId)||!draft.length)return
  if(event.type==='pointermove'){
   const last=draft[draft.length-1]
   if((drawMode==='lasso'||fill)&&draft.length<400&&(last[0]!==x||last[1]!==y))draw([...draft,voxel])
   return
  }
  draw([])
  if(fill){
   if(marks.length+draft.length>4096){setError('标记数量已达上限，请先清空标记。');return}
   if(preview)setPrior({preview,marks})
   change([...marks,...draft.map(p=>({voxel:p,foreground:drawMode==='mark'}))]);return
  }
  if(drawMode==='lasso'){
   if(draft.length<3){setError('请拖动绘制套索范围。');return}
   if(regions.length>=32){setError('最多添加 32 个套索范围。');return}
   change([...marks,{voxel:draft[0],foreground,path:draft}]);return
  }
  const others=marks.filter(m=>m.path||m.voxel.some((v,i)=>voxel[i]!==v))
  if(others.filter(m=>m.foreground===foreground).length>=64){setError('每类最多标记 64 个点，请先撤销部分点位。');return}
  change([...others,{voxel,foreground}])
 }
 const submit=async(mode:'preview'|'apply'|'restore')=>{
  if(busy||mode==='preview'&&!ready||mode==='apply'&&!editsMask&&!name.trim())return
  const controller=new AbortController()
  operation.current=controller
  if(mode==='preview')setPreview(undefined)
  setError('');setUnchanged(false);setPending(mode==='restore'?'恢复模型':mode==='apply'?'应用蒙版':'计算预览')
  try{
   const params=tool==='maskFilter'?{filter,minVoxels:filter==='minimum'?minVoxels:undefined}:
    fill?{fillMode,points:positive,erasures:negative,gap,diameter,protect}:
    tool==='ai'&&trainedId?{modelId:trainedId,resolution}:
    {target,foreground:positive,background:negative,regions}
   const style=model?{name:nameOf(model)}:{name:name.trim(),color:layerColor('蒙版'),opacity:.5}
   const result=await unifiedRequest<Preview|{unchanged:true}>('reconstruction-mask',
    {...JSON.parse(scope),mode,tool,style:bench?style:undefined,...params,previewId:preview?.previewId},{signal:controller.signal})
   if(controller.signal.aborted)return
   if(tool==='ai'&&mode==='preview'&&('unchanged' in result||!result.mask?.voxels||!result.previewId))throw Error('未检出有效的分割结果，请调整参数。')
   if('unchanged' in result){setPreview(undefined);setUnchanged(true)}
   else if(mode==='preview'){setPreview(result);setShow(true);if(result.slice!=null)setIndex(result.slice)}
   else {
    if(bench&&linked&&linkedObject){
     try{
      await bench.compute([{fileId:result.fileId,name:nameOf(model!)}],'medium',result.revision)
     }catch(e){
      bench.refresh('蒙版',[result.fileId])
      bench.setError('蒙版已更新，关联模型计算失败。'+(e as Error).message)
     }
    }else if(bench)bench.refresh('蒙版',[result.fileId]);else generation.retry()
    onClose()
   }
  }catch(e){
   if(controller.signal.aborted)return
   setPreview(undefined);setError(inferenceMessage((e as Error).message,inference))
  }finally{if(!controller.signal.aborted)setPending('')}
 }
 const ratio=volume.x*volume.spacing[0]/(volume.y*volume.spacing[1])
 const previewActions=<div className="mask-workbench-actions">
  <Button variant="outline" disabled={busy||!ready||!plane.values} loading={pending==='计算预览'} onClick={()=>void submit('preview')}>{trainedId?'推理':'计算预览'}</Button>
  <Button variant="outline" disabled={busy||!(preview||fill&&marks.length)}
   onClick={()=>{setPrior(undefined);change(fill?[]:marks)}}>{fill?'重置填充':'重置预览'}</Button>
 </div>
 const visibility=<Checkbox checked={show} disabled={busy||!active} onChange={checked=>setShow(checked)}>显示蒙版</Checkbox>
 const serviceName=tool==='assist'?'高斯分类器':
  inference?.value.startsWith('total:')?'TotalSegmentator':
  inference?.value.startsWith('fennec:')?'FennecSeg':
  inference?.value.startsWith('onnx:')?inference.label:inference?'逻辑回归模型':'高斯混合模型'
 const serviceField=bench&&<div className="mask-preview-field">
  <span>本地服务</span>
  <div className="mask-service-row">
   <output aria-label="本地服务">
    {classifier.state==='online'&&<span>{serviceName}</span>}
    <span>{{online:'已连接',loading:'连接中',offline:'连接失败',unavailable:'未连接'}[classifier.state]}</span>
   </output>
   <Button size="small" variant="text" theme="primary" disabled={busy||classifier.state==='loading'||classifier.state==='unavailable'}
    onClick={()=>{if(tool==='ai')change([]);classifier.refresh()}}>刷新服务</Button>
  </div>
 </div>
 const hint=tool==='assist'?'分别标记前景和背景，可跨层点选或拖动绘制套索。':
  tool==='ai'?checking?'正在读取可用模型…':
   pending==='计算预览'&&trainedId?'正在本机推理，完成后将跳转到目标切片。':
   automatic?'选择分割目标后开始推理，逐层核对预览再应用蒙版。':
   inference?'使用本地模型推理，请核对分割结果。':
   classifier.state==='online'&&!anatomy.length?'当前序列没有可用的预训练目标。可按灰度分割，或使用标注蒙版训练。':
   '按灰度区分前景和背景，应用前请核对范围。':
  fill?globalFill?'闭合距离为 0 时只填充封闭空腔。增大距离可能改变边界。':'可跨层标记孔洞。擦除只影响新增填充区域。':
  filter==='median'?'平滑可能改变细小结构。橙色代表新增区域，红色代表移除区域。':
  '红色代表移除区域，绿色代表保留区域。'
 return <>
 {show3d&&<div className="mask-exit-3d"><Button theme="primary" onClick={()=>toggle3d(false)}>返回二维编辑</Button></div>}
 <Dialog visible={!show3d} header={titles[tool]} className="reconstruction-preview-dialog" width="min(850px, 95vw)" placement="center" closeOnOverlayClick={false}
  onClose={close} cancelBtn={{content:'取消',theme:'default',variant:'outline',disabled:!cancellable}}
  confirmBtn={{content:'应用蒙版',loading:pending==='应用蒙版',disabled:busy||!preview||!plane.values||!editsMask&&!name.trim()}}
  onConfirm={()=>{if(preview)void submit('apply')}}>
  <DialogHint>{hint}</DialogHint>
  {(plane.error||error||classifier.error)&&<Alert theme="error" message={plane.error||error||classifier.error}
   operation={plane.error||editsMask&&!base?<Button variant="text" onClick={plane.error?plane.retry:()=>setAttempt(n=>n+1)}>重试</Button>:undefined}/>}
  <div className="mask-workbench" data-mask-tool={tool}>
   <div>
    <div className="mask-workbench-plane">
     {!plane.values&&!plane.error&&<span role="status">正在加载切片…</span>}
     <div className="mask-workbench-frame" style={{aspectRatio:ratio,width:'min(100%, calc(var(--mask-plane-height, min(45vh, 400px)) * '+ratio+'))',visibility:plane.values?'visible':'hidden'}}>
      <canvas ref={canvas} width={volume.x} height={volume.y} aria-label="分割预览切片"
       onPointerDown={drawStroke} onPointerMove={drawStroke} onPointerUp={drawStroke} onLostPointerCapture={()=>draw([])}
       style={{touchAction:'none',cursor:canSelect?'crosshair':'default'}}/>
      <svg className="mask-draw-strokes" viewBox={'0 0 '+volume.x+' '+volume.y} preserveAspectRatio="none">
       {marks.map(({path,voxel,foreground:fg},i)=>path&&voxel[2]===index&&<polygon key={i} points={path.map(p=>p.slice(0,2).join(',')).join(' ')} data-fg={fg}/>)}
       {draft.length>0&&<polyline points={draft.map(p=>p.slice(0,2).join(',')).join(' ')} data-fg={fill?drawMode==='mark':foreground}/>}
      </svg>
      {marks.map(({voxel:[x,y,z],foreground:fg,path},i)=>z===index&&!path&&<span key={i} className="mask-workbench-point"
       data-fg={fg} data-fill={fill} style={{left:(x+.5)/volume.x*100+'%',top:(y+.5)/volume.y*100+'%'}}/>)}
     </div>
    </div>
    <div className="mask-workbench-slices">
     <span>第 {index+1} / {volume.z} 层</span>
     <Slider aria-label="分割切片" min={0} max={Math.max(1,count-1)} value={selected} disabled={!!pending||count<2}
      onChange={n=>{setIndex(Number(n)*step);draw([])}}/>
    </div>
    {tool==='ai'&&<div className="mask-ai-controls">{visibility}{previewActions}</div>}
   </div>
   <div className="mask-workbench-fields">
    {tool==='assist'&&bench&&<label className="mask-preview-field">目标蒙版
     <Select value={maskId||'new'} disabled={busy} onChange={v=>{selectMask(v==='new'?'':String(v));change([])}}
      options={[{label:'新建蒙版',value:'new'},...bench.masks.map(row=>({label:nameOf(row),value:row.fileId}))]}/>
    </label>}
    {editsMask&&bench&&<label className="mask-preview-field">目标蒙版
     <Select value={maskId} aria-label="目标蒙版" disabled={busy} options={bench.masks.map(row=>({label:nameOf(row),value:row.fileId}))}
      onChange={v=>{selectMask(String(v));change([])}}/>
    </label>}
    {editsMask&&!bench&&model&&<span>当前蒙版 · {objectLabel(model)}</span>}
    {!editsMask&&!model&&bench&&<label className="mask-preview-field">新蒙版名称
     <Input aria-label="新蒙版名称" maxlength={80} value={name} placeholder="请输入名称" onChange={setName} disabled={busy}/>
    </label>}
    {tool==='maskFilter'?<>
     <label className="mask-filter-control">过滤方式
      <Select aria-label="过滤方式" options={filters} value={filter} disabled={busy}
       onChange={v=>{setFilter(String(v));change([])}}/>
     </label>
     {filter==='minimum'&&<label className="mask-filter-control">最小保留体素数
      <ProfessionalInputNumber aria-label="最小保留体素数" value={minVoxels} min={2} max={192**3} decimalPlaces={0}
       disabled={busy} onChange={v=>{setMinVoxels(typeof v==='number'?v:'');change([])}}/>
     </label>}
    </>:fill?<>
     <div className="mask-preview-field">填充范围
      <ViewSwitch label="填充范围" value={fillMode} disabled={busy} onChange={v=>{setFillMode(v);change([]);setPrior(undefined)}}
       options={[{value:'local',label:'局部填充'},{value:'global',label:'全局填充'}]}/>
     </div>
     {globalFill?<label className="mask-filter-control">孔洞闭合距离（体素）
      <ProfessionalInputNumber aria-label="孔洞闭合距离" value={gap} min={0} max={12} decimalPlaces={0}
       disabled={busy} onChange={v=>{if(typeof v==='number'){setGap(v);change([])}}}/>
     </label>:<>
      <div className="mask-preview-field">局部工具
       <ViewSwitch<ToolMode> label="局部工具" value={drawMode} disabled={busy} onChange={setDrawMode}
        options={[{value:'view',label:'浏览切片'},{value:'mark',label:'标记孔洞'},{value:'erase',label:'擦除新增'}]}/>
      </div>
      <label className="mask-filter-control">外圈直径（体素）
       <ProfessionalInputNumber aria-label="外圈直径" value={diameter} min={1} max={64} decimalPlaces={0}
        disabled={busy} onChange={v=>{if(typeof v==='number'){setDiameter(v);change(marks);setPrior(undefined)}}}/>
      </label>
     </>}
     <Checkbox checked={protect} disabled={busy} onChange={v=>{setProtect(v);change(marks);setPrior(undefined)}}>保护独立区域</Checkbox>
     <Checkbox checked={showAdded} disabled={busy||!preview} onChange={toggleAdded}>显示新增填充的绿色预览</Checkbox>
     {linkedObject&&<Checkbox checked={linked} onChange={setLinked} disabled={busy}>应用后更新关联模型</Checkbox>}
    </>:tool==='assist'?<>
     <div className="mask-preview-field">交互工具
      <ViewSwitch<ToolMode> label="交互工具" value={drawMode} disabled={busy} onChange={setDrawMode}
       options={[{value:'point',label:'点选'},{value:'lasso',label:'套索'}]}/>
     </div>
     <div className="mask-preview-field">标记类型
      <ViewSwitch label="标记类型" value={foreground?'fg':'bg'} disabled={busy} onChange={v=>setForeground(v==='fg')}
       options={[{value:'fg',label:'前景 '+marked(true)},{value:'bg',label:'背景 '+marked(false)}]}/>
     </div>
     {serviceField}
    </>:<>
     {bench&&<>
      <label className="mask-preview-field">分割方式
       <Select aria-label="分割方式" value={checking?'':group} placeholder="读取中" disabled={busy||checking} options={groups}
        onChange={v=>{chooseGroup(String(v));selectModel('');setPreferred(3);change([])}}/>
      </label>
      {inference&&<label className="mask-preview-field">{automatic?'分割目标':'推理模型'}
       <Select aria-label={automatic?'分割目标':'推理模型'} filterable value={trainedId} disabled={busy} options={modelOptions}
        onChange={v=>{selectModel(String(v));change([])}}/>
      </label>}
     </>}
     {checking?null:inference?
      inference.resolutions.length===1?<div className="mask-preview-field">推理模式<output>{inferenceModes(inference)[0].label}</output></div>:
      <div className="mask-preview-field">推理模式
       <ViewSwitch label="推理模式" value={resolution} disabled={busy} onChange={v=>{setPreferred(v);change([])}}
        options={inferenceModes(inference)}/>
      </div>:<div className="mask-preview-field">分割目标
      <ViewSwitch label="分割目标" value={target} disabled={busy} onChange={v=>{setTarget(v);change([])}}
       options={[{value:'bright',label:'高灰度区'},{value:'dark',label:'低灰度区'}]}/>
     </div>}
     {serviceField}
     {bench&&!!bench.masks.length&&<div className="mask-preview-field">训练标注
      <div className="mask-training">
       <Select aria-label="训练标注" value={trainingId} disabled={busy}
        placeholder="选择蒙版" options={bench.masks.map(row=>({label:nameOf(row),value:row.fileId}))}
        onChange={v=>{selectLabel(String(v));setSamples(0)}}/>
       <Button variant="outline" loading={pending==='训练'} disabled={busy||classifier.state!=='online'||!trainingId} onClick={()=>void train()}>训练</Button>
      </div>
     </div>}
     {trainedId&&<div className="mask-preview-field">{automatic?'预训练模型':trainedId.startsWith('onnx:')?'ONNX':'逻辑回归'}<output>
      {pending==='计算预览'?'推理中…':preview?'已推理'+(preview.device?' · '+preview.device:''):
       trainedSamples&&trainingId===trainedId?'已训练 · '+trainedSamples.toLocaleString()+' 个样本':'就绪'}
     </output></div>}
    </>}
    {tool==='assist'&&<div className="mask-workbench-actions">
     <Button variant="outline" disabled={busy||!marks.length} onClick={()=>change(marks.slice(0,-1))}>撤销选点</Button>
     <Button variant="outline" disabled={busy||!marks.length} onClick={()=>change([])}>清空选点</Button>
    </div>}
    {tool!=='ai'&&previewActions}
    {fill&&<div className="mask-workbench-actions">
     <Button variant="outline" disabled={busy||!prior} onClick={()=>{if(prior){change(prior.marks);setPreview(prior.preview);setPrior(undefined)}}}>撤销预览</Button>
     <Button variant="outline" disabled={busy||!preview||!bench} onClick={()=>toggle3d(!show3d)}>{show3d?'返回二维':'三维预览'}</Button>
    </div>}
    {!fill&&tool!=='ai'&&visibility}
    {pending==='读取蒙版'&&<p role="status">正在读取蒙版…</p>}
    {unchanged&&<p role="status">过滤前后蒙版相同，已保留原蒙版。</p>}
    {!!model?.annotations?.length&&<p>原标注随旧模型保留，新模型需重新标注。</p>}
    {!bench&&model?.reconstruction?.previousFileId&&<Popconfirm content="恢复上一个模型及其标注？" onConfirm={()=>void submit('restore')}>
     <Button variant="text" disabled={busy}>恢复上一个模型</Button>
    </Popconfirm>}
   </div>
  </div>
 </Dialog>
 </>
}
