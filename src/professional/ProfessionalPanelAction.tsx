import {forwardRef} from 'react'
import type {ButtonHTMLAttributes} from 'react'
import './professionalPanelAction.css'
/** Shared panel actions: existing reconstruction 30px hit area; viewport controls remain 32px. */
const ProfessionalPanelAction=forwardRef<HTMLButtonElement,ButtonHTMLAttributes<HTMLButtonElement>>(function ProfessionalPanelAction({className='',type='button',...props},ref){
 return <button ref={ref} type={type} className={'professional-panel-action '+className} {...props}/>
})
export default ProfessionalPanelAction
