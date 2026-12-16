import { forwardRef } from 'react'
import type { ReactNode } from 'react'
import { CliniVolIcon } from './CliniVolIcon'
import type { CliniVolIconProps } from './CliniVolIcon'
const make=(paths:ReactNode)=>forwardRef<SVGSVGElement,CliniVolIconProps>(function SemanticIcon(props,ref){return <CliniVolIcon {...props} ref={ref}>{paths}</CliniVolIcon>})
export const ReferencePlaneIcon=make(<><path d="m3 13 10-6 8 4-10 6ZM12 3v4m0 10v4"/></>)
export const BooleanUnionIcon=make(<path d="M4 4h10v6h6v10H10v-6H4Z"/>)
export const StlStatisticsIcon=make(<><path d="M4 3h10l5 5v13H4ZM14 3v5h5"/><path d="m7 16 4-5 5 7H7Zm4-5 1 7"/></>)
