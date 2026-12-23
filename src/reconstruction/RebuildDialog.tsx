import {useEffect, useRef, useState} from 'react'
import {Alert, Button, Checkbox, Dialog, Radio, Select} from 'tdesign-react'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import {nameOf, unique, type Bench, type Asset} from './useBench'
import {layerColor} from './layerColor'
import {DialogHint} from './DialogHint'
import {inferenceGrid,inferenceModes,inferenceMessage,isAnatomyModel,useLocalClassifiers} from './useLocalClassifiers'
import './rebuildDialog.css'
import {MeshWorkspace} from './MeshWorkspace'

// A reconstruction target gets an automatic option only when the service lists matching weights.
const targets = new Set([
  '骨骼重建', '器官重建', '肺血管重建', '支气管重建', '腹部器官重建',
  '脊柱与肋骨重建', '腹部大血管重建', '肺叶重建', '皮肤重建', '血管重建',
])
export const isRebuildDialog = (name: string) => name === 'Mesh编辑' || targets.has(name)
const options = (labels: string[]) => labels.map(label => ({label, value: label}))
const qualityOptions = [
  {label:'快速',value:'low'},
  {label:'标准',value:'medium'},
  {label:'精细',value:'high'},
]
type Props = {b: Bench}
function MeshDialog({b}: Props) {
  if(!b.models.length&&!b.masks.length)return <Dialog visible header="Mesh 编辑" width={440}
    closeOnOverlayClick={false} onClose={()=>{if(!b.busy)b.close()}}
    onConfirm={()=>b.importInput.current?.click()}
    cancelBtn={{content:'取消',theme:'default',variant:'outline',disabled:!!b.busy}}
    confirmBtn={{content:'导入 STL',loading:!!b.busy,disabled:b.formal}}>
    <DialogHint>当前序列暂无网格。请导入 STL 文件，或先在工作区创建蒙版。</DialogHint>
    {b.error&&<Alert theme="error" message={b.error}/>}
  </Dialog>
  return <MeshWorkspace b={b} initial={(b.tab==='对象'&&b.selected||b.models.find(m=>m.fileId===b.g.model?.fileId)||b.models[0]||b.selected||b.masks[0])?.fileId}/>
}

