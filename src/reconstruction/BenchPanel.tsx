import {DialogHint} from './DialogHint'
import {LayerPalette,useLayerPalette} from './LayerPalette'
import {ExportDialog} from './ExportDialog'
import {ParameterSlider} from './ParameterSlider'
import {geometry,GeometryDialog} from './GeometryDialog'
import {MaskRangeDialog} from './MaskRangeDialog'
import EditableTreeName from '../professional/EditableTreeName'
import BenchLayerMenu, {type LayerMenuAnchor} from './BenchLayerMenu'
import {layerColor} from './layerColor'
import ProfessionalPanelAction from '../professional/ProfessionalPanelAction'
import {useEffect,useRef,useState} from 'react'
import {Alert,Button,Checkbox,Dialog,Input,Radio,Progress,Tooltip} from 'tdesign-react'
import {AddIcon,ViewListIcon,EllipsisIcon,BrowseIcon,BrowseOffIcon,ChevronDownIcon,ChevronRightIcon} from 'tdesign-icons-react'
import {annotationPointCounts} from './useEngineeringAnnotations'
import {annotationLabels,measurement,type ReconstructionObject as Row} from './engineeringAnnotations'
import {type Bench,type Tab,nameOf,stale} from './useBench'
import './bench.css'

const maskMethods:Record<string,string>={
 range:'阈值分割',grow:'区域生长',dynamicGrow:'动态区域生长',eraseSphere:'3D 蒙版擦除',sliceBrush:'画笔编辑',
 isolate:'分离蒙版',split:'拆分蒙版',maskBoolean:'布尔操作',ai:'灰度聚类',assist:'辅助分割',fill:'智能填充',maskFilter:'过滤蒙版'
}
// “对象”仍是已保存工程中的选项卡标识。
const tabLabels:Record<Tab,string>={蒙版:'蒙版',对象:'模型',测量:'测量'}
const menus={
 蒙版:['计算零件','','重命名','更改颜色','蒙版透明度','','删除'],
 对象:['重命名','更改颜色','模型透明度','',...geometry.slice(0,4),'',...geometry.slice(4),'','导出 STL','批量导出 STL','','删除模型'],
 测量:['重命名','更改颜色','导出测量结果','','删除']
}
function MeasurementPrompt({controls}:{controls:Bench['controls']}){
 const {draft,cancel,finish}=controls
 if(!draft)return null
 const {type,points}=draft
 const count=points.length,required=annotationPointCounts[type],boundary=type==='boundary'
 const hint=!count?'请在模型表面选点':
  boundary?count<required?'请至少选取 3 个点':'可继续选点或完成':
  type==='angle'&&count===1?'请选择角的顶点':'请选择终点'
 return <div className="bench-hint bench-measurement">
  <div aria-live="polite" aria-atomic="true">
   <div className="bench-measurement-title">
    <strong>{annotationLabels[type]}</strong>
    <span>{boundary?'已选 '+count+' 点':count+' / '+required}</span>
   </div>
   <span>{hint}</span>
  </div>
  <div className="bench-measurement-actions">
   <Button theme="default" variant="outline" onClick={cancel}>取消</Button>
   {boundary&&<Button theme="primary" disabled={count<required} onClick={finish}>完成</Button>}
  </div>
 </div>
}

