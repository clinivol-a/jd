import {measurement,objectLabel,type ReconstructionObject} from '../reconstruction/engineeringAnnotations'
import type {EngineeringControls} from '../reconstruction/useEngineeringAnnotations'
import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import ProfessionalPanelAction from '../professional/ProfessionalPanelAction';
import EditableTreeName from '../professional/EditableTreeName';
import {useLayerNames} from '../professional/useLayerNames';
import {localTestToolsEnabled} from '../professional/localTestTools';
import {useWorkspaceStorage} from '../auth/AuthContext';
import {Button,Input,Popup,Tooltip} from 'tdesign-react';
import {CloudIcon,CloseIcon,AssignmentErrorIcon,SearchIcon,FolderIcon,ViewListIcon} from '../design-system/tdesign';
import {Images,Layers3,Crosshair,Ruler,Info,FolderOpen,CircleUserRound,Database,Image as ImageIcon,ChevronDown,ChevronRight} from '../design-system/lucide';
import {patientDisplayName} from '../projects/patientDisplay';
import type {Task} from '../App';
import ObjectStateIcon from '../ObjectStateIcon';
import './seriesDelivery.css';
export type SeriesDelivery={version?:string;locked:boolean;model?:{id:string;name:string};selected:boolean;onSelect:()=>void};
export type SegmentationTree={
  models:ReconstructionObject[];selectedId?:string;busy?:boolean;error?:string
  onSelect:(model:ReconstructionObject)=>void;controls:EngineeringControls
}
type SeriesItem=Task['series'][number]
export function seriesLabel({modality,name}:SeriesItem){
  const label=name.trim().replace(/^Synthetic CT\b/i,'合成 CT')
  const kind=modality.trim()
  if(!kind||label.toUpperCase().split(/[^A-Z0-9]+/).includes(kind.toUpperCase()))return label
  return label?kind+' · '+label:kind
}

