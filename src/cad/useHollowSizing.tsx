import {useState} from 'react'
import {Button} from 'tdesign-react'
import {LockOffIcon,LockOnIcon} from '../design-system/tdesign'
import {hollowAspect,hollowPatternAspect,hollowSizeChange} from './hollowAspect'
import type {GeometryValues} from './medicalGeometry'

/** Keep the unrounded ratio per draft, outside the saved cut recipe. */
export function useHollowSizing(values:GeometryValues, patch:(changes:GeometryValues)=>void, id='draft') {
  const [ratios,setRatios]=useState<Record<string,number|null>>(()=>({[id]:hollowAspect(values)}))
  const ratio=id in ratios?ratios[id]:hollowAspect(values)
  const setRatio=(next:number|null)=>setRatios(all=>({...all,[id]:next}))
  const selectPattern=(changes:GeometryValues)=>{
    if(ratio===null || changes.pattern===values.pattern && !changes._patternRef && !changes._patternAspect) {
      patch(changes)
      return
    }
    if(changes.width && changes.length) {
      setRatio(hollowAspect(changes))
      patch(changes)
      return
    }
    const aspect=hollowPatternAspect(changes)
    setRatio(aspect)
    patch({...changes,...hollowSizeChange('length',Number(values.length)||8,aspect)})
  }
  const setSize=(key:'length'|'width',n:number|'')=>patch(hollowSizeChange(key,n,ratio))
  const toggle=(disabled:boolean)=><Button tag="button" variant="text" size="small" theme="primary"
    disabled={disabled} aria-pressed={ratio!==null} onClick={()=>setRatio(ratio===null?hollowAspect(values):null)}
    icon={ratio===null?<LockOffIcon size={16}/>:<LockOnIcon size={16}/>}>
    {ratio===null?'锁定比例':'解锁比例'}
  </Button>
  return {toggle,selectPattern,setSize,copyRatio:(row:string)=>setRatios(all=>({...all,[row]:ratio}))}
}
