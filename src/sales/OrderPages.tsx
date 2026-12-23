import {printStageProgress} from '../business/printProgress'
import {orderTimeFields} from '../business/orderTimes.mjs';
import {saveFile} from './files';
import {orderDirectory} from './business/orderDirectory';
import {SharedResultPreview,type ResultRef} from '../business/SharedResultPreview';
import {deliveryEventTitle} from '../deliveryTerminology.mjs';
import {OrderSteps} from './OrderSteps';
import {IndexedImagingPreview} from '../imaging/IndexedImagingPreview';
import {validIdentity} from './patientRules.mjs';
import {PatientInsuranceFields} from './business/PatientInsuranceFields';
import {business} from './business/client';
import {StageShare} from './business/OrderResults';
import {ClinicalEditor,ClinicalReadOnly,initialClinicalContent} from "./ClinicalEditor";
import {clinicalText,designDemand} from "./clinicalContent.mjs";
import {orderNumber} from './orderNumber.mjs';
import {PageBack} from '../PageBack';
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Dialog,
  Empty,
  Form,
  Input,
  InputNumber,
  Select,
  Table,
  Tooltip,
  MessagePlugin,
} from "tdesign-react";
import type { ReactNode } from "react";
import type { Order, SalesData, Attachment } from "./model";
import type { TaskType } from "../App";
import { id } from "./model";
import {
  designStages,
  isImaging,
  localDate,
  orderErrors,
} from "./orderRules.mjs";
import { SalesAttachments } from "./SalesAttachments";
import { DesignStageIcon } from "../design-system/DesignStageIcon";
import { ProjectStatus, StageLabel } from "../projects/ProjectPages";
import { formatDate, formatAuditTime, formatDateTime } from "../dateTime";
import { getFile } from "./files";

