import {reconstructionDraft,stageReconstructionDraft} from './workspaceDraft';
import type {Generation} from './AutomaticReconstruction';
import type {AnnotationView} from './engineeringAnnotations';
import AutomaticReconstruction from './AutomaticReconstruction';
import {BenchContext} from './useBench'
import {BenchTools,WorkingScene} from './BenchViewport'
import {DialogHint} from './DialogHint'
import {PositionDialog,ViewStatistics} from './ViewDialogs'
import type {ImagingSeriesIndex} from '../imaging/model'
import {EnhancementDialog,type EnhancementDraft} from './EnhancementDialog'
import {filterLabels,type FilterStep} from './planeFilters'
import ProfessionalInputNumber from '../professional/ProfessionalInputNumber'
import {neutral,displayPixels} from './displaySettings'
import {isRebuildDialog} from './RebuildDialog'
import {MaskDrawingLayer} from './MaskDrawing'
import {seedTools} from './SegmentationDialog'
import {paintMasks} from './benchScene'
import {lazy,useContext,Suspense,useEffect,useRef,useState} from 'react';
const SourceVolumePreview=lazy(()=>import('./SourceVolumePreview').then(module=>({default:module.SourceVolumePreview})));
import type {CSSProperties} from 'react';
import type {SpatialReview,Vec3} from '../review/types';
import {sliceReviewMarkers,separateReviewMarkers} from '../review/sliceMarkers';
import {SharedResultContent,type ResultRef,type ResultMetadata} from '../business/SharedResultPreview';
import {Button,Checkbox,Dialog,MessagePlugin,Radio,Select,Slider} from 'tdesign-react';
import {Maximize2,Minimize2} from '../design-system/lucide';
import {useAuth,useWorkspaceStorage} from '../auth/AuthContext';
import {displayWindow,slicePixels,type SourceVolume} from './sourceImaging.mjs';
import type {SourceItem} from './useSourceImaging';
import './sourceImaging.css';

import {SourceSceneContext,type CameraPose,type SceneController,type Projection} from './sourceCamera'
import {canvasCoordinates,clamp,crosshairOnPlane,defaults,filterDisplay,enhanceDisplay,restore,voxelFromPlane,
  type SliceFilter,type SliceState,type SourceViewCommand,type SourceViewState as ViewState} from './sourceView'
export type {SourceViewCommand,SourceViewState} from './sourceView'

