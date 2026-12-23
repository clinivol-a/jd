import { canDesignStage } from '../../src/auth/designPermissions.mjs'

// The print design task stays completed. Each role gets its own projection,
// never the printer inventory, file digest or operators of another order.
export function canExecute(actor, task, order) {
  return (
    actor.role === 'designer' &&
    actor.id === task.assignee &&
    actor.printExecution === true &&
    canDesignStage(actor, 3, order.hospitalId) &&
    order.status === '处理中'
  )
}

export function executionProjection(state, task, actor) {
  if (task?.stage !== 3 || task.status !== '已完成') return {}
  const order = state.orders.find((o) => o.id === task.orderId)
  const release = order?.production?.planApproval
  if (
    !release ||
    release.taskId !== task.id ||
    release.resultId !== task.approvedModel?.id ||
    release.version !== task.approvedModel?.version
  )
    return {}
  const latest = state.printExecutions?.find((j) => j.taskId === task.id && j.resultId === release.resultId)
  return {
    printExecution: {
      mode: latest?.mode || 'production',
      status: latest?.status || 'awaiting-production',
      ...(actor ? { canExecute: canExecute(actor, task, order), lastId: latest?.id } : {}),
    },
  }
}