export function OrderIcons({ stages, labels = false }: { stages: string[]; labels?: boolean }) {
  return (
    <div className="project-stage-tags">
      {designStages
        .filter((s) => stages.includes(s))
        .map((stage, index) => {
          const type = (
            stage === "CAD设计"
              ? "CAD 设计"
              : stage === "3D打印"
                ? "3D 打印"
                : stage
          ) as TaskType;
          if (labels) return <StageLabel key={stage} stage={type} />;
          return (
            <Tooltip key={stage} content={stage}>
              <span
                className={
                  "design-stage-icon stage-" +
                  ["cyan", "purple", "yellow", "pink"][
                    designStages.indexOf(stage)
                  ]
                }
                aria-label={stage}
              >
                <DesignStageIcon stage={type} />
              </span>
            </Tooltip>
          );
        })}
    </div>
  );
}
function Field({
  label,
  error,
  required,
  children,
}: {
  label: ReactNode;
  error?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <Form.FormItem
      label={label}
      requiredMark={required}
      status={error ? "error" : undefined}
      tips={error}
    >
      <div className="sales-order-control">{children}</div>
    </Form.FormItem>
  );
}
function mergeImportedOrder(current:Order, incoming:Order, previous:Set<string>):Order {
  return {...current,...(current.hospitalId!==incoming.hospitalId||!current.doctorId?{department:incoming.department,doctorId:incoming.doctorId,caseId:""}:{}),id:incoming.id,patientName:incoming.patientName,patientSex:incoming.patientSex,patientIdentityRef:incoming.patientIdentityRef,insuranceConsent:incoming.insuranceConsent,hospitalId:incoming.hospitalId,importSource:incoming.importSource,importReceipt:incoming.importReceipt,materials:[...current.materials.filter(f=>!previous.has(f.id)),...incoming.materials]};
}
export function OrderEditor({
  data,
  initial,
  prefill,
  localDemo = false,
  entry,
  doctorId,
  caseId,
  save,
  cancel,
}: {
  data: SalesData;
  initial?: Order;
  prefill?: Order;
  localDemo?: boolean;
  entry?: {title:string;label:string;content:ReactNode|((saveDraft:(incoming:Order)=>Promise<void>)=>ReactNode);ready:boolean;unlocked:boolean;busy:boolean;onOpen?:()=>void;onIdentityChange:(fields:Record<string,string>)=>void};
  doctorId?: string;
  caseId?: string;
  save: (
    order: Order,
    submit: boolean,
    patientName: string,
  ) => Promise<boolean>;
  cancel: () => void;
}) {
  const {hospitals, doctors, unavailable} = orderDirectory(data);
  const [o, setOrder] = useState<Order>(() => {
    let manualPrefill:Partial<Order>={};try{manualPrefill=JSON.parse(sessionStorage.getItem('v31-manual:'+data.ownerId)||'{}')}catch{}
    const c = data.cases.find((x) => x.id === caseId);
    const doctor = [...(data.orderDoctors||[]),...data.doctors].find((d) => d.id === (c?.doctorId || doctorId));
    const source=initial||prefill;
    return source
      ? {...structuredClone(source),clinicalContent:designDemand(source).content||initialClinicalContent(designDemand(source).text)}
      : {
          id: "SO-" + id().slice(0, 8),
          name: "",
          caseId: c?.id || "",
          doctorId: doctor?.id || "",
          hospitalId: doctor?.hospitalId || "",
          department: doctor?.department || "",
          service: "",
          quantity: 1,
          requirements: "",
          clinicalRequirements: "",
          clinicalContent:initialClinicalContent(""),
          designRequirements: "",
          plannedStages: ["三维重建"],
          due: "",
          created: new Date().toISOString(),
          updated: new Date().toISOString(),
          businessDate: new Date().toISOString(),
          status: "草稿",
          materials: [],
          reason: "",
          stages: [],
          ...manualPrefill,
        };
  });
  useEffect(()=>{if(!initial)sessionStorage.removeItem('v31-manual:'+data.ownerId)},[]);
  const [step, setStep] = useState(0),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [saving, setSaving] = useState(false);
  const [identity,setIdentity]=useState(''),[identityVerified,setIdentityVerified]=useState(false);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const linkedCase = data.cases.find((c) => c.id === o.caseId);
  const [patientName, setPatientName] = useState(o.patientName ?? linkedCase?.patientName ?? "");
  const hasEntry=!!entry;
  const [showEntry,setShowEntry]=useState(hasEntry);
  const importedFiles=useRef(new Set<string>());
  useEffect(()=>{
    if(!hasEntry||!prefill)return;
    const previous=importedFiles.current;
    setOrder(current=>mergeImportedOrder(current,prefill,previous));
    importedFiles.current=new Set([...previous,...prefill.materials.map(f=>f.id)]);
    setPatientName(prefill.patientName||'');setIdentity('');setErrors(previous=>{const{patientIdentity,patientSex,import:importError,...rest}=previous;return rest});setStep(0);setShowEntry(false);
  },[prefill,hasEntry]);
  const update = (fields: Partial<Order>) => {
    const changed=Object.fromEntries(Object.entries(fields).filter(([key,value])=>['hospitalId','patientSex'].includes(key)&&value!==o[key as keyof Order]));
    if(Object.keys(changed).length)entry?.onIdentityChange(Object.fromEntries(Object.entries(changed).map(([key,value])=>[key==='patientSex'?'sex':key,String(value)])));
    setOrder((prev) => ({ ...prev, ...fields }));
    setErrors((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([key]) => !(key in fields)),
      ),
    );
  };
  const changeDoctor = (value:string) => update({doctorId:value,caseId:initial?.caseId||""});
  useEffect(()=>{
    if(!data.orderDoctors)return;
    setOrder(previous=>{
      const hospital=data.hospitals.find(h=>h.id===previous.hospitalId&&h.status!=='已停用');
      if(!hospital)return previous.hospitalId?{...previous,hospitalId:'',department:'',doctorId:'',caseId:''}:previous;
      if(previous.department&&!hospital.departments.includes(previous.department))return {...previous,department:'',doctorId:'',caseId:''};
      if(previous.doctorId&&!data.orderDoctors!.some(d=>d.id===previous.doctorId&&d.hospitalId===previous.hospitalId&&d.department===previous.department))return {...previous,doctorId:'',caseId:''};
      return previous;
    });
  },[data.hospitals,data.orderDoctors]);
  const imagingFiles = useMemo(() => o.materials.filter(isImaging), [o.materials]);
  const otherFiles = useMemo(() => o.materials.filter((f) => !isImaging(f)), [o.materials]);
  const uploading = Object.values(busy).some(Boolean);
  const fillExample = () => {
    const doctor = doctors.find(d => d.hospitalId === (o.hospitalId || hospitals[0].id)
      && (!o.department || d.department === o.department) && (!o.doctorId || d.id === o.doctorId));
    if (!doctor) return;
    update({ hospitalId: doctor.hospitalId, department: doctor.department, doctorId: doctor.id, patientSex: '女' });
    setPatientName('合成样本甲');
    setIdentity('110101199001010015');
    setErrors({});
  };
  const addExampleImaging = async () => {
    setBusy(v => ({...v, sample: true}));
    try {
      const response = await fetch('/api/business-v31/example-imaging?hospital=' + encodeURIComponent(o.hospitalId));
      if (!response.ok) throw Error('无法获取合成 CT，请核对医院授权后重试。');
      const file = new File([await response.blob()], '合成CT.nii', { type:'application/octet-stream' });
      const attachment = await saveFile(data.ownerId, file, {id:o.id,category:'imaging'});
      setOrder(previous => ({...previous, materials:[...previous.materials, attachment]}));
      setErrors(({materials, ...rest}) => rest);
    } catch (e) {
      setErrors(v => ({ ...v, materials: (e as Error).message }));
    } finally {
      setBusy(v => ({...v, sample: false}));
    }
  };
  const validate = (page: number) => {
    const all = orderErrors(o, patientName);
    if(!o.projectNameId&&!(initial&&!initial.projectNamePolicy&&!initial.projectNameId&&o.name===initial.name&&o.name))all.name='请选择项目名称。';
    if(!o.patientSex)all.patientSex='请选择性别。';
    if(identity&&!validIdentity(identity)||!o.patientIdentityRef&&!validIdentity(identity))all.patientIdentity='请输入有效的18位居民身份证号码。';
    const fields =
      page === 0
        ? [
            "hospitalId",
            "department",
            "doctorId",
            "patientName","patientSex","patientIdentity",
          ]
        : page === 1
          ? ["name", "clinicalRequirements", "quantity", "plannedStages", "due"]
          : page === 2
            ? ["materials"]
            : Object.keys(all);
    const selected = Object.fromEntries(
      Object.entries(all).filter(([key]) => fields.includes(key)),
    );
    setErrors(selected);
    return !Object.keys(selected).length;
  };
  const saveOrder = async (submit: boolean) => {
    if (saving || uploading) return;
    if (submit && !validate(3)) return;
    if(submit&&entry&&!entry.ready){setErrors(prev=>({...prev,import:'患者或检查资料已修改，请返回'+entry.label+'重新核对并应用资料。'}));return;}
    setSaving(true);
    try {
      let sensitive:Partial<Order>={};
      if(identity||submit&&!o.patientIdentityRef){
        try{sensitive=await business('patient',{sex:o.patientSex,identityNumber:identity,consent:o.insuranceConsent,verified:true});setOrder(prev=>({...prev,...sensitive}));setIdentity('');}catch(e){setErrors(prev=>({...prev,patientIdentity:(e as Error).message}));return;}
      }
      await save({...o,...sensitive,patientName}, submit, patientName);
    } finally {
      setSaving(false);
    }
  };
  const updateFiles = (
    category: "imaging" | "order-other",
    materials: Attachment[],
  ) => {
    setErrors((prev) => {
      const { materials, ...rest } = prev;
      return rest;
    });
    setOrder((prev) => ({
      ...prev,
      materials: [
        ...prev.materials.filter(
          (f) => (isImaging(f) ? "imaging" : "order-other") !== category,
        ),
        ...materials.filter(
          (f) => (isImaging(f) ? "imaging" : "order-other") === category,
        ),
      ],
    }));
  };
  return (
    <div className="project-page project-detail-page sales-order-page">
      <PageBack label="返回订单管理" onBack={cancel}/>
      <Card bordered={false} className="project-info-card">
        <h2>{entry?.title||(initial ? "编辑订单" : "新建订单")}</h2>
        <div className={"sales-order-content"+(entry?" sales-order-content-import":"")}>
        {unavailable && <Alert theme="warning" message={unavailable + (localDemo ? ' 本机演示可切换到销售账号江映舟。' : '')}/>}
        {!unavailable && <>
        <OrderSteps current={entry?(showEntry?0:step+1):step} entryLabel={entry?.label} entryReady={entry?.unlocked} busy={entry?.busy||uploading||saving} onChange={index=>{if(entry){if(index===0){entry.onOpen?.();setShowEntry(true);}else if(entry.unlocked){setShowEntry(false);setStep(index-1)}}else setStep(index)}}/>
        {showEntry&&entry?(typeof entry.content==='function'?entry.content(async incoming=>{
          const merged=mergeImportedOrder(o,incoming,importedFiles.current);
          if(!merged.doctorId){setErrors({doctorId:'请填写需求医生'});setStep(0);setShowEntry(false);return;}
          await save({...merged,patientName:incoming.patientName},false,incoming.patientName||'');
        }):entry.content):<>
        <Form
          className={"sales-order-form"+(step===2?" sales-order-form-upload":"")}
          labelAlign="top"
          onSubmit={() => { if (step < 3) { if (validate(step)) setStep(step + 1); } else void saveOrder(true); }}
        >
          {step === 0 && (
            <>
              {localDemo && !entry && !initial && !caseId &&
                <Alert className="sales-demo-hint" theme="info" message="本机演示请使用合成资料，勿输入真实患者信息。"
                  operation={<Button variant="text" theme="primary" disabled={!!(patientName || identity || o.patientIdentityRef)} onClick={fillExample}>填入示例资料</Button>}/>}
              <Field label="医院" required error={errors.hospitalId}>
                <Select
                  aria-label="医院"
                  value={o.hospitalId}
                  placeholder="选择医院"
                  filterable
                  options={hospitals.map((h) => ({
                    value: h.id,
                    label: h.name,
                  }))}
                  onChange={(v) => {
                    update({
                      hospitalId: String(v),
                      department: "",
                      doctorId: "",
                      caseId: "",
                    });
                  }}
                />
              </Field>
              <Field label="科室" required error={errors.department}>
                <Select
                  aria-label="科室"
                  value={o.department}
                  placeholder="选择科室"
                  options={(
                    hospitals.find((h) => h.id === o.hospitalId)
                      ?.departments || []
                  ).map((value) => ({ value, label: value }))}
                  onChange={(v) => {
                    update({ department: String(v), doctorId: "", caseId: "" });
                  }}
                />
              </Field>
              <Field label="医生" required error={errors.doctorId}>
                <Select
                  aria-label="医生"
                  value={o.doctorId}
                  placeholder="选择医生"
                  options={doctors
                    .filter(d => d.hospitalId === o.hospitalId && d.department === o.department)
                    .map((d) => ({ value: d.id, label: d.name }))}
                  onChange={(v) => changeDoctor(String(v))}
                />
              </Field>
              <Field label="患者姓名" required error={errors.patientName}>
                <Input
                  aria-label="患者姓名"
                  value={patientName}
                  placeholder="填写患者姓名"
                  onChange={value=>{setPatientName(value);if(value!==patientName)entry?.onIdentityChange({patientName:value});setErrors(prev=>({...prev,patientName:""}));}}
                />
              </Field>
              <PatientInsuranceFields value={o} onChange={update} identity={identity} onIdentity={value=>{setIdentity(value);setErrors(prev=>({...prev,patientIdentity:''}));if(value!==identity)entry?.onIdentityChange({identityNumber:value})}} errors={{sex:errors.patientSex,identity:errors.patientIdentity}} verified={identityVerified} onVerified={setIdentityVerified}/>
            </>
          )}
          {step === 1 && (
            <>
              <Field label="项目名称" required error={errors.name}>
                <Select aria-label="项目名称" filterable clearable value={o.projectNameId|| (initial&&o.name===initial.name&&o.name?'legacy:'+o.id:'')} placeholder="选择项目名称" options={[...(data.projectNames||[]).filter(item=>item.status==='已启用').map(item=>({label:item.name,value:item.id})),...(initial&&o.name&&!(data.projectNames||[]).some(item=>item.id===o.projectNameId&&item.status==='已启用')?[{label:o.projectNameSnapshot||o.name,value:o.projectNameId||'legacy:'+o.id,disabled:true}]:[])]} onChange={value=>{const item=data.projectNames?.find(item=>item.id===value&&item.status==='已启用');update({projectNameId:item?.id||'',projectNameSnapshot:item?.name||'',name:item?.name||''})}} />
              </Field>
              <Field
                label="设计需求"
                required
                error={errors.clinicalRequirements}
              >
                <ClinicalEditor owner={data.ownerId} value={o.clinicalContent!} error={errors.clinicalRequirements} onBusyChange={value=>setBusy(prev=>({...prev,clinical:value}))} onChange={content=>update({clinicalContent:content,designRequirements:clinicalText(content),clinicalRequirements:clinicalText(content),requirements:clinicalText(content)})}/>
              </Field>
              <Field label="设计阶段" required error={errors.plannedStages}>
                <Select
                  aria-label="设计阶段"
                  multiple
                  value={o.plannedStages || []}
                  options={designStages.map((value) => ({
                    value,
                    label: value,
                  }))}
                  onChange={(v) =>
                    update({
                      plannedStages: designStages.filter((s) =>
                        (v as string[]).includes(s),
                      ),
                    })
                  }
                />
              </Field>
              <Field label="需求数量" required error={errors.quantity}>
                <InputNumber
                  aria-label="需求数量"
                  min={1}
                  decimalPlaces={0}
                  value={o.quantity}
                  onChange={(v) => update({ quantity: Number(v) })}
                />
              </Field>
              <Field label="期望完成时间" required error={errors.due}>
                <DatePicker
                  value={o.requestedDueDate ?? o.due}
                  inputProps={{ placeholder: "选择期望完成时间" }}
                  disableDate={(date) =>
                    localDate(new Date(date)) <= localDate()
                  }
                  onChange={(value) => update({ requestedDueDate: String(value), due: String(value) })}
                />
              </Field>
            </>
          )}
          {step === 2 && (
            <>
              {localDemo && !entry && !initial && !imagingFiles.length &&
                <Button disabled={uploading || !o.hospitalId} loading={busy.sample} className="sales-demo-hint" variant="outline" onClick={addExampleImaging}>载入合成 CT</Button>}
              <Field label="医学影像" required error={errors.materials}>
                <SalesAttachments
                  owner={data.ownerId}
                  value={imagingFiles}
                  category="imaging"
                  orderId={o.id}
                  save={(file,_category,progress)=>saveFile(data.ownerId,file,{id:o.id,category:'imaging',onProgress:progress})}
                  help="可同时选择多个 DICOM、ZIP 或 NIfTI 文件，单个文件不超过 2 GB。"
                  accept=".dcm,.dicom,.nii,.nii.gz,.zip"
                  validate={(file) =>
                    (/\.(dcm|dicom|nii|nii\.gz|zip)$/i.test(file.name)||!file.name.includes('.'))
                      ? ""
                      : "请选择DICOM、NIfTI或影像ZIP文件。"
                  }
                  onChange={(v) => updateFiles("imaging", v)}
                  onBusyChange={(value) =>
                    setBusy((prev) => ({ ...prev, imaging: value }))
                  }
                />
              </Field>
              <Field label="其他附件">
                <SalesAttachments
                  owner={data.ownerId}
                  value={otherFiles}
                  category="order-other"
                  orderId={o.id}
                  save={(file,_category,progress)=>saveFile(data.ownerId,file,{id:o.id,category:'order-other',onProgress:progress})}
                  help="支持 PDF、图片、文本，单个文件不超过 2 GB。"
                  accept=".pdf,.png,.jpg,.jpeg,.txt"
                  validate={(file) =>
                    /\.(pdf|png|jpe?g|txt)$/i.test(file.name)
                      ? ""
                      : "请选择PDF、图片或文本附件。"
                  }
                  onChange={(v) => updateFiles("order-other", v)}
                  onBusyChange={(value) =>
                    setBusy((prev) => ({ ...prev, other: value }))
                  }
                />
              </Field>
            </>
          )}
          {step === 3 && (
            <dl className="project-info-grid sales-order-confirm">
              {[
                [
                  "医院",
                  data.hospitals.find((h) => h.id === o.hospitalId)?.name,
                ],
                ["科室", o.department],
                [
                  "医生",
                  [...(data.orderDoctors||[]),...data.doctors].find((d) => d.id === o.doctorId)?.name,
                ],
                ["患者姓名", patientName],
                ["项目名称", o.name],
                ["设计需求", <ClinicalReadOnly owner={data.ownerId} value={designDemand(o).content} fallback={designDemand(o).text||"—"}/>],
                ["设计阶段", <OrderIcons stages={o.plannedStages || []} />],
                ["需求数量", String(o.quantity)],
                ["期望完成时间", o.requestedDueDate ?? o.due],
                [
                  "医学影像",
                  o.materials
                    .filter(isImaging)
                    .map((f) => f.name)
                    .join("、"),
                ],
                [
                  "其他附件",
                  o.materials
                    .filter((f) => !isImaging(f))
                    .map((f) => f.name)
                    .join("、") || "未上传",
                ],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {step === 3 &&
            Object.values(errors).map((error) => (
              <p role="alert" className="sales-error" key={error}>
                {error}
              </p>
            ))}
          <div className="sales-actions">
            {(step > 0 || entry) && (
              <Button variant="outline" onClick={() => {if(step===0&&entry){entry.onOpen?.();setShowEntry(true);}else setStep(step-1)}}>
                上一步
              </Button>
            )}
            <Button
              variant="outline"
              disabled={uploading || saving}
              onClick={() => void saveOrder(false)}
            >
              保存草稿
            </Button>
            {step < 3 ? (
              <Button
                theme="primary"
                disabled={uploading || saving}
                onClick={() => {
                  if (validate(step)) setStep(step + 1);
                }}
              >
                下一步
              </Button>
            ) : (
              <Button
                theme="primary"
                loading={saving}
                disabled={uploading}
                onClick={() => void saveOrder(true)}
              >
                提交订单
              </Button>
            )}
          </div>
        </Form></>}</>}</div>
      </Card>
    </div>
  );
}

export function OrderDetail({
  order,
  data,
  ownerName,
  onBack,
  backLabel = "返回订单管理",
  onEdit,
  status,
}: {
  order: Order;
  data: SalesData;
  ownerName: string;
  onBack: () => void;
  backLabel?: string;
  onEdit: () => void;
  status: ReactNode;
}) {
  const [sharedResult,setSharedResult]=useState<ResultRef|null>(null);
  const [imaging,setImaging]=useState<Attachment|null>(null);
  const clinicalCase = data.cases.find((c) => c.id === order.caseId);
  const project = data.projects?.find(p=>p.id===order.projectId && p.orderId===order.id);
  const events = data.events
    .filter((e) => e.target === order.id)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const [preview, setPreview] = useState<{
    url: string;
    image: boolean;
  } | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  const showFile = async (file: Attachment) => {
    try {
      if(isImaging(file)){setImaging(file);return;}
      if(file.storage==='shared-order'){setPreview({url:'/api/admin/business/order-file?id='+encodeURIComponent(file.id)+'&inline=1',image:file.type.startsWith('image/')});return;}
      const blob = await getFile(data.ownerId, file);
      setPreview({
        url: URL.createObjectURL(blob),
        image: file.type.startsWith("image/"),
      });
    } catch (e) {
      void MessagePlugin.error((e as Error).message);
    }
  };
  const stages = designStages.filter((s) =>
    (order.plannedStages || order.stages.map((s) => s.name)).includes(s),
  );
  const Info = ({
    label,
    children,
    wide = false,
  }: {
    label: string;
    children: ReactNode;
    wide?: boolean;
  }) => (
    <div className={wide ? "project-info-wide" : undefined}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
  return (
    <div className="project-page project-detail-page sales-order-page">
      <PageBack label={backLabel} onBack={onBack}/>
      <Card bordered={false} className="project-info-card">
        <div className="project-page-heading">
          <h2>订单概览</h2>
          {["草稿", "审核退回"].includes(order.status) && (
            <Button theme="primary" onClick={onEdit}>
              {order.status === "草稿" ? "继续编辑" : "修改后重新提交"}
            </Button>
          )}
        </div>
        <dl className="project-info-grid">
          <Info label="订单编号">{orderNumber(order)}</Info>
          <Info label="项目名称">{order.name}</Info>
          <Info label="医院">
            {data.hospitals.find((h) => h.id === order.hospitalId)?.name}
          </Info>
          <Info label="科室">{order.department}</Info>
          <Info label="医生">
            {[...(data.orderDoctors||[]),...data.doctors].find((d) => d.id === order.doctorId)?.name}
          </Info>
          <Info label="患者">{order.patientName ?? clinicalCase?.patientName ?? "未记录"}</Info>
          <Info label="设计阶段">
            <OrderIcons stages={stages} labels />
          </Info>
          <Info label="订单状态">{status}</Info>
          {order.status === "审核退回" && (
            <Info label="审核退回原因">{order.reason || "-"}</Info>
          )}
          <Info label="需求数量">{order.quantity}</Info>
          <Info label="设计需求" wide>
            <ClinicalReadOnly owner={data.ownerId} value={designDemand(order).content} fallback={designDemand(order).text||"—"}/>
          </Info>
          {orderTimeFields(order,formatDateTime,formatDate).map(([label,value],i)=><div key={label} style={i===0?{gridColumn:1}:undefined}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </Card>
      {["医学影像","其他附件"].map(label=>{
        const files=order.materials.filter(file=>isImaging(file)===(label==="医学影像"));
        if(!files.length&&label==="其他附件")return null;
        return <Card key={label} bordered={false} className="project-info-card">
        <h2>{label}</h2>
        <Table
          className="app-table sales-order-file-table"
          rowKey="id"
          data={files}
          tableLayout="fixed"
          empty="暂无已上传附件"
          columns={[
            { colKey: "name", fixed: "left", title: "文件名", ellipsis: true, width: 220, cell: ({row}) => <Button className="sales-order-link sales-order-file-name" variant="text" theme="primary" onClick={()=> { if(isImaging(row)||row.type==="application/pdf" || row.type.startsWith("image/")) void showFile(row); else void MessagePlugin.info("此类型仅可在获授权的专业影像视窗查看。"); }}>{row.name}</Button> },
            {
              colKey: "type", fixed: "left",
              title: "格式",
              width: 85,
              cell: ({ row }) => /\.(dcm|dicom)$/i.test(row.name)?"DICOM":row.name.split(".").at(-1)?.toUpperCase(),
            },
            {
              colKey: "size",
              title: "大小",
              width: 90,
              cell: ({ row }) => (row.size / 1024).toFixed(1) + " KB",
            },
            {
              colKey: "uploadedBy",
              title: "上传人",
              width: 110,
              cell: ({ row }) =>
                row.uploadedBy === data.ownerId
                  ? ownerName
                  : row.uploadedBy || "未记录",
            },
            {
              colKey: "uploadedAt",
              title: "上传时间",
              width: 150,
              cell: ({ row }) =>
                row.uploadedAt ? formatDateTime(row.uploadedAt) : "未记录",
            },
            {
              colKey: "status",
              title: "状态",
              width: 90,
              cell: ({ row }) =>
                row.status === "success" ? "已上传" : "旧记录待核验",
            },
            {
              colKey: "actions", fixed: "right",
              title: "操作",
              width: 160,
              cell: ({ row }) => (
                <div className="sales-actions-inline">
                  {(row.type === "application/pdf" ||
                    row.type.startsWith("image/") || isImaging(row)) && (
                    <Button
                      className="sales-order-link" variant="text"
                      theme="primary"
                      onClick={() => void showFile(row)}
                    >
                      预览
                    </Button>
                  )}

                </div>
              ),
            },
          ]}
        />
      </Card>
      })}
      <Card bordered={false} className="project-stages-card">
        <div className="section-heading">
          <h2>设计阶段</h2>
        </div>
        <div className="project-stages">
          {stages.map((name, index) => {
            const stage = order.stages.find((s) => s.name === name);
            const assigned = !!stage?.owner;
            const state =
              stage?.status || "未开始";
            const progress=printStageProgress(designStages.indexOf(name),state,stage?.printExecution)??stageProgress(state,index);
            const artifact = order.materials.find(
              (f) => stage?.status === "已完成" && f.id === stage?.artifactId && f.status === "success" && (f.type.startsWith("image/") || f.type === "application/pdf"),
            );
            return (
              <section className="project-stage sales-design-stage" data-design-stage={name.replaceAll(" ","")} key={name}>
                <div className="project-stage-title">
                  <h3>
                    {String(index + 1).padStart(2, "0")} {name}
                  </h3>
                  <ProjectStatus
                    status={
                      state as Parameters<typeof ProjectStatus>[0]["status"]
                    }
                  />
                </div>
                <p>负责人：{stage?.owner || (state==="进行中"?"待核实":"待分配")}</p>
                <div className="sales-stage-progress"><Tooltip content={progress}><span>{progress}</span></Tooltip>{stage?.artifactId&&stage.artifactVersion&&<Button theme="primary" variant="text" onClick={()=>setSharedResult({id:stage.artifactId!,version:stage.artifactVersion!})}>查看成果</Button>}<StageShare orderId={order.id} stage={name} completed={state==="已完成"} data={data}/></div>
              </section>
            );
          })}
        </div>
      </Card>

      <Card bordered={false} className="project-flow-card">
        <h2>操作记录</h2>
        <div className="timeline">
          {events.length ? (
            events.map((event) => (
              <div className="timeline-item" key={event.id}>
                <i />
                <div>
                  <strong>
                    {deliveryEventTitle(event.title)}
                    {event.stage && (
                      <span className="flow-source">{event.stage}</span>
                    )}
                  </strong>
                  <p>
                    <span className="timeline-meta">
                      {formatDateTime(event.at)} ·{" "}
                      {event.actor === data.ownerId
                        ? ownerName
                        : event.actor.replace("（隔离测试）", "")}
                    </span>
                    <span className="timeline-note">{event.detail}</span>
                  </p>
                </div>
              </div>
            ))
          ) : (
            <Empty description="暂无已发生的操作记录" />
          )}
        </div>
      </Card>
      {sharedResult&&<SharedResultPreview result={sharedResult} onClose={()=>setSharedResult(null)}/>}
      {imaging&&<IndexedImagingPreview orderId={order.id} fileId={imaging.id} onClose={()=>setImaging(null)}/>}
      <Dialog
        visible={!!preview}
        header="资料预览"
        footer={false}
        width="80%"
        onClose={() => setPreview(null)}
      >
        {preview &&
          (preview.image ? (
            <img
              alt="订单附件预览"
              src={preview.url}
              className="sales-order-preview"
            />
          ) : (
            <iframe
              title="订单PDF附件"
              src={preview.url+"#toolbar=0&navpanes=0"}
              className="sales-order-pdf"
            />
          ))}
      </Dialog>
    </div>
  );
}

export function stageProgress(state:string,index:number){return state==="已完成"?"设计成果已审核通过":state==="待审核"?"设计成果已提交审核":state==="审核退回"?"审核意见已反馈，待修改":state==="进行中"?"专业任务正在处理中":index?"等待前置阶段完成":"等待任务开始"}
