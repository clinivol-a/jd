import {useEffect, useRef, useState} from 'react'
import type {FilePickerWindow} from './saveInFolder'
import {Alert, Button, Checkbox, Dialog, Input, Loading, MessagePlugin, Progress} from 'tdesign-react'
import {FileIcon, FolderIcon} from '../design-system/tdesign'
import {formatBytes, ORDER_FILE_COUNT} from '../imaging/limits.mjs'
import {DialogHint} from './DialogHint'
import RecentProjects, {type RecentProject} from './RecentProjects'
import './engineeringFiles.css'
import {useAuth, useWorkspaceStorage} from '../auth/AuthContext'
import {commitReconstructionDrafts} from './workspaceDraft'
import {createLocalProject,openLocalProject,resumeLocalProject,saveProject,saveProjectAs,
  type LocalProject,type ProjectView} from './projectFiles'

type Action='dicom'|'nifti'|'history'|'open'|'saveAs'
type Props={
  id:string; parentId:string; patient?:string; local?:LocalProject; view:ProjectView; source:boolean; ready:boolean
  readOnly:boolean; dirty:boolean; savedAt?:string; editorBlock:string; draft:boolean; preview:boolean; generating:boolean
  onOpen:(project:LocalProject)=>void; onSave:(notify?:boolean)=>boolean; onDirty:()=>void
  recordingGuard:()=>boolean|Promise<boolean>
}
const titles={dicom:'新 DICOM 项目',nifti:'新 NIfTI 项目',history:'历史文件',open:'打开项目',saveAs:'另存为'}
const fileHints={
  dicom:'支持切片、文件夹及 ZIP、7Z、RAR、TAR、TAR.GZ、TAR.BZ2 压缩包。',
  nifti:'请选择 .nii 或 .nii.gz 文件。',
  open:'可打开原账号和当前任务下的 .cvp 工程文件。',
  saveAs:'工程文件引用本机资源，仅限原账号和原任务打开。',
}
const errorText=(error:unknown)=>error instanceof Error?error.message:'工程操作失败，请重试。'
const events=['clinivol-reconstruction-before-leave','clinivol-workspace-save-before-switch','clinivol-before-account-change']

// Real DICOM media can store slices without extensions. Match the existing
// reader's header check locally rather than sending unrelated folder contents.
async function folderSlices(files:File[],active:()=>boolean) {
  const slices:File[]=[]
  const candidates=files.filter(file=>file.size>=132&&!/^DICOMDIR$/i.test(file.name)&&
    !file.webkitRelativePath.split('/').some(part=>part.startsWith('.')))
  for(let start=0;start<candidates.length&&active();start+=32){
    const batch=candidates.slice(start,start+32)
    const signatures=await Promise.all(batch.map(file=>file.slice(128,132).text()))
    slices.push(...batch.filter((_,i)=>signatures[i]==='DICM'))
    if(slices.length>ORDER_FILE_COUNT)throw Error('请一次选择不超过 12000 个影像文件。')
  }
  return slices
}

