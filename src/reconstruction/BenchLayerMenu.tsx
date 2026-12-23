import type { KeyboardEvent } from 'react'
import { Dropdown, Popup } from 'tdesign-react'
import './benchLayerMenu.css'

export type LayerMenuAnchor = { id: string; x: number; y: number; trigger: HTMLButtonElement }

type Props = {
  anchor: LayerMenuAnchor
  commands: string[]
  disabled: (command: string) => boolean
  onCommand: (command: string) => void
  onClose: () => void
}

const enabled = '[role="menuitem"][aria-disabled="false"]'
const focusMenu = (menu: HTMLDivElement | null) => {
  if (menu) requestAnimationFrame(() => menu.focus({ preventScroll: true }))
}

// Keep one popup outside the scrollable layer rows for both the ellipsis and context click.
export default function BenchLayerMenu({ anchor, commands, disabled, onCommand, onClose }: Props) {
  const options = commands.flatMap((value, index) => {
    if (!value) return []
    const inactive = disabled(value)
    return [{
      value, disabled: inactive, divider: commands[index + 1] === '',
      content: <span role="menuitem" tabIndex={-1} aria-disabled={inactive}
        title={value === '批量导出 STL' ? 'Ctrl / ⌘ 多选模型' : undefined}>{value}</span>,
    }]
  })
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation()
    const { key, currentTarget } = event
    if (key === 'Escape' || key === 'Tab') {
      if (key === 'Escape') event.preventDefault()
      anchor.trigger.focus({ preventScroll: true })
      onClose()
      return
    }
    const items = Array.from(currentTarget.querySelectorAll<HTMLElement>(enabled))
    const index = items.indexOf(document.activeElement as HTMLElement)
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      items[index]?.click()
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key) && items.length) {
      event.preventDefault()
      const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1
        : key === 'ArrowDown' ? (index + 1) % items.length : index <= 0 ? items.length - 1 : index - 1
      items[next].focus()
    }
  }
  return <Popup visible trigger="click" placement="left-top" overlayInnerClassName="t-dropdown"
    popperOptions={{ strategy: 'fixed', modifiers: [
      { name: 'preventOverflow', options: { altAxis: true, padding: 8, tether: false } },
    ] }}
    onVisibleChange={(visible, context) => {
      if (!visible && !anchor.trigger.contains(context.e?.target as Node)) onClose()
    }}
    content={<div className="bench-menu bench-layer-menu" role="menu" ref={focusMenu} tabIndex={-1}
      onKeyDown={keyDown} onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}
      onContextMenu={e => { e.preventDefault(); e.stopPropagation() }}>
      <Dropdown.DropdownMenu options={options} minColumnWidth={160} maxColumnWidth={280} maxHeight={Math.min(640, window.innerHeight - 24)}
        onClick={item => onCommand(String(item.value))} />
    </div>}>
    <span aria-hidden style={{ position: 'fixed', left: anchor.x, top: anchor.y, pointerEvents: 'none' }} />
  </Popup>
}
