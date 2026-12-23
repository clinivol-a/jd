import type {ImagingIndex} from '../imaging/model';
import {IndexedImagingPreview} from '../imaging/IndexedImagingPreview';
import {unifiedRequest} from '../business/unifiedClient';
import type {UploadProgress} from '../imaging/upload';
import {ORDER_FILE_LIMIT,ORDER_UPLOAD_QUOTA,ORDER_FILE_COUNT,FILE_TOO_LARGE} from '../imaging/limits.mjs';
import { useEffect, useRef, useState } from "react";
import { Upload, Button, Dialog, MessagePlugin, Tooltip, Empty, Alert } from "tdesign-react";
import { UploadIcon, InfoCircleIcon } from "tdesign-icons-react";
import type { UploadFile } from "tdesign-react";
import type { UploadRef } from "tdesign-react/es/upload/interface";
import type { Attachment } from "./model";
import { saveFile, getFile, openFile } from "./files";
import {doctorPreview} from "./doctorPreview";
import { formatAuditTime } from "../dateTime";
type Props = {
  owner: string;
  orderId?:string;
  ownerName?: string;
  help?: string;
  helpTooltip?: string;
  value: Attachment[];
  onChange?: (files: Attachment[]) => void;
  readonly?: boolean;
  emptyText?: string;
  category?: Attachment["category"];
  images?: boolean;
  accept?: string;
  validate?: (file: File) => string;
  onBusyChange?: (busy: boolean) => void;
  save?: (file: File, category: Attachment["category"], progress?:(p:UploadProgress)=>void) => Promise<Attachment>;
  load?: (file: Attachment) => Promise<Blob>;
};
// Keep the fallback stable: a new array here retriggers the file-loading effect on every render.
const EMPTY_ATTACHMENTS: Attachment[] = [];
export function SalesAttachments({
  owner,
  orderId,
  ownerName,
  help,
  helpTooltip,
  value = EMPTY_ATTACHMENTS,
  onChange,
  readonly,
  emptyText,
  category,
  images,
  accept,
  validate,
  onBusyChange,
  save,
  load,
}: Props) {
  const orderUpload = category === "imaging" || category === "order-other";
  const proofUpload = ["identity", "practice", "other"].includes(category || "");
  const nativeFlow = orderUpload || proofUpload;
  const selected = orderUpload ? value : category
    ? value.filter((f) =>
        images
          ? f.type.startsWith("image/") &&
            (f.category === category ||
              (!f.category && category === "practice"))
          : images === false
            ? !f.type.startsWith("image/") && f.category === category
          : category === "other"
            ? f.category === "other" || !f.category
            : f.category === category,
      )
    : value;
  const [files, setFiles] = useState<UploadFile[]>([]),
    [preview, setPreview] = useState("");
  const [previewType, setPreviewType] = useState("image");
  const [imagingPreview,setImagingPreview]=useState<Attachment|null>(null);
  const uploadRef = useRef<UploadRef>(null);
  const [failed, setFailed] = useState(false);
  const uploading = useRef(0);
  const folderInput=useRef<HTMLInputElement|null>(null);
  const selectionError=useRef('');
  const [processing,setProcessing]=useState<Partial<ImagingIndex>>({});
  const [retrying,setRetrying]=useState(false);
  async function retryImaging(){
    if(!orderId||!processing.id||retrying)return;
    setRetrying(true);
    try{
      const next=await unifiedRequest<ImagingIndex>('imaging-retry',{orderId,assetId:processing.id});
      setProcessing(prev=>prev.id===next.id&&prev.status==='failed'?next:prev);
    }catch(e){void MessagePlugin.error((e as Error).message)}
    finally{setRetrying(false)}
  }
  const latest = useRef(value);
  latest.current = value;
  useEffect(()=>{
    if(category!=='imaging'||!orderId)return;
    setProcessing({});
    if(!value.some(f=>f.storage==='shared-order'))return;
    let active=true;const sync=()=>void unifiedRequest<ImagingIndex>('imaging?orderId='+encodeURIComponent(orderId)).then(v=>{if(active)setProcessing(v)}).catch(()=>{});
    sync();const timer=setInterval(sync,3000);return()=>{active=false;clearInterval(timer)};
  },[category,orderId,value]);
  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    void Promise.all(
      selected.map(async (f) => {
        let url = "";
        let readable = true;
        let raw: File | undefined;
        if (orderUpload&&f.storage==='shared-order')url='/api/admin/business/order-file?id='+encodeURIComponent(f.id);
        else if (images || nativeFlow) {
          try {
            const blob = await (load ? load(f) : proofUpload&&f.storage==="invitation" ? doctorPreview(owner,f).then(r=>r.blob) : getFile(owner, f));
            if (images) raw = new File([blob], f.name, { type: f.type });
            if (active) {
              url = URL.createObjectURL(blob);
              urls.push(url);
            }
          } catch { readable = false; }
        }
        return {
          ...f,
          url,
          raw,
          status: !nativeFlow || (f.status === "success" && readable) ? "success" as const : "fail" as const,
          response: { id: f.id, ...(!readable && nativeFlow ? {error:"已保存文件不可读取，请重新上传。"}: {}) },
        };
      }),
    ).then((rows) => {
      if (active) { setFiles(current=>orderUpload?[...rows,...current.filter(f=>f.raw&&f.status!=='success'&&!rows.some(r=>r.name===f.name&&r.size===f.size&&(r.relativePath||'')===(f.raw?.webkitRelativePath||'')))]:rows); if (nativeFlow) setFailed(rows.some(f=>f.status==="fail")); }
    });
    return () => {
      active = false;
      urls.forEach(URL.revokeObjectURL);
    };
  }, [value, owner, category, images]);
  const persist = async (input: UploadFile | UploadFile[]) => {
    const f = Array.isArray(input) ? input[0] : input;
    uploading.current++;
    onBusyChange?.(true);
    try {
      const raw = f?.raw;
      if (!raw) throw new Error("无法读取所选文件，请重新选择。");
      if(orderUpload&&raw.size>ORDER_FILE_LIMIT)throw Error(FILE_TOO_LARGE);
      if(orderUpload&&(!raw.size||selectionError.current))throw Error(selectionError.current||'文件为空，请重新选择。');
      const validation = validate?.(raw);
      if (validation) throw new Error(validation);
      const progress=(p:UploadProgress)=>setFiles(current=>{
        const next={...f,raw,status:'progress' as const,percent:p.percent,response:{phase:p.phase}};
        return current.some(row=>row.raw===raw)?current.map(row=>row.raw===raw?next:row):[...current,next];
      });
      const stored = save
        ? await save(raw, category,progress)
        : await saveFile(owner, raw);
      const record = {
        ...stored,
        category: category || ("other" as const),
      };
      latest.current = [...latest.current.filter(f=>f.id!==record.id), record];
      onChange?.(latest.current);
      return {
        status: "success" as const,
        response: {
          files: [record],
        },
      };
    } catch (e) {
      const message = (e as Error).message;
      if(orderUpload)setFiles(current=>current.map(row=>row.raw===f.raw?{...row,status:'fail',response:{error:message}}:row));
      return {
        status: "fail" as const,
        error: message,
        response: { error: message },
      };
    } finally {
      uploading.current--;
      onBusyChange?.(uploading.current > 0);
    }
  };
  const view = async (f: Attachment) => {
    try { if(orderUpload&&f.category==='imaging'&&(orderId||f.orderId)){setImagingPreview(f);return;}if(orderUpload&&f.storage==='shared-order'&&(f.type==='application/pdf'||f.type.startsWith('image/'))){setPreviewType(f.type==='application/pdf'?'pdf':'image');setPreview('/api/admin/business/order-file?id='+encodeURIComponent(f.id)+'&inline=1');return;} if(proofUpload&&!load){const result=await doctorPreview(owner,f);if(preview)URL.revokeObjectURL(preview);setPreviewType("image");setPreview(URL.createObjectURL(result.blob));return;} if (f.type === "application/pdf" || f.type.startsWith("image/")) {
      const blob=await (load ? load(f) : getFile(owner,f));
      if(preview)URL.revokeObjectURL(preview);
      setPreviewType(f.type==="application/pdf" ? "pdf" : "image");setPreview(URL.createObjectURL(blob));
    } else await openFile(owner,f); } catch(e){void MessagePlugin.error((e as Error).message);}
  };
  return (
    <div className={orderUpload?"sales-attachments sales-order-upload":"sales-attachments"} onClickCapture={nativeFlow ? e=>{
      const anchor=(e.target as Element).closest("a");
      if(!anchor)return;
      const row=files.find(f=>f.url===anchor.getAttribute("href"));
      const record=selected.find(f=>f.id===row?.id);
      if(record){e.preventDefault();e.stopPropagation();void view(record);}
    }:undefined}>
      {!readonly && (
        <Upload
          ref={uploadRef}
          onFail={() => setFailed(true)}
          theme={nativeFlow ? "file-flow" : images ? "image" : "file"}
          showThumbnail={!!images}
          multiple
          uploadAllFilesInOneRequest={false}
          onSelectChange={rawFiles=>{selectionError.current=orderUpload&&(rawFiles.length+latest.current.length>ORDER_FILE_COUNT||rawFiles.reduce((n,f)=>n+f.size,0)+latest.current.reduce((n,f)=>n+f.size,0)>ORDER_UPLOAD_QUOTA)?'该订单上传总量不得超过8 GB、文件不得超过12000个。':'';}}
          accept={accept || (images ? "image/png,image/jpeg" : undefined)}
          files={files}
          onChange={nativeFlow ? next=>{setFiles(next);setFailed(next.some(f=>f.status==="fail"));} : undefined}
          requestMethod={persist}
          useMockProgress={false}
          showUploadProgress
          placeholder={orderUpload?help:undefined}
          onRemove={({ file }) => {
            if (!file) return;
            if (nativeFlow) {
              const remaining = files.filter(f => file.id ? f.id !== file.id : f.name !== file.name);
              setFiles(remaining);
              setFailed(remaining.some(f => f.status === "fail"));
            }
            if (!file.id) return;
            if(orderUpload&&orderId)void unifiedRequest('uploads/discard',{orderId,fileId:file.id}).catch(e=>MessagePlugin.error(e.message));
            latest.current = latest.current.filter((f) => f.id !== file.id);
            onChange?.(latest.current);
          }}
        >
          <div className={orderUpload?"sales-upload-buttons":undefined}><Button theme="default" variant="outline" icon={<UploadIcon />}>
            选择文件
          </Button>{category==='imaging'&&<><Button variant="outline" disabled={uploading.current>0} onClick={e=>{e.stopPropagation();folderInput.current?.click();}}>选择文件夹</Button><input ref={node=>{folderInput.current=node;if(node)node.setAttribute('webkitdirectory','');}} type="file" multiple hidden onClick={e=>e.stopPropagation()} onChange={e=>{
            const allSelected=Array.from(e.target.files||[]);const selected=allSelected.filter(file=>/\.(dcm|dicom|nii|nii\.gz|zip)$/i.test(file.name)||!file.name.includes('.'));e.target.value='';if(allSelected.length!==selected.length)void MessagePlugin.info(`已忽略 ${allSelected.length-selected.length} 个非医学影像文件。`);
            if(selected.length+latest.current.length>ORDER_FILE_COUNT||selected.reduce((n,f)=>n+f.size,0)+latest.current.reduce((n,f)=>n+f.size,0)>ORDER_UPLOAD_QUOTA){void MessagePlugin.error('该订单上传总量不得超过8 GB、文件不得超过12000个。');return;}
            selectionError.current='';void Promise.all(selected.map(async raw=>{const item={name:raw.name,size:raw.size,raw,status:'waiting' as const};setFiles(current=>[...current,item]);await persist(item);}));
          }}/></>}{!orderUpload&&help && <p className="sales-upload-help">{help}{helpTooltip && <Tooltip content={helpTooltip}><span aria-label="影像导入说明"><InfoCircleIcon size={16} /></span></Tooltip>}</p>}</div>
        </Upload>
      )}
      {category==='imaging'&&processing.status&&['queued','processing'].includes(processing.status)&&<p role="status">上传完成，医学影像正在后台处理。</p>}
      {category==='imaging'&&processing.status==='completed'&&<p role="status">已解析 {processing.series?.length} 组影像序列，共 {processing.instanceCount} 张。</p>}
      {category==='imaging'&&processing.status==='completed'&&!!processing.issues?.length&&<Alert theme="warning" message={'部分医学影像解析失败，'+processing.issues[0].message}/>}
      {category==='imaging'&&processing.status==='failed'&&<Alert theme="warning" message={<>{processing.error||processing.issues?.[0]?.message||'影像解析失败，请检查文件。'}{import.meta.env.DEV&&import.meta.env.VITE_LOCAL_HANDOFF==='1'&&processing.error?.includes('影像服务未就绪')&&' 本机请执行 pnpm imaging:setup。'} <Button theme="primary" variant="text" size="small" loading={retrying} onClick={()=>void retryImaging()}>重新解析</Button></>}/>}
      {!readonly && nativeFlow && failed && (
        <Button
          variant="text"
          theme="primary"
          disabled={uploading.current > 0}
          onClick={() => uploadRef.current?.uploadFiles()}
        >
          重新上传
        </Button>
      )}
      {readonly && selected.length === 0 && (emptyText ? <p>{emptyText}</p> : <Empty/>)}
      {(readonly ? selected : []).map((f) => (
        <div className="sales-attachment-record" key={f.id}>
          <Button
            variant="text"
            theme="primary"
            onClick={() =>
              void view(f)
            }
          >
            {f.name}
          </Button>
          <span>
            {f.name.split(".").at(-1)?.toUpperCase()} ·{" "}
            {(f.size / 1024).toFixed(1)} KB
          </span>
          <span>
            {(f.uploadedBy === owner ? ownerName : f.uploadedBy) ||
              "未记录上传人"}{" "}
            · {f.uploadedAt ? formatAuditTime(f.uploadedAt) : "未记录上传时间"}
          </span>
          <span>已保存</span><Button variant="text" theme="primary" onClick={()=>void openFile(owner,f).catch(e=>MessagePlugin.error(e.message))}>下载</Button>
          {(f.type === "application/pdf" || f.type.startsWith("image/")) && (
            <Button
              variant="text"
              onClick={() =>
                void view(f)
              }
            >
              预览
            </Button>
          )}
        </div>
      ))}
      {imagingPreview&&<IndexedImagingPreview orderId={orderId||imagingPreview.orderId!} fileId={imagingPreview.id} onClose={()=>setImagingPreview(null)}/>}
      <Dialog
        visible={!!preview}
        header="资料预览"
        footer={false}
        onClose={() => {
          if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
          setPreview("");
        }}
      >
        {previewType === "pdf" ? <iframe title="订单附件PDF预览" src={preview} className="sales-attachment-pdf" /> : <img alt="附件预览" src={preview} className="sales-attachment-preview" />}
      </Dialog>
    </div>
  );
}
