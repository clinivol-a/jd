import {canDesignStage} from '../../src/auth/designPermissions.mjs';
export function taskDesignAllowed(service,actor,task){
 const person=service.directoryProvider().engineers?.find(p=>p.id===actor.id)||actor;
 return canDesignStage(person,task.stage,task.orderId&&service.state.orders.find(o=>o.id===task.orderId)?.hospitalId);
}
export function assertTaskDesignAccess(service,actor,task){
 if(!taskDesignAllowed(service,actor,task))throw Object.assign(Error('未获该设计阶段的专业设计权限，请联系管理员。'),{status:403});
}
