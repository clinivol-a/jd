import {useEffect,useState} from 'react'
import {Alert, Button, Checkbox, Dialog, MessagePlugin, Select, Table} from 'tdesign-react'
import type {PrimaryTableCol} from 'tdesign-react/es/table'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import {DialogHint} from './DialogHint'
import {download,nameOf,stale,type Bench} from './useBench'
import {layerColor} from './layerColor'
import type {SourceVolume} from './sourceImaging.mjs'
import type {SourceViewState} from './sourceView'
import './viewDialogs.css'

type PositionProps={
  mode:'cut'|'locate'; titles:string[]; volume:SourceVolume; view:SourceViewState
  onClose:()=>void; onApply:()=>void; changeSlice:(axis:number,index:number)=>void; changeCuts:(cuts:number[])=>void
  target?:string; locate:()=>void
}
export function PositionDialog({mode,titles,volume,view,onClose,onApply,changeSlice,changeCuts,target,locate}:PositionProps){
  const [unit,setUnit]=useState('index')
  const mm=unit!=='index'
  const lps=unit==='lps'
  // Series affines map voxels into RAS. A flipped axis has a signed LPS step.
  const axisAligned=volume.position.length===3&&(volume.affine?
    [0,1,2].every(i=>[0,1,2].every(j=>Math.abs(Math.abs(volume.affine![i][j])-(i===j?volume.spacing[i]:0))<.00001)):
    volume.orientation.length===6&&[1,0,0,0,1,0].every((n,i)=>Math.abs(volume.orientation[i]-n)<.00001))

  const cut=mode==='cut'
  const cuts=view.cuts??[0,0,0]
  const change=(i:number,value:number)=>changeCuts(cuts.map((v,k)=>k===i?value:v))
  const sizes=[volume.z,volume.y,volume.x]
  return <Dialog visible header={cut?'层切':'快速定位'} width={cut?496:432} className="bench-dialog" mode="modeless"
    draggable dialogClassName="reconstruction-parameters" placement="top" top="var(--bench-dialog-top, 128px)"
    onClose={onClose} onConfirm={onApply} closeOnOverlayClick={false}
    cancelBtn={{content:'取消',theme:'default',variant:'outline'}} confirmBtn={cut?'应用层切':'应用定位'}>
    <DialogHint>{cut?'勾选切面，用对应视图的滑条调整层位。':'调整层号或位置，同步定位二维切面。'}</DialogHint>
    <div className="bench-form">
    {cut?<div className="position-cut">
      <div><span>切面</span><span>层号</span><span>保留区域</span></div>
      {sizes.map((n,i)=><div key={i}>
        <Checkbox checked={!!cuts[i]} onChange={on=>change(i,on?-1:0)}>{titles[i]}</Checkbox>
        <span>{view.slices[i]+1} / {n}</span>
        <Select disabled={!cuts[i]} value={cuts[i]||-1} options={[{label:'当前层及之前',value:-1},{label:'当前层及之后',value:1}]}
          onChange={v=>change(i,Number(v))}/>
      </div>)}
      <div><span>快捷操作</span><div className="position-cut-reset">
        <Button theme="default" variant="outline" disabled={!cuts.some(Boolean)} onClick={()=>changeCuts([0,0,0])}>清除层切</Button>
      </div></div>
    </div>:<>
      <label>定位方式<Select value={unit} onChange={v=>setUnit(String(v))}
        options={[{label:'层号',value:'index'},{label:'距首层距离（mm）',value:'mm'},...(axisAligned?[{label:'LPS 坐标（mm）',value:'lps'}]:[])]}/></label>
      {sizes.map((n,i)=>{
        const axis=2-i,base=lps?volume.position[axis]:mm?0:1
        const step=lps&&volume.affine?volume.affine[axis][axis]*(axis===2?1:-1):mm?volume.spacing[axis]:1
        const end=base+step*(n-1)
        return <label key={i}>{titles[i].split(' ')[0]}<ProfessionalInputNumber
          min={Math.min(base,end)} max={Math.max(base,end)} step={Math.abs(step)} decimalPlaces={mm?3:0} disabled={n===1}
          value={base+view.slices[i]*step} onChange={v=>{if(typeof v==='number')changeSlice(i,Math.round((v-base)/step))}}/></label>
      })}
      {target&&<div className="bench-readout"><span>快捷操作</span><div>
        <Button theme="default" variant="outline" onClick={locate}>定位所选{target}</Button>
      </div></div>}
    </>}
    </div>
  </Dialog>
}

