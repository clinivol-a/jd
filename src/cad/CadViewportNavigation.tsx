import {GridViewIcon} from '../design-system/tdesign'
import CadToolDropdown from './CadToolDropdown'
import type {CadViewState} from './CadScene'
export default function CadViewportNavigation({ready,view,windowActive,onViewAction}:{ready:boolean;view:CadViewState;windowActive:boolean;onViewAction:(action:string)=>void}){
 const stateLabel=(label:string,on:boolean)=><span className="cad-menu-state"><span>{label}</span><span>{on?'开':'关'}</span></span>
 const viewOptions=[
  {value:'fit',content:'适配全部可见模型',disabled:!ready},
  {value:'window',content:'框选放大',disabled:!ready,active:windowActive,divider:true},
  ...[['reset','重置视图']].map(([value,content])=>({value,content,disabled:!ready})),
  {value:'previous',content:'上一个视图',disabled:!ready||!view.hasPrevious,divider:true},
  ...[['前','前视图'],['后','后视图'],['上','上视图'],['下','下视图'],['左','左视图'],['右','右视图'],['等轴','等轴测'],['二等轴','正二等轴测'],['三轴','正三轴测']].map(([value,content])=>({value,content,disabled:!ready,divider:value==='三轴'})),
  {value:'named',content:'命名视图…',disabled:!ready},
  {value:'projection',content:stateLabel('透视视图',view.projection==='perspective'),disabled:!ready},
  {value:'normal',content:stateLabel('草图法向视图',view.normalToSketch),disabled:!ready},
  {value:'quality',content:stateLabel('高质量视图',view.highQuality),disabled:!ready},
  {value:'boundary',content:stateLabel('亮显边界边',view.boundary),disabled:!ready},
  {value:'section',content:'剖视图…',disabled:!ready},
  {value:'settings',content:'图形首选项…',disabled:!ready},
 ]
 return <CadToolDropdown label="视图" icon={<GridViewIcon size={20}/>} options={viewOptions} onChoose={onViewAction}/>
}
