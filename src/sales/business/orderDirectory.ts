import type { SalesData } from '../model'

// Keep the full directory for customer management. New orders only offer
// hospital / department paths that end in an authorized, approved doctor.
export function orderDirectory(data: SalesData) {
  const doctors = (data.orderDoctors ?? data.doctors).filter(d =>
    d.status === '审核通过' && (d.orderSelectable || d.owner === data.ownerId))
  const active = data.hospitals.filter(h => h.status !== '已停用')
  const hospitals = active.map(h => ({
    ...h,
    departments: h.departments.filter(dept =>
      doctors.some(d => d.hospitalId === h.id && d.department === dept))
  })).filter(h => h.departments.length > 0)
  const unavailable = hospitals.length ? '' : active.length
    ? '当前授权医院暂无可下单的医生。请在客户管理中提交医生档案，或请管理员核对科室和医生授权。'
    : '当前账号没有可用的授权医院。请联系管理员在医院管理中配置销售授权。'
  return { hospitals, doctors, unavailable }
}
