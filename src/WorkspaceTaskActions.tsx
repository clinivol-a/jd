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
  submitButtonTag?: 'button'; readOnly: boolean; onSubmit: () => void; onSubmitSalesperson: () => void
}
export default function WorkspaceTaskActions({ saveState, savedAt, disabled, disabledReason = '', submitButtonTag, onSubmit }: Props) {
  const [now,setNow]=useState(()=>new Date())
  useEffect(()=>{
    let timer:number
    const refresh=()=>{clearTimeout(timer);const date=new Date();setNow(date);const midnight=new Date(date);midnight.setHours(24,0,0,50);timer=window.setTimeout(refresh,midnight.getTime()-date.getTime())}
    refresh();window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh)
    return()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[])
  const displaySavedAt = formatSavedTime(savedAt,now)
  return <div className="workspace-persistence-actions">
    <span className={`workspace-persistence-state workspace-persistence-${saveState}`} role="status">{saveState === 'saving' ? <><TimeIcon size={16} />保存中</> : saveState === 'failed' ? '保存失败' : saveState==='unsaved'?'未保存':saveState==='unchanged'?'未修改':<><CheckIcon size={16} />{displaySavedAt ? `${displaySavedAt} 已保存` : '已保存'}</>}</span>
    <span className="workspace-action-divider" aria-hidden="true" />
    <div className="review-split"><Tooltip content={disabledReason}><span><Button tag={submitButtonTag} className="review-submit-main" theme="primary" disabled={disabled} onClick={onSubmit}><SendIcon size={17} />提交审核</Button></span></Tooltip>

    </div>
  </div>
}