type Props={localName?:string;doctorReview?:boolean;segmentation?:SegmentationTree;delivery?:SeriesDelivery;source?:{loading:boolean;errors:number;retry:()=>void};task:Task;activeSeriesId:string;onSeriesChange:(seriesId:string)=>void;loadNoticeVisible:boolean;onCloseLoadNotice:()=>void;onShowLoadNotice?:()=>void;onCollapse:()=>void};
export function SeriesPanel({localName,doctorReview=false,task,source,activeSeriesId,onSeriesChange,loadNoticeVisible,onCloseLoadNotice,onShowLoadNotice,onCollapse,delivery,segmentation}:Props) {
  const [open,setOpen]=useState({patient:true,source:!doctorReview,work:true,annotations:true})
  const [collapsed,setCollapsed]=useState<string[]>([])
  const toggle=(id:string)=>setCollapsed(rows=>rows.includes(id)?rows.filter(r=>r!==id):[...rows,id])
  const flip=(key:keyof typeof open)=>setOpen(current=>({...current,[key]:!current[key]}))
  const [patientInfoOpen,setPatientInfoOpen]=useState(false);
  const [deliveryOpen,setDeliveryOpen]=useState(true);
  const [searchOpen,setSearchOpen]=useState(false),[search,setSearch]=useState('');
  const names=useLayerNames(useWorkspaceStorage(),'reconstruction:'+task.id);
  useEffect(()=>{setPatientInfoOpen(false);setSearchOpen(false);setSearch('')},[task.id]);
  useEffect(()=>setDeliveryOpen(true),[delivery?.model?.id,delivery?.version]);
  const studies=Array.from(new Map(task.series.map(series=>[series.studyId,series])).values());
  const totalImages=task.series.reduce((total,series)=>total+series.slices,0);
  const leafName=(series:SeriesItem)=>names.name('series:'+series.id,seriesLabel(series))
  const resultKey=delivery?.model?'result:'+delivery.model.id+':'+delivery.version:'';
  const resultName=delivery?.model?names.name(resultKey,delivery.model.name):'';
  const query=search.trim().toLocaleLowerCase(),matches=(...values:string[])=>!query||values.some(value=>value.toLocaleLowerCase().includes(query));
  const parentMatch=!!query&&matches('影像序列',localName||patientDisplayName(task))
  const groups=studies.flatMap((study,index)=>{
    const studyKey='study:'+study.studyId,seriesKey='series-group:'+study.studyId
    const children=task.series.filter(item=>item.studyId===study.studyId)
    const date=study.studyDate
    const numbered=studies.some(other=>other.studyId!==study.studyId&&other.studyDate===date)
    const studyName=names.name(studyKey,(numbered?'检查 '+(index+1):'检查')+(date?' · '+date:''))
    const seriesName=names.name(seriesKey,children.length>1?'序列 · '+children.length+' 组':'')
    const series=children.filter(item=>parentMatch||matches(studyName,study.studyId,seriesName,leafName(item),item.name))
    return series.length?[{studyKey,studyId:study.studyId,seriesKey,studyName,seriesName,series}]:[]
  })
  const showTree=!query||groups.length>0||parentMatch
  const workName=(model:ReconstructionObject)=>names.name('work:'+model.fileId,objectLabel(model))
  const workItems=segmentation?.models.filter(m=>matches('分割结果',workName(m),m.name))||[]
  const annotations=segmentation?.controls.annotations.filter(a=>matches(doctorReview?'提交成果':'分割结果','标注',a.name,measurement(a)))||[]
  const showWork=!doctorReview&&(!query||matches('分割结果')||workItems.length>0||annotations.length>0)
  const deliveryTitle=!doctorReview&&delivery?.locked?'最终成果':'提交成果'
  const showDelivery=matches(resultName,deliveryTitle)||doctorReview&&annotations.length>0
  const toggleSearch=()=>{setSearchOpen(value=>!value);setSearch('')};
  const patientInfo=<div className="patient-info-popover" role="group" aria-label="患者信息"><h3>患者信息</h3><dl><div><dt>患者</dt><dd>{patientDisplayName(task)}</dd></div><div><dt>关联订单</dt><dd>{task.businessNo||task.orderNo}</dd></div><div><dt>检查资料</dt><dd>{studies.map(study=>study.studyName).join('、')||'未关联'}</dd></div><div><dt>检查日期</dt><dd>{studies.map(study=>study.studyDate).filter(Boolean).join('、')||'未提供'}</dd></div><div><dt>关联数据</dt><dd>{studies.length} 项检查 · {task.series.length} 组序列 · {totalImages} 张图像</dd></div></dl></div>;
  const patientAction=<Popup visible={patientInfoOpen} content={patientInfo} trigger="hover" delay={[80,160]} placement="right-top" showArrow overlayInnerClassName="patient-info-popover-surface" onVisibleChange={setPatientInfoOpen}><ProfessionalPanelAction className="patient-info-trigger" aria-label="查看患者信息" aria-haspopup="dialog" aria-expanded={patientInfoOpen} onFocus={()=>setPatientInfoOpen(true)} onBlur={()=>setPatientInfoOpen(false)} onClick={event=>event.stopPropagation()}><Info size={16}/></ProfessionalPanelAction></Popup>;
  const retry=()=>{onShowLoadNotice?.();source?.retry()};
  const loadIssue=source?.errors?`${source.errors} 项资料需检查`:!task.series.length?'关联影像暂不可用':''
  const loading=source?.loading
  const annotationRows=!!annotations.length&&segmentation&&<>
          <TreeRow level={1} open={open.annotations||!!query} label="标注" icon={<Crosshair size={16}/>} onClick={()=>flip('annotations')}/>
          {(open.annotations||!!query)&&annotations.map(a=><div key={a.id} data-engineering-id={a.id} className={'series-delivery-row series-annotation'+(a.id===segmentation.controls.selected?.id?' series-delivery-selected':'')}>
            <EditableTreeName name={a.name} prefix={a.value!=null?<Ruler size={15}/>:<Crosshair size={15}/>} aria-current={a.id===segmentation.controls.selected?.id} onSelect={()=>segmentation.controls.select(a.id)}
              onRename={segmentation.controls.canEdit?name=>void segmentation.controls.change(a.id,{name}):undefined} inputLabel="标注名称"/>
            {a.value!=null&&<small>{measurement(a)}</small>}
          </div>)}
        </>
  const deliveryGroup=showDelivery&&<section className="series-delivery-group" data-tree-group="delivery" data-result-version={delivery?.version}>
      <Heading label={deliveryTitle} icon={<FolderIcon size={18}/>} expanded={deliveryOpen||!!query} toggle={()=>setDeliveryOpen(value=>!value)}/>
      {(deliveryOpen||!!query)&&(delivery?.model?<div className={'series-delivery-row'+(delivery.selected?' series-delivery-selected':'')}><EditableTreeName aria-current={delivery.selected} name={resultName} onSelect={delivery.onSelect} onRename={doctorReview?undefined:name=>names.rename(resultKey,name)} inputLabel="重建成果名称"/>{delivery.locked&&<ObjectStateIcon kind="lock" active/>}</div>:<p className="series-delivery-empty">尚未生成提交成果</p>)}
      {doctorReview&&(deliveryOpen||!!query)&&annotationRows}
    </section>
  return <aside className="series-panel">
    <div className="professional-panel-head"><span>影像与模型</span><div>
      {!doctorReview&&localTestToolsEnabled&&<Tooltip content="载入影像"><span><ProfessionalPanelAction aria-label="载入影像" disabled={!source} onClick={retry}><FolderOpen size={20}/></ProfessionalPanelAction></span></Tooltip>}
      <Tooltip content="搜索"><ProfessionalPanelAction aria-label="搜索影像与模型" aria-expanded={searchOpen} onClick={toggleSearch}><SearchIcon size={20}/></ProfessionalPanelAction></Tooltip>
      <Tooltip content="收起"><ProfessionalPanelAction aria-label="收起影像与模型" onClick={onCollapse}><ViewListIcon size={20}/></ProfessionalPanelAction></Tooltip>
    </div></div>
    {searchOpen&&<div className="series-tree-search"><Input autofocus clearable value={search} placeholder="搜索影像与模型" ref={input=>input?.inputElement.setAttribute('aria-label','搜索影像与模型')} onChange={value=>setSearch(String(value))} onKeydown={(_,context)=>{if(context.e.key==='Escape')toggleSearch()}}/></div>}
    {loadNoticeVisible&&(loading||loadIssue)&&<div className={loading?'series-load-state':'series-load-error'} role={loading?'status':'alert'}>
      {loading?<CloudIcon size={14}/>:<AssignmentErrorIcon size={14}/>}
      <span>{loading?'正在读取订单源影像…':loadIssue}</span>
      {!loading&&source&&<Button size="small" variant="text" onClick={retry}>重试</Button>}
      <Tooltip content="关闭"><button type="button" className="series-load-close" aria-label="关闭数据加载提示" onClick={onCloseLoadNotice}><CloseIcon size={13}/></button></Tooltip>
    </div>}
    {doctorReview&&deliveryGroup}
    {showTree&&<section className="series-tree">
      <Heading label="影像序列" icon={<Images size={18}/>} expanded={open.source||!!query} toggle={()=>flip('source')}/>
      {(open.source||!!query)&&<>
        <TreeRow level={1} open={open.patient||!!query} icon={localName?<FolderIcon size={16}/>:<CircleUserRound size={15}/>} label={localName?'本机工程 · '+localName:'患者 · '+patientDisplayName(task)} endAction={localName?undefined:patientAction} onClick={()=>flip('patient')}/>
        {(open.patient||!!query)&&groups.map(({studyKey,studyId,seriesKey,studyName,seriesName,series})=>{
          const studyOpen=!!query||!collapsed.includes(studyKey),seriesOpen=!seriesName||!!query||!collapsed.includes(seriesKey)
          return <div key={studyKey}>
            <TreeRow level={2} open={studyOpen} icon={<Database size={15}/>} label={studyName} title={studyName+' · '+studyId} inputLabel="检查名称" onRename={doctorReview?undefined:name=>names.rename(studyKey,name)} onClick={()=>toggle(studyKey)}/>
            {studyOpen&&<>
              {seriesName&&<TreeRow level={3} open={seriesOpen} icon={<ImageIcon size={15}/>} label={seriesName} inputLabel="序列组名称" onRename={doctorReview?undefined:name=>names.rename(seriesKey,name)} onClick={()=>toggle(seriesKey)}/>}
              {seriesOpen&&<div className="series-options">{series.map(item=>
                <EditableTreeName key={item.id} name={leafName(item)} title={item.name}
                  className={'series-option'+(activeSeriesId===item.id?' series-selected':'')}
                  suffix={<small>{item.slices>0?item.slices+' 层':'—'}</small>} aria-pressed={activeSeriesId===item.id}
                  onSelect={()=>onSeriesChange(item.id)} onRename={doctorReview?undefined:name=>names.rename('series:'+item.id,name)} inputLabel="影像序列名称"/>
              )}</div>}
            </>}
          </div>
        })}
      </>}
    </section>}
    {showWork&&<section className="series-delivery-group" data-tree-group="segmentation">
      <Heading label="分割结果" icon={<Layers3 size={18}/>} expanded={open.work||!!query} toggle={()=>flip('work')}/>
      {(open.work||!!query)&&<>
        {segmentation?.busy?<p className="series-delivery-empty" role="status">正在生成基础模型…</p>
          :segmentation?.error?<p className="series-delivery-empty series-generation-error">基础模型生成失败</p>
          :!segmentation?.models.length&&<p className="series-delivery-empty">尚无分割结果</p>}
        {workItems.map(m=><div key={m.fileId} data-work-id={m.fileId} className={'series-delivery-row'+(segmentation?.selectedId===m.fileId?' series-delivery-selected':'')}>
          <EditableTreeName aria-current={segmentation?.selectedId===m.fileId} name={workName(m)} onSelect={()=>segmentation?.onSelect(m)} onRename={doctorReview?undefined:name=>names.rename('work:'+m.fileId,name)} inputLabel="分割对象名称"/>
        </div>)}
        {annotationRows}
      </>}
    </section>}
    {!doctorReview&&deliveryGroup}
    {!!query&&!showTree&&!showWork&&!showDelivery&&<p className="series-search-empty" role="status">未找到匹配的图层</p>}
  </aside>
}
function TreeRow({level,open,icon,label,title,endAction,onClick,onRename,inputLabel}:{level:number;open:boolean;icon:ReactNode;label:string;title?:string;endAction?:ReactNode;onClick:()=>void;onRename?:(name:string)=>void;inputLabel?:string}) {
  return <div className="tree-row"><EditableTreeName className="tree-row-main" style={{paddingLeft:4+level*15}} name={label} title={title} aria-expanded={open} prefix={<>{open?<ChevronDown size={16}/>:<ChevronRight size={16}/>} {icon}</>} deferSelect onSelect={onClick} onRename={onRename} inputLabel={inputLabel}/>{endAction}</div>
}

function Heading({label,icon,expanded,toggle}:{label:string;icon:ReactNode;expanded:boolean;toggle:()=>void}){
  return <button type="button" className="tree-row series-delivery-heading" aria-expanded={expanded} onClick={toggle}>
    {expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}{icon}<span>{label}</span>
  </button>
}
