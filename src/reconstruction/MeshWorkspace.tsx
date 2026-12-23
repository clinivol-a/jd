import {useEffect,useRef,useState} from 'react'
import {Alert,Button,Checkbox,Dialog,Input,MessagePlugin,Radio,Select} from 'tdesign-react'
import {BrushIcon,ChartBarIcon,ChevronLeftIcon,ChevronRightIcon,CompassIcon,CursorIcon,DownloadIcon,EditIcon,FolderOpenIcon,MoveIcon,RotateIcon} from 'tdesign-icons-react'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import ViewCube from '../professional/ViewCube'
import {zUpFaces,type CubeQuaternion} from '../professional/viewCubeGeometry'
import {download,nameOf,unique,type Bench} from './useBench'
import {createMeshEditor,type BrushOptions,type MeshStatus,type SelectionReport} from './meshEditor'
import './meshWorkspace.css'

const empty:MeshStatus={selection:0,area:0,points:0,faces:0,undo:false,redo:false,dirty:false,selectionUndo:false,selectionRedo:false,preview:false}
const groups=[
 {label:'网格编辑',tools:['编辑轮廓','光滑操作','减面操作','包裹操作','3D 布尔操作']},
 {label:'模型变换',tools:['移动','旋转','镜像操作','重新缩放']},
]
const panels=[['选择',CursorIcon],['编辑',EditIcon],['分析',ChartBarIcon],['显示',CompassIcon]] as const
const tools=[['点选',CursorIcon],['平移',MoveIcon],['旋转视图',RotateIcon],['画刷',BrushIcon]] as const
type Panel=typeof panels[number][0]
const secondary={variant:'outline',theme:'default'} as const