export function BenchPanel({b,collapse,back,history}:{b:Bench;collapse:()=>void;back?:()=>void;history?:()=>void}){
 const {tab,ids,expanded,masks,models,controls:c,formal}=b
 const [menu,setMenu]=useState<LayerMenuAnchor>()
 const measure=tab==='测量',mask=tab==='蒙版'
 const defaultColor=layerColor(tab)
 const items=measure?c.annotations.map(a=>({id:a.id,name:a.name,color:a.color||defaultColor,visible:!b.hidden.includes(a.id),sub:measurement(a)||annotationLabels[a.type]}))
 :(mask?masks:models).map(m=>{
   const r=m.reconstruction,o=r?.operation
   return {id:m.fileId,name:nameOf(m),color:m.style.color||defaultColor,visible:m.style.visible!==false,
    sub:mask?(o?.low!=null?'阈值 '+o.low+' – '+o.high:r?.mask?r.mask.voxels.toLocaleString()+' 体素':'分割蒙版'):((stale(m,b.g.masks)&&!formal?'来源已更新 · ':'')+(r?.triangles?.toLocaleString()||'—')+' 面')}
 })
 const current=items.find(i=>ids.includes(i.id)),m=b.selected,r=m?.reconstruction,a=c.annotations.find(a=>a.id===current?.id)
 const reveal=(id:string,multi=false)=>{
  if(b.dialog||b.busy||c.saving||c.error)return
  if(measure){c.select(id);b.select(tab,[id]);return}
  b.select(tab,multi?ids.includes(id)?ids.filter(v=>v!==id):[...ids,id]:[id])
 }
 useEffect(()=>{setMenu(undefined)},[tab,b.dialog,formal])
 useEffect(()=>{
  if(!menu)return
  const close=()=>setMenu(undefined)
  window.addEventListener('resize',close)
  return ()=>window.removeEventListener('resize',close)
 },[menu])
 useEffect(()=>{
  if(expanded)document.getElementById('bench-'+expanded)?.scrollIntoView({block:'nearest'})
 },[expanded])
 const command=(cmd:string)=>{
  setMenu(undefined)
  b.open(cmd)
 }
 const size=r?.bounds?.[1].map((n,i)=>(n-r.bounds![0][i]).toFixed(2)).join(' × ')
 const parents=r?.parentIds?.map(id=>models.find(m=>m.fileId===id)).filter(Boolean) as Row[]|undefined
 const origin=masks.find(o=>o.reconstruction?.maskId===r?.sourceMaskId)
 const fields=measure&&a?{'类型':annotationLabels[a.type],'测量结果':measurement(a),'单位':a.unit,'影像序列':b.volume?.description,'关联模型':models.find(m=>m.fileId===(a.sourceFileId||a.fileId))?.objectName}:
 mask?{'影像序列':r?.seriesName,'分割方式':r?.operation?.modelLabel?'AI 分割 · '+r.operation.modelLabel:r?.algorithm==='local-logistic-v1'?'本地分类器':r?.algorithm==='local-onnx-v1'?'ONNX 推理':maskMethods[r?.operation?.tool??'']??r?.method,'网格':r?.mask?.shape.join(' × '),'体素数':r?.mask?.voxels?.toLocaleString(),
 '体积':b.volume&&r?.mask?(r.mask.voxels*b.volume.spacing.reduce((n,x)=>n*x,1)*(r.samplingStep||1)**3).toFixed(2)+' mm³':'—','版本':r?.maskVersion,
 '关联模型':models.filter(o=>o.reconstruction?.sourceMaskId===r?.maskId).map(nameOf).join('、')}:
 {'来源':parents?.length?parents.map(nameOf).join('、'):r?.external?'本地 STL · 未配准':origin?nameOf(origin)+' V'+r?.sourceMaskVersion:r?.sourceMaskName|| (r?.previousFileId?'历史蒙版 V'+r.sourceMaskVersion:'影像重建'),'影像序列':r?.seriesName,
 '生成方式':r?.method==='compute'?'计算零件':r?.method,'顶点数':r?.vertices?.toLocaleString(),'尺寸':size&&size+' mm','表面积':r?.area&&r.area.toFixed(2)+' mm²','体积':r?.volume&&r.volume.toFixed(2)+' mm³',
 '计算质量':({low:'低',medium:'中',high:'高'} as Record<string,string>)[r?.operation?.quality||''],'创建人':r?.creator,'生成时间':r?.generatedAt&&new Date(r.generatedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}
 return <aside className="bench" aria-label="对象管理">
 <div className="professional-panel-head"><span>对象管理</span><div>
 {!formal&&<Tooltip content={mask?'新建蒙版':measure?'新增测量':'导入 STL'}><ProfessionalPanelAction disabled={!!b.busy||!!b.dialog||!b.volume||(!mask&&(measure?!c.canEdit:false))} aria-label={'新增'+tabLabels[tab]} onClick={()=>!mask&&!measure?b.importInput.current?.click():b.open(mask?'新建蒙版':'新增测量')}><AddIcon size={20}/></ProfessionalPanelAction></Tooltip>}
 <Tooltip content="收起"><ProfessionalPanelAction aria-label="收起对象管理" onClick={collapse}><ViewListIcon size={20}/></ProfessionalPanelAction></Tooltip></div></div>
 <div className="bench-tabs" role="tablist">{((formal?['对象','测量']:['蒙版','对象','测量']) as Tab[]).map(t=><button key={t} role="tab" aria-selected={tab===t} aria-disabled={!!b.dialog||!!b.busy} onClick={()=>{if(!b.dialog&&!b.busy)b.select(t)}}>{tabLabels[t]}</button>)}</div>
 {back&&<Button variant="text" onClick={back}>返回工作区</Button>}
 {history&&<Button variant="text" onClick={history}>查看已提交版本</Button>}
 {measure&&c.draft&&<MeasurementPrompt controls={c}/>}
 {!b.dialog&&(b.error||b.g.error)&&<p role="alert" className="bench-error">{b.error||b.g.error}</p>}
 {!b.dialog&&!b.quickStage&&b.busy&&<div role="status" className="bench-hint bench-progress">{b.busy}…</div>}
 <div className="bench-list" key={tab} onWheel={()=>setMenu(undefined)}>
 {!items.length&&!(measure&&(c.draft||c.saving||c.error))&&<div className="bench-hint">{formal?'暂无提交的'+tabLabels[tab]:mask?'点击右上角 + 新建蒙版':measure?'在三维模型上添加测量':'请先计算生成三维模型'}</div>}
 {items.map(i=>{
 const isOpen=i.id===expanded
 const context=(trigger:HTMLButtonElement|null,point?:{clientX:number;clientY:number})=>{
  if(!trigger||formal||b.dialog||b.busy||c.saving||c.error)return
  if(!point&&menu?.id===i.id){setMenu(undefined);return}
  if(!ids.includes(i.id))reveal(i.id)
  const rect=trigger.getBoundingClientRect()
  setMenu({id:i.id,trigger,x:point?.clientX??rect.left,y:point?.clientY??rect.top})
 }
 return <div key={i.id} id={'bench-'+i.id}>
 <div className="bench-row" aria-selected={ids.includes(i.id)} onContextMenu={e=>{e.preventDefault();e.stopPropagation();context(e.currentTarget.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]'),e)}} onClick={e=>reveal(i.id,!measure&&(e.ctrlKey||e.metaKey||e.shiftKey))}>
 <EditableTreeName className="bench-layer-name" name={i.name} inputLabel={tabLabels[tab]+'名称'}
  prefix={<i aria-hidden="true" style={{background:layerColor(tab,i.color)}}/>} suffix={<small>{i.sub}</small>}
  onRename={formal||b.dialog||b.busy||c.saving||c.draft?undefined:name=>{
    if(measure)void c.change(i.id,{name})
    else b.adjust((mask?masks:models).find(row=>row.fileId===i.id)!,{name})
  }}/>
 <button aria-label={(i.visible?'隐藏':'显示')+i.name} onClick={e=>{e.stopPropagation();if(measure)b.hide(i.visible?[...b.hidden,i.id]:b.hidden.filter(v=>v!==i.id))
 else b.adjust((mask?masks:models).find(o=>o.fileId===i.id)!,{visible:!i.visible})}}>{i.visible?<BrowseIcon/>:<BrowseOffIcon/>}</button>
 {!formal&&<button aria-label={'更多操作 '+i.name} aria-haspopup="menu" aria-expanded={menu?.id===i.id}
  onClick={e=>{e.stopPropagation();context(e.currentTarget)}}><EllipsisIcon/></button>}
 <button aria-label={isOpen?'收起属性':'展开属性'} onClick={e=>{e.stopPropagation();if(b.busy||b.dialog)return;if(isOpen)b.select(tab,[i.id],'');else reveal(i.id)}}>{isOpen?<ChevronDownIcon/>:<ChevronRightIcon/>}</button>
 </div>
 {isOpen&&<div className="bench-fields">
 {Object.entries(fields).map(([label,value])=><div key={label}><span>{label}</span><span>{value||'—'}</span></div>)}
 <div><span>颜色</span><Button className="bench-color" theme="default" variant="outline" size="small" aria-label="更改颜色" disabled={formal||!!b.busy||!!b.dialog||ids.length!==1} onClick={()=>b.open('更改颜色')}><i style={{background:i.color}}/></Button></div>
 {!measure&&m&&<Opacity b={b} m={m}/>}
 {measure&&a&&<><Input readonly={formal} placeholder="备注" key={a.id} defaultValue={a.note} onBlur={v=>{if(!formal&&v!==a.note)void c.change(i.id,{note:v})}}/><Checkbox disabled={formal} checked={a.deliver} onChange={deliver=>void c.change(i.id,{deliver})}>随模型提交</Checkbox></>}
 {mask&&<div className="bench-actions"><Button theme="default" variant="outline" disabled={!!b.busy||!!b.dialog||r?.operation?.tool!=='range'} onClick={()=>b.open('编辑阈值')}>编辑阈值</Button><Button theme="primary" disabled={!!b.busy||!!b.dialog} onClick={()=>b.open('计算零件')}>计算零件</Button></div>}
 </div>}
 </div>})}</div>
 {menu&&ids.includes(menu.id)&&!formal&&<BenchLayerMenu anchor={menu} commands={menus[tab]} onClose={()=>setMenu(undefined)} onCommand={command}
  disabled={cmd=>!!b.busy||cmd==='批量导出 STL'&&ids.length<2||cmd==='3D 布尔操作'&&models.length<2||ids.length>1&&!['计算零件','批量导出 STL','3D 布尔操作'].includes(cmd)}/>}
 </aside>
}
function Opacity({b,m}:{b:Bench;m:Row}){
 const value=Math.round(100-100*(m.style?.opacity??(m.reconstruction?.maskOnly?.5:1)))
 // TDesign can emit onChange alone for a track click or the last drag sample.
 const pending=useRef<{timer:number;save:()=>void}>()
 const flush=()=>{
  const change=pending.current
  if(!change)return
  pending.current=undefined
  clearTimeout(change.timer)
  change.save()
 }
 useEffect(()=>flush,[m.fileId])
 const change=(n:number)=>{
  const style={opacity:1-n/100}
  b.adjust(m,style,false)
  clearTimeout(pending.current?.timer)
  pending.current={timer:window.setTimeout(flush,350),save:()=>b.adjust(m,style)}
 }
 return <div onClick={flush}><span>透明度 {value}%</span>
  <ParameterSlider aria-label="透明度" value={value} disabled={!!b.busy} onChange={n=>change(Number(n))} onChangeEnd={flush}/>
 </div>
}

export function BenchDialog({b}:{b:Bench}){
 if(b.dialog.includes('导出'))return <ExportDialog b={b}/>
 if(geometry.includes(b.dialog))return <GeometryDialog b={b}/>
 if(['新建蒙版','阈值分割','编辑阈值','区域生长'].includes(b.dialog))return <MaskRangeDialog b={b}/>
 return <LayerDialog b={b}/>
}

function LayerDialog({b}:{b:Bench}){
 const {dialog:d,selected:m,controls:c,tab,ids,masks,progress}=b
 const a=tab==='测量'?c.annotations.find(a=>a.id===ids[0]):undefined
 const compute=d==='计算零件',opacity=d.endsWith('透明度'),measure=d==='新增测量',remove=d.startsWith('删除')
 const [name,setName]=useState(a?.name||(m?nameOf(m):''))
 const palette=useLayerPalette()
 const [color,setColor]=useState(a?.color||m?.style?.color||layerColor(tab))
 const [chosen,choose]=useState(ids)
 const [quality,setQuality]=useState('medium')
 const hint=compute?'选择蒙版和计算质量，为每个蒙版生成独立模型。':
   measure?'选择测量类型，然后在三维模型表面选点。':
   opacity?'拖动滑块，实时调整显示效果。':
   remove?'确认从当前工程移除「'+name+'」？':
   d==='重命名'?'输入新的'+(tab==='对象'?'模型':tab)+'名称。':'选择颜色，用于在视图中标识当前对象。'
 const apply=()=>b.run(compute?'正在计算':'正在保存',async()=>{
  if(compute)return b.compute(masks.filter(m=>chosen.includes(m.fileId)).map(m=>({fileId:m.fileId,name:nameOf(m)})),quality)
  if(remove){
   if(a)await c.remove(a.id)
   else await b.api({mode:'delete',fileId:m?.fileId})
   b.refresh(tab,[]);return
  }
  const style=d==='重命名'?{name:name.trim()}:{color}
  if(a)await c.change(a.id,style)
  else if(m)await b.saveStyle(m.fileId,style)
  if(d==='更改颜色')palette.remember(color)
  b.close()
 })
 return <Dialog visible header={d} draggable dialogClassName="reconstruction-parameters" mode={opacity?'modeless':'modal'} placement="center"
   width={compute?628:d==='更改颜色'?580:410} theme={remove?'warning':'default'} className="bench-dialog" closeOnOverlayClick={false}
   onClose={()=>{if(!b.busy)b.close()}} cancelBtn={{content:'取消',disabled:!!b.busy}}
   footer={measure||opacity?false:undefined} onConfirm={apply}
   confirmBtn={{content:remove?'确认删除':'确定',theme:remove?'danger':'primary',loading:!!b.busy,
     disabled:!!b.busy||compute&&!chosen.length||d==='重命名'&&!name.trim()}}>
   <DialogHint>{hint}</DialogHint>
   {b.error&&<Alert theme="error" message={b.error}/>}
   <div className="bench-form">
    {d==='重命名'&&<label>名称<Input autofocus value={name} maxlength={80} onChange={setName} onEnter={()=>{if(name.trim())void apply()}}/></label>}
    {d==='更改颜色'&&<LayerPalette palette={palette} value={color} onChange={setColor} disabled={!!b.busy}/>}
    {compute&&<div className="bench-calc">
     <section>
       <div className="bench-calc-head"><strong>蒙版</strong>
        <Button variant="text" theme="primary" disabled={!!b.busy} onClick={()=>choose(masks.map(m=>m.fileId))}>全选</Button>
        <Button variant="text" theme="primary" disabled={!!b.busy||!chosen.length} onClick={()=>choose([])}>清空</Button>
       </div>
       <div className="bench-candidates">{masks.map(row=>{
        const r=row.reconstruction,op=r?.operation
        return <Checkbox key={row.fileId} disabled={!!b.busy} checked={chosen.includes(row.fileId)}
          onChange={v=>choose(v?[...chosen,row.fileId]:chosen.filter(id=>id!==row.fileId))}>
          {nameOf(row)}<small>{op?.low!=null?'阈值 '+op.low+' – '+op.high:r?.mask?.voxels.toLocaleString()+' 体素'}</small>
        </Checkbox>
       })}</div>
       <span>已选 {chosen.length} / {masks.length}</span>
     </section>
     <section><strong>计算质量</strong>
       <Radio.Group value={quality} disabled={!!b.busy} onChange={v=>setQuality(String(v))}>
         <Radio value="low">低<small>间隔采样，计算更快</small></Radio>
         <Radio value="medium">中<small>逐体素提取表面</small></Radio>
         <Radio value="high">高<small>平滑后提取表面</small></Radio>
       </Radio.Group>
     </section>
    </div>}
    {opacity&&m&&<Opacity b={b} m={m}/>}
    {remove&&<span>{tab==='对象'?'关联测量将一起移出。':tab==='蒙版'?'已生成的模型保留并标记来源变更。':''}已提交版本保持不变。</span>}
    {measure&&<>{(['distance','angle','point','line','boundary'] as const).map(t=><Button key={t} variant="outline" onClick={()=>{b.close();b.select('测量');c.start(t)}}>{annotationLabels[t]}</Button>)}</>}
   </div>
   {compute&&progress&&<div className="bench-compute-progress" role="status">
     <span title={b.busy}>{b.busy} · {progress.stage}</span>
     <Progress percentage={Math.floor(100*progress.done/progress.total)} />
   </div>}
 </Dialog>
}