export function SliceCanvas({volume,axis,state,crosshair,review,onPick}:{
  volume:SourceVolume;axis:number;state:SliceState;crosshair?:[number,number];review?:SpatialReview;onPick?:(point:Vec3)=>void
}){
  const bench=useContext(BenchContext)
  const ref=useRef<HTMLCanvasElement>(null);
  const [box,setBox]=useState({x:0,y:0,width:0,height:0});

  const [remote,setRemote]=useState<{key:string;width:number;height:number;values:Float32Array}|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{const canvas=ref.current;if(!canvas||!review)return;const measure=()=>{if(!canvas.parentElement||ref.current!==canvas)return;const rect=canvas.getBoundingClientRect(),area=canvas.parentElement.getBoundingClientRect();setBox({x:rect.left+rect.width/2-area.left,y:rect.top+rect.height/2-area.top,width:canvas.offsetWidth,height:canvas.offsetHeight})};measure();const observer=new ResizeObserver(measure);observer.observe(canvas);window.addEventListener('resize',measure);return()=>{observer.disconnect();window.removeEventListener('resize',measure)}},[state,!!review,volume,remote,error]);
  const remoteKey=volume.remote?JSON.stringify({...volume.remote,axis,index:state.slices[axis]}):'';
  useEffect(()=>{
    if(!remoteKey)return;let active=true;const abort=new AbortController();setRemote(null);setError('');
    const params=new URLSearchParams(JSON.parse(remoteKey));
    // A scroll gesture may skip many slices. Only request the last one in a frame.
    // Back off briefly on transient contention. A new slice cancels both the
    // active request and any outstanding retry for the old coordinates.
    let retries=0;
    const load=()=>void fetch('/api/admin/business/imaging-plane?'+params,{credentials:'same-origin',signal:abort.signal}).then(async response=>{
      if(response.status===429&&active&&retries<2){
        await response.body?.cancel();
        if(active)timer=setTimeout(load,++retries*500);
        return;
      }
      if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'影像加载失败，请重试。');}
      const width=Number(response.headers.get('X-Image-Width')),height=Number(response.headers.get('X-Image-Height')),buffer=await response.arrayBuffer();
      if(!(width>0&&height>0)||width*height*4!==buffer.byteLength)throw Error('影像切片数据不完整，请重试。');
      if(active)setRemote({key:remoteKey,width,height,values:new Float32Array(buffer)});
    }).catch(e=>{if(active)setError((e as Error).message)});
    let timer=setTimeout(load,60);
    return()=>{active=false;clearTimeout(timer);abort.abort();};
  },[remoteKey,attempt]);
  useEffect(()=>{
    if(!ref.current||volume.remote&&(!remote||remote.key!==remoteKey))return;
    let image;
    if(remote){const pixels=new Uint8ClampedArray(remote.width*remote.height*4);for(let i=0;i<remote.values.length;i++){const n=remote.values[i],gray=Number.isFinite(n)?Math.max(0,Math.min(255,Math.round((n-state.center+state.width/2)/Math.max(1,state.width)*255))):0,value=volume.invert?255-gray:gray;const j=i*4;pixels[j]=pixels[j+1]=pixels[j+2]=value;pixels[j+3]=255;}image={width:remote.width,height:remote.height,pixels};}
    else image=slicePixels(volume,axis,state.slices[axis],state.center,state.width);
    if(state.filter)for(const step of [state.filter,...state.filter.then??[]])filterDisplay(image.pixels,image.width,image.height,step)
    if(state.enhancement)enhanceDisplay(image.pixels,image.width,image.height,state.enhancement,
      volume.spacing[axis===2?1:0],volume.spacing[axis===0?1:2],state.width)
    displayPixels(image.pixels,state.palette,state.enhancement)
    if(bench&&remote)paintMasks(bench,volume,image.pixels,image.width,axis,state.slices[axis],state.shadow)
    const canvas=ref.current;canvas.width=image.width;canvas.height=image.height;
    canvas.getContext('2d')?.putImageData(new ImageData(image.pixels,image.width,image.height),0,0);
    if(crosshair){const ctx=canvas.getContext('2d');if(ctx){ctx.strokeStyle='#46b5e5';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(crosshair[0]*image.width,0);ctx.lineTo(crosshair[0]*image.width,image.height);ctx.moveTo(0,crosshair[1]*image.height);ctx.lineTo(image.width,crosshair[1]*image.height);ctx.stroke();}}
  },[volume,axis,state.slices[axis],state.center,state.width,state.filter,state.palette,state.enhancement,state.shadow,remote,bench,crosshair?.[0],crosshair?.[1]]);
  if(error)return <div className="source-view-empty" role="alert"><p>{error}</p><Button variant="outline" onClick={()=>setAttempt(n=>n+1)}>重试</Button></div>;
  const loading=!!volume.remote&&(!remote||remote.key!==remoteKey);
  const width=axis===2?volume.y:volume.x,height=axis===0?volume.y:volume.z;
  const physicalWidth=width*volume.spacing[axis===2?1:0],physicalHeight=height*volume.spacing[axis===0?1:2];
  const marks=separateReviewMarkers(sliceReviewMarkers(review?.marks||[],volume,axis,state.slices[axis]).map(mark=>{const rad=state.rotation*Math.PI/180,dx=(mark.u-.5)*box.width*state.zoom,dy=(mark.v-.5)*box.height*state.zoom;return {...mark,x:box.x+dx*Math.cos(rad)-dy*Math.sin(rad),y:box.y+dx*Math.sin(rad)+dy*Math.cos(rad)}}));
  return <>{loading&&<div className="source-slice-loading source-view-empty" role="status">正在加载影像切片…</div>}<canvas ref={ref} onClick={event=>{
    if(event.button!==0||loading||(!review?.placing&&!onPick))return
    const canvas=event.currentTarget,style=getComputedStyle(canvas)
    const [u,v]=canvasCoordinates([event.clientX,event.clientY],canvas.getBoundingClientRect(),parseFloat(style.width),parseFloat(style.height),state)
    if(!(u>=0&&u<=1&&v>=0&&v<=1))return
    const voxel=voxelFromPlane(volume,axis,state.slices,u,v)
    if(review?.placing&&volume.remote){
      review.onPick({kind:'slice',assetId:volume.remote.assetId,seriesId:volume.remote.seriesId,axis,voxel,center:state.center,width:state.width})
    }else onPick?.(voxel)
  }} className="source-slice-canvas" data-source-pixels="true" role="img" aria-label={`${axis===0?'源影像':axis===1?'Y轴':'X轴'}切片 ${state.slices[axis]+1}`} style={{cursor:onPick?'crosshair':undefined,visibility:loading?'hidden':undefined,'--source-slice-aspect':physicalWidth/physicalHeight,aspectRatio:physicalWidth/physicalHeight,transform:`translate(${state.pan[0]}px,${state.pan[1]}px) scale(${state.zoom}) rotate(${state.rotation}deg)`} as CSSProperties}/>
    {!loading&&!review&&bench?.drawing&&bench.drawing.kind!=='projected'&&onPick&&
      <MaskDrawingLayer key={axis+':'+state.slices[axis]} drawing={bench.drawing} volume={volume} axis={axis} state={state}/>}
    {marks.some(mark=>mark.x!==mark.anchorX)&&<svg className="review-marker-guides" aria-hidden="true">{marks.filter(mark=>mark.x!==mark.anchorX).map(mark=><line key={mark.id} x1={mark.anchorX} y1={mark.anchorY} x2={mark.x} y2={mark.y}/>)}</svg>}{marks.map(mark=><button key={mark.id} data-review-id={mark.id} data-slice={mark.slice+1} className={'review-marker'+(mark.offSlice?' is-off-slice':'')+(mark.id===review?.selectedId?' is-selected':'')} style={{left:mark.x,top:mark.y}} aria-label={'定位建议 '+mark.label} aria-pressed={mark.id===review?.selectedId} title={'建议 '+mark.label+' · 第 '+(mark.slice+1)+' 层'+(mark.offSlice?'（其他切片，点击定位）':'')} onPointerDown={e=>e.stopPropagation()} onClick={()=>review?.onSelect(mark.id)}>{mark.label}</button>)}</>;
}