// Legacy masks predate stored intensity statistics. Only use the preview file when
// it has the original grid. A downscaled volume cannot supply accurate gray values.
function useLegacyGray(b:Bench,mask:boolean){
  const [values,set]=useState<Record<string,{mean:number;std:number;min:number;max:number}>>({})
  const v=b.volume
  const missing=mask?b.masks.filter(m=>!m.reconstruction?.mask?.gray&&b.assets[m.fileId]?.data):[]
  useEffect(()=>{
    if(!v?.remote||!missing.length||!v.previewShape||[v.x,v.y,v.z].some((n,i)=>v.previewShape![i]!==n))return
    const ac=new AbortController()
    void fetch('/api/admin/business/imaging-volume-preview?'+new URLSearchParams(v.remote),{signal:ac.signal}).then(async res=>{
      if(!res.ok)throw Error()
      const source=new Float32Array(await res.arrayBuffer())
      if(ac.signal.aborted||source.length!==v.x*v.y*v.z)return
      const stats:typeof values={}
      for(const m of missing){
        const r=m.reconstruction!,bits=atob(b.assets[m.fileId].data!),[x,y,z]=r.mask!.shape,step=r.samplingStep||1
        let mean=0,sum=0,min=Infinity,max=-Infinity,count=0
        for(let i=0;i<x*y*z;i++){
          if(!(bits.charCodeAt(i>>3)&(1<<(i&7))))continue
          const n=source[step*(i%x+v.x*(Math.floor(i/x)%y+v.y*Math.floor(i/(x*y))))]
          if(!Number.isFinite(n))continue
          const delta=n-mean
          mean+=delta/++count;sum+=delta*(n-mean);min=Math.min(min,n);max=Math.max(max,n)
        }
        if(count)stats[m.fileId]={mean,std:Math.sqrt(sum/count),min,max}
      }
      set(stats)
    }).catch(()=>{if(!ac.signal.aborted)void MessagePlugin.warning('旧蒙版灰度暂不可用')})
    return ()=>ac.abort()
  },[b.key,b.assets,mask,missing.map(m=>m.fileId).join()])
  return values
}

const fixed=(v?:number|null)=>v!=null&&Number.isFinite(v)?v.toFixed(3):'—'
const cell=(v:string)=>/^[\s]*[=+@-]/.test(v)&&!Number.isFinite(Number(v))?"'"+v:v
export function ViewStatistics({b,mask,close}:{b:Bench;mask:boolean;close:()=>void}){
  const title=mask?'蒙版体积与统计':'STL 属性统计'
  const unit=b.volume?.spacing.reduce((a,n)=>a*n,1)
  const headers=mask?['颜色','蒙版','序号','体素数','体积 (mm³)','均值','标准差','最小值','最大值','状态']:
    ['模型','顶点','单元','多边形','三角面','尺寸 (mm)','表面积 (mm²)','体积 (mm³)','状态']
  const widths=mask?[76,134,64,100,126,98,96,96,96,134]:[144,82,82,82,82,234,128,124,116]
  const legacy=useLegacyGray(b,mask)
  const rows=(mask?b.masks:b.models).map((m,index)=>{
    const r=m.reconstruction,g=r?.mask?.gray??legacy[m.fileId]
    const volume=r?.mask&&unit?r.mask.voxels*unit*(r.samplingStep||1)**3:undefined
    const size=r?.bounds?.[1].map((n,i)=>fixed(n-r.bounds![0][i])).join(' × ')
    // Each element of an STL mesh is one triangular polygon.
    const cells=mask?[layerColor('蒙版',m.style.color),nameOf(m),index+1,r?.mask?.voxels,fixed(volume),
      fixed(g?.mean),fixed(g?.std),fixed(g?.min),fixed(g?.max),g?'已统计':'缺少灰度记录']:
      [nameOf(m),r?.vertices,r?.triangles,r?.triangles,r?.triangles,size,fixed(r?.area),fixed(r?.volume),
       !b.formal&&stale(m,b.masks)?'来源已更新':r?.volume==null?'缺少体积记录':'已统计']
    return {id:m.fileId,cells:cells.map(v=>String(v??'—'))}
  })
  const columns:PrimaryTableCol<typeof rows[number]>[]=headers.map((title,i)=>({
    colKey:'c'+i,title,width:widths[i],ellipsis:{attach:'body'},fixed:i<3?'left':undefined,
    align:i===headers.length-1||i<=(mask?1:0)?'left':'right',
    cell:({row})=>mask&&!i?<span title={row.cells[0]} aria-label={row.cells[0]} className="view-stat-color" style={{background:row.cells[0]}}/>:row.cells[i],
  }))
  const data=[headers,...rows.map(row=>row.cells.map(cell))]
  const copy=async()=>{
    try{
      await navigator.clipboard.writeText(data.map(line=>line.map(v=>v.replace(/[\r\n\t]/g,' ')).join('\t')).join('\n'))
      void MessagePlugin.success('已复制统计表')
    }catch{void MessagePlugin.warning('无法写入剪贴板，请导出 CSV。')}
  }
  const csv=()=>download('\uFEFF'+data.map(line=>line.map(v=>'"'+v.replace(/"/g,'""')+'"').join(',')).join('\r\n'),title+'.csv')
  return <Dialog visible header={title} width="min(1170px, 96vw)" className="view-statistics" onClose={close}
    footer={<div className="source-filter-actions">
      <span>共 {rows.length} 个{mask?'蒙版':'模型'}</span>
      {!b.formal&&<Button variant="outline" theme="default" onClick={b.g.retry} loading={b.g.busy}>刷新</Button>}
      <Button variant="outline" theme="default" disabled={!rows.length||b.g.busy} onClick={copy}>复制</Button>
      <Button variant="outline" theme="default" onClick={close}>取消</Button>
      <Button theme="primary" disabled={!rows.length||b.g.busy} onClick={csv}>导出 CSV</Button>
    </div>}>
    <DialogHint>{mask?'查看各蒙版的体积、体素数和灰度分布，可复制或导出统计结果。':'查看各模型的网格数量、尺寸、表面积和体积。'}</DialogHint>
    {b.g.error&&<Alert theme="error" message={b.g.error}/>}
    <Table className="app-table" rowKey="id" data={rows} columns={columns} tableLayout="fixed" size="small" maxHeight="52dvh" hover bordered={false}/>
  </Dialog>
}
