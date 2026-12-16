import {useEffect, useRef, useState} from 'react'
import {Button, Dialog, Input, MessagePlugin} from 'tdesign-react'
import {useAuth, useWorkspaceStorage} from '../auth/AuthContext'
import {commitReconstructionDrafts} from './workspaceDraft'
import {createLocalProject,openLocalProject,resumeLocalProject,saveProject,saveProjectAs,
  type LocalProject,type ProjectView} from './projectFiles'

type Action='dicom'|'nifti'|'open'|'saveAs'
type Props={
  id:string; parentId:string; local?:LocalProject; view:ProjectView; source:boolean; ready:boolean
  readOnly:boolean; dirty:boolean; savedAt?:string; editorBlock:string; draft:boolean; preview:boolean; generating:boolean
  onOpen:(project:LocalProject)=>void; onSave:(notify?:boolean)=>boolean; onDirty:()=>void
  recordingGuard:()=>boolean
}
const titles={dicom:'新 DICOM 项目',nifti:'新 NIfTI 项目',open:'打开项目',saveAs:'另存为'}
const errorText=(error:unknown)=>error instanceof Error?error.message:'工程操作失败，请重试。'
const events=['clinivol-reconstruction-before-leave','clinivol-workspace-save-before-switch','clinivol-before-account-change']

export function useEngineeringFiles(props:Props) {
  const {id,parentId,local,view,source,ready,readOnly,editorBlock,draft,preview}=props
  const storage=useWorkspaceStorage(),owner=useAuth().user?.id||''
  const recentKey='clinivol-local-projects:'+parentId
  type Entry={id:string;name:string}
  const [recent]=useState<Entry[]>(()=>{
    try{const rows=JSON.parse(storage.getItem(recentKey)||'[]');return Array.isArray(rows)?rows:[]}catch{return []}
  })
  const [action,setAction]=useState<Action>()
  const [name,setName]=useState('')
  const [files,setFiles]=useState<File[]>([])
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
    if(leaving.current||pending||!props.recordingGuard())return false
    if(readOnly)return true
    if(editorBlock){void MessagePlugin.warning(editorBlock);return false}
    const active=busy.current
    if(active&&!await active)return false
    const needsSave=!active&&(dirty||state==='failed')
    if(!draft&&!preview&&!needsSave)return true
    leaving.current=true
    try{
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
    setFiles([]);setError('');setName(local?.name||'三维重建工程');setAction(next)
  }
  const execute=async(resume?:string)=>{
    if(!action||pending||readOnly)return
    setError('')
    if(action!=='saveAs'&&!await guard())return
    setPending(true)
    try{
      if(action==='saveAs'){
        await saveProjectAs(id,view,name)
        setAction(undefined)
      }else{
        const project=resume?await resumeLocalProject(parentId,resume)
          :action==='open'?await openLocalProject(parentId,files[0])
          :await createLocalProject(parentId,action,files)
        try{
          storage.setItem(recentKey,JSON.stringify([{id:project.id,name:project.name},...recent.filter(p=>p.id!==project.id)]))
        }catch{void MessagePlugin.warning('本机无法保存最近工程列表，请使用另存为保留工程文件。')}
        props.onOpen(project)
      }
    }catch(error){setError(errorText(error))}
    finally{setPending(false)}
  }
  const finish=(ok:boolean)=>{decision?.finish(ok);setDecision(undefined)}
  return {show,save,state,dirty,onDirty,savedAt:stamp??(local?local.savedAt:props.savedAt),pending,
    dialog:<>{action&&<Dialog key={action} visible header={titles[action]} width={480}
      closeOnOverlayClick={false} onClose={()=>{if(!pending)setAction(undefined)}}
      cancelBtn={{content:'取消',disabled:pending}} onConfirm={()=>void execute()}
      confirmBtn={{content:action==='saveAs'?'保存文件':action==='open'?'打开':'创建工程',loading:pending,
        disabled:pending||(action==='saveAs'?!name.trim():!files.length)}}>
      {error&&<p role="alert" style={{color:'var(--td-error-color)'}}>{error}</p>}
      {action==='saveAs'?<Input aria-label="工程文件名称" value={name} onChange={setName} suffix=".cvp" maxlength={180}/>
        :<input aria-label={titles[action]} type="file" disabled={pending}
          multiple={action==='dicom'} accept={action==='dicom'?'.dcm,.dicom,.ima,.zip,application/dicom':action==='open'?'.cvp':'.nii,.nii.gz,.gz'}
          onChange={event=>{setError('');setFiles(Array.from(event.target.files||[]))}}/>}
      <p>{action==='open'||action==='saveAs'?'工程文件引用本机影像和模型资源，需在当前账号及原任务下打开。':
        (action==='dicom'?'选择 DICOM 切片或序列 ZIP。':'选择 .nii 或 .nii.gz 影像。')+'新工程独立保存，不会更改订单源影像或提交成果。'}</p>
      {action==='open'&&recent.length>0&&<div className="reconstruction-recent">
        <strong>本机工程</strong>
        {recent.map(row=><Button key={row.id} block variant="text" disabled={pending||row.id===id}
          onClick={()=>void execute(row.id)}>{row.name}{row.id===id?'（当前工程）':''}</Button>)}
      </div>}
      {pending&&<p role="status">{action==='saveAs'?'正在核验工程资源…':'正在校验文件并载入工程…'}</p>}
    </Dialog>}
    {decision&&<Dialog visible header="存在未保存修改" theme="warning" placement="center" width={560}
      confirmBtn={decision.save?'保存并继续':'放弃草稿并继续'} cancelBtn="继续编辑" closeOnOverlayClick={false}
      onConfirm={()=>finish(true)} onClose={()=>finish(false)}>
      <div className="dialog-copy">
        {decision.save&&<p>当前工作有未保存的修改，保存成功后将继续操作。</p>}
        {(draft||preview)&&<p>离开将放弃尚未确认的标注、参数或分割预览。</p>}
      </div>
    </Dialog>}</>}
}
