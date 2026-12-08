import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateRawSync} from 'node:zlib';
import {taskRemaining,taskUpstreamReady} from '../src/projects/taskRemaining.mjs';
import {orderWorkbook} from '../server/admin/orderExport.mjs';
import {tableWorkbook} from '../server/admin/assetExport.mjs';
import {activateDownstreamTasks} from '../server/unified/taskActivation.mjs';
import {formalArtifact} from '../server/unified/formalResults.mjs';

const now=Date.parse('2026-12-08T12:00:00+08:00');
const task={status:'未开始',deadline:'2026-12-08',sharedBusiness:true,orderAssignmentReady:true};
test('countdown distinguishes assignment, upstream approval and actionable work across all four stages',()=>{
 for(const taskType of ['三维重建','CAD 设计','有限元分析','3D 打印']){
  const root={...task,taskType},blocked={...root,upstreamTaskId:'upstream',upstreamApproved:false};
  assert.match(taskRemaining(root,now).text,/^剩余/);
  assert.deepEqual(taskRemaining(blocked,now),{text:'等待上游',tone:'default',remaining:null});
  assert.equal(taskRemaining({...blocked,orderAssignmentReady:false},now).text,'等待分配');
  assert.match(taskRemaining({...blocked,upstreamApproved:true},now).text,/^剩余/,'an upstream ID does not itself lock work');
  for(const status of ['进行中','审核退回'])assert.match(taskRemaining({...blocked,status,orderAssignmentReady:false,upstreamApproved:undefined},now).text,/^剩余/);
  assert.equal(taskRemaining({...blocked,status:'待审核'},now).text,'等待审核');
  assert.equal(taskRemaining({...blocked,status:'已完成'},now).text,'-');
  assert.equal(taskRemaining({...root,deadline:''},now).text,'-');
 }
});
test('legacy CAD requires the actual approved upstream model and display never mutates facts',()=>{
 const cad={...task,sharedBusiness:false,taskType:'CAD 设计',upstreamTaskId:'recon'},recon={id:'recon',status:'已完成'};
 const before=structuredClone([cad,recon]);assert.equal(taskRemaining(cad,now,[recon]).text,'等待上游');
 assert.deepEqual([cad,recon],before);assert.equal(taskUpstreamReady(cad,[{...recon,approvedModel:{id:'formal'}}]),true);
 assert.equal(taskUpstreamReady(cad,[{...recon,status:'待审核',approvedModel:{id:'formal'}}]),false);
 assert.equal(taskRemaining({...cad,status:'进行中'},now,[]).tone,'error');
});
test('official locked approval automatically releases the next countdown without changing dates or audit facts',()=>{
 const stages=['三维重建','CAD 设计','有限元分析','3D 打印'];
 const state={orders:[{id:'o',projectId:'p',status:'处理中'}],projects:[],events:[],files:[],artifacts:[],tasks:stages.map((taskType,i)=>({id:'t'+i,orderId:'o',projectId:'p',stage:i,taskType,assignee:'e',status:i?'未开始':'进行中',upstreamId:i?'t'+(i-1):null,plannedDate:'2026-12-08',version:1}))};
 const view=t=>({...task,...t,deadline:t.plannedDate,upstreamTaskId:t.upstreamId,upstreamApproved:!!formalArtifact(state,state.tasks.find(u=>u.id===t.upstreamId))});
 for(let i=0;i<3;i++){
  const up=state.tasks[i],down=state.tasks[i+1];assert.equal(taskRemaining(view(down),now).text,'等待上游');
  up.status='已完成';up.approvedModel={id:'r'+i,version:'V01'};
  state.artifacts.push({id:'r'+i,version:'V01',taskId:up.id,projectId:'p',orderId:'o',stage:i,reviewStatus:'审核通过',locked:true,lockedAt:'2026-12-08T04:00:00Z'});
  assert.deepEqual(activateDownstreamTasks(state,up,'2026-12-08T04:00:00Z'),[down.id]);
  assert.match(taskRemaining(view(down),now).text,/^剩余/);assert.equal(down.plannedDate,'2026-12-08');
 }
 assert.deepEqual(state.events,[]);
});
function parts(bytes){const result=new Map();let offset=0;while(bytes.readUInt32LE(offset)===0x04034b50){const method=bytes.readUInt16LE(offset+8),size=bytes.readUInt32LE(offset+18),length=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),name=bytes.subarray(offset+30,offset+30+length).toString(),start=offset+30+length+extra,data=bytes.subarray(start,start+size);result.set(name,(method===8?inflateRawSync(data):data).toString());offset=start+size}return result}
const cell=(xml,ref)=>xml.match(new RegExp(`<c r="${ref}"[^>]*>[\\s\\S]*?</c>`))?.[0];
test('order report K/L/M are numeric datetime/date cells, calendar dates stay integer in every requesting timezone',()=>{
 const base={id:'o',businessNo:'CV-2026-0001',name:'体外支具',requestedStages:[0],status:'处理中',created:'2026-12-07T20:30:00Z',requestedDueDate:'2026-12-09',confirmedDeliveryDate:'2026-12-10',patientName:'患者甲'};
 const orders=[base,{...base,id:'pending',status:'待审核'},{...base,id:'missing',created:'-',requestedDueDate:'',confirmedDeliveryDate:''},{...base,id:'cancelled',status:'已取消'}],data={orders,people:[],hospitals:[],doctors:[]};
 const before=structuredClone(data),serial=day=>Date.parse(day+'T00:00:00Z')/86400000+25569;
 for(const timeZone of ['Asia/Shanghai','UTC','America/Los_Angeles']){
  const archive=parts(orderWorkbook(orders,data,{at:now,filters:{},actor:{name:'管理员'},timeZone})),xml=archive.get('xl/worksheets/sheet1.xml'),styles=archive.get('xl/styles.xml');
  for(const [ref,day]of [['L4','2026-12-09'],['M4','2026-12-10']])assert.equal(cell(xml,ref),`<c r="${ref}" s="4"><v>${serial(day)}</v></c>`);
  assert.match(cell(xml,'K4'),/^<c r="K4" s="3"><v>\d+(\.\d+)?<\/v><\/c>$/);
  const n=Number(cell(xml,'K4').match(/<v>(.*?)<\/v>/)[1]);assert.equal(Math.floor(n),serial(timeZone==='Asia/Shanghai'?'2026-12-08':'2026-12-07'));
  for(const ref of ['M5','K6','L6','M6','M7'])assert.match(cell(xml,ref),/t="inlineStr"/);
  assert.match(cell(xml,'M5'),/待排期/);assert.match(cell(xml,'M7'),/>-</);
  assert.match(styles,/numFmtId="164" formatCode="yyyy-mm-dd hh:mm"/);assert.match(styles,/numFmtId="165" formatCode="yyyy-mm-dd"/);
  assert.match(xml,/<dimension ref="A1:M7"/);assert.match(xml,/<autoFilter ref="A3:M7"/);assert(!xml.includes('患者甲'));assert(xml.includes('患**'));
 }
 assert.deepEqual(data,before);
});
test('shared workbook retains datetime/text callers and invalid date-only placeholders without rollover or formulas',()=>{
 const archive=parts(tableWorkbook([{title:'日期边界',headers:['日期时间','仅日期','普通文本'],widths:[24,24,24],dateColumns:[0],dateOnlyColumns:[1],rows:[['2026-12-08T03:15:00Z','2026-12-08','2026-12-08'],['-','2026-02-30','=1+1'],['待排期','待排期','-'],['','2028-02-29','']]}],{scope:'测试',timeZone:'Asia/Shanghai'})),xml=archive.get('xl/worksheets/sheet1.xml');
 assert.match(cell(xml,'A4'),/s="3"><v>/);assert.match(cell(xml,'B4'),/s="4"><v>\d+<\/v>/);assert.match(cell(xml,'C4'),/t="inlineStr"/);
 assert.match(cell(xml,'B5'),/t="inlineStr"/);assert.match(cell(xml,'B5'),/2026-02-30/);assert.match(cell(xml,'B6'),/待排期/);assert.match(cell(xml,'B7'),/s="4"><v>\d+<\/v>/);assert(!xml.includes('<f>'));
 const plain=parts(tableWorkbook([{title:'普通报表',headers:['文本'],widths:[20],rows:[['保持文本']]}],{scope:'兼容'}));assert.match(plain.get('xl/worksheets/sheet1.xml'),/保持文本/);
});
