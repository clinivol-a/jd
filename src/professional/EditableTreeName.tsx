import {useEffect,useImperativeHandle,useRef,useState} from 'react'
import type {ButtonHTMLAttributes,ReactNode,Ref} from 'react'
import {Input,MessagePlugin} from 'tdesign-react'
import './editableTreeName.css'
type Props=Omit<ButtonHTMLAttributes<HTMLButtonElement>,'onChange'|'onClick'|'prefix'> & {name:string;renameRef?:Ref<()=>void>;labelTag?:'span'|'strong';prefix?:ReactNode;suffix?:ReactNode;onSelect?:()=>void;onRename?:(name:string)=>void;deferSelect?:boolean;inputLabel?:string}
/** One inline naming interaction for real tree nodes, with unchanged stable IDs. */
export default function EditableTreeName({name,renameRef,labelTag:Label='span',prefix,suffix,onSelect,onRename,deferSelect=false,inputLabel='图层名称',className='',...props}:Props){
 const [draft,setDraft]=useState<string|null>(null),finished=useRef(false),button=useRef<HTMLButtonElement>(null),click=useRef<ReturnType<typeof setTimeout>>()
 useEffect(()=>()=>clearTimeout(click.current),[])
 const begin=()=>{if(!onRename)return;clearTimeout(click.current);finished.current=false;setDraft(name)}
 useImperativeHandle(renameRef,()=>begin)
 const finish=(save:boolean,restoreFocus=false)=>{
  if(finished.current||draft===null)return
  const value=draft.trim()
  if(save&&!value){void MessagePlugin.warning('请输入名称');finished.current=true;setDraft(null);return}
  try{if(save&&value!==name)onRename?.(value)}catch(e){void MessagePlugin.error((e as Error).message);return}
  finished.current=true;setDraft(null);if(restoreFocus)requestAnimationFrame(()=>button.current?.focus())
 }
 return draft===null?<button {...props} ref={button} type="button" className={className} onClick={event=>{if(event.detail>1)return;if(deferSelect&&onRename){clearTimeout(click.current);click.current=setTimeout(()=>onSelect?.(),400)}else onSelect?.()}} onDoubleClick={event=>{if(onRename){event.preventDefault();event.stopPropagation();begin()}}} onKeyDown={event=>{if(event.key==='F2'&&onRename){event.preventDefault();event.stopPropagation();begin()}}}>{prefix}<Label title={props.title||name}>{name}</Label>{suffix}</button>:<div className={className+' editable-tree-name'} aria-current={props['aria-current']} onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>{prefix}<Input size="small" autofocus value={draft} maxlength={80} ref={input=>input?.inputElement.setAttribute('aria-label',inputLabel)} onFocus={(_,ctx)=>ctx.e.target.select()} onChange={value=>setDraft(String(value))} onBlur={()=>finish(true)} onKeydown={(_,ctx)=>{if(ctx.e.nativeEvent.isComposing)return;if(ctx.e.key==='Enter'||ctx.e.key==='Escape'){ctx.e.preventDefault();ctx.e.stopPropagation();finish(ctx.e.key==='Enter',true)}}}/>{suffix}</div>
}