function TargetDialog({b}: Props) {
  const target = b.dialog.slice(0,-2)
  const classifier = useLocalClassifiers(b,true)
  const [trainedId,selectModel] = useState('')
  const [requested,requestPreview] = useState('')
  const [chosen,choose] = useState('')
  const [preferred,setPreferred] = useState(3)
  const matching=classifier.models.filter(m=>m.target===target)
  const anatomy=matching.filter(isAnatomyModel)
  const local=classifier.models.filter(m=>!isAnatomyModel(m)&&(!m.target||m.target===target))
  const checking=classifier.state==='loading'
  const source=chosen||(checking?'':anatomy.length?'自动分割':local.some(m=>m.target===target)?'本地模型':b.masks.length?'已有蒙版':'灰度阈值')
  const automatic=source==='自动分割'
  const trained=automatic||source==='本地模型'
  const eligible=automatic?anatomy:local
  const learned=eligible.find(m=>m.value===trainedId) || eligible[0]
  const resolution=inferenceGrid(learned,preferred)
  const [maskId, selectMask] = useState((b.tab === '蒙版' && b.selected || b.masks[0])?.fileId)
  const [quality, setQuality] = useState('medium')
  const [retry, setRetry] = useState(0)
  const [failure, setFailure] = useState('')
  const [ready, setReady] = useState<{key:string; asset:Asset}>()
  const series = b.volume
  const mask = b.masks.find(row => row.fileId === maskId)
  const existing = source === '已有蒙版', seeded = source === '种子生长'
  // Only reuse the existing CT bone preset. Other targets require a mask or explicit input.
  const [low, setLow] = useState<number|''>(target === '骨骼' && series?.modality === 'CT' ? 300 : '')
  const [excludeSlab,setExcludeSlab]=useState(true)
  const [upper, setUpper] = useState<number|''>()
  const high = upper ?? (b.histogram.length ? b.limits[1] : '')
  const meshQuality=trained?(resolution===3?'low':'high'):quality
  const invalid = !trained && !existing && low !== '' && high !== '' && low > high
  const params = !source ? undefined : trained ? learned && {mode:'preview',tool:'ai',modelId:learned.value,resolution}
    : existing
    ? mask && {mode:'fetch',fileId:mask.fileId}
    : invalid || low === '' || high === '' || (seeded && !b.seed)
      ? undefined
      : seeded ? {mode:'preview',tool:'grow',low,high,point:b.seed}
               : {mode:'preview',tool:'range',low,high,filter:'all',minVoxels:4,excludeSlab:target==='骨骼'&&series?.modality==='CT'&&excludeSlab}
  const key = JSON.stringify([b.key,b.g.revision,params])
  const preview = ready?.key === key ? ready.asset : undefined
  const needsInference=trained&&!preview
  const running=needsInference&&requested===key&&!failure
  const locked=!!b.busy||running
  const color = layerColor('蒙版',existing ? mask?.style?.color : undefined)
  const job = useRef<AbortController|null>(null)
  useEffect(() => {
    setFailure('')
    b.setPreview(undefined)
    setReady(undefined)
    if (!params || trained&&requested!==key) return
    const controller=new AbortController()
    job.current=controller
    const timer = setTimeout(async () => {
      try {
        const asset = existing && mask && b.assets[mask.fileId] || await b.api(params,controller.signal)
        if (controller.signal.aborted) return
        if(trained&&(!asset.previewId||!asset.triangles))throw Error('未检出有效的分割结果，请更换模型。')
        setReady({key,asset})
        b.setPreview({asset,color,replace:existing ? mask?.fileId : undefined})
      } catch (error) {
        if (!controller.signal.aborted) setFailure(inferenceMessage((error as Error).message,trained?learned:undefined))
      }
    }, existing || trained ? 0 : 300)
    return () => {controller.abort();clearTimeout(timer)}
  }, [key,requested,retry])
  const name = unique((automatic&&learned?learned.label:target) + '蒙版', b.masks)
  const blocked = !params || !preview&&!trained || locked || b.formal || b.g.busy
  const submit = () => {
    if (blocked || !params) return
    if(needsInference){
      if(failure)setRetry(n=>n+1)
      requestPreview(key)
      return
    }
    if(!preview)return
    void b.run('正在重建', async () => {
      if (existing && mask) {
        await b.compute([{fileId:mask.fileId,name:target + ' · ' + nameOf(mask)}],quality)
        return
      }
      const saved = await b.api({...params,mode:'apply',previewId:preview.previewId,style:{name,color,opacity:.5}})
      try {
        await b.compute([{fileId:saved.fileId,name}],meshQuality,saved.revision)
      } catch (error) {
        // The mask was already saved. A retry must reuse it instead of creating a duplicate.
        selectMask(saved.fileId)
        choose('已有蒙版')
        throw error
      }
    })
  }
  const number = (label:string, value:number|'', change:(n:number|'')=>void) =>
    <label>{label}{series?.modality==='CT'?' (HU)':''}<ProfessionalInputNumber value={value} aria-label={label} disabled={!!b.busy}
      placeholder="请输入" onChange={n=>change(typeof n === 'number' && Number.isFinite(n) ? n : '')}/></label>
  const hint=checking?'正在读取本地模型…':running?'正在本机推理，完成后可核对预览。':
    automatic?(preview?'请核对分割范围后确认重建。':'选择目标并开始推理，核对预览后再重建。'):
    trained?'请核对模型适用的分割目标。':seeded?'在二维切面单击选取'+target+'种子点。':
    classifier.state==='online'&&!anatomy.length&&!local.some(m=>m.target===target)?
     '当前序列没有可用的'+target+'自动模型，请手动指定范围。':'请指定'+target+'范围。'
  return <Dialog visible header={b.dialog} mode="modeless" draggable dialogClassName="reconstruction-parameters" placement="top" top="var(--bench-dialog-top, 128px)"
    width={460} className="bench-dialog rebuild-dialog" closeOnOverlayClick={false}
    onClose={()=>{if (!b.busy){job.current?.abort();b.close()}}} onConfirm={submit}
    confirmBtn={{content:needsInference?(running?'正在推理':failure?'重新推理':'开始推理'):'确认重建',disabled:blocked,
      loading:!!b.busy||running||!trained&&!!params&&!preview&&!failure&&!b.error}}
    cancelBtn={{content:'取消',theme:'default',variant:'outline',disabled:!!b.busy}}>
    <DialogHint>{hint}</DialogHint>
    {(failure || b.error || invalid || classifier.error) && <Alert theme="error" message={failure || b.error || (invalid?'阈值下限不能大于上限':classifier.error)}
      operation={failure&&!trained?<Button variant="text" onClick={()=>setRetry(n=>n+1)}>重试</Button>:
       classifier.error&&!failure&&!invalid&&!b.error?<Button variant="text" disabled={locked} onClick={classifier.refresh}>重试</Button>:undefined}/>}
    <div className="bench-form" data-preview-ready={!!preview}>
      <label>重建来源<Select aria-label="重建来源" value={source} placeholder="读取中" disabled={locked||checking} onChange={value=>{choose(String(value));selectModel('');requestPreview('');setPreferred(3)}}
        options={[{label:'自动分割',value:'自动分割',disabled:!anatomy.length},
         {label:'已有蒙版',value:'已有蒙版',disabled:!b.masks.length}, ...options(['灰度阈值','种子生长']),
         {label:'本地模型',value:'本地模型',disabled:!local.length}]}/></label>
      {trained?<label>{automatic?'重建目标':'推理模型'}<Select aria-label={automatic?'重建目标':'推理模型'} filterable value={learned?.value}
        options={eligible} disabled={locked} placeholder="请选择" onChange={v=>{selectModel(String(v));requestPreview('')}}/></label>:!source?null:existing ? <label>选择蒙版<Select value={maskId} disabled={!!b.busy} onChange={value=>selectMask(String(value))}
        options={b.masks.map(row=>({value:row.fileId,label:nameOf(row)}))}/></label> : <>
        {seeded&&<div className="bench-seed">种子点<output>{b.seed?b.seed.map(n=>n+1).join(' / '):'待选取'}</output></div>}
        {number('阈值下限',low,setLow)}
        {number('阈值上限',high,setUpper)}
        {!seeded&&target==='骨骼'&&series?.modality==='CT'&&<Checkbox checked={excludeSlab} disabled={locked}
          onChange={setExcludeSlab}>自动排除扫描支架</Checkbox>}
      </>}
      {source&&<div role="group" aria-label="重建模式" className="rebuild-quality">
        <span>重建模式</span>
        {trained?learned?.resolutions.length===1?<span>{inferenceModes(learned)[0].label}</span>:
         <Radio.Group value={resolution} disabled={locked} onChange={v=>{setPreferred(Number(v));requestPreview('')}}
          options={inferenceModes(learned)}/>:
         <Radio.Group value={quality} options={qualityOptions} disabled={locked} onChange={value=>setQuality(String(value))}/>}
        {!trained&&<output>{quality==='low'?'按两倍步长提取表面，可能丢失细节。':
          quality==='high'?'平滑后逐体素提取表面。':'逐体素提取表面。'}</output>}
      </div>}
    </div>
  </Dialog>
}

export function RebuildDialog({b}: Props) {
  return b.dialog === 'Mesh编辑' ? <MeshDialog b={b}/> : <TargetDialog b={b}/>
}
