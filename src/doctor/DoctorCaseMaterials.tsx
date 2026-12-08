import {useEffect,useState} from 'react';
import {Button,Empty,Select,Tabs} from 'tdesign-react';
import {AdminTable} from '../admin/AdminTable';
import {DoctorResultViewer} from './DoctorResultViewer';
import {DoctorReportPreview} from './DoctorReportPreview';
import {DoctorMpr} from './DoctorMpr';
import {doctorResultKey,doctorStageResult,doctorStages} from './model';
import {doctorStamp} from './orderPresentation';
import type {DoctorArtifact,DoctorCase,DoctorResultRef} from './model';
const {TabPanel}=Tabs;
const isModel=(a:DoctorArtifact)=>/\.stl$/i.test(a.name);
export type DoctorResultFocus=DoctorResultRef&{request:number};
export function DoctorCaseMaterials({order,artifacts,selectedResult,assistanceId,focusResult}:{order:DoctorCase;artifacts:DoctorArtifact[];selectedResult?:DoctorArtifact;assistanceId?:string;focusResult?:DoctorResultFocus}){
 const [mode,setMode]=useState(selectedResult&&!isModel(selectedResult)?'reports':'model');
 const [selected,setSelected]=useState(selectedResult?doctorResultKey(selectedResult):'');
 const [reportKey,setReportKey]=useState(selectedResult&&!isModel(selectedResult)?'result:'+doctorResultKey(selectedResult):'');
 const permitted=(order.stageSummaries||[]).flatMap(s=>[doctorStageResult(artifacts,order,s,s.formalResult),doctorStageResult(artifacts,order,s,s.currentResult)]).filter((a):a is DoctorArtifact=>!!a);
 const results=[...new Map([...(selectedResult?[selectedResult]:[]),...permitted].map(a=>[doctorResultKey(a),a])).values()];
 const models=results.filter(isModel),model=models.find(a=>doctorResultKey(a)===selected)||models[0];
 const documents=results.filter(a=>!isModel(a));
 useEffect(()=>{
  if(!focusResult)return;
  const target=results.find(a=>doctorResultKey(a)===doctorResultKey(focusResult));if(!target)return;
  if(isModel(target)){setSelected(doctorResultKey(target));setMode('model')}
  else{setReportKey('result:'+doctorResultKey(target));setMode('reports')}
 },[focusResult?.id,focusResult?.version,focusResult?.request]);
 const reports=order.materials.filter(f=>!(/\.(dcm|dicom|nii|nii\.gz|zip)$/i.test(f.name)||f.category==='imaging'));
 const label=(a:DoctorArtifact)=>doctorStages[a.stage];
 const rows=[...reports.map(file=>({id:'file:'+file.id,name:file.name,source:file.uploadedByName||'-',at:file.uploadedAt,file,result:null as DoctorArtifact|null})),...documents.map(result=>({id:'result:'+doctorResultKey(result),name:result.name,source:doctorStages[result.stage],at:result.submittedAt,file:null,result}))];
 const report=rows.find(row=>row.id===reportKey)||(rows.length===1?rows[0]:undefined);
 const modelSelection=model?<div className="doctor-material-selection"><span>成果</span>{models.length>1?<Select aria-label="查看设计成果" value={doctorResultKey(model)} options={models.map(a=>({value:doctorResultKey(a),label:label(a)}))} onChange={v=>setSelected(String(v))}/>:<span className="doctor-material-value">{label(model)}</span>}</div>:null;
 const reportSelection=<><div className="doctor-material-selection"><span>报告</span>{rows.length>1?<Select aria-label="查看病人报告" placeholder="选择报告" value={report?.id||''} options={rows.map(row=>({value:row.id,label:row.result?label(row.result)+' · '+row.name:row.name}))} onChange={v=>setReportKey(String(v))}/>:<span className="doctor-material-value" title={report?.name}>{report?.name}</span>}</div>{report&&rows.length>1&&<Button variant="text" onClick={()=>setReportKey('')}>返回报告列表</Button>}</>;
 const resultAssistance=(a:DoctorArtifact)=>a.id===selectedResult?.id&&a.version===selectedResult.version?assistanceId:undefined;
 return <><Tabs className="doctor-material-tabs" value={mode} onChange={v=>setMode(String(v))}><TabPanel value="model" label="三维重建"/><TabPanel value="mpr" label="MPR"/><TabPanel value="reports" label="病人报告"/></Tabs><div className="doctor-material-panel" aria-label="病例资料内容" data-mode={mode}>
 {mode==='model'?model?<DoctorResultViewer key={doctorResultKey(model)} result={model} assistanceId={resultAssistance(model)} selection={modelSelection} caseLayout/>:<Empty title="暂无可查看的三维成果" description={null}/>:mode==='mpr'?<DoctorMpr orderId={order.id} caseLayout/>:report?.result?<DoctorResultViewer key={doctorResultKey(report.result)} result={report.result} assistanceId={resultAssistance(report.result)} selection={reportSelection} caseLayout/>:report?.file?<DoctorReportPreview key={report.file.id} orderId={order.id} file={report.file} onClose={()=>setReportKey('')} inline selection={reportSelection}/>:rows.length?<><div className="doctor-view-toolbar doctor-material-toolbar">{reportSelection}</div><AdminTable rows={rows} paginate={false} fixedLeadingColumns={1} columns={[{key:'name',label:'报告名称',width:260,render:r=>r.name},{key:'format',label:'文件格式',width:100,render:r=>r.name.split('.').at(-1)?.toUpperCase()},{key:'source',label:'资料来源',width:150,render:r=>r.source},{key:'time',label:'上传时间',width:170,render:r=>doctorStamp(r.at)},{key:'actions',label:'操作',width:100,render:r=><Button theme="primary" variant="text" onClick={()=>setReportKey(r.id)}>预览</Button>}]}/></>:<Empty title="暂无报告" description={null}/>}
 </div></>;
}
