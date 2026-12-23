import type {ReactNode} from 'react'
import './dialogHint.css'

export function DialogHint({children}: {children: ReactNode}) {
  return <p className="reconstruction-dialog-hint">{children}</p>
}
