import {useId, useLayoutEffect, useRef} from 'react'
import {Radio} from 'tdesign-react'
import './viewSwitch.css'

type Props<T extends string | number> = {
  label: string
  options: readonly {value:T;label:string}[]
  value: T
  disabled?: boolean
  onChange: (value:T)=>void
}

export function ViewSwitch<T extends string | number>({label,options,value,disabled,onChange}:Props<T>){
  const name = useId()
  // TDesign binds its keyboard listener once. Use the latest selection and callback on every keypress.
  const current = useRef({value,disabled,onChange})
  useLayoutEffect(()=>{
    current.current = {value,disabled,onChange}
  },[value,disabled,onChange])

  return <div className="project-view-switch" role="radiogroup" aria-label={label}>
    <Radio.Group<T> name={name} theme="button" variant="primary-filled"
      value={value} disabled={disabled} options={[...options]}
      onChange={next=>{
        const state = current.current
        if(!state.disabled && next!==state.value) state.onChange(next)
      }}/>
  </div>
}
