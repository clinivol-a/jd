import type {ComponentProps} from 'react'
import {InputNumber} from 'tdesign-react'
import './professional-number.css'

/** Native TDesign behavior; only the three sibling controls' layout is shared. */
export default function ProfessionalInputNumber({className='',...props}:ComponentProps<typeof InputNumber>){
 return <InputNumber {...props} className={`cv-professional-number ${className}`}/>
}
