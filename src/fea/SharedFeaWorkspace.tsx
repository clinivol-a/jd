import { useEffect, useRef, useState } from 'react'
import { MessagePlugin } from 'tdesign-react'
import type { Task } from '../App'
import { ReviewCommentsPanel } from '../review/ReviewCommentsPanel'
import { firstFeaOpinion, useReviewCollaboration } from '../review/useReviewCollaboration'
import type { ReviewComment, SpatialReview } from '../review/types'
import type { ResultRef } from '../business/SharedResultPreview'
import type { Nav, Pane } from './FeaTools'
import { localTestToolsEnabled } from '../professional/localTestTools'
import LocalFeaWorkspace from './LocalFeaWorkspace'
import FeaWorkspace from './FeaWorkspace'
import '../review/review.css'

export default function SharedFeaWorkspace({
  task,
  onSubmitted,
  reviewFocus,
  onReviewFocusConsumed,
}: {
  task: Task
  onSubmitted: () => void
  reviewFocus?: { commentId?: string }
  onReviewFocusConsumed: () => void
}) {
  const latest = task.submissions?.at(-1)
  const review = useReviewCollaboration(latest, task.id)
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState<string | null>(null)
  const [initialPane, enter] = useState<Pane>()
  const [preview, setPreview] = useState(false)
  const pendingStep = useRef<Nav>()
  const [snapshot, show] = useState<ResultRef>(),
    [focus, focusOn] = useState(0),
    [submit, request] = useState(0)
  const [pending, setPending] = useState(false)
  const locked = !['进行中', '审核退回'].includes(task.status)
  const shown = snapshot || (locked && latest?.isFea ? latest : undefined)
  const editProject = (next?: Nav) => {
    pendingStep.current = next
    setPreview(false)
    setOpen(false)
    setSelected(null)
    enter(undefined)
    show(undefined)
  }
  const closePanel = () => {
    // Keep the located page visible until the designer chooses an analysis step.
    if (snapshot && (selected || preview)) {
      setPreview(true)
      setOpen(false)
      setSelected(null)
    } else editProject()
  }
  const choose = (c: ReviewComment) => {
    if (pending) {
      void MessagePlugin.info('请先完成当前参数编辑和保存。')
      return
    }
    setOpen(true)
    setSelected(c.id)
    if (c.anchor && c.resultId && c.resultVersion) {
      show({ id: c.resultId, version: c.resultVersion, isFea: true })
      focusOn((n) => n + 1)
    }
    if (c.unread && !review.busy) void review.read(c.id).catch(() => {})
  }
  const openPanel = (commentId?: string) => {
    const target = commentId
      ? review.comments.find(c => c.id === commentId)
      : firstFeaOpinion(review.comments, shown || latest)
    if (target) choose(target)
    else setOpen(true)
  }
  useEffect(() => {
    if (!reviewFocus || !review.loaded) return
    if (review.canView) openPanel(reviewFocus.commentId)
    onReviewFocusConsumed()
  }, [reviewFocus, review.loaded, review.canView, onReviewFocusConsumed])
  const blocked = review.busy || review.comments.some((c) => c.status === '待修改')
  const panel =
    open && review.canView ? (
      <ReviewCommentsPanel
        requireSelection
        comments={review.comments}
        textReviews={review.textReviews}
        selectedCommentId={selected}
        readOnly={locked}
        readOnlyReason={task.status === '待审核' ? '当前成果正在审核。' : '当前成果已锁定。'}
        syncState={review.busy ? 'syncing' : 'synced'}
        syncedAt={review.collaboration.asOf}
        resetEnabled={false}
        collaboration={review.collaboration}
        onSelect={choose}
        onClose={closePanel}
        onUpdate={() => {}}
        onQueueSync={() => {}}
        onReset={() => {}}
        onSubmit={() => {
          if (!locked && !blocked) {
            editProject()
            request((n) => n + 1)
          }
        }}
      />
    ) : null
  const spatial: SpatialReview = {
    placing: false,
    marks: preview && !open ? [] : review.comments.flatMap((c, i) =>
      c.anchor && c.resultId === shown?.id && c.resultVersion === shown?.version
        ? [{ id: c.id, label: String.fromCharCode(65 + i), status: c.status, anchor: c.anchor }]
        : [],
    ),
    selectedId: selected,
    focusRequest: focus,
    onPick: () => {},
    onSelect: (id) => {
      const c = review.comments.find((c) => c.id === id)
      if (c) choose(c)
    },
  }
  const renderFormal = (loadModel?: () => void, importing?: boolean) => (
    <FeaWorkspace
      loadModel={shown ? undefined : loadModel}
      importing={importing}
      onDraft={setPending}
      key={task.id}
      task={task}
      presentation={shown ? { result: shown, comments: review.comments, panel, onSelect: choose, spatial } : undefined}
      onToggleReview={review.canView ? (open ? closePanel : () => setOpen(true)) : undefined}
      panel={panel}
      onSubmitted={onSubmitted}
      initialPane={initialPane}
      pendingStep={shown ? undefined : pendingStep}
      onEditStep={snapshot && preview && !open && !locked ? editProject : undefined}
      count={review.comments.length}
      blocked={blocked}
      submitRequest={submit}
      openSubmitted={
        shown
          ? undefined
          : (pane) => {
              if (latest?.isFea) {
                enter(pane)
                show(latest)
              }
            }
      }
      returnToProject={snapshot && (!preview || open) ? () => editProject() : undefined}
    />
  )
  return localTestToolsEnabled && !locked ? (
    <LocalFeaWorkspace task={task} showFormal={!!shown} renderFormal={renderFormal} />
  ) : (
    renderFormal()
  )
}
