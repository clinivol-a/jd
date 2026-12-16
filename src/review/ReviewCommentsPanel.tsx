import {submissionLabel} from './submissionDisplay';
import {AccountAvatar} from '../auth/AccountMenu';
import {DoctorIdentityIcon} from './DoctorIdentityIcon';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Alert,Button,Dialog,MessagePlugin,Tag,Textarea,Tooltip} from 'tdesign-react';
import {RefreshIcon,CloseIcon,Microphone1Icon,SendIcon as TSendIcon} from '../design-system/tdesign';
import {useReviewSplit} from './useReviewSplit';
import {useAuth} from '../auth/AuthContext';
import {formatAuditTime,legacyTimestamp} from '../dateTime';
import type {Task} from '../App';
import type {ReviewComment,ReviewCommentStatus,ReviewCollaboration} from './types';
type SpeechRecognitionResultLike = { isFinal: boolean; 0: { transcript: string } }
type SpeechRecognitionEventLike = { resultIndex: number; results: { length: number; [index: number]: SpeechRecognitionResultLike } }
type BrowserSpeechRecognition = {
  continuous: boolean; interimResults: boolean; lang: string
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void; stop: () => void; abort: () => void
}
type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition

export function ReviewCommentsPanel({ textReviews = [], requireSelection = false, comments, selectedCommentId, readOnly, readOnlyReason, syncState, resetEnabled, onSelect, onClose, onUpdate, onQueueSync, onReset, onSubmit,collaboration }: { textReviews?: Task['review']; requireSelection?: boolean; comments: ReviewComment[]; selectedCommentId: string | null; readOnly: boolean; readOnlyReason?:string; syncState: 'synced' | 'syncing' | 'failed'; syncedAt: string; resetEnabled: boolean; onSelect: (comment: ReviewComment) => void; onClose: () => void; onUpdate: (commentId: string, changes: Partial<Pick<ReviewComment, 'status' | 'replies' | 'unread' | 'submitted'>>) => void; onQueueSync: () => void; onReset: () => void; onSubmit: () => void;collaboration?:ReviewCollaboration }) {
  const [reply, setReply] = useState('')
  const [listening, setListening] = useState(false)
  const [resetVisible, setResetVisible] = useState(false)
  const issueRefs=useRef(new Map<string,HTMLDivElement>());
  const messagesRef=useRef<HTMLDivElement>(null);
  const sendingRef=useRef(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null)
  const {user:account}=useAuth();
  const user={name:account!.name,avatar:account!.avatar||''}
  const selected = comments.find((comment) => comment.id === selectedCommentId) ?? (requireSelection ? undefined : comments[0])
  const discussionAvailable=!collaboration||!!selected?.released&&(!!selected.canReply||selected.replies.length>0);
  const threadReadOnly=collaboration?!selected?.canReply:readOnly;
  const selectedIndex = Math.max(0, comments.findIndex((comment) => comment.id === selected?.id))
  const selectedKey = String.fromCharCode(65 + selectedIndex)
  const split=useReviewSplit(comments.length>0&&discussionAvailable,[selected?.id,collaboration?.role,comments.length,discussionAvailable].join(':'));

  const pendingCount = comments.filter((comment) => comment.status === '待修改').length
  const modifiedCount = comments.filter((comment) => comment.status === '已修改 · 待复核').length
  const lockedReason=readOnly?(readOnlyReason||'当前成果为只读状态。'):'';
  const markDisabledReason=collaboration?.busy?'正在保存，请稍候。':lockedReason||(!selected?.canMarkModified?(selected?.status==='已修改 · 待复核'?'此问题已标记修改。':selected?.status==='审核通过'?'此意见已复核。':'当前问题不可标记修改。'):'');
  const submitDisabledReason=collaboration?.busy?'正在保存，请稍候。':lockedReason||(pendingCount>0?'请先将所有待修改意见标记为已修改。':'');
  const statusThemeFor = (status: ReviewCommentStatus) => status === '审核通过' ? 'success' : status === '已修改 · 待复核' ? 'warning' : 'danger'
  useEffect(() => setReply(''), [selectedCommentId]);
  useLayoutEffect(() => {
    const list = split.listRef.current
    const row = selected && issueRefs.current.get(selected.id)
    if (!list || !row) return
    const visible = list.getBoundingClientRect()
    const item = row.getBoundingClientRect()
    if (item.height >= visible.height || item.top < visible.top) list.scrollTop += item.top - visible.top
    else if (item.bottom > visible.bottom) list.scrollTop += item.bottom - visible.bottom
  }, [selected?.id, comments.length, split.resizerProps['aria-valuenow']])
  const lastMessageId=selected?.replies.at(-1)?.id;
  useEffect(()=>{const list=messagesRef.current;if(list)list.scrollTop=list.scrollHeight},[selected?.id,lastMessageId]);
  useEffect(() => () => recognitionRef.current?.abort(), [])
  const submitReply = async () => {
    const content = reply.trim()
    if (!selected || !content || threadReadOnly || sendingRef.current) return
    if(collaboration){sendingRef.current=true;try{await collaboration.onReply(selected.id,content);setReply('')}catch{}finally{sendingRef.current=false}return;}
    const now = new Date().toISOString()
    onUpdate(selected.id, { replies: [...selected.replies, { id: `${selected.id}-${Date.now()}`, authorId: account?.id,avatar:account?.avatar,author: user.name, role: 'designer', time: now, content }] })
    setReply('')
    onQueueSync()
    void MessagePlugin.success('回复已添加到当前问题讨论')
  }
  const toggleSpeech = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const speechWindow = window as typeof window & { SpeechRecognition?: BrowserSpeechRecognitionConstructor; webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor }
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!Recognition) { void MessagePlugin.warning('当前浏览器不支持语音识别，请使用文字输入'); return }
    const recognition = new Recognition()
    const original = reply.trimEnd()
    recognition.lang = 'zh-CN'
    recognition.continuous = false
    recognition.interimResults = true
    recognition.onresult = (event) => {
      let transcript = ''
      for (let index = event.resultIndex; index < event.results.length; index += 1) transcript += event.results[index][0].transcript
      setReply(`${original}${original && transcript ? ' ' : ''}${transcript}`.slice(0, 240))
    }
    recognition.onerror = (event) => {
      setListening(false)
      void MessagePlugin.error(event.error === 'not-allowed' || event.error === 'service-not-allowed' ? '未获得麦克风权限，请检查浏览器设置' : '语音识别失败，请稍后重试')
    }
    recognition.onend = () => setListening(false)
    recognitionRef.current = recognition
    try {
      recognition.start()
      setListening(true)
    } catch {
      setListening(false)
      void MessagePlugin.error('无法启动语音识别，请稍后重试')
    }
  }
  const markModified = async () => {
    if(collaboration){if(selected?.canMarkModified){try{await collaboration.onModified(selected.id)}catch{}}return;}
    if (!selected || readOnly || selected.status !== '待修改') return
    onUpdate(selected.id, { status: '已修改 · 待复核', submitted: false })
    onQueueSync()
    void MessagePlugin.success(`问题 ${selectedKey} 已标记为已修改，尚未通知医生`)
  }
  return <aside ref={split.panelRef} data-has-spatial={comments.length > 0} className={'review-comments-panel'+(split.resizing?' review-split-resizing':'')} aria-label="审核意见">
    <header className="review-panel-header"><div><strong>审核意见</strong><Tag size="small" variant="outline">{comments.length+(collaboration?.role==='doctor'?textReviews.length:0)} 条</Tag></div><span>{resetEnabled && <Button className="review-reset-button" variant="text" size="small" icon={<RefreshIcon size={15} />} onClick={() => setResetVisible(true)}>重置示例数据</Button>}<Tooltip content="关闭审核意见"><button type="button" aria-label="关闭审核意见" onClick={onClose}><CloseIcon size={16} /></button></Tooltip></span></header>
    {collaboration?.error&&<Alert theme="error" message={collaboration.error} operation={<Button variant="text" onClick={collaboration.retry}>重试</Button>}/>}
    {textReviews.length > 0 && <section className="shared-text-review-opinions" aria-label="文字审核意见">{[...textReviews].reverse().map((r,index)=><article className={r.status==='审核退回'?'review-decision-opinion review-decision-returned':'review-decision-opinion'} key={r.reviewId||(r.submissionId||r.time)+r.status+index}><header><strong>{r.status==='审核退回'?'审核退回意见':r.status==='审核通过'?'审核通过意见':'审核意见'}</strong>{r.version&&<Tag size="small" variant="outline">{submissionLabel(r.version)}</Tag>}</header><p>{r.note}</p><div className="review-decision-meta"><span>{r.reviewerIdentity?.id&&['医生','doctor'].includes(r.reviewerIdentity.role)&&<DoctorIdentityIcon/>}{r.reviewerIdentity?.name||r.actor}</span><time>{formatAuditTime(r.time)}</time></div></article>)}</section>}
    {textReviews.length>0&&<div className="review-spatial-heading"><strong>空间定位意见</strong><Tag size="small" variant="outline">{comments.length} 条</Tag></div>}
    {comments.length === 0 ? <div className="review-comments-empty">{textReviews.length?'暂无空间定位意见':'暂无审核意见'}</div> : <>
      <div ref={split.listRef} style={split.listStyle} className="review-issue-list">{comments.map((comment) => { const index = comments.findIndex((item) => item.id === comment.id); const issueKey = String.fromCharCode(65 + index); return <div key={comment.id} data-comment-id={comment.id} ref={node=>{if(node)issueRefs.current.set(comment.id,node);else issueRefs.current.delete(comment.id)}} className={comment.id === selected?.id ? 'review-issue-item review-issue-active' : 'review-issue-item'}><button type="button" className="review-issue-select" aria-label={(comment.anchor||!comment.resultId?`定位意见 ${issueKey}：`:'查看审核意见：')+comment.content} aria-pressed={comment.id === selected?.id} onClick={() => onSelect(comment)}><i aria-hidden="true">{issueKey}</i><span className="review-issue-copy"><strong>{comment.content||comment.title}</strong></span>{comment.status!=='审核退回'&&(!collaboration||comment.status!=='待修改'||comment.released)&&<Tag className="review-issue-status" size="small" variant="light" theme={statusThemeFor(comment.status)}>{comment.status}</Tag>}</button></div> })}</div>
      {selected&&discussionAvailable&&<div className="review-thread-resizer" {...split.resizerProps}/>}
      {selected && discussionAvailable && <section className="review-thread"><header><strong>问题 {selectedKey}{discussionAvailable?' · 讨论':''}</strong>{discussionAvailable&&<span>{selected.replies.length} 条消息</span>}</header>{discussionAvailable?<><div ref={messagesRef} className="review-thread-messages" aria-live="polite">{selected.replies.map((item) => <article data-author-id={item.authorId||''} className={`review-thread-message review-thread-${item.role}${item.authorId&&item.authorId===account?.id?' review-thread-self':' review-thread-other'}`} key={item.id}><span className="review-thread-avatar"><AccountAvatar account={{name:item.author,avatar:(item.authorId===account?.id?account?.avatar:item.avatar)||''}} size={28}/></span><div><header><strong>{item.author}</strong><Tag size="small" variant="light">{item.role === 'doctor' ? '医生' : item.role==='reviewer'?'专业审核人':item.role==='designer'?'设计师':'成员'}</Tag><time>{formatAuditTime(legacyTimestamp(item.time))}</time></header><p>{item.content}</p></div></article>)}</div><div className="review-composer"><Textarea className="review-composer-input" value={reply} onChange={(value) => setReply(String(value))} placeholder={threadReadOnly?'当前讨论为只读状态':collaboration?.role==='doctor'||collaboration?.role==='reviewer'?'回复设计师…':selected.authorRole==='reviewer'?'回复审核人，说明修改位置或处理方式…':'回复医生，说明修改位置或处理方式…'} maxlength={240} count={false} autosize={{ minRows: 2, maxRows: 4 }} disabled={threadReadOnly} /><div className="review-composer-actions"><span>{reply.length}/240</span><Tooltip content={listening ? '停止语音识别' : '语音输入'}><button type="button" className={listening ? 'review-voice-button review-voice-active' : 'review-voice-button'} aria-label={listening ? '停止语音识别' : '开始语音输入'} aria-pressed={listening} disabled={threadReadOnly} onClick={toggleSpeech}><Microphone1Icon size={18} /></button></Tooltip><Tooltip content="发送回复"><Button tag="button" shape="circle" theme="primary" aria-label="发送回复" icon={<TSendIcon size={17} />} loading={collaboration?.busy} disabled={threadReadOnly || !reply.trim() || collaboration?.busy} onClick={submitReply} /></Tooltip></div>{listening && <span className="review-listening-state" role="status">正在识别中文，点击麦克风可停止</span>}</div></>:null}</section>}
      {collaboration ? (collaboration.role==='designer'||selected?.canResolve) && <footer className="review-action-dock">
        {collaboration.role==='designer'?<>
          {selected&&<Tooltip content={markDisabledReason} disabled={!markDisabledReason}><span className="review-action-target"><Button tag="button" block variant="outline" loading={collaboration.busy} disabled={!!markDisabledReason} onClick={()=>void markModified()}>{selected.status==='已修改 · 待复核'?'当前问题已标记修改':selected.status==='审核通过'?'当前问题已复核':'标记当前问题已修改'}</Button></span></Tooltip>}
          <Tooltip content={submitDisabledReason} disabled={!submitDisabledReason}><span className="review-action-target"><Button tag="button" block theme="primary" disabled={!!submitDisabledReason} onClick={onSubmit}>提交审核</Button></span></Tooltip>
        </>:selected&&<Button block theme="primary" loading={collaboration.busy} onClick={()=>void collaboration.onResolve(selected.id).catch(()=>{})}>确认此项已修改</Button>}
      </footer>:<footer className="review-action-dock">
        <Button block size="large" variant="outline" disabled={readOnly || !selected || selected.status !== '待修改' || syncState === 'syncing'} onClick={markModified}>{selected?.status === '审核通过' ? '当前问题已通过' : selected?.status === '已修改 · 待复核' ? '当前问题已标记修改' : '标记当前问题已修改'}</Button>
        <Button block size="large" theme="primary" loading={syncState === 'syncing'} disabled={readOnly || syncState !== 'synced' || pendingCount > 0 || modifiedCount === 0} onClick={onSubmit}>{readOnly ? '已提交 · 等待医生复核' : '提交审核'}</Button>
      </footer>}
    </>}
    <Dialog visible={resetVisible} header="重置示例数据" theme="warning" placement="center" width={460} confirmBtn="确认重置" cancelBtn="取消" onClose={() => setResetVisible(false)} onConfirm={() => { setResetVisible(false); setReply(''); onReset() }}><div className="dialog-copy"><p>确定重置当前任务的审核示例数据吗？</p><span>问题状态、评论回复、已读与提交状态将恢复为医生首次提出 3 条问题时的初始状态。其他任务和个人设置不会受到影响。</span></div></Dialog>
  </aside>
}


