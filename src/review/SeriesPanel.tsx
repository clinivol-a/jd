import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import ProfessionalPanelAction from '../professional/ProfessionalPanelAction';
import EditableTreeName from '../professional/EditableTreeName';
import {useLayerNames} from '../professional/useLayerNames';
import {localTestToolsEnabled} from '../professional/localTestTools';
import {useWorkspaceStorage} from '../auth/AuthContext';
import {Button,Input,Popup,Tooltip} from 'tdesign-react';
import {CloudIcon,CloseIcon,AssignmentErrorIcon,SearchIcon,FolderIcon,ViewListIcon} from '../design-system/tdesign';
import {Info,FolderOpen,CircleUserRound,Database,Image as ImageIcon,ChevronDown,ChevronRight} from '../design-system/lucide';
import {patientDisplayName} from '../projects/patientDisplay';
import type {Task} from '../App';
import ObjectStateIcon from '../ObjectStateIcon';
import './seriesDelivery.css';
export type SeriesDelivery={version?:string;locked:boolean;model?:{id:string;name:string};selected:boolean;onSelect:()=>void};
type Props={delivery?:SeriesDelivery;source?:{loading:boolean;errors:number;retry:()=>void};task:Task;activeSeriesId:string;onSeriesChange:(seriesId:string)=>void;loadNoticeVisible:boolean;onCloseLoadNotice:()=>void;onShowLoadNotice?:()=>void;onCollapse:()=>void};
export function SeriesPanel({task,source,activeSeriesId,onSeriesChange,loadNoticeVisible,onCloseLoadNotice,onShowLoadNotice,onCollapse,delivery}:Props) {
  const [open,setOpen]=useState({patient:true,study:true,series:true});
  const [patientInfoOpen,setPatientInfoOpen]=useState(false);
  const [deliveryOpen,setDeliveryOpen]=useState(true);
  const [searchOpen,setSearchOpen]=useState(false),[search,setSearch]=useState('');
  const names=useLayerNames(useWorkspaceStorage(),'reconstruction:'+task.id);
  useEffect(()=>{setPatientInfoOpen(false);setSearchOpen(false);setSearch('')},[task.id]);
  useEffect(()=>setDeliveryOpen(true),[delivery?.model?.id,delivery?.version]);
  const primaryStudy=task.series[0];
  const studies=Array.from(new Map(task.series.map(series=>[series.studyId,series])).values());
  const totalImages=task.series.reduce((total,series)=>total+series.slices,0);
  const studyKey='study:'+(primaryStudy?.studyId||'unlinked'),seriesKey='series-group:'+(primaryStudy?.studyId||'unlinked');
  const studyName=names.name(studyKey,`Study · ${primaryStudy?.studyId??'未关联'}`),seriesName=names.name(seriesKey,`Series · ${task.series.length} 组`);
  const leafName=(series:Task['series'][number])=>names.name('series:'+series.id,(series.modality?series.modality+' · ':'')+series.name);
  const resultKey=delivery?.model?'result:'+delivery.model.id+':'+delivery.version:'';
  const resultName=delivery?.model?names.name(resultKey,delivery.model.name):'';
  const query=search.trim().toLocaleLowerCase(),matches=(...values:string[])=>!query||values.some(value=>value.toLocaleLowerCase().includes(query));
  const parentMatch=!!query&&matches(patientDisplayName(task),studyName,seriesName);
  const series=task.series.filter(item=>parentMatch||matches(leafName(item),item.name));
  const showTree=!query||series.length>0||matches(patientDisplayName(task),studyName,seriesName);
  const showDelivery=delivery&&(!query||matches(resultName,delivery.locked?'最终成果':'提交成果'));
  const toggleSearch=()=>{setSearchOpen(value=>!value);setSearch('')};
  const patientInfo=<div className="patient-info-popover" role="group" aria-label="患者信息"><h3>患者信息</h3><dl><div><dt>患者</dt><dd>{patientDisplayName(task)}</dd></div><div><dt>关联订单</dt><dd>{task.businessNo||task.orderNo}</dd></div><div><dt>检查资料</dt><dd>{studies.map(study=>study.studyName).join('、')||'未关联'}</dd></div><div><dt>检查日期</dt><dd>{studies.map(study=>study.studyDate).filter(Boolean).join('、')||'未提供'}</dd></div><div><dt>关联数据</dt><dd>{studies.length} 项检查 · {task.series.length} 组序列 · {totalImages} 张图像</dd></div></dl></div>;
  const patientAction=<Popup visible={patientInfoOpen} content={patientInfo} trigger="hover" delay={[80,160]} placement="right-top" showArrow overlayInnerClassName="patient-info-popover-surface" onVisibleChange={setPatientInfoOpen}><ProfessionalPanelAction className="patient-info-trigger" aria-label="查看患者信息" aria-haspopup="dialog" aria-expanded={patientInfoOpen} onFocus={()=>setPatientInfoOpen(true)} onBlur={()=>setPatientInfoOpen(false)} onClick={event=>event.stopPropagation()}><Info size={16}/></ProfessionalPanelAction></Popup>;
  const retry=()=>{onShowLoadNotice?.();source?.retry()};
  const canRetry=!!source&&(source.loading||source.errors>0);
  return <aside className="series-panel">
    <div className="professional-panel-head"><span>影像序列</span><div>
      {localTestToolsEnabled&&<Tooltip content="载入影像"><span><ProfessionalPanelAction aria-label="载入影像" disabled={!source} onClick={retry}><FolderOpen size={20}/></ProfessionalPanelAction></span></Tooltip>}
      <Tooltip content="搜索"><ProfessionalPanelAction aria-label="搜索影像序列" aria-expanded={searchOpen} onClick={toggleSearch}><SearchIcon size={20}/></ProfessionalPanelAction></Tooltip>
      <Tooltip content="收起"><ProfessionalPanelAction aria-label="收起影像序列" onClick={onCollapse}><ViewListIcon size={20}/></ProfessionalPanelAction></Tooltip>
    </div></div>
    {searchOpen&&<div className="series-tree-search"><Input autofocus clearable value={search} placeholder="搜索影像与成果" ref={input=>input?.inputElement.setAttribute('aria-label','搜索影像与成果')} onChange={value=>setSearch(String(value))} onKeydown={(_,context)=>{if(context.e.key==='Escape')toggleSearch()}}/></div>}
    {loadNoticeVisible&&<div className={source?.errors||!source&&!task.series.length?'series-load-error':'series-load-state'} role={source?.errors||!source&&!task.series.length?'alert':'status'}>{source?.errors||!source&&!task.series.length?<AssignmentErrorIcon size={14}/>:<CloudIcon size={14}/>}<span>{source?.loading?'正在读取订单源影像…':source?.errors?`${source.errors} 项资料需检查`:task.series.length?`已读取 ${task.series.length} 组序列索引`:'关联影像暂不可用'}</span>{canRetry?<Button size="small" variant="text" onClick={retry}>重试</Button>:<Tooltip content="关闭"><button type="button" className="series-load-close" aria-label="关闭数据加载提示" onClick={onCloseLoadNotice}><CloseIcon size={13}/></button></Tooltip>}</div>}
    {showTree&&<div className="series-tree"><TreeRow level={0} open={open.patient||!!query} icon={<CircleUserRound size={15}/>} label={`患者 · ${patientDisplayName(task)}`} endAction={patientAction} onClick={()=>setOpen(value=>({...value,patient:!value.patient}))}/>{(open.patient||!!query)&&<><TreeRow level={1} open={open.study||!!query} icon={<Database size={15}/>} label={studyName} inputLabel="Study名称" onRename={name=>names.rename(studyKey,name)} onClick={()=>setOpen(value=>({...value,study:!value.study}))}/>{(open.study||!!query)&&<><TreeRow level={2} open={open.series||!!query} icon={<ImageIcon size={15}/>} label={seriesName} inputLabel="Series名称" onRename={name=>names.rename(seriesKey,name)} onClick={()=>setOpen(value=>({...value,series:!value.series}))}/>{(open.series||!!query)&&<div className="series-options">{series.map(item=><EditableTreeName key={item.id} name={leafName(item)} className={'series-option'+(activeSeriesId===item.id?' series-selected':'')} prefix={<span className="series-index">{task.series.indexOf(item)+1}</span>} suffix={<small>{item.slices}</small>} aria-pressed={activeSeriesId===item.id} onSelect={()=>onSeriesChange(item.id)} onRename={name=>names.rename('series:'+item.id,name)} inputLabel="影像序列名称"/>)}</div>}</>}</>}</div>}
    {showDelivery&&delivery&&<section className="series-delivery-group" data-result-version={delivery.version}><button className="tree-row series-delivery-heading" aria-expanded={deliveryOpen||!!query} onClick={()=>setDeliveryOpen(value=>!value)}>{deliveryOpen||!!query?<ChevronDown size={16}/>:<ChevronRight size={16}/>}<FolderIcon size={20}/><span>{delivery.locked?'最终成果':'提交成果'}</span>{delivery.version&&<small>{delivery.version}</small>}</button>{(deliveryOpen||!!query)&&(delivery.model?<div className={'series-delivery-row'+(delivery.selected?' series-delivery-selected':'')}><EditableTreeName aria-current={delivery.selected} name={resultName} onSelect={delivery.onSelect} onRename={name=>names.rename(resultKey,name)} inputLabel="重建成果名称"/>{delivery.locked&&<ObjectStateIcon kind="lock" active/>}</div>:<p className="series-delivery-empty">尚未生成提交成果</p>)}</section>}
    {!!query&&!showTree&&!showDelivery&&<p className="series-search-empty" role="status">未找到匹配的图层</p>}
  </aside>
}
function TreeRow({level,open,icon,label,endAction,onClick,onRename,inputLabel}:{level:number;open:boolean;icon:ReactNode;label:string;endAction?:ReactNode;onClick:()=>void;onRename?:(name:string)=>void;inputLabel?:string}) {
  return <div className="tree-row" style={{paddingLeft:12+level*15}}><EditableTreeName className="tree-row-main" name={label} aria-expanded={open} prefix={<>{open?<ChevronDown size={16}/>:<ChevronRight size={16}/>} {icon}</>} deferSelect onSelect={onClick} onRename={onRename} inputLabel={inputLabel}/>{endAction}</div>
}
