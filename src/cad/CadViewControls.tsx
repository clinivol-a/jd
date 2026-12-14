import {useWorkspaceStorage} from '../auth/AuthContext'
import {useEffect,useState} from 'react'
import {Button,Dialog,Input,MessagePlugin} from 'tdesign-react'
import {DeleteIcon} from '../design-system/tdesign'
import ViewCube from '../professional/ViewCube'
import type {ViewCubeAdapter} from '../professional/viewCubeGeometry'
import type {CadViewState} from './CadScene'
import type {CadCamera} from './cadProject'
type NamedView={name:string;camera:CadCamera}
function validCamera(value: unknown): value is CadCamera {
  const camera = value as CadCamera | undefined
  return Boolean(camera && [camera.position, camera.target].every((vector) => Array.isArray(vector) && vector.length === 3 && vector.every(Number.isFinite)) && Number.isFinite(camera.zoom) && camera.zoom > 0)
}
export default function CadViewControls({ view, taskId, adapter, disabled=false, namedRequest, onCapture, onRestore }: {
  view: CadViewState; taskId: string; adapter: ViewCubeAdapter; disabled?:boolean; namedRequest:number; onCapture: () => CadCamera | undefined; onRestore: (camera: CadCamera) => void
}) {
  const storage=useWorkspaceStorage()
  const [namedOpen, setNamedOpen] = useState(false)
  const [name, setName] = useState('')
  const [named, setNamed] = useState<NamedView[]>(() => {
    try { const saved = JSON.parse(storage.getItem(`clinivol-cad-named-views-${taskId}`) ?? '[]'); return Array.isArray(saved) ? saved.filter((item) => typeof item?.name === 'string' && validCamera(item.camera)).slice(0,20) : [] } catch { return [] }
  })
  const saveNamed = () => {
    const camera = onCapture(); const trimmed = name.trim()
    if (!trimmed || !camera) return
    if (named.some((item) => item.name === trimmed)) { void MessagePlugin.warning('该视角名称已存在，请使用其他名称'); return }
    const next = [...named, { name: trimmed, camera }].slice(-20)
    try { storage.setItem(`clinivol-cad-named-views-${taskId}`, JSON.stringify(next)); setNamed(next); setName(''); void MessagePlugin.success('视角已保存到本机') } catch { void MessagePlugin.error('视角保存失败，请检查本地存储空间') }
  }
  const deleteNamed = (name: string) => {
    const next = named.filter((item) => item.name !== name)
    try { storage.setItem(`clinivol-cad-named-views-${taskId}`, JSON.stringify(next)); setNamed(next) } catch { void MessagePlugin.error('视角删除失败，请重试') }
  }
  useEffect(()=>{if(namedRequest)setNamedOpen(true)},[namedRequest])
  return <>
    <ViewCube quaternion={view.cubeQuaternion} adapter={adapter} disabled={disabled} className="cad-view-cube"/>
    <Dialog visible={namedOpen} header="命名视图" width={400} confirmBtn={{ content: '保存当前视角', disabled: !name.trim() }} cancelBtn="关闭" onConfirm={saveNamed} onClose={() => setNamedOpen(false)} onCancel={() => setNamedOpen(false)}><div className="cad-named-views"><Input value={name} onChange={setName} maxlength={30} placeholder="输入视角名称" aria-label="视角名称" />{named.length ? named.map((item) => <div key={item.name}><span>{item.name}</span><Button variant="text" onClick={() => { onRestore(item.camera); setNamedOpen(false) }}>调用</Button><Button variant="text" shape="square" aria-label={`删除视角 ${item.name}`} icon={<DeleteIcon size={16} />} onClick={() => deleteNamed(item.name)} /></div>) : <p>尚无命名视图。保存后可在本机再次调用。</p>}</div></Dialog>
  </>
}
