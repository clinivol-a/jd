import {useEffect,useRef,useState} from 'react'
import {Input,MessagePlugin} from 'tdesign-react'
import CadIcon from './CadIcon'
import type {CadRegion} from './cadProject'

/** Keep confirmed geometry untouched while editing only the region label. */
export default function CadRegionRow({region,current,disabled,onOpen,onBeginRename,onRename}:{region:CadRegion;current:boolean;disabled:boolean;onOpen:()=>void;onBeginRename:()=>void;onRename:(name:string)=>void}){
 const [draft,setDraft]=useState<string|null>(null)
 const finished=useRef(false),button=useRef<HTMLButtonElement>(null)
 useEffect(()=>{if(disabled){finished.current=true;setDraft(null)}},[disabled])
 const begin=()=>{if(disabled)return;onBeginRename();finished.current=false;setDraft(region.name)}
 const finish=(save:boolean)=>{
  if(finished.current||draft===null)return
  finished.current=true
  const name=draft.trim()
  if(save&&!disabled){if(!name)void MessagePlugin.warning('请输入选区名称');else if(name!==region.name)onRename(name)}
  setDraft(null)
 }
 const icon=<span className="cad-tree-node-icon"><CadIcon name="涂选" size={16}/></span>
 return draft===null?<button ref={button} type="button" className="cad-tree-history" aria-current={current} onClick={e=>{if(e.detail<2)onOpen()}} onDoubleClick={begin} onKeyDown={e=>{if(e.key==='F2'&&!disabled){e.preventDefault();begin()}}}>{icon}<span title={region.name}>{region.name} · {region.faces.length} 面</span></button>:<div className="cad-tree-history cad-region-rename" aria-current={current}>{icon}<Input size="small" autofocus ref={input=>{input?.inputElement.setAttribute('aria-label','选区名称')}} maxlength={80} value={draft} onFocus={(_,ctx)=>ctx.e.target.select()} onChange={value=>setDraft(String(value))} onBlur={()=>finish(true)} onKeydown={(_,ctx)=>{if(ctx.e.nativeEvent.isComposing)return;if(ctx.e.key==='Enter'||ctx.e.key==='Escape'){ctx.e.preventDefault();ctx.e.stopPropagation();finish(ctx.e.key==='Enter');requestAnimationFrame(()=>button.current?.focus())}}}/><span className="cad-region-face-count">{region.faces.length} 面</span></div>
}
