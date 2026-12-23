import type { Person } from '../admin/model'

export function printReviewMessage(decision: 'approved' | 'returned') {
  return decision === 'approved'
    ? '当前采用开发测试审核配置。通过后锁定打印方案与试验文件，订单继续处理中。实际生产和实物交付需另行确认。'
    : '当前采用开发测试审核配置。退回后，设计师将收到意见并修改打印方案。'
}

export const printApprovalNotice = '打印方案已通过审核，订单继续处理中'

export function canAssignPrintReview(person: Person, assignee?: string | null) {
  if (person.id === assignee || person.status !== '已启用' ||
    !person.permissions.includes('professional:review') || !person.reviewStages?.includes(3)) return false
  const doctor = person.positionId === 'doctor' || ['医生', 'doctor'].includes(person.role)
  return !doctor || !!person.medicalIdentity?.canEnable
}
