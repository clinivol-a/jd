import {useEffect, useMemo, useRef, useState} from 'react'
import {Button, Checkbox, Input, Select, Tooltip} from 'tdesign-react'
import {DeleteIcon} from '../design-system/tdesign'
import InputNumber from '../professional/ProfessionalInputNumber'
import {newCadId} from './cadProject'
import {hollowInputError, hollowOutlineError, type HollowOutline} from './hollowBatch'
import {patternPolygons, type GeometryValues, type HollowBatchItem} from './medicalGeometry'
import {medicalPatternPresets} from './medicalPatterns'
import CadToolAlert from './CadToolAlert'
import {useHollowSizing} from './useHollowSizing'
import MedicalPatternInput from './MedicalPatternInput'
import type {MedicalToolPanelProps} from './MedicalToolPanel'

function Thumbnail({values}: {values:GeometryValues}) {
  const path=useMemo(()=>{
    try {
      return patternPolygons(values).map(loop=>'M'+loop.map(([x,y])=>x+','+(-y)).join('L')+'Z').join('')
    } catch { return '' }
  },[values])
  const size=Math.hypot(Number(values.width),Number(values.length))||1
  return <svg aria-hidden="true" viewBox={[-size/2,-size/2,size,size].join(' ')} width="28" height="28">
    <path d={path} fill="currentColor" transform={'rotate('+(-Number(values.rotation)||0)+')'}/>
  </svg>
}

const formatNumber=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:3,useGrouping:false})
const sizeText=(n:number|string)=>n===''?'—':formatNumber.format(Number(n))

