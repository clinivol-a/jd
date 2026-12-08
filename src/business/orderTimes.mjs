// Order dates are shared business facts. Task plans and event timestamps are separate.
export const orderTimeLabels = ['创建时间', '期望完成时间', '订单预计交付时间'];
export const isOrderDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export function requestedOrderDate(order) {
  const value = order.requestedDueDate || order.due;
  return isOrderDate(value) ? value : '';
}
export function requestedDisplay(order, format = value => value) {
  const value = requestedOrderDate(order);
  return value ? format(value) : '-';
}
export function orderDeliveryDisplay(order, format = value => value) {
  if (['草稿', '已取消'].includes(order.status)) return '-';
  if (['待审核', '审核退回'].includes(order.status)) return '待排期';
  return isOrderDate(order.confirmedDeliveryDate) ? format(order.confirmedDeliveryDate) : '-';
}
export function orderTimeFields(order, createdFormat = value => value, dateFormat = value => value) {
  const created = order.created || order.createdAt;
  return [[orderTimeLabels[0], created ? createdFormat(created) : '-'], [orderTimeLabels[1], requestedDisplay(order, dateFormat)], [orderTimeLabels[2], orderDeliveryDisplay(order, dateFormat)]];
}
export function deliveryLaterThanRequested(order, confirmed) {
  const requested = requestedOrderDate(order);
  return !!requested && isOrderDate(confirmed) && confirmed > requested;
}
export const lateDeliveryMessage = '订单预计交付时间晚于期望完成时间，请确认排期。';
export function orderTimeIntegrity(order) {
  return ['处理中', '已完成'].includes(order.status) && !isOrderDate(order.confirmedDeliveryDate) ? '缺少有效订单预计交付时间' : '';
}
export function orderTimeChangeSummary(event) {
  if (event.type === 'order-requested-date-changed') return `期望完成时间：${event.previousRequestedDueDate || requestedOrderDate(event.before || {}) || '-'} → ${event.requestedDueDate || requestedOrderDate(event.after || {}) || '-'}`;
  if (event.type === 'order-delivery-adjusted') return `订单预计交付时间：${event.previousConfirmedDeliveryDate || event.before?.confirmedDeliveryDate || '-'} → ${event.confirmedDeliveryDate || event.after?.confirmedDeliveryDate || '-'}`;
  if (event.type === 'order-review' && event.result === 'approved') return `订单预计交付时间：${event.confirmedDeliveryDate || event.after?.confirmedDeliveryDate || '-'}`;
  return '';
}