export function useEngineeringFiles(props:Props) {
  const {id,parentId,local,view,source,ready,readOnly,editorBlock,draft,preview}=props
  const storage=useWorkspaceStorage(),owner=useAuth().user?.id||''
  const recentKey='clinivol-local-projects:'+parentId
  const [previewSeries,setPreviewSeries]=useState('')
  const [directory,setDirectory]=useState<FileSystemDirectoryHandle>()
  const [preprocess,setPreprocess]=useState(false)
  const [redact,setRedact]=useState({enabled:false,dates:true,facility:true})
  const [recent,setRecent]=useState<RecentProject[]>(()=>{
    let history:RecentProject[]=[]
    try{
      const rows=JSON.parse(storage.getItem(recentKey)||'[]')
      if(Array.isArray(rows))history=rows.filter(row=>typeof row?.id==='string'&&typeof row.name==='string')
    }catch{/* Ignore invalid browser history. */}
    // Direct demo entry bypasses the file picker. Include it in the list that
    // is persisted when another project opens, so the demo can be resumed.
    if(!local?.demo)return history
    const current={id:local.id,name:local.name,activeSeries:local.view.activeSeries,search:local.search,openedAt:new Date().toISOString()}
    return [current,...history.filter(row=>row.id!==local.id)]
  })
  const [selected,setSelected]=useState('')
  const [upload,setUpload]=useState(0)
  const [action,setAction]=useState<Action>()
  const [name,setName]=useState('')
  const picker=useRef<HTMLInputElement>(null)
  const [files,setFiles]=useState<File[]>([])
  const [checking,setChecking]=useState(false)
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  const [stamp,setStamp]=useState(local?.savedAt)
  const [localDirty,setLocalDirty]=useState(false)
  const [state,setState]=useState<'saving'|'saved'|'failed'>('saved')
  const [retry,setRetry]=useState(0)
  const [decision,setDecision]=useState<{finish:(ok:boolean)=>void;save:boolean}>()
  const leaving=useRef(false)
  const version=useRef(0)
  const busy=useRef<Promise<boolean>>()
  const dirty=local?localDirty:props.dirty
  const onDirty=()=>{
    if(readOnly)return
    version.current++
    if(local)setLocalDirty(true)
    else props.onDirty()
  }
  const save=async(notify=false,leaving=false):Promise<boolean>=>{
    const block=editorBlock||(source&&!ready?'请先加载有效的影像序列':props.generating?'正在生成模型，请稍后保存':'')
    if(readOnly||block||(!leaving&&(draft||preview))){
      if(notify||leaving)void MessagePlugin.warning(block||'请先完成当前编辑')
      return false
    }
    if(busy.current)return busy.current
    const start=version.current
    setState('saving')
    const write=async()=>{
      try{
        const result=source&&ready?await saveProject(id,view):undefined
        // A response for an earlier camera/slice position must never clear a newer draft.
        if(start!==version.current){setRetry(n=>n+1);return false}
        if(local){
          if(!result)throw Error('请等待源影像载入完成')
          commitReconstructionDrafts(storage,owner,id)
          setLocalDirty(false)
        }else if(!props.onSave(false))throw Error('未能保存工程草稿，请重试。')
        setStamp(result?.savedAt);setState('saved')
        if(notify)void MessagePlugin.success('工程已保存')
        return true
      }catch(e){setState('failed');void MessagePlugin.error(errorText(e));return false}
    }
    busy.current=write()
    try{return await busy.current}finally{busy.current=undefined}
  }
  const guard=async()=>{
    if(leaving.current||pending)return false
    leaving.current=true
    try{
      if(!await props.recordingGuard())return false
      if(readOnly)return true
      if(editorBlock){void MessagePlugin.warning(editorBlock);return false}
      const active=busy.current
      if(active&&!await active)return false
      const needsSave=!active&&(dirty||state==='failed')
      if(!draft&&!preview&&!needsSave)return true
      const proceed=await new Promise<boolean>(finish=>setDecision({finish,save:needsSave}))
      return proceed&&(!needsSave||await current.current.save(false,true))
    }finally{leaving.current=false}
  }
  const current=useRef({guard,save})
  current.current={guard,save}
  const revision=version.current
  useEffect(()=>{
    if(readOnly||!dirty||draft||editorBlock||preview||source&&!ready||props.generating||decision)return
    const timer=window.setTimeout(()=>void current.current.save(),650)
    return()=>window.clearTimeout(timer)
  },[dirty,revision,readOnly,ready,draft,editorBlock,preview,source,retry,props.generating,decision])
  useEffect(()=>{
    if(!dirty&&!draft&&!preview&&!pending&&!editorBlock)return
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return()=>window.removeEventListener('beforeunload',warn)
  },[dirty,draft,preview,pending,editorBlock])
  useEffect(()=>{
    const before=(e:Event)=>{
      const {checks,taskIds}= (e as CustomEvent<{checks:Promise<boolean>[];taskIds?:string[]}>).detail
      if(!taskIds||taskIds.includes(parentId))checks.push(current.current.guard())
    }
    const shortcut=(e:KeyboardEvent)=>{
      if(!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='s')return
      e.preventDefault()
      if(!readOnly&&!pending&&!action)void current.current.save(true)
    }
    events.forEach(name=>window.addEventListener(name,before))
    window.addEventListener('keydown',shortcut)
    return()=>{events.forEach(name=>window.removeEventListener(name,before));window.removeEventListener('keydown',shortcut)}
  },[parentId,readOnly,pending,action])
  const show=(next:Action)=>{
    setPreviewSeries('');setPreprocess(false);setDirectory(undefined);setRedact({enabled:false,dates:true,facility:true})
    setChecking(false);setSelected('');setFiles([]);setError('');setName(local?.name||'三维重建工程');setAction(next)
  }
  const chooseDirectory=async()=>{
    try{setDirectory(await (window as FilePickerWindow).showDirectoryPicker?.({mode:'readwrite'}))}
    catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError(errorText(e))}
  }
  const forget=()=>{
    const rows=recent.filter(row=>row.id!==selected)
    try{storage.setItem(recentKey,JSON.stringify(rows));setRecent(rows);setSelected('');setPreviewSeries('')}
    catch(e){setError(errorText(e))}
  }
  const pick=(folder=false,archive=false)=>{
    const input=picker.current
    if(!input)return
    if(action==='dicom')input.accept=folder?'':archive?'.zip,.7z,.rar,.tar,.gz,.bz2':'.dcm,.dicom,.ima,.zip,.7z,.rar,.tar,.gz,.bz2,application/dicom'
    input.toggleAttribute('webkitdirectory',folder)
    input.click()
  }
  const selectFiles=async(input:HTMLInputElement)=>{
    const chosen=Array.from(input.files||[])
    input.value=''
    if(!chosen.length)return
    setSelected('');setError('')
    if(!input.hasAttribute('webkitdirectory')){setFiles(chosen);return}
    setChecking(true);setFiles([])
    const active=()=>picker.current===input
    try{
      const images=await folderSlices(chosen,active)
      if(!active())return
      if(!images.length)setError('文件夹中没有有效的 DICOM 切片，请重新选择。')
      else setFiles(images)
    }catch(e){
      if(active())setError(e instanceof DOMException?'无法读取文件夹，请检查权限后重试。':errorText(e))
    }finally{if(active())setChecking(false)}
  }
  const execute=async()=>{
    if(!action||pending||readOnly)return
    if(action==='history'&&!selected)return
    setError('')
    if(action!=='saveAs'&&!await guard())return
    setUpload(0);setPending(true)
    try{
      if(action==='saveAs'){
        await saveProjectAs(id,view,name,directory)
        setAction(undefined)
      }else{
        const project=action==='history'||selected?await resumeLocalProject(parentId,selected)
          :action==='open'?await openLocalProject(parentId,files[0])
          :await createLocalProject(parentId,action,files,setUpload,redact)
        if(preprocess)project.preprocess=true
        if(selected&&previewSeries&&project.view.activeSeries!==previewSeries){
          project.view={...project.view,activeSeries:previewSeries,viewport:undefined}
        }
        try{
          const latest={id:project.id,name:project.name,activeSeries:project.view.activeSeries,search:[project.anonymous?'匿名患者':props.patient,project.search].filter(Boolean).join(' '),openedAt:new Date().toISOString()}
          storage.setItem(recentKey,JSON.stringify([latest,...recent.filter(p=>p.id!==project.id)]))
        }catch{void MessagePlugin.warning('本机无法保存最近工程列表，请使用另存为保留工程文件。')}
        props.onOpen(project)
      }
    }catch(error){setError(errorText(error))}
    finally{setPending(false)}
  }
  const finish=(ok:boolean)=>{decision?.finish(ok);setDecision(undefined)}
  const historyOnly=action==='history'
  const showRecent=(historyOnly||action==='open')&&recent.length>0
  const emptyHistory=historyOnly&&!recent.length
  const importing=action==='dicom'||action==='nifti'
  const folder=files[0]?.webkitRelativePath?.split('/')[0]
  return {show,save,state,dirty,onDirty,savedAt:stamp??(local?local.savedAt:props.savedAt),pending,
    dialog:<>{action&&<Dialog key={action} visible className="engineering-file-dialog" placement="center" header={titles[action]} width={showRecent?816:action==='dicom'?560:480}
      closeOnOverlayClick={false} onClose={()=>{if(!pending)setAction(undefined)}}
      cancelBtn={{content:'取消',disabled:pending}} onConfirm={()=>emptyHistory?show('open'):void execute()}
      confirmBtn={{content:action==='saveAs'?'保存文件':historyOnly?'打开项目':action==='open'?'打开':'创建工程',loading:pending,
        disabled:pending||(action==='saveAs'?!name.trim():!emptyHistory&&!files.length&&!selected)}}>
      {error&&<div role="alert"><Alert theme="error" message={error}/></div>}
      {!historyOnly&&<DialogHint>{fileHints[action]}</DialogHint>}
      <div className="engineering-file-content">
      {emptyHistory&&<span className="engineering-empty" role="status">暂无历史文件。在本机新建或打开的工程会显示在这里。</span>}
      {action==='saveAs'?<div className="bench-form">
        <label><span>文件名称</span>
          <Input value={name} disabled={pending}
            onChange={value=>{setName(value);setError('')}} suffix={/\.cvp$/i.test(name)?undefined:'.cvp'} maxlength={180}/>
        </label>
        {(window as FilePickerWindow).showDirectoryPicker&&<div className="engineering-file-format"><span>保存位置</span>
          <div className="engineering-file-picker"><Button variant="outline" theme="default" disabled={pending} onClick={chooseDirectory}>选择目录</Button>
            <span>{directory?.name||'浏览器默认下载位置'}</span></div></div>}
        <div className="engineering-file-format"><span>文件类型</span><span>CliniVol 工程文件（.cvp）</span></div>
      </div>:!historyOnly&&<>
        <input ref={picker} hidden aria-label={titles[action]} type="file" disabled={pending||checking}
          multiple={action==='dicom'} accept={action==='dicom'?'.dcm,.dicom,.ima,.zip,application/dicom':action==='open'?'.cvp':'.nii,.nii.gz,.gz'}
          onChange={event=>void selectFiles(event.currentTarget)}/>
        <div className="engineering-file-picker">
          <Button variant="outline" icon={<FileIcon size={16}/>} disabled={pending||checking} onClick={()=>pick()}>
            {files.length?'重新选择':'选择文件'}
          </Button>
          {action==='open'&&<Button variant="outline" theme="default" disabled={pending} onClick={()=>show('dicom')}>导入 DICOM</Button>}
          {action==='dicom'&&'webkitdirectory' in HTMLInputElement.prototype&&
            <Button variant="outline" icon={<FolderIcon size={16}/>} disabled={pending||checking} onClick={()=>pick(true)}>选择文件夹</Button>}
          {action==='dicom'&&<Button variant="outline" theme="default" disabled={pending||checking} onClick={()=>pick(false,true)}>选择压缩包</Button>}
        </div>
        {checking&&<Loading size="small" text="正在识别切片"/>}
        {!!files.length&&<div className="engineering-file-selection">
          <span role="status" title={folder||files[0].name}>
            {folder?folder+' · '+files.length+' 个文件':files.length===1?files[0].name:'已选择 '+files.length+' 个文件'}
          </span>
          <span className="engineering-file-size">{formatBytes(files.reduce((total,file)=>total+file.size,0))}</span>
          <Button variant="text" disabled={pending} onClick={()=>{setFiles([]);setError('')}}>清空</Button>
        </div>}
      </>}
      {showRecent&&<RecentProjects onRemove={forget} onPreview={setPreviewSeries} rows={recent} currentId={id} selected={selected} disabled={pending}
        onSelect={value=>{setError('');setPreviewSeries('');setSelected(value);setFiles([])}}/>}
      {(importing||action==='open'||showRecent)&&<div className="engineering-file-picker">
        {action==='dicom'&&<Checkbox checked={redact.enabled} disabled={pending} onChange={enabled=>setRedact({...redact,enabled})}>DICOM 标签脱敏</Checkbox>}
        <Checkbox checked={preprocess} disabled={pending} onChange={setPreprocess}>加载后打开预处理</Checkbox>
      </div>}
      {action==='dicom'&&redact.enabled&&<div className="engineering-redact">
        <strong>脱敏设置</strong>
        <div className="engineering-file-picker">
          <Checkbox checked disabled>患者身份与私有标签</Checkbox>
          <Checkbox checked={redact.facility} disabled={pending} onChange={facility=>setRedact({...redact,facility})}>机构与人员</Checkbox>
          <Checkbox checked={redact.dates} disabled={pending} onChange={dates=>setRedact({...redact,dates})}>检查日期与时间</Checkbox>
        </div>
        <span>仅清理工程副本中的指定标签。像素内文字、自由文本和 UID 可能保留。</span>
      </div>}
      </div>
      {pending&&<div className="engineering-file-progress" role="status">
        {importing&&upload<100?<><span>正在传输影像</span><Progress percentage={upload}/></>:
          <Loading size="small" text={action==='saveAs'?'正在核验工程资源':importing?'正在解析影像序列':'正在校验并载入工程'}/>}
      </div>}
    </Dialog>}
    {decision&&<Dialog visible className="engineering-file-dialog" header="存在未保存修改" theme="warning" placement="center" width={560}
      confirmBtn={decision.save?'保存并继续':'放弃草稿并继续'} cancelBtn="继续编辑" closeOnOverlayClick={false}
      onConfirm={()=>finish(true)} onClose={()=>finish(false)}>
      <div className="dialog-copy">
        {decision.save&&<p>当前工作有未保存的修改，保存成功后将继续操作。</p>}
        {(draft||preview)&&<p>离开将放弃尚未确认的标注、参数或分割预览。</p>}
      </div>
    </Dialog>}</>}
}