type ViewProps={
  onDerived?:(series:ImagingSeriesIndex)=>void;onProcessing?:(busy:boolean)=>void
  command?:SourceViewCommand;onViewChange?:(state:ViewState)=>void;modelSelected?:boolean
  onVoxelPick?:(voxel:Vec3,axis:number)=>void;onFilterPreview?:(open:boolean)=>void;onParameterDraft?:(open:boolean)=>void
  taskId:string;tool:string;dragTool?:string;toolRevision:number;onDirty:()=>void;result?:ResultRef;review?:SpatialReview
  generation?:Generation;engineering?:AnnotationView;blocked?:boolean;editable?:boolean
  onResultMetadata?:(metadata:ResultMetadata)=>void;resultFocusRequest?:number
}
export function SourceImagingViews({item,loading,retry,...props}:ViewProps&{item?:SourceItem;loading:boolean;retry:()=>void}){
  if(!item?.volume){
    if(props.result)return <section className="view-area source-imaging-views">
      <div className="view-grid">{[0,1,2].map(axis=><div className={'medical-view view-'+axis} key={axis}><div className="source-view-empty">
        {loading?'正在读取订单源影像…':<><p>{item?.error||'源影像不可用'}</p><Button variant="outline" onClick={retry}>重新加载</Button></>}
      </div></div>)}<div className="medical-view view-3"><div className="professional-result-view"><SharedResultContent result={props.result} review={props.review} navigation onMetadata={props.onResultMetadata} engineering={props.engineering}/></div></div></div>
    </section>
    return <section className="view-area source-imaging-state" role={loading?'status':'alert'}>
      {loading?'正在读取订单源影像…':<><p>{item?.error||'该订单尚无可载入的源影像，请补充 DICOM 或 NIfTI 文件。'}</p><Button variant="outline" onClick={retry}>重新加载</Button></>}
    </section>
  }
  return <LoadedViews key={props.taskId+':'+item.id} {...props} item={item as SourceItem&{volume:SourceVolume}}/>
}
function LoadedViews({onDerived,onProcessing,taskId,item,tool,dragTool=tool,toolRevision,command,onViewChange,onVoxelPick,onFilterPreview,onParameterDraft,modelSelected,onDirty,result,review,generation,engineering,blocked,editable=false,onResultMetadata,resultFocusRequest=0}:ViewProps&{item:SourceItem&{volume:SourceVolume}}){
  const {user}=useAuth(),owner=user?.id||'',storage=useWorkspaceStorage(),volume=item.volume,storageKey='clinivol-reconstruction-source:'+taskId+':'+item.id;
  const prefKey='clinivol-reconstruction-enhancement:'+volume.format+':'+volume.modality
  const [state,setState]=useState(()=>{
    const draft=editable?reconstructionDraft(storage,owner,storageKey):null
    const project=command?.id==='restore'?JSON.stringify(command.value):null
    const legacy=item.legacyKey?'clinivol-reconstruction-source:'+taskId+':'+item.legacyKey:null
    const existing=draft??project??storage.getItem(storageKey)??(legacy?storage.getItem(legacy):null)
    if(!existing&&editable&&storage.getItem(prefKey)){
      const {center,width,enhancement}=restore(storage.getItem(prefKey),volume)
      return {...defaults(volume),center,width,enhancement}
    }
    return restore(existing,volume)
  })
  const bench=useContext(BenchContext)
  const [viewDialog,show]=useState<'cut'|'locate'|'maskStats'|'meshStats'>()
  const [saveError,setSaveError]=useState('')
  const [filterDraft,setFilterDraft]=useState<SliceFilter>(),[preview,setPreview]=useState(true)
  const [filterHistory,rememberFilter]=useState<{draft:SliceFilter;index:number}[]>([])
  const undoFilter=()=>{
    const prior=filterHistory.at(-1)
    if(!prior)return
    setFilterDraft(prior.draft);setStepIndex(prior.index)
    rememberFilter(rows=>rows.slice(0,-1))
  }
  const [stepIndex,setStepIndex]=useState(0)
  const {then:tail,...head}=filterDraft??{type:'smooth' as const,radius:1 as const}
  const steps:FilterStep[]=[head,...tail??[]]
  const step=steps[stepIndex]??head
  const editStep=(patch:Partial<FilterStep>)=>stepsChanged(steps.map((s,i)=>i===stepIndex?{...s,...patch}:s),stepIndex)
  const stepsChanged=(list:FilterStep[],index:number)=>{
    if(filterDraft)rememberFilter(rows=>[...rows.slice(-29),{draft:filterDraft,index:stepIndex}])
    const [first,...then]=list
    setFilterDraft(then.length?{...first,then}:first)
    setStepIndex(index)
  }
  const moveStep=(by:number)=>{
    const next=[...steps]
    const [step]=next.splice(stepIndex,1)
    next.splice(stepIndex+by,0,step)
    stepsChanged(next,stepIndex+by)
  }
  const [enhancement,setEnhancement]=useState<EnhancementDraft>()
  const previewCallback=useRef(onFilterPreview)
  previewCallback.current=onFilterPreview
  useEffect(()=>{
    if(!filterDraft&&!enhancement&&!viewDialog)return
    previewCallback.current?.(true)
    return ()=>previewCallback.current?.(false)
  },[!!filterDraft,!!enhancement,!!viewDialog])
  const {focus,info}=state
  const crosshairBeforeLink=useRef(!state.linked&&state.crosshair)
  const suppressPick=useRef(false)
  const stateRef=useRef(state),drag=useRef<{x:number;y:number;state:ViewState;action:string}|null>(null)
  stateRef.current=state
  const workScene=useRef<SceneController>(),formalScene=useRef<SceneController>()
  const controller=result?formalScene:workScene
  const lastWindow=useRef<{center:number;width:number}>()
  // Modeless tools share the live slices, camera and clipping controls. Keep their
  // changes out of both the engineering draft and the parent until the user applies.
  const original=useRef<{view:ViewState;pose?:CameraPose;window?:typeof lastWindow.current}>()
  const beginPreview=()=>{
    original.current={view:stateRef.current,pose:controller.current?.snapshot(),window:lastWindow.current}
  }
  const updateView=useRef(onViewChange)
  updateView.current=onViewChange
  // Applying an already rendered preview may not change the object identity.
  const previewing=viewDialog==='locate'||viewDialog==='cut'||!!filterDraft||!!enhancement
  useEffect(()=>{if(!previewing)updateView.current?.(state)},[state,previewing])
  useEffect(()=>{if(resultFocusRequest)setState(current=>({...current,focus:3}))},[resultFocusRequest])
  useEffect(()=>{
    if(engineering?.onPick||engineering?.focusRequest)setState(current=>current.focus===null?current:{...current,focus:3})
  },[!!engineering?.onPick,engineering?.focusRequest])
  const anchor=review?.marks.find(mark=>mark.id===review.selectedId)?.anchor
  const locateSlice=()=>{
    if(anchor?.kind!=='slice'||anchor.assetId!==volume.remote?.assetId||anchor.seriesId!==volume.remote?.seriesId)return false
    setState(current=>({...current,focus:null,slices:[...anchor.voxel].reverse(),center:anchor.center,width:anchor.width,zoom:1,pan:[0,0],rotation:0}))
    return true
  }
  useEffect(()=>{
    if(anchor?.kind==='model')setState(current=>current.focus===null?current:{...current,focus:3})
    else locateSlice()
  },[review?.selectedId,review?.focusRequest])
  useEffect(()=>{if(editable&&reconstructionDraft(storage,owner,storageKey)!==null)onDirty()},[storageKey,editable]);
  const commit=(next:ViewState)=>{
    setState(next);stateRef.current=next;
    if(original.current||!editable||result)return;onDirty();
    try{stageReconstructionDraft(storage,owner,storageKey,JSON.stringify(next));setSaveError('');}
    catch{setSaveError('视图状态保存失败，请检查浏览器存储空间。');}
  };
  const closePreview=()=>{
    original.current=undefined
    drag.current=null
    show(undefined)
    setEnhancement(undefined)
    setFilterDraft(undefined)
  }
  const cancelPreview=()=>{
    const before=original.current
    if(!before)return
    stateRef.current=before.view
    setState(before.view)
    lastWindow.current=before.window
    if(before.pose)controller.current?.restore(before.view.projection,before.pose)
    closePreview()
  }
  const applyPreview=(next:ViewState)=>{
    const unchanged=original.current?.view===next
    closePreview()
    if(!unchanged)commit(next)
  }
  const sceneProps=(ref:typeof controller)=>({
    cut:ref===workScene&&state.cuts?{directions:state.cuts,slices:state.slices}:undefined,
    reference:state.reference?state.slices:undefined,
    window:{center:state.center,width:state.width},controller:ref,navigation:state.navigation,triangles:state.triangles,projection:state.projection,
    camera:ref===workScene?state.camera:undefined,
    onPose:(camera:CameraPose,projection:Projection)=>{
      if(controller!==ref)return
      if(ref===formalScene)setState(current=>current.projection===projection?current:{...current,projection})
      else commit({...stateRef.current,camera,projection})
    },
  })
  const resetSlices=()=>{
    const {slices,center,width,zoom,pan,rotation}=defaults(volume)
    commit({...stateRef.current,slices,center,width,zoom,pan,rotation,cuts:undefined,focus:null})
  }
  // Commands are events. Don't replay the last toggle when switching image series.
  const previous=useRef(command)
  useEffect(()=>{
    if(!command||command===previous.current)return
    previous.current=command
    const current=stateRef.current,scene=controller.current
    const expose3D=()=>{if(current.focus!==3&&(current.layout===1||current.focus!==null))commit({...current,focus:3})}
    switch(command.id){
      case 'restore':{
        const next=restore(JSON.stringify(command.value),volume)
        closePreview()
        stateRef.current=next
        setState(next)
        scene?.restore(next.projection,next.camera)
        break
      }
      case 'link':
        if(volume.z===1){void MessagePlugin.warning('切面联动需要多层影像。');return}
        if(!current.linked)crosshairBeforeLink.current=current.crosshair
        commit({...current,linked:!current.linked,focus:current.linked?current.focus:null,crosshair:current.linked?crosshairBeforeLink.current:true})
        break
      case 'info':commit({...current,info:!current.info});break
      case 'layout':commit({...current,layout:command.value,focus:null});break
      case 'palette':case 'shadow':commit({...current,[command.id]:command.value,focus:current.focus===3?null:current.focus});break
      case 'reference':commit({...current,reference:!current.reference,...(!current.reference?{layout:current.layout===1?0:current.layout,focus:null}:{})});break
      case 'maskStats':case 'meshStats':show(command.id);break
      case 'cut':
        beginPreview()
        if(current.focus!==null||current.layout===1)setState({...current,layout:0,focus:null})
        show('cut')
        break
      case 'enhance':
        beginPreview()
        if(current.focus===3)setState({...current,focus:null})
        setPreview(true)
        setEnhancement({...neutral,...current.enhancement,center:current.center,width:current.width})
        break
      case 'crosshair':commit({...current,crosshair:!current.crosshair});break
      case 'reset':resetSlices();break
      case 'filter':
        beginPreview()
        if(current.focus===3)setState({...current,focus:null})
        setPreview(true)
        setStepIndex(0)
        rememberFilter([])
        setFilterDraft(current.filter??{type:'smooth',radius:1})
        break
      default:{
        if(command.id==='locate'&&locateSlice())return
        if(command.id==='locate'&&bench&&!result&&!bench.formal){
          beginPreview()
          if(current.focus!==null)setState({...current,focus:null})
          show('locate')
          return
        }
        if(!scene){void MessagePlugin.warning('请等待三维视图加载完成。');return}
        switch(command.id){
          case 'viewpoint':expose3D();scene.direction(command.value);break
          case 'projection':expose3D();scene.projection(command.value);break
          case 'navigation':commit({...current,navigation:!current.navigation});break
          case 'triangles':
            if(!scene.triangles){void MessagePlugin.warning('请选择已生成的三维网格模型。');return}
            commit({...current,triangles:!current.triangles,focus:current.focus===null?null:3})
            break
          case 'locate':{
            const annotation=engineering?.annotations.find(a=>a.id===engineering.selectedId&&a.points.length)
            const target=annotation?'annotation':anchor?.kind==='model'?'review':modelSelected&&scene.triangles?'model':undefined
            if(!target){void MessagePlugin.warning('请先选择模型、工程标注或定位意见。');return}
            expose3D()
            scene.locate(target)
          }
        }
      }
    }
  },[command])
  const action=useRef(()=>{})
  action.current=()=>{
    if(tool==='三位四窗')commit({...stateRef.current,focus:null})
    if(tool==='重置视角')resetSlices()
    if(tool==='四角信息显隐')commit({...stateRef.current,info:!stateRef.current.info})
    if(tool==='十字线显隐')commit({...stateRef.current,crosshair:!stateRef.current.crosshair})
    if(['顺时针90','逆时针90','旋转180'].includes(tool))commit({...stateRef.current,rotation:stateRef.current.rotation+({'顺时针90':90,'逆时针90':-90,'旋转180':180}[tool]||0)})
  }
  const lastToolRevision=useRef(toolRevision)
  useEffect(()=>{
    if(toolRevision!==lastToolRevision.current){lastToolRevision.current=toolRevision;action.current()}
  },[toolRevision])
  const compareWindow=()=>{
    setMenu(undefined)
    if(!lastWindow.current){void MessagePlugin.info('暂无可对比记录，请先在二维切面按住右键拖动调整窗宽窗位。');return}
    const {center,width}=stateRef.current,previous=lastWindow.current
    lastWindow.current={center,width}
    commit({...stateRef.current,...previous})
  }
  const [menu,setMenu]=useState<{axis:number;x:number;y:number}>()
  const down=useRef<{x:number;y:number;moved:boolean}>()
  const maximize=(axis:number)=>commit({...stateRef.current,focus:stateRef.current.focus===axis?null:axis})
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{
      if(e.key!=='Escape'||e.defaultPrevented||enhancement||filterDraft||viewDialog||bench?.dialog||engineering?.onPick)return
      if(menu)setMenu(undefined)
      else if(stateRef.current.focus!==null)commit({...stateRef.current,focus:null})
    }
    const dismiss=()=>setMenu(undefined)
    window.addEventListener('keydown',escape)
    window.addEventListener('pointerdown',dismiss)
    return ()=>{window.removeEventListener('keydown',escape);window.removeEventListener('pointerdown',dismiss)}
  })
  const displayedState=enhancement&&preview?{...state,enhancement,center:enhancement.center,width:enhancement.width}:filterDraft?{...state,filter:preview?filterDraft:undefined}:state
  const axial=volume.orientation.length===6&&[1,0,0,0,1,0].every((n,i)=>Math.abs(volume.orientation[i]-n)<.001);
  const titles=axial?['轴状位 Axial','冠状位 Coronal','矢状位 Sagittal','3D重建/体渲染']:['原始切片','Y 轴切面','X 轴切面','3D View · 三维视图'];
  const changeSlice=(axis:number,index:number)=>{const next=[...stateRef.current.slices];next[axis]=clamp(index,0,[volume.z,volume.y,volume.x][axis]-1);commit({...stateRef.current,slices:next});};
  return <section className="view-area source-imaging-views" aria-label="订单源影像工作区">
    {item.error&&<div className="source-imaging-warning" role="alert">{item.error}</div>}
    {saveError&&<div className="source-imaging-warning" role="alert">{saveError}</div>}
    <div data-layout={state.layout??0} className={focus===null?'view-grid':'view-grid view-grid-focused'}>{[1,0,2,3].map(axis=>{
      const title=titles[axis]
      const available=axis===0||axis<3&&volume.z>1;
      return <div className={`medical-view view-${axis}${axis===3&&bench?.dark?' view-3-dark':''}${focus!==null&&focus!==axis?' medical-view-hidden':''}`} key={axis}
        onContextMenu={e=>e.preventDefault()}
        onPointerDownCapture={e=>{if(e.button===2)down.current={x:e.clientX,y:e.clientY,moved:false}}}
        onPointerMoveCapture={e=>{const p=down.current;if(p&&Math.hypot(e.clientX-p.x,e.clientY-p.y)>=3)p.moved=true}}
        onPointerCancelCapture={()=>down.current=undefined}
        onPointerUpCapture={e=>{const p=down.current;down.current=undefined;if(e.button===2&&p&&!p.moved)setMenu({axis,x:e.clientX,y:e.clientY})}}>
        {axis===3&&<BenchTools controller={controller} navigation={state.navigation} toggle={()=>commit({...stateRef.current,navigation:!state.navigation})}/>}
        <div className="view-label"><span>{title}</span><button aria-label={`${focus===axis?'恢复':'放大'}${title}`} onClick={()=>maximize(axis)}>{focus===axis?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button></div>
        {available?<><div className="source-canvas-area" onWheel={e=>{changeSlice(axis,stateRef.current.slices[axis]+Math.sign(e.deltaY));}} onContextMenu={e=>e.preventDefault()}
          onPointerDown={e=>{
            suppressPick.current=false
            if(review?.placing||(e.target as Element).closest('button')||![0,1,2].includes(e.button))return
            if(e.button===0&&(onVoxelPick||!['移动图像','缩放','窗宽窗位调整','层切','浏览序列'].includes(dragTool)))return
            // Keep a short click on the canvas available to the linked-plane picker.
            const target=state.linked&&e.target instanceof HTMLCanvasElement?e.target:e.currentTarget
            target.setPointerCapture(e.pointerId)
            drag.current={x:e.clientX,y:e.clientY,state:stateRef.current,action:e.button===1?'移动图像':e.button===2?(e.ctrlKey||e.metaKey?'缩放':'窗宽窗位调整'):dragTool}
          }}
          onPointerMove={e=>{const start=drag.current;if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;
            if(!suppressPick.current&&Math.hypot(dx,dy)<3)return
            suppressPick.current=true
            if(start.action==='移动图像')setState({...start.state,pan:[start.state.pan[0]+dx,start.state.pan[1]+dy]});
            if(start.action==='缩放')setState({...start.state,zoom:clamp(start.state.zoom*Math.exp(-dy/160),.25,8)});
            if(start.action==='窗宽窗位调整')setState({...start.state,center:start.state.center+dy,width:Math.max(1,start.state.width+dx*4)});
            if(['层切','浏览序列'].includes(start.action)){const slices=[...start.state.slices];slices[axis]=clamp(start.state.slices[axis]+Math.round(dy/5),0,[volume.z,volume.y,volume.x][axis]-1);setState({...start.state,slices});}}}
          onPointerUp={()=>{
            const start=drag.current
            drag.current=null
            if(!start||!suppressPick.current)return
            if(start.action==='窗宽窗位调整'&&(start.state.center!==stateRef.current.center||start.state.width!==stateRef.current.width)){
              lastWindow.current={center:start.state.center,width:start.state.width}
            }
            commit(stateRef.current)
          }} onPointerCancel={()=>{drag.current=null;}}>
          <SliceCanvas volume={volume} axis={axis} state={displayedState} review={review}
            crosshair={state.crosshair?crosshairOnPlane(volume,axis,state.slices):undefined}
            onPick={bench&&(bench.drawing||seedTools.includes(bench.dialog)||isRebuildDialog(bench.dialog)&&bench.dialog!=='Mesh编辑')?point=>{if(!suppressPick.current&&!bench.maskPick?.paused&&!bench.busy)bench.setSeed(point)}:onVoxelPick?point=>onVoxelPick(point,axis):state.linked?([x,y,z])=>{if(!suppressPick.current)commit({...stateRef.current,slices:[z,y,x]})}:undefined}/>
        </div>{info&&<div className="view-info"><span>{volume.format} · {axis===0?volume.x+' × '+volume.y:axis===1?volume.x+' × '+volume.z:volume.y+' × '+volume.z}</span><span>WL {Math.round(displayedState.center)} / WW {Math.round(displayedState.width)}</span></div>}
        <div className="source-slice-controls"><span>{state.slices[axis]+1} / {[volume.z,volume.y,volume.x][axis]}</span><Slider aria-label={title+'层切'} min={0} max={Math.max(1,[volume.z,volume.y,volume.x][axis]-1)} disabled={[volume.z,volume.y,volume.x][axis]===1} value={state.slices[axis]} onChange={v=>changeSlice(axis,Number(v))}/></div></>:axis===3&&(result||(item.usable&&generation))?<>{result&&<div className="professional-result-view" data-formal-version={result.version}>
          <SourceSceneContext.Provider value={sceneProps(formalScene)}>
          <SharedResultContent key={result.id+':'+result.version} result={result} review={review} navigation onMetadata={onResultMetadata} engineering={engineering}/>
          </SourceSceneContext.Provider>
        </div>}
        {/* Never render working geometry over a submitted snapshot. */}
        {item.usable&&generation&&!result&&<div>
          <SourceSceneContext.Provider value={sceneProps(workScene)}>
          {bench?<WorkingScene b={bench} engineering={result?undefined:engineering}/>:<AutomaticReconstruction onParameterDraft={onParameterDraft} taskId={taskId} volume={volume} generation={generation} engineering={result?undefined:engineering} blocked={blocked||!!result}/>}
          </SourceSceneContext.Provider>
        </div>}</>:axis===3&&volume.remote&&volume.z>1?<Suspense fallback={<div className="source-view-empty" role="status">正在打开源影像体显示…</div>}><SourceSceneContext.Provider value={sceneProps(workScene)}><SourceVolumePreview volume={volume} center={state.center} width={state.width}/></SourceSceneContext.Provider></Suspense>:<div className="source-view-empty"><p>{axis===3?'尚无重建模型':'仅有单层源影像'}</p><span>{volume.z===1?'请补充完整 DICOM 序列后进行三维重建。':'源影像已载入，尚未生成三维重建成果。'}</span></div>}
      </div>;
    })}</div>
    {!axial&&<div className="source-imaging-warning">缺少可靠方向，按原始切面显示</div>}
    {menu&&<div className="bench-menu" role="menu" style={{top:Math.min(innerHeight-82,menu.y),left:Math.min(innerWidth-180,menu.x)}} onPointerDown={e=>e.stopPropagation()}>
     {menu.axis<3&&!enhancement&&!filterDraft&&<button role="menuitem" onClick={compareWindow}>对比上次窗宽窗位</button>}
     <button role="menuitem" onClick={()=>{maximize(menu.axis);setMenu(undefined)}}>{focus===null?'全屏':'恢复四视图'}</button></div>}
    {bench&&(viewDialog==='maskStats'||viewDialog==='meshStats')&&<ViewStatistics b={bench} mask={viewDialog==='maskStats'} close={()=>show(undefined)}/>}
    {(viewDialog==='locate'||viewDialog==='cut')&&<PositionDialog mode={viewDialog} titles={titles} volume={volume} view={state}
      onClose={cancelPreview} onApply={()=>applyPreview(stateRef.current)} changeSlice={changeSlice}
      changeCuts={cuts=>commit({...stateRef.current,cuts})}
      target={engineering?.selectedId?'标注':modelSelected?'模型':undefined} locate={()=>{
        if(!controller.current){void MessagePlugin.warning('请等待三维视图加载完成。');return}
        if(state.layout===1)commit({...stateRef.current,focus:3})
        controller.current.locate(engineering?.selectedId?'annotation':'model')
      }}/>}
    {enhancement&&<EnhancementDialog automatic={displayWindow(volume)} ct={volume.modality==='CT'} draft={enhancement} onChange={setEnhancement} onClose={cancelPreview}
      preview={preview} onPreview={setPreview} volume={volume} fixed={!!storage.getItem(prefKey)} canDerive={!!onDerived} onProcessing={onProcessing}
      apply={(pin,entry)=>{
        const {center,width,...settings}=enhancement
        if(pin)storage.setItem(prefKey,JSON.stringify({...defaults(volume),center,width,enhancement:settings}))
        else storage.removeItem(prefKey)
        const next={...stateRef.current,center,width,enhancement:settings}
        if(entry&&volume.remote&&onDerived){
          const key='clinivol-reconstruction-source:'+taskId+':'+volume.remote.assetId+':'+entry.id
          stageReconstructionDraft(storage,owner,key,JSON.stringify({...next,enhancement:{...settings,median:false,diffusion:false}}))
          closePreview()
          onDerived(entry)
        }else applyPreview(next)
      }}/>}
    {filterDraft&&<Dialog visible header="应用筛选器" width={784} className="bench-dialog" placement="top" top="var(--bench-dialog-top, 128px)"
      mode="modeless" draggable dialogClassName="reconstruction-parameters" onClose={cancelPreview}
      footer={<div className="source-filter-actions">
        <Button theme="default" variant="outline" disabled={!filterHistory.length} onClick={undoFilter}>撤销</Button>
        <Button theme="default" variant="outline" onClick={()=>applyPreview({...stateRef.current,filter:undefined})}>重置</Button>
        <Button theme="default" variant="outline" onClick={cancelPreview}>取消</Button>
        <Button onClick={()=>applyPreview({...stateRef.current,filter:filterDraft})}>应用</Button>
      </div>}>
      <DialogHint>仅调整二维切片显示，保留原始灰度和分割数据。</DialogHint>
      <div className="source-filter-workspace">
      <div className="source-filter-fields bench-form">
        <div className="source-filter-stack" role="listbox" aria-label="筛选顺序">
          {steps.map((step,i)=><button type="button" role="option" aria-selected={i===stepIndex} key={i} onClick={()=>setStepIndex(i)}>
            {i+1}　{filterLabels[step.type]}　{step.type==='gradient'?'':step.type==='curvature'||step.type==='binomial'?step.iterations+' 次':step.radius===1?'3 × 3':'5 × 5'}
          </button>)}
        </div>
        <div className="source-filter-controls">
          <Button variant="outline" disabled={steps.length>=8} onClick={()=>stepsChanged([...steps,{type:'smooth',radius:1}],steps.length)}>添加</Button>
          <Button variant="outline" disabled={steps.length===1} onClick={()=>stepsChanged(steps.filter((_,i)=>i!==stepIndex),Math.max(0,stepIndex-1))}>删除</Button>
          <Button variant="outline" disabled={stepIndex===0} onClick={()=>moveStep(-1)}>上移</Button>
          <Button variant="outline" disabled={stepIndex===steps.length-1} onClick={()=>moveStep(1)}>下移</Button>
        </div>
        <label>筛选器<Select aria-label="筛选器" value={step.type}
          options={Object.entries(filterLabels).map(([value,label])=>({value,label}))}
          onChange={v=>editStep({type:v as FilterStep['type'],iterations:v==='curvature'?5:v==='binomial'?1:undefined,timeStep:v==='curvature'?.125:undefined})}/></label>
        {(step.type==='median'||step.type==='smooth')&&<label>邻域大小<Radio.Group aria-label="邻域大小" value={step.radius}
          onChange={v=>editStep({radius:v===2?2:1})}
          options={[{label:'3 × 3',value:1},{label:'5 × 5',value:2}]}/></label>}
        {step.type==='curvature'&&<label>时间步长<ProfessionalInputNumber min={.001} max={.125} step={.005} decimalPlaces={3}
          value={step.timeStep} onChange={n=>{if(typeof n==='number')editStep({timeStep:n})}}/></label>}
        {(step.type==='curvature'||step.type==='binomial')&&<label>迭代次数<ProfessionalInputNumber min={1} max={15} step={1} decimalPlaces={0}
          value={step.iterations} onChange={n=>{if(typeof n==='number')editStep({iterations:n})}}/></label>}
        <Checkbox checked={preview} onChange={setPreview}>实时预览</Checkbox>
      </div>
      <div className="source-filter-preview">
        <div className="source-canvas-area" onWheel={e=>changeSlice(0,state.slices[0]+Math.sign(e.deltaY))}>
          <BenchContext.Provider value={null}>
            <SliceCanvas volume={volume} axis={0} state={{...displayedState,rotation:0,pan:[0,0],zoom:1}}/>
          </BenchContext.Provider>
        </div>
        <span>{titles[0]} · {state.slices[0]+1} / {volume.z}</span>
      </div>
      </div>
    </Dialog>}
  </section>;
}
