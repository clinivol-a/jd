import {useState} from 'react'
import {Button,ColorPicker,ColorPickerPanel,MessagePlugin} from 'tdesign-react'
import {useWorkspaceStorage} from '../auth/AuthContext'
import './layerPalette.css'

const valid=(value:string)=>/^#[0-9a-f]{6}$/i.test(value)
const key='clinivol-layer-colors-v1'
function readColors(storage:Storage,name:string):string[]{
 try{
  const saved=JSON.parse(storage.getItem(key+name)||'[]')
  return Array.isArray(saved)?saved.filter(valid).slice(0,16):[]
 }catch{return []}
}

export function useLayerPalette(){
 const storage=useWorkspaceStorage()
 const [custom,setCustom]=useState(()=>readColors(storage,'custom'))
 const [recent]=useState(()=>readColors(storage,'recent'))
 const store=(name:string,values:string[])=>{
  try{storage.setItem(key+name,JSON.stringify(values));return true}
  catch{void MessagePlugin.warning('本机无法保存调色板偏好。');return false}
 }
 const remember=(value:string)=>{
  const color=value.toUpperCase()
  if(valid(color))store('recent',[color,...recent.filter(v=>v!==color)].slice(0,8))
 }
 const toggle=(value:string)=>{
  const color=value.toUpperCase()
  if(!valid(color))return
  const next=custom.includes(color)?custom.filter(v=>v!==color):[color,...custom]
  if(next.length>16){void MessagePlugin.warning('可保存 16 种颜色。请选择已有自定义色并移除后重试。');return}
  if(store('custom',next))setCustom(next)
 }
 return {custom,recent,toggle,remember}
}

type Props={palette:ReturnType<typeof useLayerPalette>;value:string;onChange:(hex:string)=>void;disabled:boolean;compact?:boolean}
type Picker=new()=>{open:()=>Promise<{sRGBHex:string}>}

export function LayerPalette({palette,value,onChange,disabled,compact}:Props){
 const [initial]=useState(value)
 const [sampling,setSampling]=useState(false)
 const {custom,recent,toggle}=palette
 const Picker=(window as Window&{EyeDropper?:Picker}).EyeDropper
 const change=(hex:string)=>{if(valid(hex))onChange(hex.toUpperCase())}
 const sample=async()=>{
  if(!Picker||disabled||sampling)return
  setSampling(true)
  try{change((await new Picker().open()).sRGBHex)}
  catch(e){if((e as Error).name!=='AbortError')void MessagePlugin.warning('未能从屏幕取色，请检查浏览器权限。')}
  finally{setSampling(false)}
 }
 const screen=Picker&&window.isSecureContext&&<Button theme="default" variant="outline" disabled={disabled||sampling} onClick={()=>void sample()}>屏幕取色</Button>
 const shared={format:'HEX' as const,colorModes:['monochrome'] as ['monochrome'],value,disabled:disabled||sampling,
  onChange:(_:string,ctx:{color:{hex:string}})=>change(ctx.color.hex)}
 if(compact)return <div className="layer-color-short">
  <ColorPicker {...shared} recentColors={recent.length?recent:false}/>
  {screen}
 </div>
 const swatches=(title:string,items:string[],slots:number)=><div className="layer-color-saved">
  <span>{title}</span>
  <div role="group" aria-label={title}>
   {Array.from({length:slots},(_,i)=>items[i]?
    <button type="button" disabled={disabled||sampling} key={items[i]} title={items[i]} aria-label={items[i]}
     aria-pressed={value.toUpperCase()===items[i]} style={{background:items[i]}} onClick={()=>change(items[i])}/>:
    <i key={i} aria-hidden="true"/>)}
  </div>
 </div>
 return <div className="layer-palette">
  <ColorPickerPanel {...shared} borderless recentColors={false}/>
  <div className="layer-color-controls">
   <div className="layer-color-preview"><span>原色</span><span>当前颜色</span>
    <button type="button" aria-label="恢复原色" title="恢复原色" disabled={disabled||sampling}
     style={{background:initial}} onClick={()=>change(initial)}/>
    <i style={{background:value}}/>
   </div>
   <div className="layer-color-code"><span>HTML</span><output>{value.toUpperCase()}</output></div>
   {screen}
   {swatches('最近使用',recent,8)}
   {swatches('自定义颜色',custom,16)}
   <Button variant="outline" disabled={disabled||sampling} onClick={()=>toggle(value)}>
    {custom.includes(value.toUpperCase())?'从自定义颜色移除':'添加到自定义颜色'}
   </Button>
  </div>
 </div>
}
