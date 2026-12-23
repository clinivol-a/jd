import type { CSSProperties, ReactNode } from 'react'
import { ChevronDownIcon, ChevronRightIcon } from '../design-system/tdesign'
import EditableTreeName from './EditableTreeName'
import './professionalTreeHeading.css'

type Props = {
  label: string
  icon: ReactNode
  open: boolean
  onClick: () => void
  level?: number
  title?: string
  endAction?: ReactNode
  onRename?: (name: string) => void
  inputLabel?: string
  className?: string
  wrapperClassName?: string
  labelTag?: 'span' | 'strong'
  disabled?: boolean
}

/** Zero-based depth counts only visible ancestors. Keep the action outside the toggle. */
export default function ProfessionalTreeHeading({
  wrapperClassName, labelTag, disabled, level = 0, label, title, icon, open, onClick, endAction, onRename, inputLabel, className = '',
}: Props) {
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon
  return (
    <div className={['professional-tree-heading', wrapperClassName].filter(Boolean).join(' ')} data-level={level} style={{ '--tree-level': level } as CSSProperties}>
      <EditableTreeName
        className={'professional-tree-toggle ' + className}
        name={label}
        labelTag={labelTag}
        disabled={disabled}
        title={title}
        aria-expanded={open}
        prefix={<><span className="professional-tree-chevron"><Chevron size={16}/></span>{icon}</>}
        deferSelect
        onSelect={onClick}
        onRename={onRename}
        inputLabel={inputLabel}
      />
      {endAction}
    </div>
  )
}
