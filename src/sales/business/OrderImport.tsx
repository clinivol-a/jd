import { useState } from 'react';
import { Alert, Button, Checkbox, Form, Input, Select, Table, Tooltip, Upload } from 'tdesign-react';
import { ScanIcon as TDScanIcon } from 'tdesign-icons-react';
import { adaptIcon } from '../../design-system/CliniVolIcon';
import { OrderEditor } from '../OrderPages';
import { business } from './client';
import { saveFile } from '../files';
import { orderDirectory } from './orderDirectory';
import { id, services } from '../model';
import type { Order, SalesData } from '../model';
const ScanIcon = adaptIcon(TDScanIcon);
type ImportValues = {
    patientName: string;
    sex: string;
    identityNumber: string;
    hospitalId: string;
    examNo: string;
    examDate: string;
    bodyPart: string;
    modality: string;
    series: string[];
};
type Photo = {
    name: string;
    size: number;
    type: string;
    content: string;
};
async function reportAttachment(photo: Photo) {
    const original = await (await fetch(photo.content)).blob();
    if (photo.type !== 'image/webp') return new File([original], photo.name, {type:photo.type});
    // The recognition adapter accepts WebP but the order archive accepts PNG/JPEG.
    const image = await createImageBitmap(original);
    try {
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d')!.drawImage(image, 0, 0);
        const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
            blob => blob ? resolve(blob) : reject(Error('WebP 转换失败，请上传 PNG 或 JPEG 图片。')), 'image/png'));
        return new File([png], photo.name.replace(/\.webp$/i,'') + '（WebP 转存）.png', {type:'image/png'});
    } finally {
        image.close();
    }
}
function examplePhotos(): Photo[] {
    return ['影像报告单', '患者资料'].map((label,index) => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 400;
        const context = canvas.getContext('2d')!;
        context.fillStyle = '#fff';
        context.fillRect(0,0,640,400);
        context.fillStyle = '#0D7A5D';
        context.font = 'bold 36px sans-serif';
        context.fillText('合成示例 · ' + label, 48, 80);
        context.fillStyle = '#222';
        context.font = '28px sans-serif';
        context.fillText('沈嘉宁    女', 48, 172);
        context.fillText(index ? '合成患者信息，仅供本机测试' : 'CT    颌面部    LOCAL-CT-20261116-01', 48, 242);
        context.fillText('仅供演示',48, 352);
        const content = canvas.toDataURL('image/png');
        return { name:'示例' + label + '.png', size:atob(content.split(',')[1]).length, type:'image/png', content };
    });
}
export function OrderImport({ mode, data, save, cancel, localDemo }: {
    localDemo?: boolean;
    mode: 'report' | 'pacs';
    data: SalesData;
    save: React.ComponentProps<typeof OrderEditor>["save"];
    cancel: () => void;
}) {
    const { hospitals, doctors } = orderDirectory(data);
    const [searched, setSearched] = useState(false);
    const [step, setStep] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(''), [photos, setPhotos] = useState<Photo[]>([]), [hospital, setHospital] = useState(hospitals[0]?.id || ''), [query, setQuery] = useState(''), [records, setRecords] = useState<ImportValues[]>([]), [selected, setSelected] = useState(false), [importId, setImportId] = useState(''), [values, setValues] = useState<ImportValues | null>(null), [series, setSeries] = useState<string[]>([]), [matched, setMatched] = useState(false);
    const [prefill, setPrefill] = useState<Order>();
    const [applied, setApplied] = useState(false);
    const perform = async (fn: () => Promise<void>) => {
        if (busy)
            return;
        setBusy(true);
        setError('');
        try {
            await fn();
        }
        catch (e) {
            setError((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    };
    const start = () => perform(async () => {
        if (!hospitals.some(h => h.id === hospital)) throw Error('请选择可下单的医院。');
        const r = await business('start', { mode, photos, hospital });
        setSearched(true);
        setApplied(false);
        setImportId(r.id);
        setValues(r.value);
        setSeries([r.value.series[0]]);
        setMatched(false);
        setSelected(false);
        if (mode === 'pacs')
            setRecords(!query || r.value.patientName.includes(query) || r.value.examNo.includes(query) ? [r.value] : []);
        else
            setStep(1);
    });
    const update = (key: keyof ImportValues, value: string) => { setValues(prev => prev ? { ...prev, [key]: value } : prev); setMatched(false); setApplied(false); };
    const proceed = (saveDraft?: (incoming: Order) => Promise<void>) => perform(async () => {
        if (!values || !series.length)
            throw Error('请选择有效检查序列。');
        await business('update', { id: importId, values, authorized: true });
        await business('update', { id: importId, acquire: true, series });
        const result = await business('update', { id: importId, match: true });
        if (!result.matched)
            throw Error('患者与检查信息不一致。');
        setMatched(true);
        const receipt = await business('receipt', { id: importId });
        const orderId = prefill?.id || 'SO-' + id().slice(0, 8);
        const imaging = await Promise.all(series.map(async name => {
            const response = await fetch('/api/business-v31/imaging?' + new URLSearchParams({id:importId,series:name}));
            if (!response.ok) throw Error('影像获取失败，请核对医院及所选序列后重试。');
            const file = new File([await response.blob()], values.examNo + '-' + name + '.nii', {type:'application/octet-stream'});
            return saveFile(data.ownerId, file, {id:orderId,category:'imaging'});
        }));
        const attachments = await Promise.all(photos.map(async p => {
            const file = await reportAttachment(p);
            return saveFile(data.ownerId, file, {id:orderId,category:'order-other'});
        }));
        const choices = doctors.filter(d => d.hospitalId === values.hospitalId);
        const doctor = choices.length === 1 ? choices[0] : undefined;
        const patient = await business('patient', { sex: values.sex, identityNumber: values.identityNumber });
        const now = new Date().toISOString();
        setApplied(true);
        const incoming: Order = { id: orderId, name: '', caseId: '', doctorId: doctor?.id || '', department: doctor?.department || '', hospitalId: values.hospitalId, patientName: values.patientName, ...patient, service: services[0], quantity: 1, requirements: '', due: '', created: now, updated: now, businessDate: now, status: '草稿', materials: [...imaging, ...attachments], reason: '', stages: [], plannedStages: ['三维重建'], importReceipt: receipt.receipt, importSource: receipt.source };
        setPrefill(incoming);
        if (saveDraft)
            await saveDraft(incoming);
    });
    const content = (saveDraft: (incoming: Order) => Promise<void>) => <Form labelAlign="top" className="business-import-form" onSubmit={() => { }}>
 {error && <Alert className="sales-demo-hint" theme="error" message={error}/>}
 {step === 0 && localDemo && <Alert className="sales-demo-hint" theme="info"
   message={mode === 'report' ? '本机演示返回固定的合成识别结果，请勿上传真实患者资料。' : '本机演示使用合成检查，留空查询即可查看。'}
   operation={mode === 'report' && !photos.length ? <Button theme="primary" variant="text" onClick={() => setPhotos(examplePhotos())}>载入示例图片</Button> : undefined}/>}
 {step === 0 && <><BusinessField label="医院"><Select value={hospital} options={hospitals.map(h => ({ value: h.id, label: h.name }))} onChange={v => { setHospital(String(v)); setValues(previous => previous ? { ...previous, hospitalId: String(v) } : previous); setRecords([]); setSearched(false); setSelected(false); setApplied(false); setMatched(false); }}/></BusinessField>{mode === 'report' ? <BusinessField label="影像报告单与患者信息照片" requiredMark><div className="business-report-upload"><Upload showImageFileName={false} theme="image" accept="image/png,image/jpeg,image/webp" multiple max={2} files={photos.map(f => ({ name: f.name, status: 'success', url: f.content }))} requestMethod={async (file) => {
                    const f = (Array.isArray(file) ? file[0] : file).raw!;
                    if (f.size > 20 * 1024 * 1024)
                        return { status: 'fail', error: '图片过大。', response: {} };
                    const content = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(f); });
                    setPhotos(p => [...p, { name: f.name, size: f.size, type: f.type, content }].slice(0, 2));
                    return { status: 'success', response: { url: content } };
                }} onRemove={({ index }) => setPhotos(p => p.filter((_, i) => i !== index))}/><div className="business-report-file-names">{photos.map((file, index) => <Tooltip key={index} content={file.name}><span className="business-report-file-name">{file.name}</span></Tooltip>)}</div></div></BusinessField> : <><BusinessField label="患者姓名或检查编号"><Input value={query} onChange={v=>{setQuery(v); setSearched(false); setRecords([]); setSelected(false);}}/></BusinessField>
 {searched && !records.length && <Alert theme="info" message="未找到匹配检查，请修改或清空查询条件。"/>}
 {records.length > 0 && <Table rowKey="examNo" data={records} columns={[{ colKey: 'patientName', title: '患者姓名' }, { colKey: 'examNo', title: '检查编号', ellipsis: true }, { colKey: 'examDate', title: '检查日期' }, { colKey: 'bodyPart', title: '检查部位' }, { colKey: 'modality', title: '检查类型' }, { colKey: 'select', title: '操作', cell: () => <Button theme="primary" variant="text" onClick={() => setSelected(true)}>{selected ? '已选择' : '选择检查'}</Button> }]}/>}</>}
 <div className="business-import-actions">{mode === 'report' ? <Button className="business-recognize-button" theme="primary" disabled={photos.length !== 2} loading={busy} icon={<ScanIcon />} onClick={start}>开始识别</Button> : <><Button theme="default" variant="outline" loading={busy} onClick={start}>查询检查</Button><Button theme="primary" disabled={!selected || busy} onClick={() => setStep(1)}>导入数据</Button></>}</div></>}
 {step === 1 && values && <><div className="business-field-grid"><BusinessField label="医院"><Select value={values.hospitalId} options={hospitals.map(h => ({ value: h.id, label: h.name }))} onChange={v => update('hospitalId', String(v))}/></BusinessField>{([['patientName', '患者姓名'], ['sex', '性别'], ['identityNumber', '身份证号'], ['examNo', '检查编号'], ['examDate', '检查时间'], ['bodyPart', '检查部位']] as const).map(([key, label]) => <BusinessField label={label} key={key}><Input type={key === 'identityNumber' ? 'password' : 'text'} value={values[key]} onChange={v => update(key, v)}/></BusinessField>)}</div><BusinessField label="CT/MR影像序列"><Checkbox.Group value={series} options={values.series} onChange={v => { setSeries(v.map(String)); setMatched(false); setApplied(false); }}/></BusinessField><div className="business-import-actions"><Button theme="default" variant="outline" disabled={!series.length || busy} onClick={() => void proceed(saveDraft)}>保存草稿</Button><Button theme="primary" disabled={!series.length} loading={busy} onClick={() => void proceed()}>下一步</Button></div></>}</Form>;
    return <OrderEditor data={data} localDemo={localDemo} prefill={prefill} save={save} cancel={cancel} entry={{ title: mode === 'report' ? '报告识别导入' : 'PACS导入', label: mode === 'report' ? '上传与识别' : '查询与选择', content, ready: applied && matched, unlocked: !!prefill, busy, onOpen: () => setStep(0), onIdentityChange: fields => { setValues(prev => prev ? { ...prev, ...fields } : prev); setMatched(false); setApplied(false); } }}/>;
}
function BusinessField({ children, ...props }: Omit<React.ComponentProps<typeof Form.FormItem>, 'children'> & {
    children?: React.ReactNode;
}) { return <Form.FormItem {...props}><div style={{ width: '100%', minWidth: 0 }}>{children}</div></Form.FormItem>; }
