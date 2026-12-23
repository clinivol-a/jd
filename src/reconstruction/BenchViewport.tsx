import {useContext,useMemo,useRef} from 'react'
import {Tooltip,Dropdown} from 'tdesign-react'
import {ReadOnlyModel} from '../sales/business/ReadOnlyModel'
import {Camera,Contrast,Upload,Download,Box} from '../design-system/lucide'
import {ViewpointIcon,ResetPlaneIcon,NavigatorIcon} from '../design-system/MedicalToolIcon'
import {BenchContext,download,unique,type Bench} from './useBench'
import {buildMesh} from './benchScene'
import {perspectives,additions} from './ReconstructionTools'
import type {SceneController} from './sourceCamera'
import type {AnnotationView} from './engineeringAnnotations'
export function WorkingScene({b,engineering}:{b:Bench;engineering?:AnnotationView}){
 const layers=[...b.models,...b.masks]
 const membership=layers.map(m=>m.fileId).join()
 const model=useMemo(()=>buildMesh(b,b.volume!),[b.key,b.assets,b.preview?.asset,b.preview?.replace,b.preview?.replaceOthers,membership])
 const visible= new Set(layers.filter(m=>m.style.visible!==false).map(m=>m.fileId))
 const count=model.parts.filter(part=>part.id==='preview'||visible.has(part.id)).length
 return <div className="professional-result-view bench-scene" data-working-model={b.g.model?.fileId} data-parts={count}>
 <ReadOnlyModel model={model} engineering={engineering} navigation/>
 <div className="bench-status">{b.preview?'预览':!count&&!b.volumeOn?'尚未显示模型':!b.models.some(m=>visible.has(m.fileId))&&count?'蒙版预览':''}</div>
 </div>
}
// Keep the picker mounted when the current layout hides the 3D viewport.
export function MeshImport({b}:{b:Bench}){
 return <input type="file" accept=".stl" hidden ref={b.importInput} onChange={e=>{
  const file=e.target.files?.[0];e.target.value=''
  if(!file)return
  void b.run('正在导入',async()=>{
   if(file.size>20*1024*1024)throw Error('STL 超过 20 MB')
   const data=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('读取失败'));r.readAsDataURL(file)})
   const row=await b.api({mode:'geometry',tool:'导入 STL',ids:[],data,style:{name:unique(file.name.replace(/\.stl$/i,''),b.models)}})
   b.refresh('对象',[row.fileId])
  })
 }}/>
}

export function BenchTools({controller,navigation,toggle}:{controller:{current?:SceneController};navigation:boolean;toggle:()=>void}){
 const b=useContext(BenchContext),root=useRef<HTMLDivElement>(null)
 if(!b)return null
 const disabled=b.formal||!!b.dialog||!!b.busy||!b.models.length
 const actions=[
 ['选择视角',ViewpointIcon,()=>{}],
 ['重置视角',ResetPlaneIcon,()=>{controller.current?.locate('model');controller.current?.direction('iso')}],
 ['体渲染开关',Box,()=>b.toggleVolume(!b.volumeOn),b.volumeOn],
 ['导入 STL',Upload,()=>b.importInput.current?.click(),undefined,b.formal||!!b.busy||!!b.dialog],
 ['导出 STL',Download,()=>b.open(b.tab==='对象'&&b.ids.length===1?'导出 STL':'批量导出 STL'),undefined,disabled],
 ['截图',Camera,()=>{
 const el=root.current?.parentElement?.querySelector<HTMLCanvasElement>('.professional-result-view:not([aria-hidden=true]) .business-model-viewer canvas:not(.bench-ruler)')
 el?.toBlob(blob=>{if(blob)download(blob,'三维视图.png')})}],
 ['陀螺仪显隐',NavigatorIcon,toggle,navigation],
 ['背景黑白切换',Contrast,()=>b.toggleDark(!b.dark),b.dark]
 ] as const
 return <div className="bench-tools" aria-label="三维快捷工具" ref={root}>
 {actions.map(([name,Icon,run,active,off],i)=>{
 const button=<Tooltip placement="left" content={off&&i===4?b.formal?'审核版本只读':b.models.length?'请先选择三维模型':'请先计算生成三维模型':name}><span><button aria-label={name} disabled={off} aria-pressed={active} onClick={run}><Icon size={20}/></button></span></Tooltip>
 return <div key={name}>{[3,6].includes(i)&&<hr/>}{i===0?<Dropdown trigger="click" placement="left-top" options={perspectives.map((value,j)=>({value,content:additions.viewpoint.options[j]}))} onClick={item=>controller.current?.direction(item.value as typeof perspectives[number])}><div>{button}</div></Dropdown>:button}</div>
 })}
 </div>
}
