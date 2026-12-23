import {assertPrintSnapshot} from './printArchive.mjs';
import {assertFeaSnapshot} from './feaArchive.mjs';
import {taskFeedbackAvailable,resultFeedbackReturned,taskTextReviews} from './reviewFeedback.mjs';
import {randomUUID} from 'node:crypto';
import {resultAccess,reviewerSnapshot,pendingReviewRevision} from './professionalReview.mjs';
import {stlModel} from './files.mjs';
import {cadObjectModel} from './cadResults.mjs';
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const vec=(v)=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7);
function context(service,actor,id,version){
 if(actor?.status!=='approved')fail('无此审核讨论访问权限。',403);
 const file=resultAccess(service,actor,id,version),a=file.artifact,t=service.state.tasks.find(t=>t.id===a.taskId),o=service.state.orders.find(o=>o.id===a.orderId);
 if(!t||!o||t.orderId!==o.id||t.projectId!==o.projectId||a.projectId!==t.projectId)fail('审核对象关联无效。',409);
 const pending=pendingReviewRevision(service.state,t,a);
 const assigned=!!(a.fea||a.print)&&(a.reviewerId===actor.id||pending?.reviewerId===actor.id)&&actor.permissions?.includes('professional:review');
 if(!assigned&&!['doctor','designer'].includes(actor.role))fail('无此审核讨论访问权限。',403);
 const owner=actor.role==='designer'&&!assigned;
 if(owner&&t.assignee!==actor.id)fail('仅本任务设计师可查看讨论。',403);
 const latest=service.state.artifacts.find(a=>a.id===t.review.at(-1)?.submissionId),qualified=(actor.role==='doctor'||assigned)&&actor.permissions?.includes('professional:review')&&reviewerSnapshot(service,actor).artifacts.some(r=>r.id===latest?.id&&r.version===latest?.version);
 const feedbackAvailable=taskFeedbackAvailable(service.state,t);
 const canTalk=t.status!=='已完成'&&(owner?feedbackAvailable:qualified);
 const canResolve=qualified&&canTalk&&(!(a.fea||a.print)||pending?.reviewerId===actor.id);
 return {a,t,o,file,owner,qualified,canResolve,canTalk,feedbackAvailable,canCreate:qualified&&a.id===latest?.id&&a.version===latest?.version&&a.reviewStatus==='待审核'&&t.status==='待审核'&&!a.locked};
}
function anchorFor(service,actor,ctx,input){
 if(ctx.a.print){
  const {plan,result}=assertPrintSnapshot(service,ctx.a)
  if(input?.kind!=='print'||!['model','layer','report'].includes(input.field))
   fail('请在打印模型、分层路径或打印准备报告上选择位置。',422)
  const {field,instanceId,point,layer,camera,target}=input
  const anchor={kind:'print',field}
  if(field==='report'){
   const {page,x,y}=input.reportPoint||{}
   if(!Number.isSafeInteger(page)||page<1||page>result.report.pages||![x,y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))
    fail('请在当前打印准备报告页面内选择位置。',422)
   return {...anchor,reportPoint:{page,x,y}}
  }
  if(field==='model'){
   if(!plan.instances.some(i=>i.id===instanceId))fail('此打印对象不属于当前提交方案。',422)
   anchor.instanceId=instanceId
  }else{
   if(!Number.isSafeInteger(layer)||layer<1||layer>result.stats.layers)fail('打印层号超出当前切片范围。',422)
   anchor.layer=layer
  }
  if(field==='model'||point!==undefined){
   if(!vec(point)||point.some((v,i)=>v< -0.25||v>plan.settings.bed[i]+0.25))fail('请重新选择打印平台内的位置。',422)
   anchor.point=[...point]
  }
  if(camera!==undefined||target!==undefined){
   if(!vec(camera)||!vec(target))fail('无效的打印定位视角。',422)
   anchor.camera=[...camera]
   anchor.target=[...target]
  }
  return anchor
 }
 let analysisObject
 if(ctx.a.fea){
  const {cad,record}=assertFeaSnapshot(service,ctx.a)
  if(input?.kind==='fea'){
   if(!['report','conditions'].includes(input.feaField)||typeof input.feaSection!=='string'||!input.feaSection.trim()||input.feaSection.length>120)
    fail('请选择报告或分析条件中的具体位置。',422)
   const anchor={kind:'fea',feaField:input.feaField,feaSection:input.feaSection.trim()}
   if(input.reportPoint!==undefined){
    const {page,x,y}=input.reportPoint||{}
    if(input.feaField!=='report'||!Number.isSafeInteger(page)||page<1||![x,y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))
     fail('请在报告页面内重新选择建议位置。',422)
    anchor.reportPoint={page,x,y}
   }
   return anchor
  }
  if(input?.kind!=='model'||!['geometry','stress','displacement'].includes(input.feaField)||
    input.objectId!==record.object.objectId||input.objectFileHash!==record.object.fileHash)
    fail('分析对象或结果类型与审核版本不匹配。',422)
  analysisObject=cadObjectModel(service,cad,input.objectId)
 }
 if(input?.kind==='model'){
  if(!analysisObject&&ctx.file.type!=='model/stl')fail('当前成果不支持三维表面标注。',422);
  const object=ctx.a.cad?cadObjectModel(service,ctx.a,input.objectId):analysisObject,model=object?.model||stlModel(ctx.file.bytes),{face,barycentric,camera,target,cameraView}=input;
  if(!Number.isInteger(face)||face<0||face*3+2>=model.indices.length||!vec(barycentric)||barycentric.some(n=>n<0||n>1)||Math.abs(barycentric.reduce((a,b)=>a+b,0)-1)>1e-5||!vec(camera)||!vec(target))fail('标注位置无效，请在模型表面重新选择。',422);
  const point=[0,1,2].map(axis=>barycentric.reduce((sum,weight,j)=>sum+weight*model.positions[model.indices[face*3+j]*3+axis],0));
  if(cameraView&&(!['orthographic','perspective'].includes(cameraView.projection)||!Number.isFinite(cameraView.zoom)||cameraView.zoom<=0||cameraView.zoom>100||cameraView.frustumHeight!==undefined&&(!Number.isFinite(cameraView.frustumHeight)||cameraView.frustumHeight<=0||cameraView.frustumHeight>1e7)||cameraView.up&&!vec(cameraView.up)))fail('标注视角无效。',422);
  return {kind:'model',...(analysisObject?{feaField:input.feaField}:{}),face,barycentric:[...barycentric],point,camera:[...camera],target:[...target],...(object?{objectId:input.objectId,objectFileHash:object.fileHash}:{}),...(cameraView?{cameraView:structuredClone(cameraView)}:{})};
 }
 if(input?.kind==='slice'){
  const index=service.imaging?.snapshot(actor,ctx.o.id,ctx.t.id),s=index?.series.find(s=>s.id===input.seriesId);
  if(!s||index.id!==input.assetId||!s.usable||![0,1,2].includes(input.axis)||!vec(input.voxel)||!input.voxel.every((n,i)=>Number.isInteger(n)&&n>=0&&n<[s.x,s.y,s.z][i])||!Number.isFinite(input.center)||!Number.isFinite(input.width)||input.width<1||input.width>1e6)fail('影像或切片定位已失效，请重新选择。',422);
  return {kind:'slice',assetId:index.id,seriesId:s.id,axis:input.axis,voxel:[...input.voxel],center:input.center,width:input.width};
 }
 fail('请先在模型或影像上选择建议位置。',422);
}
export function reviewCollaboration(service,actor,{resultId,version}){
 const identities=service.directoryProvider().reviewIdentities||[];
 const participant=id=>identities.find(a=>a.id===id);
 const repliesFor=rows=>structuredClone(rows).sort((a,b)=>(Date.parse(a.time)||0)-(Date.parse(b.time)||0)).map(row=>{const account=participant(row.authorId);return {...row,avatar:account?.avatar||undefined,role:['doctor','designer','reviewer'].includes(row.role)?row.role:'unknown'}});
 const ctx=context(service,actor,resultId,version),visible=new Map([[ctx.a.id+':'+ctx.a.version,ctx]]);
 // Formal review text belongs to audit history, never to the lettered spatial issue list.
 const rows=(service.state.reviewComments||[]).filter(c=>c.anchor&&!c.reviewEventId&&c.taskId===ctx.t.id&&c.orderId===ctx.o.id&&c.projectId===ctx.t.projectId&&(!ctx.owner||ctx.feedbackAvailable&&resultFeedbackReturned(service.state,c.taskId,c.resultId,c.resultVersion))).flatMap(c=>{
  const key=c.resultId+':'+c.resultVersion;let access=visible.get(key);
  if(!access){try{access=context(service,actor,c.resultId,c.resultVersion);visible.set(key,access)}catch{return []}}
  const released=resultFeedbackReturned(service.state,c.taskId,c.resultId,c.resultVersion);
  return [{id:c.id,taskId:c.taskId,resultId:c.resultId,resultVersion:c.resultVersion,revision:c.revision,round:c.round,version:c.resultVersion,author:c.author,authorId:c.authorId,authorRole:c.authorRole||participant(c.authorId)?.role||'unknown',time:c.at,title:c.title,content:c.content,status:c.status,submitted:ctx.t.status==='待审核',unread:!c.reads?.[actor.id]||Date.parse(c.reads[actor.id])<Date.parse(c.updatedAt),view:c.anchor?.kind==='slice'?['Axial','Coronal','Sagittal'][c.anchor.axis]:'3D View',seriesId:c.anchor?.kind==='slice'?c.anchor.assetId+':'+c.anchor.seriesId:'',position:{x:50,y:50},...(c.anchor?{anchor:structuredClone(c.anchor)}:{}),reviewEventId:c.reviewEventId,released,replies:released?repliesFor(c.replies):[],canReply:released&&access.canTalk,canMarkModified:ctx.owner&&access.canTalk&&['审核退回','进行中'].includes(ctx.t.status)&&['待修改','审核退回'].includes(c.status),canResolve:access.canResolve&&c.status==='已修改 · 待复核'}];
 }).sort((a,b)=>Number(!!b.anchor)-Number(!!a.anchor)||(Date.parse(a.time)||0)-(Date.parse(b.time)||0));
 const textReviews=taskTextReviews(service.state,ctx.t).filter(r=>{try{resultAccess(service,actor,r.submissionId,r.version);return true}catch{return false}});
 return {result:{id:ctx.a.id,version:ctx.a.version,taskId:ctx.t.id,name:ctx.a.name,stage:ctx.t.stage,reviewStatus:ctx.a.reviewStatus},canCreate:ctx.canCreate,canView:!ctx.owner||ctx.feedbackAvailable,textReviews,comments:rows,asOf:new Date(service.now()).toISOString()};
}
export function reviewCommentCommand(service,actor,input){
 const result=service.transaction(()=>{
  const ctx=context(service,actor,input.resultId,input.version),now=new Date(service.now()).toISOString(),rows=service.state.reviewComments||=[];
  if(ctx.owner&&!ctx.feedbackAvailable)fail('医生尚未退回本轮成果，审核意见暂不可查看。',403);
  if(input.action==='create'){
   if(!ctx.canCreate)fail('当前成果不可添加审核建议，请刷新核对审核资格和版本。',403);
   if(typeof input.requestId!=='string'||input.requestId.length>100||!input.requestId)fail('请求标识无效。',422);
   const duplicate=rows.find(c=>c.authorId===actor.id&&c.requestId===input.requestId);if(duplicate){if(duplicate.resultId!==ctx.a.id||duplicate.resultVersion!==ctx.a.version)fail('请求与成果版本不匹配。',409);return {id:duplicate.id}};
   const content=typeof input.content==='string'?input.content.trim():'';if(!content||content.length>1000)fail('请填写1000字以内的修改建议。',422);
   const anchor=anchorFor(service,actor,ctx,input.anchor),row={id:randomUUID(),requestId:input.requestId,orderId:ctx.o.id,projectId:ctx.t.projectId,taskId:ctx.t.id,resultId:ctx.a.id,resultVersion:ctx.a.version,fileHash:ctx.a.fileHash,round:Number(ctx.a.version.replace(/\D/g,''))||1,authorId:actor.id,author:actor.name,authorRole:actor.role==='doctor'?'doctor':'reviewer',at:now,updatedAt:now,title:content.split('\n')[0].slice(0,80),content,status:'待修改',revision:1,anchor,replies:[],reads:{[actor.id]:now}};
   (service.state.reviewComments||=[]).push(row);service.event(actor,ctx.o,actor.role==='doctor'?'医生添加修改建议':'专业审核人添加修改建议','review-comment-added',{taskId:ctx.t.id,resultId:ctx.a.id,resultVersion:ctx.a.version,commentId:row.id,reason:content});return {id:row.id};
  }
  const row=rows.find(c=>c.anchor&&!c.reviewEventId&&c.id===input.id&&c.taskId===ctx.t.id&&c.resultId===ctx.a.id&&c.resultVersion===ctx.a.version&&c.fileHash===ctx.a.fileHash);if(!row)fail('定位建议不存在或成果版本不匹配。',404);
  const released=resultFeedbackReturned(service.state,ctx.t.id,ctx.a.id,ctx.a.version);
  if(ctx.owner&&!released)fail('医生尚未退回该意见，暂不可查看。',403);
  if(input.action==='reply'&&!released)fail('该意见尚未提交审核退回，暂不可讨论。',403);
  if(input.action==='read'){row.reads||={};row.reads[actor.id]=now;return {id:row.id};}
  if(!ctx.canTalk)fail('当前成果讨论已只读。',403);
  if(input.action==='reply'){
   if(typeof input.requestId!=='string'||!input.requestId||input.requestId.length>100)fail('请求标识无效。',422);
   if(row.replies.some(m=>m.authorId===actor.id&&m.requestId===input.requestId))return {id:row.id};
   const content=typeof input.content==='string'?input.content.trim():'';if(!content||content.length>1000)fail('请填写1000字以内的回复。',422);
   row.replies.push({id:randomUUID(),requestId:input.requestId,authorId:actor.id,author:actor.name,role:ctx.owner?'designer':actor.role==='doctor'?'doctor':'reviewer',time:now,content});
   service.event(actor,ctx.o,'审核建议收到回复','review-comment-replied',{taskId:ctx.t.id,resultId:ctx.a.id,resultVersion:ctx.a.version,commentId:row.id,reason:content});
  }else{
   if(row.revision!==input.revision)fail('建议已有更新，请刷新后重试。',409);
   if(input.action==='modified'){
    if(!ctx.owner||ctx.t.status!=='进行中'||!['待修改','审核退回'].includes(row.status))fail('当前不能标记修改，请核对任务状态。',403);
    row.status='已修改 · 待复核';
   }else if(input.action==='resolve'){
    if(!ctx.canResolve||row.status!=='已修改 · 待复核')fail('当前不能确认此项修改。',403);row.status='审核通过';
   }else fail('操作不存在。',422);
   service.event(actor,ctx.o,input.action==='modified'?'设计师标记建议已修改':actor.role==='doctor'?'医生确认此项修改':'专业审核人确认此项修改','review-comment-'+input.action,{taskId:ctx.t.id,resultId:ctx.a.id,resultVersion:ctx.a.version,commentId:row.id});
  }
  row.updatedAt=now;row.revision++;row.reads||={};row.reads[actor.id]=now;return {id:row.id};
 });
 return {...result,...reviewCollaboration(service,actor,{resultId:input.resultId,version:input.version})};
}
