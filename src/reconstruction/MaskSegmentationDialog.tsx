import {useEffect, useMemo, useRef, useState, type MouseEvent} from 'react'
import {Alert, Button, Checkbox, Dialog, InputNumber, Popconfirm, Radio, Select, Slider} from 'tdesign-react'
import {unifiedRequest} from '../business/unifiedClient'
import {displayWindow, type SourceVolume} from './sourceImaging.mjs'
import {usePlane} from './usePlane'
import {objectLabel} from './engineeringAnnotations'
import type {Generation} from './AutomaticReconstruction'
import './maskSegmentation.css'

type Tool = 'assist' | 'ai' | 'fill' | 'maskFilter'
type Props = {tool:Tool; taskId:string; volume:SourceVolume; generation:Generation; onClose:()=>void; blocked?:boolean; onBusy?:(busy:boolean)=>void}
type Point = [number,number,number]
type Mark = {voxel:Point; foreground:boolean}
type Mask = {mask:{shape:number[];voxels:number};step:number;data:string}
type Preview = Mask & {previewId:string; triangles:number; samples?:number; iterations?:number; added?:number; removed?:number; slice?:number}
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
 const {model}=generation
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
  fileId:model?.fileId,annotationRevision:model?.annotationRevision})
 const busy=!!pending||!!blocked||generation.busy
 const editsMask=tool==='fill'||tool==='maskFilter'
 const canSelect=(tool==='assist'||tool==='fill'&&!!base)&&!busy&&!!plane.values
 const active=preview||base
 const maskBits=useMemo(()=>active?atob(active.data):'',[active])
 const baseBits=useMemo(()=>base?atob(base.data):'',[base])
 const step=editsMask?base?.step||model?.reconstruction?.samplingStep||1:1
 const count=Math.ceil(volume.z/step)
 const selected=nearest(index,step,count)
 const slice=selected*step
 const [attempt,setAttempt]=useState(0)
 useEffect(()=>{
  setPreview(undefined);setBase(undefined);setMarks([]);setError('');setUnchanged(false)
  if(!editsMask)return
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
   const painted=show&&active&&contains(active,maskBits,x,y,index)
   const wasPainted=show&&base&&preview&&contains(base,baseBits,x,y,index)
   const added=painted&&preview&&base&&!wasPainted
   const removed=wasPainted&&!painted
   const offset=i*4
   image.data[offset]=removed?g*.40+149:painted?g*.48+(added?132:7):g
   image.data[offset+1]=removed?g*.40+33:painted?g*.48+(added?85:118):g
   image.data[offset+2]=removed?g*.40+44:painted?g*.48+(added?12:90):g
   image.data[offset+3]=255
  }
  ctx.putImageData(image,0,0)
 },[plane.values,volume,active,base,preview,index,maskBits,baseBits,show])

 const positive=marks.filter(m=>m.foreground).map(m=>m.voxel)
 const negative=marks.filter(m=>!m.foreground).map(m=>m.voxel)
 const validSize=typeof minVoxels==='number'&&Number.isSafeInteger(minVoxels)&&minVoxels>=2&&minVoxels<=192**3
 const ready=tool==='assist'?!!(positive.length&&negative.length):
  tool==='maskFilter'?!!base&&(filter!=='minimum'||validSize):tool==='ai'||!!(marks.length&&base)
 const change=(next:Mark[])=>{setMarks(next);setPreview(undefined);setUnchanged(false);setError('')}
 const pick=(event:MouseEvent<HTMLCanvasElement>)=>{
  if(!canSelect)return
  const rect=event.currentTarget.getBoundingClientRect()
  const x=Math.floor((event.clientX-rect.left)*volume.x/rect.width)
  const y=Math.floor((event.clientY-rect.top)*volume.y/rect.height)
  if(x<0||y<0||x>=volume.x||y>=volume.y)return
  const voxel:Point=[x,y,index]
  if(tool==='fill'){change([{voxel,foreground:true}]);return}
  const others=marks.filter(m=>m.voxel.some((v,i)=>voxel[i]!==v))
  if(others.filter(m=>m.foreground===foreground).length>=64){setError('每类最多标记 64 个点，请先撤销部分点位。');return}
  change([...others,{voxel,foreground}])
 }
 const submit=async(mode:'preview'|'apply'|'restore')=>{
  if(busy)return
  setError('');setUnchanged(false);setPending(mode==='restore'?'恢复模型':mode==='apply'?'应用蒙版':'计算预览')
  try{
   const params=tool==='maskFilter'?{filter,minVoxels:filter==='minimum'?minVoxels:undefined}:
    {target,foreground:positive,background:negative,point:marks.at(-1)?.voxel}
   const result=await unifiedRequest<Preview|{unchanged:true}>('reconstruction-mask',
    {...JSON.parse(scope),mode,tool,...params,previewId:preview?.previewId})
   if('unchanged' in result){setPreview(undefined);setUnchanged(true)}
   else if(mode==='preview'){setPreview(result);setShow(true);if(result.slice!=null)setIndex(result.slice)}
   else {generation.retry();onClose()}
  }catch(e){setPreview(undefined);setError((e as Error).message)}
  finally{setPending('')}
 }
 const ratio=volume.x*volume.spacing[0]/(volume.y*volume.spacing[1])
 return <Dialog visible header={titles[tool]} width="min(850px, 95vw)" placement="center" closeOnOverlayClick={false}
  onClose={()=>{if(!pending)onClose()}} cancelBtn={{content:'取消',disabled:!!pending}}
  confirmBtn={{content:'应用蒙版',loading:pending==='应用蒙版',disabled:busy||!preview||!plane.values}}
  onConfirm={()=>{if(preview)void submit('apply')}}>
  {(plane.error||error)&&<Alert theme="error" message={plane.error||error}
   operation={plane.error||editsMask&&!base?<Button variant="text" onClick={plane.error?plane.retry:()=>setAttempt(n=>n+1)}>重试</Button>:undefined}/>}
  <div className="mask-workbench" data-mask-tool={tool}>
   <div>
    <div className="mask-workbench-plane">
     {!plane.values&&!plane.error&&<span role="status">正在加载切片…</span>}
     <div className="mask-workbench-frame" style={{aspectRatio:ratio,width:'min(100%, calc(min(45vh, 400px) * '+ratio+'))',visibility:plane.values?'visible':'hidden'}}>
      <canvas ref={canvas} width={volume.x} height={volume.y} aria-label="分割预览切片"
       onClick={pick} style={{cursor:canSelect?'crosshair':'default'}}/>
      {marks.map(({voxel:[x,y,z],foreground:fg},i)=>z===index&&<span key={i} className="mask-workbench-point"
       data-fg={fg} style={{left:(x+.5)/volume.x*100+'%',top:(y+.5)/volume.y*100+'%'}}/>)}
     </div>
    </div>
    <div className="mask-workbench-slices">
     <span>第 {index+1} / {volume.z} 层</span>
     <Slider aria-label="分割切片" min={0} max={Math.max(1,count-1)} value={selected} disabled={!!pending||count<2}
      onChange={n=>{const next=Number(n)*step;setIndex(next);if(tool==='fill'&&next!==slice)change([])}}/>
    </div>
   </div>
   <div className="mask-workbench-fields">
    <strong>{model?.reconstruction?.seriesName||volume.format} · {volume.x} × {volume.y} × {volume.z}</strong>
    {tool==='maskFilter'?<>
     <span>当前蒙版 · {model&&objectLabel(model)}</span>
     <label className="mask-filter-control">过滤方式
      <Select aria-label="过滤方式" options={filters} value={filter} disabled={busy}
       onChange={v=>{setFilter(String(v));change([])}}/>
     </label>
     {filter==='minimum'&&<label className="mask-filter-control">最小保留体素数
      <InputNumber aria-label="最小保留体素数" value={minVoxels} min={2} max={192**3} decimalPlaces={0}
       disabled={busy} onChange={v=>{setMinVoxels(typeof v==='number'?v:'');change([])}}/>
     </label>}
     <p>{filter==='median'?'按 3 × 3 × 3 邻域平滑整个蒙版，细小结构可能改变。':
      filter==='largest'?'按三维六邻域保留体素数最多的一个连通区。':'按三维六邻域移除体素数小于设定值的连通区。'}</p>
     {preview&&<p>绿色为保留区域，橙色为新增区域，红色为移除区域。</p>}
    </>:tool==='fill'?<>
     <span>当前蒙版 · {model&&objectLabel(model)}</span>
     <p>点击绿色蒙版内的封闭空洞，仅补全这一层。预览中的橙色为新增区域。</p>
     <p>采样步长 {step} 体素</p>
    </>:tool==='assist'?<>
     <p>在目标和背景各标记至少一个点。高斯分类器将学习样本特征，保留与前景点相连的区域。可跨层补点修正。</p>
     <Radio.Group variant="default-filled" value={foreground?'fg':'bg'} disabled={busy} onChange={value=>setForeground(value==='fg')}>
      <Radio.Button value="fg">前景 {positive.length}</Radio.Button>
      <Radio.Button value="bg">背景 {negative.length}</Radio.Button>
     </Radio.Group>
    </>:<>
     <span>高斯混合模型 · 无监督聚类</span>
     <p>按体素灰度、局部均值和梯度拟合当前序列，提取目标类别中最大的连通区。适合灰度差异明显的区域，不能识别具体器官。</p>
     <Radio.Group variant="default-filled" value={target} disabled={busy} onChange={v=>{setTarget(String(v));change([])}}>
      <Radio.Button value="bright">高灰度区</Radio.Button>
      <Radio.Button value="dark">低灰度区</Radio.Button>
     </Radio.Group>
    </>}
    <div className="mask-workbench-actions">
     <Button variant="outline" disabled={busy||!ready||!plane.values} loading={pending==='计算预览'} onClick={()=>void submit('preview')}>计算预览</Button>
     {(tool==='fill'||tool==='assist')&&<Button variant="text" disabled={busy||!marks.length} onClick={()=>change(marks.slice(0,-1))}>撤销选点</Button>}
    </div>
    {active&&<Checkbox checked={show} onChange={checked=>setShow(checked)}>显示蒙版</Checkbox>}
    <div role="status">
     {pending?'正在'+pending+'…':unchanged?'过滤前后蒙版相同，已保留原模型。':preview&&<>
      {preview.removed!=null?<p>移除 {preview.removed.toLocaleString()} 个体素 · 新增 {preview.added?.toLocaleString()} 个体素</p>:
       preview.added!=null&&<p>新增 {preview.added.toLocaleString()} 个体素</p>}
      <p>{preview.mask.voxels.toLocaleString()} 个体素 · {preview.triangles.toLocaleString()} 个三角面</p>
      {tool!=='fill'&&<p>采样步长 {preview.step} 体素</p>}
     </>}
    </div>
    {!!model?.annotations?.length&&<p>原标注随旧模型保留，新模型需重新标注。</p>}
    {model?.reconstruction?.previousFileId&&<Popconfirm content="恢复上一个模型及其标注？" onConfirm={()=>void submit('restore')}>
     <Button variant="text" disabled={busy}>恢复上一个模型</Button>
    </Popconfirm>}
   </div>
  </div>
 </Dialog>
}
