import {useLayoutEffect, useRef, useState} from 'react'
import {Dropdown, Popup, Tooltip} from 'tdesign-react'
import {EllipsisIcon, DownloadIcon, FolderOpenIcon, SaveIcon, FileExportIcon, VideoCameraIcon} from 'tdesign-icons-react'
import {adaptIcon} from '../design-system/CliniVolIcon'
import {ChevronDownIcon, LogoutIcon} from '../design-system/tdesign'
import {
  DicomProjectIcon, NiftiProjectIcon, FileHistoryIcon, AssistSegmentIcon, AutoSegmentIcon, ViewpointIcon, LocateTargetIcon,
  LinkPlanesIcon, ResetPlaneIcon, NavigatorIcon, FilterImageIcon, TriangleEdgesIcon, CameraProjectionIcon,
  SmartFillIcon, ChangeOrientationIcon, OrganizeImagesIcon, CropImageIcon, FilterMaskIcon,
} from '../design-system/MedicalToolIcon'
import './reconstructionTools.css'

const More=adaptIcon(EllipsisIcon)
export const perspectives = ['front','back','left','right','top','bottom','iso'] as const
export const projections = ['orthographic','perspective'] as const
export const additions = {
  dicom:{label:'新 DICOM 项目',icon:DicomProjectIcon},
  nifti:{label:'新 NIfTI 项目',icon:NiftiProjectIcon},
  history:{label:'历史文件',icon:FileHistoryIcon},
  open:{label:'打开项目',icon:adaptIcon(FolderOpenIcon),divider:true},
  save:{label:'保存项目',icon:adaptIcon(SaveIcon)},
  saveAs:{label:'另存为',icon:adaptIcon(FileExportIcon)},
  exportStl:{label:'导出 STL',icon:adaptIcon(DownloadIcon)},
  exit:{label:'退出',icon:LogoutIcon,divider:true},
  assist:{label:'AI 辅助分割',icon:AssistSegmentIcon},
  ai:{label:'AI 分割',icon:AutoSegmentIcon},
  viewpoint:{label:'选择视角',icon:ViewpointIcon,options:['前视图','后视图','左视图','右视图','上视图','下视图','轴测视图']},
  locate:{label:'快速定位',icon:LocateTargetIcon},
  link:{label:'切面联动',icon:LinkPlanesIcon},
  reset:{label:'切面复位',icon:ResetPlaneIcon},
  navigation:{label:'3D 导航指示器',icon:NavigatorIcon},
  orient:{label:'改变方向',icon:ChangeOrientationIcon,divider:true},
  organize:{label:'组织图像',icon:OrganizeImagesIcon},
  crop:{label:'裁剪图像',icon:CropImageIcon},
  filter:{label:'应用筛选器',icon:FilterImageIcon,divider:true},
  triangles:{label:'三角面显隐',icon:TriangleEdgesIcon,divider:true},
  projection:{label:'投影方式',icon:CameraProjectionIcon,options:['正交投影','透视投影']},
  record:{label:'录像',icon:adaptIcon(VideoCameraIcon)},
  fill:{label:'智能填充',icon:SmartFillIcon},
  maskFilter:{label:'过滤蒙版',icon:FilterMaskIcon},
}
export type ToolId = keyof typeof additions
export type WorkspaceTool = {
  id?:ToolId; label:string; icon:typeof LogoutIcon; options?:string[]; divider?:boolean
  measurement?:'distance'|'angle'; persistent?:boolean; available?:boolean; unavailableReason?:string; display?:string
}
export function command(id:ToolId):WorkspaceTool {return {id,...additions[id]}}
export type ToolState = {
  run:(option:number)=>void; reason?:string; active?:boolean; selected?:number
}
export type BoundTool = WorkspaceTool & ToolState

