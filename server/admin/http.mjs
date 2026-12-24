import {getExecution,executionCommand,savePrinter} from '../unified/printExecution.mjs';
import {printProject,printFile,printSave,printRun,printSubmit,printCancel,printDevice} from '../unified/print.mjs';
import {localFea} from '../unified/feaLocal.mjs';
import {feaProject,feaFile,feaStatus,feaCase,feaSave,feaRun,feaCancel} from '../unified/fea.mjs';
import {reviewCollaboration,reviewCommentCommand} from '../unified/reviewCollaboration.mjs';
import {reconstructionModel,submitReconstruction,saveReconstructionAnnotations} from '../unified/reconstruction.mjs';
import {deriveImages} from '../unified/deriveImages.mjs';
import {reconstructionProjectCommand,reconstructionService} from '../unified/reconstructionProjects.mjs';
import {reconstructionMask} from '../unified/reconstructionMasks.mjs';
import {generateReconstruction,reconstructionStatus} from '../unified/reconstructionJobs.mjs';
import {taskInputPreview} from '../unified/taskInput.mjs';
import {imagingHttp} from '../imaging/http.mjs';
import {uploadBusinessFile,orderFile,sourceAttachment} from '../unified/files.mjs';
import {reviewerSnapshot,reviewResult,resultAccess,resultPreview} from '../unified/professionalReview.mjs';
import {leaderActor,leaderSnapshot,leaderCommand} from '../leader/service.mjs';
import {isBusinessLeader,isAdministrator} from '../../src/auth/memberAccess.mjs';
import {adminResultPreview} from './resultPreview.mjs';
import {renderDoctorPreview} from '../doctor-preview.mjs';
import {AdminFailure} from './service.mjs';
import {salesTeamSnapshot} from './salesTeam.mjs';
import {managementActor} from './memberAccess.mjs';
import {createHash} from 'node:crypto';
import {doctorSnapshot,configureDoctorAccess,configureCaseGrant,createAssistance,confirmAssistance,assistanceTargets,assistancePreview,assistanceFile,reportPreview,resultDocumentPreview} from '../doctor/service.mjs';
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function adminHandler(auth,admin,{origin}) {
 const handler=async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
  try{
   if(process.env.NODE_ENV==='production'||auth.mode!=='local'||!auth.demoMode)throw new AdminFailure('接口不存在。',404);
   if(req.headers.origin&&req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')throw new AdminFailure('请求来源不允许。',403);
   if(req.method!=='GET'&&(req.headers.origin!==origin||req.headers['x-clinivol-request']!=='1'))throw new AdminFailure('安全校验失败。',403);
   const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('cv_auth_device='))?.slice(15);
   if(!token)throw new AdminFailure('请先登录。',401);
   let actor=auth.require(auth.device(token));const url=new URL(req.url,origin);
   if(url.pathname.startsWith('/api/admin/business/')){
    const action=url.pathname.slice('/api/admin/business/'.length);let body={};
    const fileActor=isBusinessLeader(actor)&&!isAdministrator(actor)?leaderActor(admin,actor):actor;
    if(action.startsWith('reconstruction-project-')){
      res.end(JSON.stringify(await reconstructionProjectCommand(admin.shared,actor,action,req)));return;
    }
    const imagingSource=req.method==='GET'&&['imaging','imaging-plane','imaging-volume-preview'].includes(action)
      ?reconstructionService(admin.shared,actor,url.searchParams.get('orderId')):admin.shared;
    if(await imagingHttp(imagingSource,imagingSource===admin.shared?fileActor:actor,action,req,res,url))return;
    if(req.method==='POST'&&(action.startsWith('print-')||action.startsWith('fea-')||action==='project-name-command'))req.setEncoding?.('utf8');
    if(req.method==='POST'){let raw='',size=0;for await(const chunk of req){size+=Buffer.byteLength(chunk);raw+=chunk;if(size>(action==='fea-local-import'?134:action==='fea-local-save'?32:['doctor-upload','order-upload','result-upload','cad-submit','reconstruction-mask'].includes(action)?29:2)*1024*1024)throw new AdminFailure('请求内容过大。',413)}try{body=JSON.parse(raw)}catch{throw new AdminFailure('请求格式不正确。')}}
    let result;
    const workspace=()=>reconstructionService(admin.shared,actor,req.method==='GET'?url.searchParams.get('taskId'):body.taskId);
    const authentication={authenticationEventId:auth.audit.filter(e=>e.accountId===actor.id&&e.deviceId===auth.device(token).id&&['login','scan-confirmed'].includes(e.type)).at(-1)?.id||null,sessionReference:createHash('sha256').update(token).digest('hex')};
    if(req.method==='GET'&&action==='leader')result=leaderSnapshot(admin,actor);
    else if(req.method==='POST'&&action==='leader-command')result=leaderCommand(admin,actor,body);
    else if(req.method==='GET'&&action==='sales')result=admin.shared.salesSnapshot(actor);
    else if(req.method==='GET'&&action==='sales-team')result=salesTeamSnapshot(admin,actor);
    else if(req.method==='GET'&&action==='directory')result={...admin.institutions.salesSnapshot(actor),projectNames:admin.projectNames.list(actor).items};
    else if(req.method==='GET'&&action==='project-names')result=admin.projectNames.list(actor);
    else if(req.method==='POST'&&action==='project-name-command')result=admin.projectNames.command(actor,body);
    else if(req.method==='GET'&&action==='fea-materials')result=admin.projectNames.listMaterials(actor);
    else if(req.method==='POST'&&action==='fea-material-command')result=admin.projectNames.materialCommand(actor,body);
    else if(req.method==='POST'&&action==='doctor-upload')result=admin.institutions.upload(actor,body);
    else if(req.method==='GET'&&action==='doctor-file'){const file=admin.institutions.file(actor,url.searchParams.get('id'));const rendered=await renderDoctorPreview(file.bytes,file.type,Number(url.searchParams.get('page')||1));res.setHeader('X-Preview-Pages',String(rendered.pages));res.setHeader('Content-Type','image/png');res.setHeader('X-Content-Type-Options','nosniff');res.end(rendered.bytes);return;}
    else if(req.method==='POST'&&action==='doctor-save')result=admin.institutions.saveDoctor(actor,body);
    else if(req.method==='POST'&&['order-upload','result-upload'].includes(action))result=uploadBusinessFile(admin.shared,actor,body);
    else if(req.method==='GET'&&['order-file','task-file','result-file'].includes(action)){const fileActor=isBusinessLeader(actor)&&!isAdministrator(actor)?leaderActor(admin,actor):actor;const r=action==='order-file'?orderFile(admin.shared,fileActor,url.searchParams.get('id')):action==='task-file'?sourceAttachment(admin.shared,fileActor,url.searchParams.get('orderId'),url.searchParams.get('fileId')):resultAccess(admin.shared,fileActor,url.searchParams.get('resultId'),url.searchParams.get('version'));res.setHeader('Content-Type',r.type);res.setHeader('Content-Disposition','inline');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; sandbox");res.end(Buffer.from(r.bytes));return;}
    else if(req.method==='GET'&&action==='result-preview')result=resultPreview(admin.shared,isBusinessLeader(actor)&&!isAdministrator(actor)?leaderActor(admin,actor):actor,url.searchParams.get('resultId'),url.searchParams.get('version'));
    else if(req.method==='GET'&&action==='reconstruction-model')result=reconstructionModel(workspace(),actor,url.searchParams.get('taskId'),url.searchParams.get('fileId'));
    else if(req.method==='GET'&&action==='reconstruction-status')result=reconstructionStatus(workspace(),actor,url.searchParams.get('taskId'),url.searchParams.get('seriesId'));
    else if(req.method==='POST'&&action==='reconstruction-annotations')result=saveReconstructionAnnotations(workspace(),actor,body);
    else if(req.method==='POST'&&action==='reconstruction-derive')result=await deriveImages(workspace(),actor,body);
    else if(req.method==='POST'&&action==='reconstruction-mask'){
     const controller=new AbortController()
     const cancel=()=>controller.abort()
     if(body.mode==='preview'||body.mode==='read')res.once('close',cancel)
     try{result=await reconstructionMask(workspace(),actor,body,controller.signal)}
     finally{res.off('close',cancel)}
    }
    else if(req.method==='POST'&&action==='reconstruction-generate')result=generateReconstruction(workspace(),actor,body);
    else if(req.method==='GET'&&action==='task-input-preview')result=taskInputPreview(admin.shared,actor,url.searchParams.get('taskId'));
    else if(action.startsWith('fea-local-')&&action!=='fea-local-file'){
      const project=localFea(admin.shared,actor,req.method,action,req.method==='GET'?Object.fromEntries(url.searchParams):body);
      // The workspace requests geometry once, on open or refresh.
      result=action==='fea-local-import'?{taskId:project.taskId}:project;
    }
    else if(req.method==='GET'&&action==='print-execution')result=getExecution(admin.shared,actor,url.searchParams.get('taskId'));
    else if(req.method==='POST'&&action==='print-printer')result=savePrinter(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='print-execution')result=await executionCommand(admin.shared,actor,body);
    else if(req.method==='GET'&&action==='print-project')result=printProject(admin.shared,actor,Object.fromEntries(url.searchParams));
    else if(req.method==='POST'&&action==='print-save')result=printSave(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='print-run')result=printRun(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='print-submit')result=printSubmit(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='print-cancel')result=printCancel(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='print-device')result=printDevice(admin.shared,actor,body);
    else if(req.method==='GET'&&action==='fea-project')result=feaProject(admin.shared,actor,Object.fromEntries(url.searchParams));
    else if(req.method==='GET'&&action==='fea-status')result=feaStatus(admin.shared,actor,Object.fromEntries(url.searchParams));
    else if(req.method==='GET'&&(action==='fea-file'||action==='fea-local-file'||action==='print-file')){
      const query=Object.fromEntries(url.searchParams);
      const file=action==='print-file'?printFile(admin.shared,actor,query):action==='fea-local-file'?localFea(admin.shared,actor,req.method,action,query):feaFile(admin.shared,actor,query);
      res.setHeader('Content-Type',file.type);
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Disposition',(file.type==='application/pdf'?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(file.file.name));
      res.end(file.bytes);return;
    }
    else if(req.method==='POST'&&action==='fea-case')result=feaCase(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='fea-save')result=feaSave(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='fea-run')result=feaRun(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='fea-cancel')result=feaCancel(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='fea-submit')result=admin.shared.taskCommand(actor,{...body,action:'submit'},{requireFile:true,feaRevision:body.revision??null});
    else if(req.method==='POST'&&action==='reconstruction-submit')result=submitReconstruction(admin.shared,actor,body);
    else if(req.method==='GET'&&action==='review-collaboration')result=reviewCollaboration(admin.shared,actor,{resultId:url.searchParams.get('resultId'),version:url.searchParams.get('version')});
    else if(req.method==='POST'&&action==='review-comment')result=reviewCommentCommand(admin.shared,actor,body);
    else if(req.method==='GET'&&action==='reviewer')result=reviewerSnapshot(admin.shared,actor);
    else if(req.method==='POST'&&action==='review-result')result=reviewResult(admin.shared,actor,body,authentication);
    else if(req.method==='GET'&&action==='doctor-desk')result=doctorSnapshot(admin.shared,actor);
    else if(req.method==='POST'&&action==='doctor-access')result=configureDoctorAccess(admin,actor,body);
    else if(req.method==='POST'&&action==='doctor-case-grant')result=configureCaseGrant(admin,actor,body);
    else if(req.method==='POST'&&action==='review-assistance-create')result=createAssistance(admin.shared,actor,body);
    else if(req.method==='POST'&&action==='review-assistance-confirm')result=confirmAssistance(admin.shared,actor,body,authentication);
    else if(req.method==='GET'&&action==='review-assistance-targets')result=assistanceTargets(admin.shared,actor,url.searchParams.get('orderId'));
    else if(req.method==='GET'&&action==='review-assistance-preview')result=assistancePreview(admin.shared,actor,url.searchParams.get('assistanceId'));
    else if(req.method==='GET'&&action==='review-assistance-file'){const r=assistanceFile(admin.shared,actor,url.searchParams.get('assistanceId'));res.setHeader('Content-Type',r.type);res.setHeader('Content-Disposition','inline');res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");res.end(r.bytes);return;}
    else if(req.method==='GET'&&action==='doctor-report-preview'){const r=await reportPreview(admin.shared,actor,url.searchParams.get('orderId'),url.searchParams.get('fileId'),Number(url.searchParams.get('page')||1));res.setHeader('Content-Type','image/png');res.setHeader('X-Preview-Pages',String(r.pages));res.end(r.bytes);return;}
    else if(req.method==='GET'&&action==='doctor-result-document'){const r=await resultDocumentPreview(admin.shared,actor,url.searchParams);res.setHeader('Content-Type','image/png');res.setHeader('X-Preview-Pages',String(r.pages));res.end(r.bytes);return;}
    else if(req.method==='GET'&&action==='designer')result=admin.shared.designerSnapshot(actor);
    else if(req.method==='POST'&&action==='save')result=admin.shared.save(actor,body);
    else if(req.method==='POST'&&action==='submit')result=admin.receiveOrder(actor,body);
    else if(req.method==='POST'&&action==='delete')result=admin.shared.remove(actor,body);
    else if(req.method==='POST'&&action==='cad-submit')result=admin.shared.taskCommand(actor,{...body,action:'submit'},{requireFile:true});
    else if(req.method==='POST'&&action==='task')result=admin.shared.taskCommand(actor,body,{requireFile:true});
    else throw new AdminFailure('接口不存在。',404);
    res.end(JSON.stringify(result));return;
   }
   if(isBusinessLeader(actor)&&!isAdministrator(actor)){
    actor=leaderActor(admin,actor);
    if(req.method==='GET'&&url.pathname==='/api/admin/state')throw new AdminFailure('请通过业务组长工作台查看本人负责业务。',403);
    if(req.method==='POST'&&url.pathname==='/api/admin/command')throw new AdminFailure('请通过业务组长工作台提交操作。',403);
   }else actor=managementActor(admin,actor);
   if(req.method==='GET'&&url.pathname==='/api/admin/state'){res.end(JSON.stringify(admin.snapshot(actor)));return}
   if(req.method==='GET'&&url.pathname==='/api/admin/result-preview'){res.end(JSON.stringify(adminResultPreview(admin,actor,url.searchParams.get('resultId'),url.searchParams.get('resultVersion'))));return}
   if(req.method==='GET'&&url.pathname==='/api/admin/order-attachment'){
    if(actor.role==='leader'){admin.shared.reload();admin.shared.order(actor,url.searchParams.get('orderId'));}
    if(await imagingHttp(admin.shared,actor,'task-file',req,res,url))return;
    const result=admin.orderAttachment(actor,url.searchParams.get('orderId'),url.searchParams.get('fileId'));
    res.setHeader('Content-Type',result.type);res.setHeader('Content-Disposition','inline');res.setHeader('X-Content-Type-Options','nosniff');
    res.end(Buffer.from(result.bytes));return;
   }
   if(req.method==='GET'&&url.pathname.startsWith('/api/admin/preview/')){
    const id=decodeURIComponent(url.pathname.slice('/api/admin/preview/'.length));if(admin.institutions.snapshot().doctors.some(d=>d.materials?.some(m=>m.id===id))){const file=admin.institutions.file(actor,id),rendered=await renderDoctorPreview(file.bytes,file.type,Number(url.searchParams.get('page')||1));res.setHeader('X-Preview-Pages',String(rendered.pages));res.setHeader('Content-Type','image/png');res.setHeader('X-Content-Type-Options','nosniff');res.end(rendered.bytes);return;}const file=admin.preview(actor,id);res.setHeader('Content-Type','image/svg+xml; charset=utf-8');res.setHeader('Content-Disposition','inline');res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; sandbox");res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="480" viewBox="0 0 720 480"><rect width="720" height="480" fill="white"/><g fill="#333" font-family="sans-serif"><text x="56" y="88" font-size="28">隔离合成资质资料</text><text x="56" y="150" font-size="20">${escape(file.name)}</text><text x="56" y="200" font-size="18">提交来源：${escape(file.submittedBy)}</text><text x="56" y="250" font-size="18">仅用于本地审核交互，不含真实身份证或执业证件。</text></g></svg>`);return;
   }
   if(req.method==='POST'&&url.pathname==='/api/admin/command'){
    let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>32768)throw new AdminFailure('请求内容过大。',413)}let body;try{body=JSON.parse(text)}catch{throw new AdminFailure('请求格式不正确。')};const result=admin.command(actor,body);if(result.file){res.setHeader('Content-Type',result.mime);res.setHeader('Content-Disposition','attachment; filename="'+result.filename+'"');res.setHeader('X-Content-Type-Options','nosniff');res.end(result.file);return}res.end(JSON.stringify(result));return
   }
   throw new AdminFailure('接口不存在。',404)
  }catch(error){if(res.headersSent){res.destroy();return;}res.statusCode=error.status||500;res.end(JSON.stringify({error:error.status?error.message:'管理服务暂不可用，请重试。',...(error.code?{code:error.code}:{})}))}
 };
 handler.close=()=>admin.shared.imaging?.close();
 return handler;
}
