import { Tooltip } from 'tdesign-react'
import { ChevronDownIcon, ChevronRightIcon } from '../design-system/tdesign'
import ObjectStateIcon from '../ObjectStateIcon'
import EditableTreeName from '../professional/EditableTreeName'
import { annotationLabels, measurement } from '../reconstruction/engineeringAnnotations'
import CadIcon from './CadIcon'
import type { CadAnnotation } from './cadLoading'

const icons = { point:'定位标记', distance:'距离', line:'直线', angle:'角度', boundary:'闭合轮廓' }

export type AnnotationVisibility = {scope:string; enabled:boolean; hiddenIds:string[]}

// Keep only preferences in CAD storage. Reusing an annotation ID in another
// version must not inherit this version's per-item or global visibility.
export function annotationDisplay(rows:CadAnnotation[], scope:string, saved?:AnnotationVisibility) {
  const settings = saved?.scope === scope ? saved : undefined
  const enabled = settings?.enabled !== false
  const hiddenIds = Array.isArray(settings?.hiddenIds) ? settings.hiddenIds : []
  const hidden = new Set(hiddenIds)
  return {
    enabled, hiddenIds,
    visible: enabled ? rows.filter(item=>!hidden.has(item.id)) : [],
    toggle(id?:string):AnnotationVisibility {
      if (!id) return {scope, enabled:!enabled, hiddenIds}
      return {scope, enabled, hiddenIds:hidden.has(id) ? hiddenIds.filter(key=>key!==id) : [...hiddenIds,id]}
    },
  }
}

export function annotationInfo(item: CadAnnotation) {
  const fields: [string,string][] = [['名称',item.name], ['类型',annotationLabels[item.type]]]
  const value = measurement(item)
  if (value) fields.push(['测量值',value])
  fields.push(['来源','三维重建 · '+item.resultVersion])
  if (item.sourceName) fields.push(['所属模型',item.sourceName])
  fields.push(['坐标系','LPS · mm'])
  if (item.type === 'boundary') fields.push(['边界点数',String(item.points.length)])
  else item.points.forEach((point,i) => {
    fields.push([item.type === 'point' ? '位置' : '点 '+(i+1), point.map(n=>n.toFixed(2)).join(', ')])
  })
  return { title:'上游标注 · 只读', annotationId:item.id, fields }
}

type Props = {
  annotations: CadAnnotation[]
  selectedId?: string
  enabled: boolean
  hiddenIds: string[]
  expanded: boolean
  onExpand: () => void
  onToggle: (id:string) => void
  onSelect: (annotation:CadAnnotation) => void
}

export function CadUpstreamAnnotations({ annotations, selectedId, enabled, hiddenIds, expanded, onExpand, onToggle, onSelect }:Props) {
  if (!annotations.length) return null
  return <div className="cad-tree-object" data-node-kind="upstream-annotations">
    <button type="button" className="cad-tree-row cad-annotations-group" aria-expanded={expanded} onClick={onExpand}>
      <span className="cad-tree-node-icon">{expanded ? <ChevronDownIcon size={16}/> : <ChevronRightIcon size={16}/>}</span>
      上游标注
    </button>
    {expanded && annotations.map(item => {
      const current = selectedId === item.id
      const visible = !hiddenIds.includes(item.id)
      const action = visible ? '隐藏' : '显示'
      return <div key={item.id} className={'cad-tree-row cad-annotation-row'+(current?' cad-tree-selected':'')}
        data-node-kind="upstream-annotation" data-annotation-id={item.id} data-result-version={item.resultVersion}>
        <EditableTreeName className="cad-tree-select" name={item.name} aria-current={current}
          prefix={<span className="cad-tree-node-icon"><CadIcon name={icons[item.type]} size={16}/></span>}
          onSelect={()=>onSelect(item)}/>
        <span className="cad-tree-actions">
          <Tooltip overlayClassName="cad-passive-tooltip" content={action+'标注'+(enabled?'':'（总开关已关闭）')}>
            <button type="button" className={visible?'':'cad-persistent'} aria-label={action+item.name}
              aria-pressed={visible} onClick={()=>onToggle(item.id)}>
              <ObjectStateIcon kind="visibility" active={visible}/>
            </button>
          </Tooltip>
        </span>
      </div>
    })}
  </div>
}