export function MeshWorkspace({b,initial,brush=false}:{b:Bench;initial?:string;brush?:boolean}){
  const [id,choose]=useState(initial)
  const mask=b.masks.find(m=>m.fileId===id)
  const model=mask||b.models.find(m=>m.fileId===id)
  const surface=id&&b.assets[id]?.surface
  const [canvas,setCanvas]=useState<HTMLCanvasElement|null>(null)
  const editor=useRef<ReturnType<typeof createMeshEditor>>()
  const [quaternion,orient]=useState<CubeQuaternion>([0,0,0,1])
  const [issue,setIssue]=useState('')
  const [operation,setOperation]=useState('编辑轮廓')
  const [status,setStatus]=useState(empty)
  const [custom,rename]=useState<string>()
  const [settings,configure]=useState<BrushOptions>({
    tool:brush?'轮廓画笔':'画刷',mode:'抓取',radius:5,visible:true,diameter:20,depth:14,cone:1,dark:false,wire:false,grid:true
  })
  const [strength,setStrength]=useState(50),[passes,setPasses]=useState(1)
  const [preserve,setPreserve]=useState(false),[navigation,setNavigation]=useState(true)
  const [panel,setPanel]=useState<Panel>(brush?'编辑':'选择')
  const [folded,fold]=useState(false)
  const scroll=useRef<HTMLDivElement>(null)
  const [report,setReport]=useState<SelectionReport>()
  const current=useRef(settings)
  current.current=settings
  useEffect(()=>{
    setIssue('')
    setStatus(empty)
    setReport(undefined)
    if(!surface||!canvas)return
    try{
      const engine=createMeshEditor(canvas,surface,()=>current.current,next=>{
        setStatus(next)
        setReport(undefined)
      },orient)
      editor.current=engine
      return ()=>{engine.dispose();editor.current=undefined}
    }catch{setIssue('无法显示网格，请检查模型文件及浏览器 WebGL 支持。')}
  },[surface,id,canvas])
  useEffect(()=>{editor.current?.draw()},[settings.dark,settings.wire,settings.grid])
  const {dirty,selection,preview}=status
  const busy=!!b.busy
  const locked=busy||b.formal||!status.faces
  const name=custom??unique((model?nameOf(model):'').slice(0,60)+' · 轮廓编辑',b.models)
  const lastSelectionTool=useRef('画刷')
  const select=(tool:string)=>configure(s=>({...s,tool}))
  const switchPanel=(next:Panel)=>{
    fold(false)
    setPanel(next)
    scroll.current?.scrollTo(0,0)
    if(panel==='选择')lastSelectionTool.current=settings.tool
    if(next==='选择')select(lastSelectionTool.current)
    if(next==='编辑')select('轮廓画笔')
    if(next==='分析'||next==='显示')select('旋转视图')
  }
  const detect=()=>{
    if(!selection)return
    setReport(editor.current?.detect())
    switchPanel('分析')
  }
  const unchanged=useRef<ReturnType<typeof MessagePlugin.info>>()
  const clearUnchanged=()=>{
    if(unchanged.current)MessagePlugin.close(unchanged.current)
    unchanged.current=undefined
  }
  // A failed attempt must not stay over the next valid preview.
  useEffect(()=>clearUnchanged,[id,strength,passes,preserve])
  const optimize=()=>{
    clearUnchanged()
    if(!editor.current?.optimize(strength/100,passes,preserve))
      unchanged.current=MessagePlugin.info('所选顶点未发生变化，请扩大选区或调整平滑参数。')
  }
  const proceed=()=>{
    if(!model||busy||b.formal)return
    if(preview){
      editor.current?.finishPreview(true)
      return
    }
    if(!dirty&&selection){
      if(panel!=='编辑')switchPanel('编辑')
      optimize()
      return
    }
    if(!dirty){
      if(mask){
        b.select('蒙版',[mask.fileId])
        b.open('计算零件')
        return
      }
      b.select('对象',[model.fileId])
      b.open(operation)
      return
    }
    const edited=editor.current?.exportMesh()
    if(!edited||!name.trim())return
    void b.run('正在保存编辑结果',async()=>{
      const data=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(String(reader.result).split(',')[1])
        reader.onerror=()=>reject(Error('读取网格失败'))
        reader.readAsDataURL(new Blob([edited]))
      })
      const row=await b.api({mode:'geometry',tool:'编辑轮廓',brush:true,edited:data,ids:[model.fileId],
        style:{name:name.trim(),color:model.style.color}})
      b.refresh('对象',[row.fileId])
    })
  }
  function number(key:'radius'|'diameter'|'depth'|'cone',label:string,min:number,max:number,step:number){
    return <label>{label}
      <ProfessionalInputNumber aria-label={label} value={settings[key]} min={min} max={max} step={step}
        decimalPlaces={key==='cone'?2:1} onChange={n=>{if(typeof n==='number')configure(s=>({...s,[key]:n}))}}/>
    </label>
  }
  const close=()=>{
    if(busy)return
    if(preview)editor.current?.finishPreview(false)
    else b.close()
  }
  const action=preview?'应用平滑':dirty?'保存为新模型':selection?'预览平滑':brush?'保存为新模型':mask?'计算零件':'下一步'
  const tip=preview?'左键旋转预览':settings.tool==='轮廓画笔'?(selection?'左键仅编辑选区':'左键编辑表面'):
    settings.tool==='画刷'||settings.tool==='点选'?'左键'+(settings.tool==='画刷'?'涂选':'点选')+' · Ctrl / ⌘ 擦除':'左键'+settings.tool
  const downloadMesh=()=>{
    const data=editor.current?.exportMesh()
    if(data&&model)download(data,(dirty?name.trim():nameOf(model))+'.stl')
  }
  return <Dialog visible mode="full-screen" className="rebuild-dialog mesh-workspace" dialogClassName="mesh-full"
    header={brush?'编辑轮廓':'Mesh 编辑'} width="100vw" closeOnOverlayClick={false} onClose={close}
    onConfirm={proceed} cancelBtn={{content:preview?'取消预览':'取消',variant:'outline',disabled:busy}}
    confirmBtn={{content:action,loading:busy,disabled:!model||busy||b.formal||action==='保存为新模型'&&(!dirty||!name.trim())}}>
    {(b.error||issue)&&<Alert theme="error" message={b.error||issue}/>}
    <div className="mesh-content" data-folded={folded} data-busy={busy}>
      <nav className="mesh-rail" aria-label="网格工具">
        <Button theme="default" variant="text" aria-label="导入 STL" title="导入 STL"
          disabled={dirty||preview||busy||!b.importInput?.current||b.formal} onClick={()=>b.importInput.current?.click()}>
          <FolderOpenIcon size={21}/>导入
        </Button>
        {panels.map(([key,Icon])=><Button key={key} theme="default" variant="text" onClick={()=>switchPanel(key)}
          aria-pressed={panel===key} disabled={preview&&key!=='编辑'}>
          <Icon size={21}/>{key}
        </Button>)}
        <Button theme="default" variant="text" aria-label="导出 STL" title={mask&&!dirty?'请先计算零件':'导出当前网格为 STL'}
          disabled={!status.faces||busy||preview||!!mask&&!dirty||dirty&&!name.trim()} onClick={downloadMesh}><DownloadIcon size={21}/>导出</Button>
      </nav>
      <aside hidden={folded} aria-label="工具参数">
        <div className="mesh-heading">
          <strong>{panel}</strong>
          <Button theme="default" variant="text" aria-label="收起工具面板" icon={<ChevronLeftIcon/>} onClick={()=>fold(true)}/>
        </div>
        <div className="mesh-scroll" ref={scroll}>
          <label>对象列表<Select value={id} filterable options={[
            ...b.models.map(m=>({label:nameOf(m),value:m.fileId})),
            ...b.masks.map(m=>({label:'蒙版 · '+nameOf(m),value:m.fileId}))]}
            disabled={dirty||preview||busy} onChange={v=>{choose(String(v));rename(undefined);setStatus(empty)}}/></label>
          {dirty&&!preview&&<label>新模型名称<Input maxlength={80} value={name} onChange={rename}/></label>}
          <h4>{panel==='选择'?'选择工具':panel==='编辑'?selection?'编辑选区':'轮廓画笔':panel==='分析'?'选区分析':'显示方式'}
            <span>{selection?'已选 '+selection.toLocaleString()+' 面':panel==='编辑'?'整个表面':'尚未选择三角面'}</span>
          </h4>
          {panel==='选择'&&<>
            <div className="mesh-row mesh-tools">
              {tools.map(([tool,Icon])=><Button {...secondary} key={tool} disabled={locked} aria-label={tool}
                aria-pressed={settings.tool===tool} onClick={()=>select(tool)}><Icon size={16}/>{tool==='旋转视图'?'旋转':tool}</Button>)}
            </div>
            {settings.tool==='画刷'&&<>
              {number('radius','画刷半径 (mm)',.1,1000,.5)}
              <div className="mesh-field">选择范围<Radio.Group value={Number(settings.visible)} options={[{value:1,label:'仅可见面'},{value:0,label:'穿透'}]}
                onChange={v=>configure(s=>({...s,visible:!!v}))}/></div>
            </>}
            <div className="mesh-actions">
              <Button {...secondary} disabled={!selection} onClick={()=>editor.current?.region('清除选区')}>清除选区</Button>
              <Button {...secondary} disabled={!selection} onClick={detect}>检测选区</Button>
              <Button {...secondary} disabled={!status.selectionUndo} onClick={()=>editor.current?.undo('selection')}>撤销选区</Button>
              <Button {...secondary} disabled={!status.selectionRedo} onClick={()=>editor.current?.undo('selection',true)}>重做选区</Button>
            </div>
            <div className="mesh-row">
              {['扩张一圈','收缩一圈','反选'].map(a=><Button key={a} {...secondary}
                disabled={locked||!selection&&a!=='反选'} onClick={()=>editor.current?.region(a)}>{a}</Button>)}
            </div>
            <Button {...secondary} disabled={!selection} onClick={()=>switchPanel('编辑')}>编辑选区</Button>
          </>}
          {panel==='编辑'&&<>
            {selection>0&&<>
              <label>平滑强度 (%)<ProfessionalInputNumber min={1} max={100} step={5} decimalPlaces={0} disabled={preview}
                value={strength} onChange={n=>{if(typeof n==='number')setStrength(n)}}/></label>
              <label>迭代次数<ProfessionalInputNumber min={1} max={10} step={1} decimalPlaces={0} disabled={preview}
                value={passes} onChange={n=>{if(typeof n==='number')setPasses(n)}}/></label>
              <Checkbox checked={preserve} disabled={preview} onChange={setPreserve}>固定选区边界</Checkbox>
              {dirty&&!preview&&<Button {...secondary} onClick={optimize}>预览平滑</Button>}
            </>}
            {!preview&&<>
              {!!selection&&<h4>轮廓画笔</h4>}
              <div className="mesh-field">编辑模式<Radio.Group value={settings.mode} options={['抓取','磁铁','平滑']} onChange={v=>configure(s=>({...s,mode:String(v)}))}/></div>
              {number('diameter','画刷直径 (px)',1,500,1)}
              {number('depth','断层深度 (mm)',.1,1000,1)}
              {number('cone','圆锥系数',.01,10,.1)}
            </>}
          </>}
          {panel==='分析'&&<>
            <div className="mesh-report">
              <div>三角面总数<span>{status.faces.toLocaleString()}</span></div>
              <div>选区面积<span>{status.area.toFixed(2)} mm²</span></div>
              <div>选区面数占比<span>{(selection*100/(status.faces||1)).toFixed(2)}%</span></div>
            </div>
            {report?<><h4>选区检测</h4><div className="mesh-report">
              <div>连通区域<span>{report.regions.toLocaleString()}</span></div>
              <div>顶点数<span>{report.vertices.toLocaleString()}</span></div>
              <div>边界边<span>{report.boundary.toLocaleString()}</span></div>
              <div>非流形边<span>{report.nonManifold.toLocaleString()}</span></div>
              <div>退化三角面<span>{report.degenerate.toLocaleString()}</span></div>
            </div></>:<Button {...secondary} disabled={!selection} onClick={detect}>检测选区</Button>}
            <Button {...secondary} disabled={!selection} onClick={()=>switchPanel('编辑')}>编辑选区</Button>
          </>}
          {panel==='显示'&&<>
            <Checkbox checked={settings.wire} onChange={wire=>configure(s=>({...s,wire}))}>线框</Checkbox>
            <Checkbox checked={settings.dark} onChange={dark=>configure(s=>({...s,dark}))}>深色背景</Checkbox>
            <Checkbox checked={settings.grid} onChange={grid=>configure(s=>({...s,grid}))}>参考网格</Checkbox>
            <Checkbox checked={navigation} onChange={setNavigation}>方向导航</Checkbox>
          </>}
          {!dirty&&!preview&&!selection&&!brush&&!mask&&(panel==='选择'||panel==='编辑')&&groups.map(group=><section key={group.label}>
            <h4>{group.label}</h4>
            <div className="mesh-actions">{group.tools.map(tool=><Button key={tool} {...secondary}
              disabled={tool==='3D 布尔操作'&&b.models.length<2}
              title={tool==='3D 布尔操作'&&b.models.length<2?'至少需要两个模型':undefined}
              aria-pressed={operation===tool} onClick={()=>setOperation(tool)}>{tool}</Button>)}</div>
          </section>)}
        </div>
      </aside>
      <section className="mesh-main">
        <div className="mesh-bar">
          {folded&&<Button {...secondary} aria-label="展开工具面板" icon={<ChevronRightIcon/>} onClick={()=>fold(false)}/>}
          <Button {...secondary} disabled={!status.undo||preview} onClick={()=>editor.current?.undo('geometry')}>撤销网格</Button>
          <Button {...secondary} disabled={!status.redo||preview} onClick={()=>editor.current?.undo('geometry',true)}>重做网格</Button>
          <Button {...secondary} disabled={!status.faces} onClick={()=>editor.current?.reset()}>重置视角</Button>
          <span>{preview?'平滑预览':dirty?'网格已修改':model&&nameOf(model)}</span>
        </div>
        <div className="mesh-viewport" data-dark={settings.dark}>
          <canvas aria-label="三维网格编辑视口" ref={setCanvas}/><i hidden aria-hidden/>
          {navigation&&editor.current&&<ViewCube surface="light" adapter={editor.current.adapter} quaternion={quaternion} faces={zUpFaces}/>}
          {!surface&&!issue&&<span>{b.error?'网格加载失败':'正在加载模型…'}</span>}
        </div>
        <div className="mesh-note"><span>{tip} · 右键旋转 · 滚轮缩放</span>
          <span>{status.points.toLocaleString()} 顶点 · {status.faces.toLocaleString()} 面</span>
        </div>
      </section>
    </div>
  </Dialog>
}
