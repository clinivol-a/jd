import type { ExecutionSummary } from '../print/executionTypes'
import type { Task } from '../App'

// Only the authoritative execution summary can report manufacture. Design approval
// and completion retain their existing meanings in status tags, filters and totals.
const progress: Record<ExecutionSummary['status'], string> = {
  'awaiting-production': '打印方案已通过，待打印',
  pending: '打印任务待执行',
  sending: '等待设备接收',
  printing: '打印中',
  paused: '打印已暂停',
  unknown: '打印状态待确认',
  failed: '打印失败',
  cancelled: '打印已取消',
  completed: '打印完成',
}

export function printStageProgress(
  stage: number,
  status: string | null,
  execution?: ExecutionSummary,
): string | undefined {
  if (stage !== 3) return
  if (status === '待审核') return '打印方案待审核'
  if (status === '审核退回') return '打印方案已退回，待修改'
  if (status !== '已完成' || !execution) return
  const text = progress[execution.status] || progress.unknown
  return execution.mode === 'test' ? '测试 · ' + text : text
}

export type PrintEntry = 'create' | 'progress' | 'record'

export function printTaskAction(task: Task): { entry: PrintEntry; label: string } | undefined {
  if (
    !task.sharedBusiness || task.taskType !== '3D 打印' || task.status !== '已完成' ||
    !task.accessible || !task.submissions?.at(-1)?.isPrint || !task.printExecution?.canExecute
  ) return
  switch (task.printExecution.status) {
    case 'awaiting-production':
      return { entry: 'create', label: '创建打印任务' }
    case 'pending':
      return { entry: 'progress', label: '继续打印任务' }
    case 'sending':
    case 'printing':
    case 'paused':
    case 'unknown':
      return { entry: 'progress', label: '查看打印进度' }
    case 'failed':
    case 'cancelled':
    case 'completed':
      return { entry: 'record', label: '查看打印记录' }
  }
}
