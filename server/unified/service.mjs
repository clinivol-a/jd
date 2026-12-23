import {projectNameSelection} from './projectNames.mjs';
import {requestedOrderDate,orderTimeChangeSummary} from '../../src/business/orderTimes.mjs';
import {simulationEnabled,createSimulationFile,discardSimulationFile} from './simulation.mjs';
import {designerFeedbackEventVisible} from './reviewFeedback.mjs';
import {canDesignStage} from '../../src/auth/designPermissions.mjs';
import {assertTaskDesignAccess,taskDesignAllowed} from './designAccess.mjs';
import {assertReconstructionInput,currentReconstructionModel,prepareReconstructionResult,sameReconstructionSelection} from './reconstruction.mjs';
import {feaSource,prepareFeaResult} from './feaArchive.mjs';
import {executionProjection} from './printExecutionState.mjs';
import {printSource,preparePrintResult} from './printArchive.mjs';
import {prepareCadResult} from './cadResults.mjs';
import {discardGeneratedFiles} from './files.mjs';
import {submissionReviewer} from './professionalReview.mjs';
import {ImagingService} from '../imaging/service.mjs';
import {OrderUploadStore} from '../imaging/storage.mjs';
import {validateOrderFiles,storedFile,stlModel} from './files.mjs';
import {assignmentChange,assignmentTitles} from '../../src/leader/leaderRules.mjs';
import {hasManagementPermission} from '../../src/auth/memberAccess.mjs';
import {assertReconstructionSnapshot,restoreFormalLocks,formalArtifact,formalReference,guardFormalVersions} from './formalResults.mjs';
import {eligibleHospitalLeaders,eligibleOrderLeaders} from '../../src/admin/institutionRules.mjs';
import {hasOrderResponsibility} from './orderResponsibility.mjs';
import {assignmentProjection,assignOrderTasks,taskAvailable,taskExecutionReady,canAdjustTaskAssignment,taskWorkOpenedAt,restoreAssignedRootStates} from './orderAssignment.mjs';
import { randomUUID,createHash } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync, openSync, closeSync, unlinkSync, fsyncSync } from 'node:fs';
import { join } from 'node:path';
import { designStages, orderErrors } from '../../src/sales/orderRules.mjs';
import { upgradeKnownSharedDesignFixtures } from '../../src/sales/orderFixtures.mjs';
import { clinicalContentError, designDemand } from '../../src/sales/clinicalContent.mjs';
export class BusinessFailure extends Error {
    constructor(message, status = 400) { super(message); this.status = status; }
}
const copy = value => structuredClone(value);
const aggregate = tasks => tasks.length && tasks.every(t => t.status === '已完成') ? '已完成' : ['审核退回', '进行中', '待审核'].find(status => tasks.some(t => t.status === status)) || (tasks.some(t=>t.status==='已完成')?'进行中':'未开始');
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const empty = () => ({ schema: 1, source: 'isolated-shared', sequences: {}, orders: [], projects: [], tasks: [], events: [], artifacts: [] });
const editable = ['projectNameId','projectNameSnapshot','name', 'caseId', 'doctorId', 'hospitalId', 'department', 'service', 'quantity', 'requirements', 'clinicalRequirements', 'clinicalContent', 'designRequirements', 'requestedDueDate', 'due', 'patientName', 'patientSex', 'patientIdentityRef', 'insuranceConsent', 'importReceipt', 'importSource', 'materials', 'plannedStages'];
/** A single local database. Role snapshots are projections, never three persisted copies. */
export class UnifiedBusinessService {
    constructor({ directory, directoryProvider = () => ({ hospitals: [], doctors: [], salesScopes: {}, engineers: [] }), now = Date.now, simulationMode=()=>false } = {}) { this.simulationMode=simulationMode;this.directory = directory; this.directoryProvider = directoryProvider; this.now = now; this.state = empty(); if (directory)
        mkdirSync(directory, { recursive: true, mode: 0o700 }); this.reload(); const pending=copy(this.state);if(directory&&(upgradeKnownSharedDesignFixtures(copy(this.state.orders))||restoreFormalLocks(pending)||restoreAssignedRootStates(pending,this.directory)))this.transaction(()=>{upgradeKnownSharedDesignFixtures(this.state.orders);restoreFormalLocks(this.state);restoreAssignedRootStates(this.state,this.directory)}); if(directory){this.imaging=new ImagingService(this);this.uploads=new OrderUploadStore(this);} }
    reload() { if (this.directory && existsSync(join(this.directory, 'state.json'))) {
        const next = JSON.parse(readFileSync(join(this.directory, 'state.json'), 'utf8'));
        if (next.schema !== 1 || next.source !== 'isolated-shared')
            throw Error('Unexpected shared business database');
        this.state = next;
    } return this.state; }
    transaction(work) { let lock; const previous = copy(this.state); try {
        if (this.directory) {
            try {
                lock = openSync(join(this.directory, 'write.lock'), 'wx', 0o600);
            }
            catch (e) {
                if (e.code === 'EEXIST')
                    throw new BusinessFailure('业务记录正在更新，请重试。', 409);
                throw e;
            }
        }
        this.reload();
        const beforeWork=copy(this.state);
        const result = work();
        guardFormalVersions(beforeWork,this.state);
        restoreFormalLocks(this.state);
        restoreAssignedRootStates(this.state,this.directory);
        this.assertRelations();
        if (this.directory) {
            const file = join(this.directory, `state-${randomUUID()}.tmp`);
            let fd;
            try {
                fd = openSync(file, 'wx', 0o600);
                writeFileSync(fd, JSON.stringify(this.state));
                fsyncSync(fd);
                closeSync(fd);
                fd = undefined;
                renameSync(file, join(this.directory, 'state.json'));
            }
            catch (e) {
                if (fd !== undefined)
                    closeSync(fd);
                if (existsSync(file))
                    unlinkSync(file);
                throw e;
            }
        }
        return copy(result);
    }
    catch (e) {
        this.state = previous;
        throw e;
    }
    finally {
        if (lock !== undefined) {
            closeSync(lock);
            unlinkSync(join(this.directory, 'write.lock'));
        }
    } }
    assertRelations() { const s = this.state; if(s.catalogMode==='linked-only' && s.orders.some(o=>o.status==='草稿'?!!o.businessNo:!/^CV-\d{4}-\d{4,}$/.test(o.businessNo||'')))throw Error('Invalid unified business number'); const unique = (rows, key) => new Set(rows.map(r => r[key])).size === rows.length; if (!unique(s.orders, 'id') || !unique(s.projects, 'id') || !unique(s.tasks, 'id') || !unique(s.projects, 'orderId') || !unique(s.orders.filter(o => o.businessNo), 'businessNo'))
        throw Error('Business identity constraint failed'); for (const p of s.projects) {
        const o = s.orders.find(o => o.id === p.orderId);
        if (!o || o.projectId !== p.id || p.taskIds.some(id => !s.tasks.some(t => t.id === id && t.projectId === p.id && t.orderId === o.id)))
            throw Error('Broken project relation');
    } for (const t of s.tasks)
        if (!s.projects.some(p => p.id === t.projectId && p.orderId === t.orderId && p.taskIds.includes(t.id)))
            throw Error('Broken task relation'); }
    actor(actor, role, permission) { if (!actor || actor.status !== 'approved' || actor.role !== role || !actor.permissions?.includes(permission))
        throw new BusinessFailure('当前账号无此业务权限。', 403); }
    sales(actor) { this.actor(actor, 'sales', 'sales:landing'); return this.directoryProvider().salesScopes[actor.id] || []; }
    order(actor, id) { const o = this.state.orders.find(o => o.id === id); if (!o)
        throw new BusinessFailure('订单不存在。', 404); if (actor.role === 'sales') {
        if (o.ownerSalesId !== actor.id || (o.hospitalId ? !this.sales(actor).includes(o.hospitalId) : o.status !== '草稿'))
            throw new BusinessFailure('无订单访问权限。', 403);
    }
    else {
        if(o.status==='草稿')throw new BusinessFailure('订单不存在或无查看权限。',404);
        if (actor.status !== 'approved' || !['super_admin', 'admin', 'leader'].includes(actor.role) || !actor.permissions?.includes('orders:read') || actor.role !== 'super_admin' && (actor.role==='leader'?!hasOrderResponsibility(actor,o):!actor.hospitalIds?.includes(o.hospitalId)))
            throw new BusinessFailure('无订单访问权限。', 403);
    } return o; }
    version(row, version) { if (version !== row.version)
        throw new BusinessFailure('记录已更新，请刷新后重试。', 409); }
    event(actor, o, title, type, extra = {}) { const e = { id: randomUUID(), orderId: o.id, projectId: o.projectId || null, businessNo: o.businessNo, actorId: actor.id, actor: actor.name, role: actor.role, at: new Date(this.now()).toISOString(), title, type, source: 'isolated-shared', ...extra }; this.state.events.push(e); return e; }
    has(id) { this.reload(); return this.state.orders.some(o => o.id === id) || this.state.tasks.some(t => t.id === id); }
    save(actor, input, { submit = false, fixtureSeed = false, legacyProjectName = false } = {}) {
        this.sales(actor);
        return this.transaction(() => {
            const incoming = input.order || {}, id = incoming.id;
            if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(id) || id.startsWith('ADM-'))
                throw new BusinessFailure('订单内部标识无效。');
            if(this.state.uploadOrderOwners?.[id]&&this.state.uploadOrderOwners[id]!==actor.id)throw new BusinessFailure('无此订单上传或保存权限。',403);
            let o = this.state.orders.find(o => o.id === id);
            if(!o && this.state.catalogMode==='linked-only' && (input.legacy || this.state.legacyArchives?.some(a=>a.orders?.some(r=>r.id===id))))throw new BusinessFailure('该历史订单已归档，请通过已关联业务创建或处理订单。',409);
            const before = o ? copy(o) : null;
            if (o) {
                this.order(actor, id);
                if (submit && o.status === '待审核')
                    return this.salesOrder(o);
                this.version(o, input.version);
                if (!['草稿', '审核退回'].includes(o.status))
                    throw new BusinessFailure('当前订单不可修改。', 409);
            }
            else if (input.version !== undefined)
                throw new BusinessFailure('尚未关联的历史订单需先核实原编号及关联，不能自动创建或重编号。', 409);
            if (!o && input.legacy) {
                const manifest = this.directoryProvider().legacyOrders?.find(r => r.id === id && r.ownerSalesId === actor.id && r.doctorId === incoming.doctorId && r.hospitalId === incoming.hospitalId && r.demoScenario === incoming.demoScenario);
                if (!manifest || incoming.status !== '审核退回' || !Number.isFinite(Date.parse(incoming.created)))
                    throw new BusinessFailure('历史订单需核实原编号和关联后迁移，不能自动重新编号。', 409);
                if (this.state.orders.some(r => r.businessNo === manifest.businessNo))
                    throw new BusinessFailure('原业务编号已关联其他记录。', 409);
                o = { id, businessNo: manifest.businessNo, status: '审核退回', version: 0, created: incoming.created, legacySource: manifest.demoScenario, createdBy: actor.id, reason: incoming.reason || '' };
            }
            else if (!o && incoming.status && incoming.status !== '草稿')
                throw new BusinessFailure('历史订单需核实原编号后迁移。', 409);
            const directory = this.directoryProvider(), doctor = directory.doctors.find(d => d.id === incoming.doctorId && (d.salesId === actor.id || d.businessAccess === 'hospital' || d.allowedSalesIds?.includes(actor.id)) && d.status === '审核通过'), hospital = directory.hospitals.find(h => h.id === incoming.hospitalId);
            if ((submit || incoming.doctorId) && (!doctor || !hospital || hospital.status==='已停用' || !this.sales(actor).includes(hospital.id) || doctor.hospitalId !== hospital.id || incoming.department !== doctor.department || !hospital.departments.includes(doctor.department)) || !incoming.doctorId && incoming.hospitalId && (!hospital || hospital.status==='已停用'||!this.sales(actor).includes(incoming.hospitalId)))
                throw new BusinessFailure('请选择有效的授权医院、科室及已审核医生。', 403);
            const values = Object.fromEntries(editable.filter(key => incoming[key] !== undefined).map(key => [key, copy(incoming[key])]));
            if(Array.isArray(directory.projectNames))Object.assign(values,projectNameSelection(incoming,before,directory.projectNames,{submit,fixtureSeed,legacyImport:legacyProjectName||!!(input.legacy&&o?.legacySource)}));
            if (Object.hasOwn(values,'requestedDueDate') || Object.hasOwn(values,'due')) { const requested=values.requestedDueDate ?? values.due; values.requestedDueDate=requested; values.due=requested; }
            const at = new Date(this.now()).toISOString();
            o = { ...values, id, ownerSalesId: actor.id, createdBy: o?.createdBy || actor.id, created: o?.created || at, updated: at, businessDate: o?.businessDate || at, status: o?.status || '草稿', businessNo: o?.businessNo || null, version: (o?.version || 0) + 1, source: 'isolated-shared', reason: o?.reason || '', stages: [], ...Object.fromEntries(['projectId', 'taskIds', 'confirmedDeliveryDate', 'deliveryConfirmedAt', 'deliveryConfirmedBy', 'submittedAt', 'reviewedAt', 'leaderId', 'leaderScopeOverride', 'legacySource', 'designFixtureRevision', 'imagingAssetId'].filter(k => o?.[k] !== undefined).map(k => [k, o[k]])) };
            validateOrderFiles(this,actor,o,{submit,fixtureSeed,previous:before});
            if(!fixtureSeed)this.imaging?.syncOrder(o);
            o.designRequirementConflicts=designDemand(o).conflicts;
            o.departmentId=submit||!before?hospital?.departmentRecords?.find(d=>d.name===o.department&&d.status==='已启用')?.id||before?.departmentId:before?.departmentId;
            if (!Number.isInteger(o.quantity) || o.quantity < 1)
                throw new BusinessFailure('需求数量须为正整数。');
            const contentError = clinicalContentError(o.clinicalContent, actor.id);
            if (contentError)
                throw new BusinessFailure(contentError, 422);
            if (submit) {
                const errors = orderErrors(o, o.patientName, new Date(this.now()));
                if (!['男', '女'].includes(o.patientSex) || !o.patientIdentityRef)
                    errors.patientIdentity = '请先验证患者资料。';
                if (Object.keys(errors).length)
                    throw new BusinessFailure(Object.values(errors)[0], 422);
                o.plannedStages = designStages.filter(name => o.plannedStages.includes(name));
                if (!o.businessNo) {
                    const year = new Date(this.now()).getFullYear();
                    let sequence = this.state.sequences[year] || 0;
                    do {
                        o.businessNo = `CV-${year}-${String(++sequence).padStart(4, '0')}`;
                    } while (this.state.orders.some(r => r.businessNo === o.businessNo) || directory.reservedBusinessNumbers?.includes(o.businessNo));
                    this.state.sequences[year] = sequence;
                }
                o.status = '待审核';
                o.submittedAt = at;
                o.reason = '';
                o.leaderId = o.leaderId || hospital.leaderId;
            }
            this.state.orders = this.state.orders.filter(r => r.id !== id);
            this.state.orders.push(o);
            this.event(actor, o, submit ? '订单已提交审核' : '订单草稿已保存', submit ? 'order-submit' : 'draft-save', { before, after: copy(o), ...(input.legacy && !before ? { legacyImport: true } : {}) });
            if (before && requestedOrderDate(before)!==requestedOrderDate(o)) this.event(actor,o,'期望完成时间已调整','order-requested-date-changed',{before,after:copy(o),previousRequestedDueDate:requestedOrderDate(before),requestedDueDate:requestedOrderDate(o),reason:input.reason?.trim()||'',changedFields:['requestedDueDate']});
            return this.salesOrder(o);
        });
    }
    remove(actor, { id, version }) { return this.transaction(() => { const o = this.order(actor, id); this.sales(actor); this.version(o, version); if (o.status !== '草稿' || o.businessNo || o.projectId)
        throw new BusinessFailure('只能删除未提交草稿。', 409); this.event(actor, o, '订单草稿已删除', 'draft-delete', { before: copy(o), after: null }); this.state.orders = this.state.orders.filter(o => o.id !== id); return { ok: true }; }); }
    salesOrder(o) { const tasks = this.state.tasks.filter(t => t.orderId === o.id); return { ...copy(o), taskIds: tasks.map(t => t.id), stages: tasks.map(t => ({ ...executionProjection(this.state,t), name: designStages[t.stage], status: t.status, taskId: t.id, owner: this.directoryProvider().engineers.find(e => e.id === t.assignee)?.name || '', artifactId: t.approvedModel?.id,artifactVersion:t.approvedModel?.version })) }; }
    salesSnapshot(actor) { this.reload(); this.sales(actor); const orders = this.state.orders.filter(o => o.ownerSalesId === actor.id && (o.hospitalId ? this.sales(actor).includes(o.hospitalId) : o.status === '草稿')), ids = new Set(orders.map(o => o.id)); return { catalogMode: this.state.catalogMode, orders: orders.map(o => this.imaging?this.imaging.attach(this.salesOrder(o)):this.salesOrder(o)), projects: copy(this.state.projects.filter(p => ids.has(p.orderId))), events: copy(this.state.events.filter(e => ids.has(e.orderId)).map(e => ({ ...e, target: e.orderId, detail: [orderTimeChangeSummary(e),e.reason].filter(Boolean).join('；'), read: false }))) }; }
    adminSnapshot(actor,engineers) { this.reload(); if (!actor || actor.status !== 'approved' || !['super_admin', 'admin', 'leader'].includes(actor.role) || !actor.permissions?.includes('orders:read'))
        throw new BusinessFailure('无订单访问权限。', 403); const directory = this.directoryProvider(), orders = this.state.orders.filter(o => o.status !== '草稿' && o.businessNo && (actor.role==='super_admin'||(actor.role==='leader'?hasOrderResponsibility(actor,o):actor.hospitalIds?.includes(o.hospitalId)))), ids = new Set(orders.map(o => o.id)); return { orders: orders.map(o => ({ ...(this.imaging?this.imaging.attach(copy(o)):copy(o)), salesId: o.ownerSalesId, requestedStages: o.plannedStages.map(s => designStages.indexOf(s)), createdAt: o.created, patientRef: o.patientIdentityRef, version: o.version })), tasks: copy(this.state.tasks.filter(t => ids.has(t.orderId)).map(t=>({...t,...executionProjection(this.state,t),...assignmentProjection(this.state,t,engineers??directory.engineers??[])}))), hospitals: copy(directory.hospitals.filter(h => actor.role === 'super_admin' || actor.hospitalIds?.includes(h.id))), doctors: copy(directory.doctors.filter(d => orders.some(o => o.doctorId === d.id))), people: copy(directory.people || []), assets: copy(this.state.artifacts.filter(a => actor.permissions.includes('assets:read') && ids.has(a.orderId)).map(a => ({ ...a, name: a.name || '专业提交成果', stage: this.state.tasks.find(t => t.id === a.taskId)?.stage ?? null, sourceFileAvailable: false, revision: 1 }))), events: copy(this.state.events.filter(e => actor.permissions.includes('audit:read') && ids.has(e.orderId)).map(e => ({ ...e, objectId: e.taskId || e.orderId, category: e.type==='order-materials-added'?'订单管理':['assigned','assignment-adjusted','assignee-adjusted','plan-adjusted','assignment-and-plan-adjusted'].includes(e.type) ? '任务分配' : e.taskId ? '任务调度' : '订单审核', result: '成功', reason: e.reason || '' }))) }; }
    manage(actor, { action, id, version, ...input }, {fixtureSeed=false}={}) {
        return this.transaction(() => {
            const isTask = action === 'assign-task', task = isTask ? this.state.tasks.find(t => t.id === id) : null, o = this.order(actor, task?.orderId || id);
            if (!hasManagementPermission(actor,action==='reassign'?'hospitals:manage':isTask||action==='assign-order' ? 'tasks:assign' : 'orders:review'))
                throw new BusinessFailure('无管理权限。', 403);
            if(action==='takeover')throw new BusinessFailure('常规接管已关闭，请按权限变更负责组长。',403);
            if(['review-order','assign-task','assign-order','adjust-order-delivery'].includes(action)&&actor.role!=='leader')throw new BusinessFailure('订单受理和专业任务分配须由当前负责组长执行。',403);
            if(action==='assign-order'){
                if(o.leaderId!==actor.id)throw new BusinessFailure('请由当前负责组长处理。',403);
                return assignOrderTasks(this,actor,o,{version,...input},BusinessFailure);
            }
            // A replay of a successful acceptance returns the original identities, without a second event.
            if (action === 'review-order' && input.result === 'approved' && o.status === '处理中' && o.projectId && o.leaderId === actor.id) {
                if (input.imagingAssetId !== undefined && input.imagingAssetId !== o.imagingSelection?.assetId ||
                    input.selectedSeriesIds !== undefined && JSON.stringify(input.selectedSeriesIds) !== JSON.stringify(o.imagingSelection?.seriesIds))
                    throw new BusinessFailure('订单已受理，不能变更已确认的医学影像。', 409);
                const accepted = this.state.events.filter(e => e.orderId === o.id && e.type === 'order-review' && e.result === 'approved').at(-1);
                if (input.confirmedDeliveryDate === o.confirmedDeliveryDate && (version === o.version || version === accepted?.before?.version)) return { ok: true, orderId: o.id, projectId: o.projectId };
                throw new BusinessFailure('订单已受理，请刷新后查看。', 409);
            }
            if(isTask&&task){
                if(input.assignee===undefined)input.assignee=task.assignee;
                if(input.assignee==='')input.assignee=null;
                if(input.plannedDate===undefined)input.plannedDate=task.plannedDate;
                if((input.assignee!==null&&typeof input.assignee!=='string')||typeof input.plannedDate!=='string'||(input.reason!=null&&typeof input.reason!=='string'))throw new BusinessFailure('分配信息无效。',422);
            }
            // Replay only the exact previous assignment, by its original version and payload.
            // A changed stale request must still conflict; an executing task cannot be reassigned.
            if (isTask && task && canAdjustTaskAssignment(this.state,task) && o.leaderId === actor.id && task.version === version + 1 && task.assignee === input.assignee && task.plannedDate === input.plannedDate) {
                const last = this.state.events.filter(e => e.taskId === task.id && ['assigned','assignment-adjusted','assignee-adjusted','plan-adjusted','assignment-and-plan-adjusted'].includes(e.type)).at(-1);
                if (last?.actorId === actor.id && last.before?.version === version && (last.reason || '') === (input.reason?.trim() || '')) return { ok: true, taskId: task.id, version: task.version, change:last.type };
            }
            this.version(task || o, version);
            const before = copy(task || o);
            if (action === 'takeover' || action === 'reassign') {
                if(actor.role!=='super_admin')throw new BusinessFailure('订单责任变更须由管理员处理。',403);
                if(!['待审核','审核退回'].includes(o.status))throw new BusinessFailure('当前订单不能常规变更负责组长。',409);
                if (!input.reason?.trim())
                    throw new BusinessFailure('请填写责任变更原因。');
                if (action === 'takeover' && actor.role !== 'super_admin')
                    throw new BusinessFailure('无接管权限。', 403);
                const target = action === 'takeover' ? actor.id : input.leaderId;
                const directory=this.directoryProvider(),hospital=directory.hospitals.find(h=>h.id===o.hospitalId);
                if (action === 'reassign' && !eligibleOrderLeaders(directory.people||[]).some(p=>p.id===target))
                    throw new BusinessFailure('负责组长无效。');
                if(o.leaderId===target)throw new BusinessFailure('负责组长未发生变化。');
                o.leaderId = target;
                o.updated = new Date(this.now()).toISOString();
                if(!eligibleHospitalLeaders(directory.people||[],hospital||{id:o.hospitalId}).some(p=>p.id===target))o.leaderScopeOverride={scope:'order',leaderId:target,assignedBy:actor.id,at:o.updated,reason:input.reason.trim()};
                else delete o.leaderScopeOverride;
                o.version++;
                this.event(actor, o, '订单负责组长已变更', action, { reason: input.reason, before, after: copy(o),previousLeaderId:before.leaderId,leaderId:target });
                return { ok: true };
            }
            if (o.leaderId !== actor.id)
                throw new BusinessFailure('请由当前负责组长处理。', 403);
            if (action === 'adjust-order-delivery') {
                if(o.status!=='处理中')throw new BusinessFailure('仅处理中订单可调整交期。',409);
                if(!date(input.confirmedDeliveryDate))throw new BusinessFailure('请确认有效订单预计交付时间。');
                if(!input.reason?.trim())throw new BusinessFailure('请填写交期调整原因。');
                if(this.state.tasks.some(t=>t.orderId===o.id&&date(t.plannedDate)&&t.plannedDate>input.confirmedDeliveryDate))throw new BusinessFailure('订单预计交付时间不得早于已安排的任务预计交付时间。');
                if(o.confirmedDeliveryDate===input.confirmedDeliveryDate)return {ok:true,change:'unchanged'};
                const previousConfirmedDeliveryDate=o.confirmedDeliveryDate||'';
                o.confirmedDeliveryDate=input.confirmedDeliveryDate;o.deliveryConfirmedAt=o.updated=new Date(this.now()).toISOString();o.deliveryConfirmedBy=actor.id;o.version++;
                this.event(actor,o,'订单预计交付时间已调整','order-delivery-adjusted',{before,after:copy(o),previousConfirmedDeliveryDate,confirmedDeliveryDate:o.confirmedDeliveryDate,reason:input.reason.trim(),changedFields:['confirmedDeliveryDate']});
                return {ok:true,orderId:o.id,change:'order-delivery-adjusted'};
            }
            if (action === 'review-order') {
                if (o.status !== '待审核')
                    throw new BusinessFailure('订单已处理，请刷新。', 409);
                if (!['approved', 'returned'].includes(input.result))
                    throw new BusinessFailure('审核结果无效。');
                if (input.result === 'returned') {
                    if (!input.reason?.trim())
                        throw new BusinessFailure('请填写退回原因。');
                    o.status = '审核退回';
                    o.reason = input.reason;
                }
                else {
                    if(o.plannedStages.includes('三维重建')){
                        if(this.imaging&&!fixtureSeed){
                            o.imagingSelection=this.imaging.confirmSelection(o,actor,input);
                            o.imagingAssetId=o.imagingSelection.assetId;
                        }else if(!(o.materials||[]).some(f=>/\.(dcm|dicom|nii|nii\.gz|zip)$/i.test(f.name)&&f.status==='success'&&f.storage))throw new BusinessFailure('请先补充可用医学影像资料。',422);
                    }
                    if (!date(input.confirmedDeliveryDate))
                        throw new BusinessFailure('请确认有效订单预计交付时间。');
                    o.status = '处理中';
                    o.confirmedDeliveryDate = input.confirmedDeliveryDate;
                    o.deliveryConfirmedAt = new Date(this.now()).toISOString();o.deliveryConfirmedBy=actor.id;
                    const existing = this.state.projects.find(p => p.orderId === o.id);
                    if (existing)
                        throw new BusinessFailure('项目已建立，请刷新。', 409);
                    const p = { id: `PRJ-${randomUUID()}`, orderId: o.id, createdAt: new Date(this.now()).toISOString(), taskIds: [], source: 'isolated-shared' };
                    o.projectId = p.id;
                    this.state.projects.push(p);
                    o.plannedStages.forEach((name, i) => { const t = { id: `TASK-${randomUUID()}`, projectId: p.id, orderId: o.id, stage: designStages.indexOf(name), imagingAssetId:o.imagingAssetId, status: '未开始', assignee: null, upstreamId: i ? p.taskIds[i - 1] : null, plannedDate: '', version: 1, createdAt: p.createdAt, updatedAt: p.createdAt, review: [], source: 'isolated-shared' }; p.taskIds.push(t.id); this.state.tasks.push(t); });
                    o.taskIds = p.taskIds;
                }
                o.version++;
                o.updated = o.reviewedAt = new Date(this.now()).toISOString();
                this.event(actor, o, input.result === 'approved' ? '订单审核受理' : '订单审核退回', 'order-review', { reason: input.reason || '', result: input.result, before, after: copy(o),...(input.result==='approved'?{previousConfirmedDeliveryDate:before.confirmedDeliveryDate||'',confirmedDeliveryDate:o.confirmedDeliveryDate}:{}) });
                return { ok: true, orderId: o.id, projectId: o.projectId };
            }
            if (isTask && task) {
                if(o.status!=='处理中'||o.leaderId!==actor.id)throw new BusinessFailure('当前订单不能分配任务。',409);
                if (!canAdjustTaskAssignment(this.state,task))
                    throw new BusinessFailure('当前任务不能重新分配。', 409);
                const engineer = this.directoryProvider().engineers.find(e => e.id === input.assignee && canDesignStage(e,task.stage,o.hospitalId));
                if (input.assignee&&!engineer)
                    throw new BusinessFailure('工程师不具备对应专业能力。', 403);
                if (input.plannedDate!==''&&(!date(input.plannedDate) || input.plannedDate > o.confirmedDeliveryDate))
                    throw new BusinessFailure('任务预计交付时间不得晚于订单预计交付时间。');
                const change=assignmentChange(task,engineer?.id??null,input.plannedDate);
                if(change==='unchanged')return {ok:true,taskId:task.id,version:task.version,change};
                const adjusting = !!task.assignee;
                if (adjusting && !input.reason?.trim()) throw new BusinessFailure('请填写分配调整原因。');
                task.assignee = engineer?.id??null;
                task.plannedDate = input.plannedDate;
                task.updatedAt = new Date(this.now()).toISOString();
                task.version++;
                this.event(actor,o,assignmentTitles[change],change,{taskId:task.id,assignee:engineer?.id??null,reason:input.reason?.trim()||'',changedFields:[...(before.assignee!==task.assignee?['assignee']:[]),...(before.plannedDate!==task.plannedDate?['plannedDate']:[])],before,after:copy(task)});
                return {ok:true,taskId:task.id,version:task.version,change};
            }
            throw new BusinessFailure('当前共享业务不支持此操作。', 400);
        });
    }
    designerSnapshot(actor) { this.reload(); this.actor(actor, 'designer', 'projects:own'); const own = this.state.tasks.filter(t => t.assignee === actor.id), projectIds = new Set(own.map(t => t.projectId)), projects = this.state.projects.filter(p => projectIds.has(p.id)); const tasks = own.map(t => { const p = projects.find(p => p.id === t.projectId), o = this.state.orders.find(o => o.id === p.orderId), up = this.state.tasks.find(u => u.id === t.upstreamId); return { ...copy(t),...executionProjection(this.state,t,actor),projectNameId:o.projectNameId||'',projectNameSnapshot:o.projectNameSnapshot||o.name,upstreamArtifact:up&&up.status==='已完成'&&formalArtifact(this.state,up)?formalReference(formalArtifact(this.state,up)):undefined,simulationSubmission:simulationEnabled(this)&&!(this.state.files||[]).some(f=>f.orderId===o.id&&f.purpose==='order'),cadDelivery:(()=>{const a=this.state.artifacts.filter(a=>a.taskId===t.id&&a.cad).at(-1);return a?{id:a.id,version:a.version,reviewStatus:a.reviewStatus,locked:!!a.locked,objects:a.cad.objects}:undefined})(),workOpenedAt:taskWorkOpenedAt(this.state,t), imaging:this.imaging?.summary(o), materials:copy(o.materials||[]), workNotes:t.workNotes||'', workspaceModel:t.stage===0&&(t.status==='已完成'||taskDesignAllowed(this,actor,t))?currentReconstructionModel(this.state,t):undefined, savedResultFileId:this.state.files?.filter(f=>f.taskId===t.id&&f.orderId===o.id&&f.ownerId===actor.id&&f.purpose==='result').at(-1)?.id, submissions:copy(this.state.artifacts.filter(a=>a.taskId===t.id).map(a=>({id:a.id,version:a.version,name:a.name,reviewStatus:a.reviewStatus,submittedAt:a.submittedAt,fileId:a.fileId,...(a.fea?{isFea:true}:{}),...(a.print?{isPrint:true}:{})}))), businessNo: o.businessNo, title: o.name, patient: o.patientIdentityRef, patientName: o.patientName, orderNo: p.id, surgery: designDemand(o).text, designDemandContent: designDemand(o).content, designDemandOwnerId: o.ownerSalesId, taskType: ['三维重建', 'CAD 设计', '有限元分析', '3D 打印'][t.stage], owner: actor.name, updated: t.updatedAt, deadline: t.plannedDate, series: copy(t.workspace?.series || []), catalogDemo: t.demoScenario === 'linked-business-20261123-v1' && t.workspace?.assetId === 'shared-jaw-demonstration', source: '订单关联资料', hospital: this.directoryProvider().hospitals.find(h => h.id === o.hospitalId)?.name || '', dataOrigin: 'demo', sharedBusiness: true, taskAvailable:taskAvailable(this.state,t),upstreamStage:up?.stage, projectStatus: aggregate(this.state.tasks.filter(row => row.projectId === p.id)), accessible: t.status==='已完成'||taskDesignAllowed(this,actor,t), assigneeId: t.assignee, projectCreatedAt: p.createdAt, orderCreatedAt: o.created, agreedDueAt: o.confirmedDeliveryDate, upstreamTaskId: t.upstreamId, upstreamApproved: !!formalArtifact(this.state,up) && up.status === '已完成', approvedModel: formalArtifact(this.state,t)?t.approvedModel:formalArtifact(this.state,up)?up.approvedModel:undefined }; }); const ids = new Set(own.map(t => t.id)), byOrder = new Map(projects.map(p => [p.orderId, p])); return { catalogMode: this.state.catalogMode, tasks, events: copy(this.state.events.filter(e => byOrder.has(e.orderId) && (!e.assignee||e.assignee===actor.id) && (!e.taskId || ids.has(e.taskId)) && designerFeedbackEventVisible(this.state,e)).map(e => ({ ...e, orderNo: byOrder.get(e.orderId).id, taskId: e.taskId || '', type: e.type, name: e.title, description: e.reason || '' }))) }; }
    taskCommand(actor, { id, action, version, artifact, notes }, {requireFile=false,feaRevision,printRevision}={}) { let generatedSimulation,submittedResult;const generatedFiles=[];try{return this.transaction(() => { this.actor(actor, 'designer', 'projects:own'); const t = this.state.tasks.find(t => t.id === id && t.assignee === actor.id); if (!t)
        throw new BusinessFailure('无任务访问权限。', 403); assertTaskDesignAccess(this,actor,t);
        if(feaRevision!==undefined&&(t.stage!==2||!Number.isSafeInteger(feaRevision)||typeof artifact?.id!=='string'||!artifact.id.trim()||artifact.id.length>120||artifact.version!=='server'||artifact.fileId||artifact.simulate||artifact.cadProject||artifact.models))
            throw new BusinessFailure('有限元成果提交参数无效。',422);
        if(action==='submit'&&artifact?.id&&(feaRevision!==undefined||artifact?.fileId||artifact?.models||artifact?.simulate===true||artifact?.cadProject)){const prior=this.state.artifacts.find(a=>a.id===artifact.id&&a.taskId===t.id&&(feaRevision!==undefined?a.fea?.revision===feaRevision:artifact.cadProject?a.cadRequestHash===createHash('sha256').update(JSON.stringify([artifact.cadProject,artifact.objectIds])).digest('hex'):artifact.simulate===true?a.simulated===true:a.models?sameReconstructionSelection(a,artifact):a.fileId===artifact.fileId)&&a.submittedTaskVersion===version);if(prior)return {ok:true,resultId:prior.id,resultVersion:prior.version};}this.version(t, version); const o = this.state.orders.find(o => o.id === t.orderId), up = this.state.tasks.find(u => u.id === t.upstreamId); if (up && (up.status !== '已完成' || !formalArtifact(this.state,up)))
        throw new BusinessFailure('等待上游正式成果审核通过。', 409); if(up&&formalArtifact(this.state,up)?.simulated&&!simulationEnabled(this))throw new BusinessFailure('模拟上游成果仅供联调环境使用。',409); if(action==='save-work'){if(!taskExecutionReady(this.state,t)||typeof notes!=='string'||notes.length>20000)throw new BusinessFailure('当前任务不可保存工作记录。',409);t.workNotes=notes;t.version++;t.updatedAt=new Date(this.now()).toISOString();return {ok:true};} if (action === 'start') {
        if(taskExecutionReady(this.state,t))return {ok:true};
        if(!['未开始','审核退回'].includes(t.status)||!taskAvailable(this.state,t))throw new BusinessFailure('任务尚未具备开始条件，请刷新后重试。',409);
        if(t.stage===0)assertReconstructionInput(this,actor,t);
        if(requireFile&&t.stage>0&&!up&&(!simulationEnabled(this)||this.state.files?.some(f=>f.orderId===o.id&&f.purpose==='order')))throw new BusinessFailure('缺少当前专业工作区需要的上游正式成果。',409);
        if(up){
            const locked=formalArtifact(this.state,up);
            t.inputArtifact=formalReference(locked);
            if(locked.fileId){
                const {row,bytes}=storedFile(this,locked.fileId);
                if(row.sha256!==locked.fileHash||row.orderId!==o.id||row.taskId!==up.id)throw new BusinessFailure('上游成果文件与锁定版本不符。',409);
                if(!locked.simulated&&t.stage===1){assertReconstructionSnapshot(locked);stlModel(bytes);}
                if(!locked.simulated&&t.stage===2)feaSource(this,t);
                if(!locked.simulated&&t.stage===3)printSource(this,t);
            }else if(requireFile&&!locked.simulated)throw new BusinessFailure('上游正式成果文件缺失，请核对后重试。',409);
        }
        const resumed=t.status==='审核退回';
        const at=new Date(this.now()).toISOString();
        t.status='进行中';t.workOpenedAt=taskWorkOpenedAt(this.state,t)||at;
        this.event(actor,o,resumed?'专业任务已继续设计':'专业任务已开始',resumed?'resumed':'started',{taskId:t.id,at});
    }
    else if (action === 'submit') {
        if((artifact?.cadProject||feaRevision!==undefined||printRevision!==undefined)&&(this.state.reviewComments||[]).some(c=>c.taskId===t.id&&c.anchor&&['待修改','审核退回'].includes(c.status)))throw new BusinessFailure('请先逐条处理审核意见并标记已修改。',409);
        if (!taskExecutionReady(this.state,t) || !artifact?.id || !artifact?.version)
            throw new BusinessFailure('当前任务不可提交审核。', 409);
        const nextVersion='V'+String(this.state.artifacts.filter(a=>a.taskId===t.id).length+1).padStart(2,'0');
        let uploaded,cad,reconstructionSnapshot,fea,print;
        if(t.stage===3&&!(artifact.simulate===true&&formalArtifact(this.state,up)?.simulated)){
            if(!Number.isSafeInteger(printRevision)||artifact.version!=='server'||artifact.fileId||artifact.models||artifact.cadProject||artifact.simulate)
                throw new BusinessFailure('请从打印工程提交已切片的方案及打印准备报告。',422);
            if(this.state.artifacts.some(a=>a.id===artifact.id))throw new BusinessFailure('成果提交标识已存在，请刷新后重试。',409);
            ({uploaded,print}=preparePrintResult(this,actor,t,printRevision));
        }else if(t.stage===2&&!(artifact.simulate===true&&formalArtifact(this.state,up)?.simulated)){
            if(feaRevision===undefined)throw new BusinessFailure('请从有限元工程提交已求解的结果与报告。',422);
            if(this.state.artifacts.some(a=>a.id===artifact.id))throw new BusinessFailure('成果提交标识已存在，请刷新后重试。',409);
            ({uploaded,fea}=prepareFeaResult(this,actor,t,feaRevision));
        }else if(t.stage===0&&(requireFile||t.reconstructionModelId)&&artifact.simulate!==true){
            const prepared=prepareReconstructionResult(this,actor,t,artifact,nextVersion,generatedFiles);
            uploaded=prepared.uploaded;reconstructionSnapshot=prepared.snapshot;
        }else if(artifact.cadProject){if(t.stage!==1)throw new BusinessFailure('此提交类型仅用于CAD任务。',422);const prepared=prepareCadResult(this,actor,t,artifact,generatedFiles);uploaded=prepared.uploaded;cad=prepared.cad}else if(artifact.simulate===true){generatedSimulation=createSimulationFile(this,actor,t,artifact.id);uploaded=storedFile(this,generatedSimulation.id)}else if(artifact.fileId){uploaded=storedFile(this,artifact.fileId);if(uploaded.row.taskId!==t.id||uploaded.row.ownerId!==actor.id||uploaded.row.purpose!=='result')throw new BusinessFailure('成果文件不属于当前任务。',403);}else if(requireFile)throw new BusinessFailure('请先上传本次成果文件。',422);
        if(requireFile&&t.stage===1&&!uploaded?.row.simulated&&!cad)throw new BusinessFailure('请从CAD工程确认有效实体后提交。',422);
        if(requireFile&&t.stage===0&&uploaded?.row.type!=='model/stl')throw new BusinessFailure('三维重建成果须为可核验的STL模型，图片或说明不能作为模型提交。',422);
        if(uploaded?.row.simulated&&!simulationEnabled(this))throw new BusinessFailure('模拟成果仅供联调环境使用。',403);
        const resultVersion=uploaded?nextVersion:artifact.version;
        const reviewer=submissionReviewer(this,t,o);if(reviewer)t.reviewerId=reviewer.id;
        const a = { ...reconstructionSnapshot,...(fea?{isFea:true,fea}:{}),...(print?{isPrint:true,print}:{}),...(cad?{cad,cadRequestHash:createHash('sha256').update(JSON.stringify([artifact.cadProject,artifact.objectIds])).digest('hex')}:{}),simulated:!!uploaded?.row.simulated,submissionKind:uploaded?.row.simulated?'simulation':'professional',...(uploaded?.row.simulated?{simulation:copy(uploaded.row.simulation)}:{}),id: artifact.id, version: resultVersion, stage:t.stage, revision:1,submittedTaskVersion:t.version, ...(t.reviewerId?{reviewerId:t.reviewerId}:{}), ...(uploaded?{fileId:uploaded.file.id,fileHash:uploaded.row.sha256,name:uploaded.file.name,format:uploaded.file.name.split('.').at(-1).toUpperCase(),size:uploaded.file.size}:{}), taskId: t.id, orderId: o.id, projectId: t.projectId, reviewStatus: '待审核', source: 'isolated-shared', submittedBy: actor.id, submittedAt: new Date(this.now()).toISOString() };
        if (this.state.artifacts.some(r => r.id === a.id && r.version === a.version))
            throw new BusinessFailure('成果提交快照已存在。', 409);
        this.state.artifacts.push(a);submittedResult={resultId:a.id,resultVersion:a.version,...(a.cad?{cadDelivery:{id:a.id,version:a.version,reviewStatus:a.reviewStatus,locked:false,objects:a.cad.objects}}:{})};
        t.status = '待审核';
        t.review.push({ time: a.submittedAt, actor: actor.name, status: '已提交审核', note: '成果已提交审核', submissionId: a.id,version:a.version });
        this.event(actor, o, '已提交审核', 'review-submit', { taskId: t.id, resultId: a.id, resultVersion: a.version, submissionId:a.id, version:a.version, simulated:a.simulated, submissionKind:a.submissionKind, at:a.submittedAt });
    }
    else
        throw new BusinessFailure('任务操作无效。'); t.version++; t.updatedAt = new Date(this.now()).toISOString();o.updated=t.updatedAt;o.version++;return { ok: true,...(action==='start'?{task:{status:t.status,version:t.version,workOpenedAt:t.workOpenedAt,updatedAt:t.updatedAt}}:{}),...submittedResult }; });}catch(error){discardSimulationFile(this,generatedSimulation);discardGeneratedFiles(this,generatedFiles);throw error} }
}