export default function HollowBatchPanel({initialValues,targetName,tool,patterns=[],curves=[],busy,error,result,unavailableReason,
  picked,picking,onPick,onStopPick,onCompute,onInvalidate,onApply,onCancel,onOutlines}:MedicalToolPanelProps) {
  const [draft,setDraft]=useState<GeometryValues>(()=>({
    pattern:medicalPatternPresets[0].pattern,_patternName:'矩形',_patternSource:'rectangle',length:8,width:8,rotation:0,...initialValues
  }))
  const [items,setItems]=useState<HollowBatchItem[]>([])
  const [editing,setEditing]=useState<string|null>(null)
  const [cleared,setCleared]=useState<HollowBatchItem[]>([])
  const [patternError,setPatternError]=useState('')
  const [loading,setLoading]=useState(false)
  const list=useRef<HTMLUListElement>(null)
  const enabledCount=items.filter(item=>item.enabled).length
  const content=useRef<HTMLDivElement>(null)
  const active=items.find(item=>item.id===editing)
  const values=active?.values??draft
  const locked=busy||loading
  const preview=!!result?.mesh
  const inputError=hollowInputError(values)
  const invalid=items.findIndex(item=>item.enabled&&hollowInputError(item.values))
  const panelError=patternError||error||unavailableReason||(invalid>=0?'第 '+(invalid+1)+' 项参数无效，请检查。':'')
  const blocked=unavailableReason||(!items.length?'请先添加镂空图案。':!enabledCount?'请至少启用一个镂空图案。':
    invalid>=0?panelError:draft.position?'请先添加当前图案或清除放置位置。':'')

  const patch=(changes:GeometryValues)=>{
    onInvalidate?.()
    if (editing) setItems(rows=>rows.map(item=>item.id===editing?{...item,values:{...item.values,...changes}}:item))
    else setDraft(current=>({...current,...changes}))
  }
  const sizing=useHollowSizing(values,patch,editing??'draft')
  useEffect(()=>{onPick?.('position')},[onPick])
  useEffect(()=>{
    if (!picked) return
    const format=(v:number[])=>v.map(n=>Number(n.toFixed(6))).join(', ')
    patch(picked.key==='position'?{position:format(picked.points[0]),axis:format(picked.normal)}:{axis:format(picked.normal)})
  },[picked])
  useEffect(()=>{
    const outlines:HollowOutline[]=items.filter(item=>!hollowInputError(item.values)).map(item=>({...item,active:item.id===editing}))
    if (!editing&&draft.position&&!hollowOutlineError(draft)) outlines.push({id:'draft',enabled:true,active:true,values:draft})
    const follow=!editing&&!draft.position&&picking==='position'&&!preview&&!locked&&!unavailableReason&&!hollowOutlineError(draft,false)
    onOutlines?.(preview?[]:outlines,follow?draft:undefined)
  },[items,editing,draft,preview,picking,locked,unavailableReason,onOutlines])
  useEffect(()=>()=>onOutlines?.([]),[onOutlines])
  useEffect(()=>{
    if (items.length&&!editing) list.current?.lastElementChild?.scrollIntoView({block:'nearest'})
    if (content.current && content.current.scrollHeight<=content.current.clientHeight) content.current.scrollTop=0
  },[items.length])

  const select=(id:string|null)=>{
    onInvalidate?.()
    setPatternError('')
    setEditing(id)
    if (id) content.current?.scrollTo({top:0})
    onPick?.('position')
  }
  const add=()=>{
    if (active||inputError||locked) return
    setCleared([])
    const row={id:newCadId(),enabled:true,values:draft}
    sizing.copyRatio(row.id)
    setItems(rows=>[...rows,row])
    setDraft({...draft,position:'',axis:'',_patternRef:''})
    select(null)
  }
  const remove=(id:string)=>{
    setItems(rows=>rows.filter(item=>item.id!==id))
    select(editing===id?null:editing)
  }
  const clearList=()=>{
    setCleared(items)
    setItems(cleared)
    select(null)
  }
  const numericFields=['length','width','rotation','depth'].map(key=>tool.parameters.find(f=>f.id===key)!)
  const axes=curves.filter(c=>(c.points?.length||0)>=2)
  return <section className="cad-medical-panel cad-hollow-panel" aria-label="透气镂空参数">
    <CadToolAlert message={panelError}/>
    <div ref={content} className="cad-medical-content">
      <dl className="cad-tool-context"><div><dt>当前操作对象</dt><dd>{targetName}</dd></div></dl>
      <div className="cad-medical-fields">
        <div className="cad-tool-parameter" data-cad-param="图案轮廓">
          <div className="cad-parameter-label"><label>{active?'编辑图案':'镂空图案'}</label>
            {sizing.toggle(locked)}
          </div>
          <MedicalPatternInput key={editing||'draft'} disabled={busy} values={values} patterns={patterns} tool="hollow" onChange={sizing.selectPattern} onError={setPatternError} onLoadingChange={setLoading}/>
        </div>
        <fieldset className="cad-parameter-fields cad-hollow-fields" disabled={locked}>
          {numericFields.map(f=><div key={f.id} className="cad-tool-parameter" data-cad-param={f.name}
            ref={field=>{field?.querySelector('input')?.setAttribute('aria-label',f.name)}}>
            <label>{f.name.replace('开口','')} / {f.unit}</label>
            <InputNumber disabled={locked} placeholder="请输入" min={f.positive ? .001 : -10000} max={10000} step={.1} decimalPlaces={3}
              value={typeof values[f.id]==='number'?values[f.id] as number:''}
              onChange={n=>{
                const next=typeof n==='number'&&Number.isFinite(n)?n:''
                if(f.id==='length'||f.id==='width') sizing.setSize(f.id,next)
                else patch({[f.id]:next})
              }}/>
          </div>)}
        </fieldset>
        {['position','axis'].map(key=>{
          const position=key==='position', label=position?'表面位置':'轴向向量'
          return <div key={key} className="cad-tool-parameter" data-cad-param={label}>
            <div className="cad-parameter-label"><label>{label}</label>
              <Button tag="button" variant="text" theme="primary" size="small" disabled={locked} onClick={()=>{
                if (picking===key) onStopPick?.()
                else {onInvalidate?.();onPick?.(key)}
              }}>{picking===key?'结束取点':'模型取点'}</Button>
            </div>
            {!position&&!!axes.length&&<Select disabled={locked} aria-label="选用已保存轴线" value="" placeholder="选用已保存轴线"
              options={axes.map(c=>({label:c.name,value:c.id,disabled:c.points![0].every((n,i)=>Math.abs(n-c.points!.at(-1)![i])<1e-8)}))}
              onChange={id=>{const c=axes.find(c=>c.id===id);if(c?.points)patch({axis:c.points.at(-1)!.map((n,i)=>n-c.points![0][i]).join(', ')})}}/>}
            <Input disabled={locked} aria-label={label} clearable value={String(values[key]||'')}
              placeholder={position?'点击模型表面或输入 X, Y, Z':'取点时自动获取法向'}
              onChange={n=>patch({[key]:n})}/>
          </div>
        })}
        {active?<Button tag="button" variant="outline" disabled={locked} onClick={()=>select(null)}>继续添加</Button>:
          <Tooltip content={inputError}><span className="cad-hollow-add"><Button tag="button" theme="primary" variant="outline" block
            disabled={locked||!!inputError||!!unavailableReason} onClick={add}>添加到列表</Button></span></Tooltip>}
      </div>
      <div className="cad-hollow-list">
        <div className="cad-hollow-list-header">
          <h3>镂空列表</h3>
          {items.length>0&&<span>已启用 {enabledCount} / {items.length}</span>}
          {(items.length>0||cleared.length>0)&&<Button tag="button" variant="text" size="small" disabled={locked} onClick={clearList}>
            {items.length?'清空':'撤销清空'}
          </Button>}
        </div>
        {items.length===0?<p className="cad-tool-hint">尚未添加镂空图案</p>:<ul ref={list} aria-label="镂空列表">
          {items.map(({id,enabled,values:v})=>{
            const name=String(v._patternName||'自定义轮廓')
            return <li key={id} data-active={editing===id} data-enabled={enabled}>
              <Checkbox checked={enabled} disabled={locked} aria-label={'启用'+name} onChange={checked=>{
                onInvalidate?.()
                setItems(rows=>rows.map(item=>item.id===id?{...item,enabled:checked}:item))
              }}/>
              <button type="button" className="cad-hollow-item" aria-pressed={id===editing} disabled={locked} onClick={()=>select(id)}>
                <Thumbnail values={v}/>
                <span><strong title={name}>{name}</strong><small>{sizeText(v.length)} × {sizeText(v.width)} mm · {v.rotation||0}°</small></span>
              </button>
              <Tooltip content="删除"><Button tag="button" variant="text" shape="square" size="small" aria-label={'删除'+name} disabled={locked}
                icon={<DeleteIcon size={16}/>} onClick={()=>remove(id)}/></Tooltip>
            </li>
          })}
        </ul>}
      </div>
    </div>
    {!panelError&&items.length>0&&blocked&&<p className="cad-hollow-feedback" role="status">{blocked}</p>}
    <footer className="cad-tool-footer">
      <Button tag="button" variant="outline" onClick={onCancel}>取消</Button>
      <Button tag="button" theme="primary" loading={busy} disabled={locked||!!blocked||!onCompute}
        onClick={()=>preview?onApply?.():onCompute?.({},items)}>{preview?'确认生成':'生成预览'}</Button>
    </footer>
  </section>
}
