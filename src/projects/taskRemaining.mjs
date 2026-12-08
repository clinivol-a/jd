const hour=3600000,day=24*hour;
export function taskDeadline(value){
 if(typeof value!=='string'||!value.trim())return NaN;
 if(/^\d{4}-\d{2}-\d{2}$/.test(value)){const stamp=Date.parse(value+'T23:59:59.999+08:00');return Number.isFinite(stamp)&&new Date(stamp+8*hour).toISOString().slice(0,10)===value?stamp:NaN;}
 // Offset-less legacy timestamps are interpreted in the business timezone.
 const normalized=value.replace(' ','T');if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?$/.test(normalized))return NaN;const calendar=normalized.slice(0,10),calendarEpoch=Date.parse(calendar+'T00:00:00Z');if(!Number.isFinite(calendarEpoch)||new Date(calendarEpoch).toISOString().slice(0,10)!==calendar)return NaN;return Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(normalized)?normalized+'+08:00':normalized);
}
// Shared with workspace admission: an upstream ID alone is not an approval.
export function taskUpstreamReady(task,tasks=[]){
 if(task.sharedBusiness)return !task.upstreamTaskId||task.upstreamApproved===true;
 if(task.taskType==='CAD 设计'){
  const upstream=tasks.find(t=>t.id===task.upstreamTaskId);
  return upstream?.status==='已完成'&&!!upstream.approvedModel;
 }
 return true;
}
export function taskRemaining(task,now=Date.now(),tasks=[]){
 if(task.status==='已完成')return {text:'-',tone:'default',remaining:null};
 if(task.status==='待审核')return {text:'等待审核',tone:'default',remaining:null};
 // Do not suppress a real deadline for work already started or returned.
 if(task.status==='未开始'){
  if(task.orderAssignmentReady===false)return {text:'等待分配',tone:'default',remaining:null};
  if(!taskUpstreamReady(task,tasks))return {text:'等待上游',tone:'default',remaining:null};
 }
 const due=taskDeadline(task.deadline),remaining=due-now;if(!Number.isFinite(remaining))return {text:'-',tone:'default',remaining:null};
 const hours=Math.floor(Math.abs(remaining)/hour),days=Math.floor(hours/24),rest=hours%24;
 const duration=hours?(days?days+'天':'')+(rest?rest+'小时':''):'不足1小时';
 return {text:(remaining<=0?'已逾期':'剩余')+duration,tone:remaining<day?'error':remaining<=3*day?'warning':'success',remaining};
}
