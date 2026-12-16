import CadViewportNavigation from './CadViewportNavigation'
import {useEffect,useMemo,useRef,useState} from 'react'
import {Tooltip} from 'tdesign-react'
import {RollbackIcon,RollfrontIcon} from '../design-system/tdesign'
import CadIcon from './CadIcon'
import CadToolDropdown from './CadToolDropdown'
import {cadSketchTools,fitCadToolbar} from './cadToolCatalog'
import {medicalToolById,medicalToolReason} from './medicalCatalog'
import {medicalToolbarGroups,medicalCommonToolbar} from './medicalToolbar'
import type {CadToolbarEntry} from './cadToolCatalog'
import type {MedicalToolContext} from './medicalCatalog'
import type {CadViewState} from './CadScene'

export type CadToolStatus={name:string;detail:string}
type Props={doctorReview?:boolean;onStatusLeave?:()=>void;onStatus:(status:CadToolStatus)=>void;projectNameId?:string;toolContext:MedicalToolContext;activeTool:string|null;sketchMode:boolean;sketchTool:string;canUndo:boolean;canRedo:boolean;onUndo:()=>void;onRedo:()=>void;onChoose:(command:string)=>void;onSketchChoose:(tool:string)=>void;onViewAction:(action:string)=>void;view:CadViewState;windowActive:boolean;ruler:boolean;coordinateRuler:boolean;grid:boolean;upstreamAnnotations?:boolean}
/** A alone responds to width. B follows the stable A slot with a 16px gap. */
export default function CadToolbarTools({doctorReview=false,onStatus,onStatusLeave,projectNameId,toolContext,activeTool,sketchMode,sketchTool,canUndo,canRedo,onUndo,onRedo,onChoose,onSketchChoose,onViewAction,view,windowActive,ruler,coordinateRuler,grid,upstreamAnnotations}:Props){
 const {ready}=toolContext
 const sourceGroups=useMemo(()=>medicalToolbarGroups(projectNameId),[projectNameId]),paletteRef=useRef<HTMLDivElement>(null),[width,setWidth]=useState(400)
 useEffect(()=>{const el=paletteRef.current;if(!el)return;const observer=new ResizeObserver(([entry])=>setWidth(entry.contentRect.width));observer.observe(el);return()=>observer.disconnect()},[])
 const {groups,hidden}=useMemo(()=>fitCadToolbar(Math.max(0,width)+4,sourceGroups),[width,sourceGroups])
 const reason=(id:string)=>medicalToolReason(medicalToolById.get(id)!,toolContext)
 const run=(id:string)=>{const t=medicalToolById.get(id);if(t&&!reason(id))onChoose(t.command)}
 const status=(id:string,name?:string)=>{const t=medicalToolById.get(id)!;onStatus({name:name||t.name,detail:reason(id)||t.description})}
 const option=(id:string,label?:string)=>{const t=medicalToolById.get(id)!;return {value:id,disabled:!!reason(id),active:t.command===activeTool,content:<Tooltip overlayClassName="cad-passive-tooltip" content={label||t.name}><span className="cad-menu-command" onMouseEnter={()=>status(id,label)} onMouseLeave={onStatusLeave} onFocus={()=>status(id,label)}><span>{label||t.name}</span></span></Tooltip>}}
 const renderEntry=(entry:CadToolbarEntry)=>{
  const t=entry.primary?medicalToolById.get(entry.primary):undefined,active=!!(t?.command===activeTool||entry.children?.some(id=>medicalToolById.get(id)?.command===activeTool))
  return entry.children?<CadToolDropdown key={entry.id} label="更多工具" icon={<CadIcon name="更多工具"/>} active={active} options={entry.children.map(id=>option(id))} onChoose={run}/>:<Tooltip overlayClassName="cad-passive-tooltip" key={entry.id} content={entry.name}><span className="cad-tool-hit" tabIndex={t&&reason(t.id)?0:undefined} aria-disabled={!!(t&&reason(t.id))} aria-describedby="cad-tool-status" onMouseEnter={()=>t&&status(t.id,entry.name)} onFocus={()=>t&&status(t.id,entry.name)}><button type="button" className={'cad-tool'+(active?' cad-tool-active':'')} aria-label={entry.name} aria-pressed={active} disabled={!t||!!reason(t.id)} onClick={()=>t&&run(t.id)}><CadIcon name={entry.icon}/></button></span></Tooltip>
 }
 const hiddenIds=[...new Set(hidden.flatMap(e=>e.children||[e.primary!]))]
 // When A overflows, combine its secondary tools and hidden primary tools in one flat menu.
 const visible=groups.flatMap(g=>g.entries),secondary=visible.find(e=>e.children),extra=[...new Set([...(secondary?.children||[]),...hiddenIds])]
 const stateLabel=(label:string,on:boolean)=><span className="cad-menu-state"><span>{label}</span><span>{on?'开':'关'}</span></span>
 const displayOptions=[{value:'shading-title',content:'着色模式（单选）',disabled:true},...Object.entries({shaded:'平滑着色',edges:'带边着色',wireframe:'三角网',translucent:'半透明'}).map(([value,content])=>({value:'shading:'+value,content,active:view.shading===value,divider:value==='translucent'})),{value:'overlay-title',content:'辅助显示（独立开关）',disabled:true},{value:'grid',content:stateLabel('格网',grid),disabled:!ready},{value:'ruler',content:stateLabel('比例尺',ruler)},{value:'coordinate-ruler',content:stateLabel('坐标标尺',coordinateRuler),divider:upstreamAnnotations===undefined},
   ...(upstreamAnnotations===undefined?[]:[{value:'upstream-annotations',content:stateLabel('上游标注',upstreamAnnotations),divider:true}]),
   {value:'show-all',content:'显示所有对象'}]

 return <div className="cad-tools-scroll cad-tool-palette" role="toolbar" aria-label={doctorReview?'CAD 查看工具':'CAD建模工具'} onMouseLeave={onStatusLeave} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))onStatusLeave?.()}}>
  {!doctorReview&&<div ref={paletteRef} className="cad-medical-specific" role="group" aria-label="A区项目专用工具">{sketchMode?cadSketchTools.map(name=><Tooltip overlayClassName="cad-passive-tooltip" content={name} key={name}><button type="button" className={'cad-tool'+(sketchTool===name?' cad-tool-active':'')} aria-label={name} aria-pressed={sketchTool===name} onClick={()=>onSketchChoose(name)}><CadIcon name={name}/></button></Tooltip>):<>{visible.filter(e=>!e.children).map(renderEntry)}{extra.length>0&&renderEntry({id:'secondary',name:'更多工具',icon:'更多工具',children:extra})}</>}</div>}
  <div className="cad-medical-common" role="group" aria-label="B区固定通用工具">{!doctorReview&&<span className="workspace-action-divider cad-ab-divider" aria-hidden="true"/>}{medicalCommonToolbar.map(item=>{
   if(doctorReview&&['undo','redo','selection'].includes(item.id))return null
   if(item.id==='undo'||item.id==='redo'){const undo=item.id==='undo';return <Tooltip overlayClassName="cad-passive-tooltip" key={item.id} content={item.name}><span className="cad-tool-hit"><button type="button" className="cad-tool" aria-label={item.name} disabled={undo?!canUndo:!canRedo} onClick={undo?onUndo:onRedo}>{undo?<RollbackIcon size={20}/>:<RollfrontIcon size={20}/>}</button></span></Tooltip>}
   if(item.id==='view')return <CadViewportNavigation key={item.id} ready={ready} view={view} windowActive={windowActive} onViewAction={onViewAction}/>
   if(item.id==='mesh-info')return <Tooltip overlayClassName="cad-passive-tooltip" key={item.id} content="网格信息"><span className="cad-tool-hit"><button type="button" className={'cad-tool'+(activeTool==='分析'?' cad-tool-active':'')} aria-label="网格信息" aria-pressed={activeTool==='分析'} disabled={!ready} onClick={()=>run('mesh-info')}><CadIcon name="网格信息"/></button></span></Tooltip>
   const options=item.id==='selection'?['brush','lasso','contour','clear-region'].map(id=>option(id)):item.id==='measure'?[{value:'measure',content:'尺寸、面积与体积',disabled:!ready},{value:'distance',content:'两点距离',disabled:!ready},{value:'angle',content:'三点角度',disabled:!ready}]:displayOptions
   return <CadToolDropdown key={item.id} label={item.name} icon={<CadIcon name={item.icon}/>} active={item.id==='selection'&&['medical:brush','medical:lasso','medical:contour'].includes(activeTool||'')||item.id==='measure'&&['测量','两点距离','三点角度'].includes(activeTool||'')} options={options} onChoose={item.id==='selection'||item.id==='measure'?run:onViewAction}/>
  })}</div>
 </div>
}