function ToolControl({item}:{item:BoundTool}) {
  const {id, label, display=label, icon:Icon, options, active, reason, run, selected}=item
  const control=<button type="button" data-tool-id={id} data-measurement={item.measurement} className={active?'context-tool context-tool-active':'context-tool'}
    aria-pressed={active} aria-haspopup={options?'menu':undefined} disabled={!!reason} onClick={()=>!options&&run(0)}>
    <span className="context-tool-symbol"><Icon size={20}/>{options&&<ChevronDownIcon size={16} className="tool-chevron"/>}</span>
    <span className="context-tool-label">{display}</span>
  </button>
  // Retain the button and its measurement slot when availability changes.
  const trigger=<span className="disabled-tool-wrap">{control}</span>
  if(!options)return <Tooltip content={reason||display}>{trigger}</Tooltip>
  return <Dropdown trigger="click" placement="bottom-left" minColumnWidth={172} disabled={!!reason}
    options={options.map((value,i)=>({value:i,content:<span className="toolbar-dropdown-option" aria-current={selected===i}>{value}</span>}))}
    onClick={item=>{if(!reason)run(Number(item.value))}}>
    <span className="disabled-tool-wrap"><Tooltip content={reason} disabled={!reason}>{trigger}</Tooltip></span>
  </Dropdown>
}

// Keep the actual controls mounted for measurement. The overflow items share the
// same command closures as the visible controls, including nested options.
export function ReconstructionTools({label,items}:{label:string;items:BoundTool[]}) {
  const root=useRef<HTMLDivElement>(null)
  const [limit,setLimit]=useState(items.length)
  const [open,setOpen]=useState(false)
  const [expanded,setExpanded]=useState<string>()
  useLayoutEffect(()=>{
    const bar=root.current!
    const children=Array.from(bar.children) as HTMLElement[]
    const more=children.pop()!
    const measure=()=>{
      const gap=parseFloat(getComputedStyle(bar).columnGap)||0
      const widths=children.map(node=>node.getBoundingClientRect().width+gap)
      let remaining=bar.clientWidth+gap
      if(widths.reduce((sum,w)=>sum+w,0)>remaining)remaining-=more.offsetWidth+gap
      const at=widths.findIndex(w=>(remaining-=w)<0)
      setLimit(at<0?widths.length:at)
    }
    const observer=new ResizeObserver(measure)
    ;[bar,more,...children].forEach(el=>observer.observe(el))
    measure()
    return ()=>observer.disconnect()
  },[items.length])
  const overflow=items.slice(limit)
  const select=(item:BoundTool,index=0)=>{setOpen(false);setExpanded(undefined);item.run(index)}
  return <div ref={root} className="context-tools reconstruction-tools" aria-label={label}>
    {items.map((item,i)=><div key={item.id||item.label} className="reconstruction-tool-slot" data-hidden={i>=limit}>
      {item.divider&&i>0&&<span className="toolbar-module-divider"/>}<ToolControl item={item}/>
    </div>)}
    <div className="reconstruction-tool-slot" data-hidden={!overflow.length}>
      <Popup trigger="click" placement="bottom-left" visible={open&&!!overflow.length}
        onVisibleChange={value=>{setOpen(value);setExpanded(undefined)}}
        content={<div className="reconstruction-more" role="group" aria-label="更多工具" onKeyDown={event=>{if(event.key==='Escape')setOpen(false)}}>
          {overflow.map(item=>{
            const {id,label,display=label,icon:Icon,options,active,reason,selected}=item
            const show=expanded===label
            return <div key={label}>
              <Tooltip content={reason||display} placement="right">
                <span><button type="button" data-tool-id={id} disabled={!!reason} aria-pressed={active}
                  aria-expanded={options?show:undefined} onClick={()=>options?setExpanded(show?undefined:label):select(item)}>
                  <Icon size={20}/>{display}{options&&<ChevronDownIcon size={16}/>}
                </button></span>
              </Tooltip>
              {options&&show&&!reason&&options.map((name,index)=><button type="button" key={name} aria-pressed={selected===index}
                className="reconstruction-option" onClick={()=>select(item,index)}>{name}</button>)}
            </div>
          })}
        </div>}>
        <button type="button" className="toolbar-more" aria-expanded={open}><More size={20}/>更多</button>
      </Popup>
    </div>
  </div>
}
