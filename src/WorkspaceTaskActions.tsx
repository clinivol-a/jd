import { formatSavedTime } from './dateTime'
import {useEffect,useState} from 'react'
import { Button, Tag, Tooltip } from 'tdesign-react'
import { CheckIcon, SendIcon, TimeIcon } from './design-system/tdesign'
import './workspaceTaskActions.css'

export function HistoricalResultTag({ label }: { label?: string }) {
  return label ? <Tag size="small" variant="outline">{label}</Tag> : null
}

type Props = {
  saveState: 'saving' | 'saved' | 'failed' | 'unsaved' | 'unchanged'; savedAt?: string; disabled: boolean; disabledReason?: string
  quietAutosave?: 'queued' | 'writing'; submitButtonTag?: 'button'; submitLabel?: string; readOnly: boolean; onSubmit: () => void; onSubmitSalesperson: () => void
}
export default function WorkspaceTaskActions({ saveState, quietAutosave, savedAt, disabled, disabledReason = '', submitButtonTag, submitLabel = '提交审核', onSubmit }: Props) {
  const [now,setNow]=useState(()=>new Date())
  useEffect(()=>{
    let timer:number
    const refresh=()=>{clearTimeout(timer);const date=new Date();setNow(date);const midnight=new Date(date);midnight.setHours(24,0,0,50);timer=window.setTimeout(refresh,midnight.getTime()-date.getTime())}
    refresh();window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh)
    return()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[])
  // During fast autosaves keep the last successful timestamp, including the
  // debounce interval. Announce pending work immediately and surface slow writes.
  const [slow,setSlow]=useState(false)
  const pending=!!quietAutosave&&saveState==='saving'
  useEffect(()=>{
    if(!pending){setSlow(false);return}
    // The 650 ms project debounce between a layer write and a project write
    // must not count toward either request's slow-save threshold.
    const timer=window.setTimeout(()=>setSlow(true),1100)
    return ()=>window.clearTimeout(timer)
  },[pending,quietAutosave])
  const displaySavedAt = formatSavedTime(savedAt,now)
  return <div className="workspace-persistence-actions">
    <span className={`workspace-persistence-state workspace-persistence-${saveState}`} role="status" aria-busy={pending} aria-label={pending?'保存中':undefined} title={pending?'保存中':undefined}>{saveState === 'saving' && (!pending||slow) ? <><TimeIcon size={16} />保存中</> : saveState === 'failed' ? '保存失败' : saveState==='unsaved'?'未保存':saveState==='unchanged'?'未修改':<><CheckIcon size={16} />{displaySavedAt ? `${displaySavedAt} 已保存` : '已保存'}</>}</span>
    <span className="workspace-action-divider" aria-hidden="true" />
    <div className="review-split"><Tooltip content={disabledReason}><span><Button tag={submitButtonTag} className="review-submit-main" theme="primary" disabled={disabled} onClick={onSubmit}><SendIcon size={17} />{submitLabel}</Button></span></Tooltip>

    </div>
  </div>
}
