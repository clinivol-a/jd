import {Button,Checkbox,Popconfirm,Tooltip} from 'tdesign-react'
import {DeleteIcon} from '../design-system/tdesign'
import ProfessionalPanelAction from '../professional/ProfessionalPanelAction'
import EditableTreeName from '../professional/EditableTreeName'
import type {Task} from '../App'
import {seriesLabel} from '../review/SeriesPanel'
import type {EngineeringControls} from './useEngineeringAnnotations'
import {annotationLabels,measurement,objectLabel,type AnnotationKind,type ReconstructionObject} from './engineeringAnnotations'
import './reconstructionProperties.css'

type Props={tab:string;series?:Task['series'][number];model?:ReconstructionObject;controls:EngineeringControls;version?:string;onSelectModel:()=>void}
const commands: [AnnotationKind,string][]=[['point','标注点'],['distance','测量距离'],['angle','测量角度'],['line','辅助线'],['boundary','区域边界']]
export function ReconstructionProperties({tab,series,model,controls,version,onSelectModel}:Props) {
  const {annotations,selected,draft,canEdit,writable}=controls
  if(tab==='property'&&series&&!selected)return <div className="reconstruction-properties">
    <dl className="reconstruction-values">
      <dt>影像序列</dt><dd>{seriesLabel(series)}</dd>
      <dt>影像类型</dt><dd>{series.modality||'—'}</dd>
      <dt>切片数量</dt><dd>{series.slices||'—'}</dd>
    </dl>
  </div>
  if(tab==='mask'&&!model?.reconstruction?.mask)return <div className="source-object-empty">尚无蒙版</div>
  if(!model)return <div className="source-object-empty">{tab==='measure'?'尚无测量结果':'尚无重建对象'}</div>
  const source=model.reconstruction
  const combined=model.models&&model.models.length>1?model.models:undefined
  const modelName=model.objectName||source?.objectName||model.name.replace(/\.stl$/i,'')||objectLabel(model)
  const method=source?.method==='outer'?'组织外形':source?.method==='assist'?'点选辅助分割':
    source?.method==='ai'?'高斯混合聚类':source?.method==='fill'?'智能填充':source?.method==='maskFilter'?'过滤蒙版':'阈值分割'
  if(tab==='mask'&&source?.mask)return <div className="reconstruction-properties">
    <dl className="reconstruction-values">
      <dt>当前蒙版</dt><dd>{modelName}</dd>
      <dt>分割方法</dt><dd>{method}</dd>
      <dt>网格尺寸</dt><dd>{source.mask.shape.join(' × ')}</dd>
      <dt>采样步长</dt><dd>{source.samplingStep} 体素</dd>
      <dt>蒙版体素</dt><dd>{source.mask.voxels.toLocaleString()}</dd>
    </dl>
  </div>
  const info=<dl className="reconstruction-values">
    <dt>模型</dt><dd title={model.name}>
      {tab==='model'&&!version
        ? <button type="button" className="reconstruction-current-object" onClick={onSelectModel}>{modelName}</button>
        : modelName}
    </dd>
    {source&&<>
      {combined?<><dt>来源模型</dt><dd>{combined.map(m=><div key={m.fileId}>{m.reconstruction?.seriesName||m.name} · {m.reconstruction?.threshold!=null?'阈值 '+m.reconstruction.threshold:objectLabel(m)}</div>)}</dd></>:<>
      <dt>分割方法</dt><dd>{method}</dd>
      {source.threshold!=null&&<><dt>阈值</dt><dd>{source.threshold}</dd></>}
      </>}
      <dt>三角面</dt><dd>{(combined?.reduce((n,m)=>n+(m.reconstruction?.triangles||0),0)??source.triangles)?.toLocaleString()}</dd>
      {source.coordinateSystem&&<><dt>坐标系</dt><dd>{source.coordinateSystem} · {source.units}</dd></>}
    </>}
  </dl>
  return <div className="reconstruction-properties">
    {tab==='model'&&info}
    {tab==='property'&&(selected?<dl className="reconstruction-values">
      <dt>名称</dt><dd>{selected.name}</dd>
      <dt>类型</dt><dd>{annotationLabels[selected.type]}</dd>
      {selected.value!=null&&<><dt>测量结果</dt><dd>{measurement(selected)}</dd></>}
      <dt>所属模型</dt><dd>{model.name}</dd>
      <dt>交付</dt><dd>{selected.deliver?'是':'否'}</dd>
      <dt>坐标 / mm</dt><dd>{selected.points.map((point,i)=><div key={i}>{point.map(v=>Number(v.toFixed(2))).join(', ')}</div>)}</dd>
    </dl>:info)}
    {tab==='measure'&&<>
      {writable&&<div className="engineering-commands">{commands.map(([kind,label])=>
        <Button key={kind} tag="button" variant={draft?.type===kind?'base':'outline'} theme={draft?.type===kind?'primary':'default'}
          disabled={!canEdit} aria-pressed={draft?.type===kind} onClick={()=>draft?.type===kind?controls.cancel():controls.start(kind)}>{label}</Button>)}</div>}
      {draft&&<div role="status" className="engineering-instructions">
        <span>在三维模型表面{draft.type==='point'?'单击取点':draft.type==='boundary'?'依次取点，至少 3 点':draft.type==='angle'?'选取 3 点，第二点为顶点':'选取 2 点'} · 已选 {draft.points.length} 点</span>
        <div><Button variant="text" onClick={controls.cancel}>取消</Button>
        {draft.type==='boundary'&&<Button theme="primary" variant="text" disabled={draft.points.length<3} onClick={controls.finish}>完成边界</Button>}</div>
      </div>}
      <div className="engineering-list-head">标注与测量<span>{controls.saving?'保存中…':annotations.length}</span></div>
      {!annotations.length&&<div className="source-object-empty">尚无标注或测量结果</div>}
      {annotations.map(row=><div key={row.id} className="engineering-row" data-selected={selected?.id===row.id}>
        <EditableTreeName name={row.name} inputLabel="标注名称" onSelect={()=>controls.select(row.id)} onRename={canEdit?name=>void controls.change(row.id,{name}):undefined}/>
        {row.value!=null&&<small>{measurement(row)}</small>}
        {writable&&<Popconfirm content="删除这条标注？" onConfirm={()=>void controls.remove(row.id)}><Tooltip content="删除"><ProfessionalPanelAction disabled={!canEdit} aria-label={'删除'+row.name}><DeleteIcon size={16}/></ProfessionalPanelAction></Tooltip></Popconfirm>}
      </div>)}
      {selected&&writable&&<Checkbox disabled={!canEdit} checked={selected.deliver} onChange={checked=>void controls.change(selected.id,{deliver:checked})}>随模型提交此标注</Checkbox>}
    </>}
  </div>
}
