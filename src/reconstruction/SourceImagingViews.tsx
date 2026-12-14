import {reconstructionDraft,stageReconstructionDraft} from './workspaceDraft';
import type {Generation} from './AutomaticReconstruction';
import type {AnnotationView} from './engineeringAnnotations';
import AutomaticReconstruction from './AutomaticReconstruction';
import {lazy,Suspense,useEffect,useRef,useState} from 'react';
const SourceVolumePreview=lazy(()=>import('./SourceVolumePreview').then(module=>({default:module.SourceVolumePreview})));
import type {CSSProperties} from 'react';
import type {SpatialReview,Vec3} from '../review/types';
import {sliceReviewMarkers,separateReviewMarkers} from '../review/sliceMarkers';
import {SharedResultContent,type ResultRef,type ResultMetadata} from '../business/SharedResultPreview';
import {Button,Slider} from 'tdesign-react';
import {Maximize2,Minimize2} from '../design-system/lucide';
import {useAuth,useWorkspaceStorage} from '../auth/AuthContext';
import {displayWindow,slicePixels,type SourceVolume} from './sourceImaging.mjs';
import type {SourceItem} from './useSourceImaging';
import './sourceImaging.css';

export type SourceViewState={slices:number[];center:number;width:number;zoom:number;pan:number[];rotation:number};
type ViewState=SourceViewState;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
function defaults(volume:SourceVolume):ViewState{const [center,width]=displayWindow(volume);return {slices:[Math.floor(volume.z/2),Math.floor(volume.y/2),Math.floor(volume.x/2)],center,width,zoom:1,pan:[0,0],rotation:0};}
function restore(value:string|null,volume:SourceVolume):ViewState{
  const base=defaults(volume);
  try{const v=JSON.parse(value||'null');if(v&&Array.isArray(v.slices)&&v.slices.length===3&&v.slices.every(Number.isInteger)&&[v.center,v.width,v.zoom,v.rotation,...v.pan].every(Number.isFinite))return {...v,slices:v.slices.map((n:number,i:number)=>clamp(n,0,[volume.z,volume.y,volume.x][i]-1)),width:Math.max(1,v.width),zoom:clamp(v.zoom,.25,8)};}
  catch{/* Invalid browser preferences do not replace source data. */}
  return base;
}
export function SliceCanvas({volume,axis,state,crosshair,review}:{volume:SourceVolume;axis:number;state:ViewState;crosshair?:[number,number];review?:SpatialReview}){
  const ref=useRef<HTMLCanvasElement>(null);
  const [box,setBox]=useState({x:0,y:0,width:0,height:0});

  const [remote,setRemote]=useState<{key:string;width:number;height:number;values:Float32Array}|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  useEffect(()=>{const canvas=ref.current;if(!canvas||!review)return;const measure=()=>{if(!canvas.parentElement||ref.current!==canvas)return;const rect=canvas.getBoundingClientRect(),area=canvas.parentElement.getBoundingClientRect();setBox({x:rect.left+rect.width/2-area.left,y:rect.top+rect.height/2-area.top,width:canvas.offsetWidth,height:canvas.offsetHeight})};measure();const observer=new ResizeObserver(measure);observer.observe(canvas);window.addEventListener('resize',measure);return()=>{observer.disconnect();window.removeEventListener('resize',measure)}},[state,!!review,volume,remote,error]);
  const remoteKey=volume.remote?JSON.stringify({...volume.remote,axis,index:state.slices[axis]}):'';
  useEffect(()=>{
    if(!remoteKey)return;let active=true;const abort=new AbortController();setRemote(null);setError('');
    const params=new URLSearchParams(JSON.parse(remoteKey));
    // A scroll gesture may skip many slices. Only request the last one in a frame.
    const timer=setTimeout(()=>void fetch('/api/admin/business/imaging-plane?'+params,{credentials:'same-origin',signal:abort.signal}).then(async response=>{
      if(!response.ok){const body=await response.json().catch(()=>({}));throw Error(body.error||'影像加载失败，请重试。');}
      const width=Number(response.headers.get('X-Image-Width')),height=Number(response.headers.get('X-Image-Height')),buffer=await response.arrayBuffer();
      if(!(width>0&&height>0)||width*height*4!==buffer.byteLength)throw Error('影像切片数据不完整，请重试。');
      if(active)setRemote({key:remoteKey,width,height,values:new Float32Array(buffer)});
    }).catch(e=>{if(active)setError((e as Error).message)}),60);
    return()=>{active=false;clearTimeout(timer);abort.abort();};
  },[remoteKey,attempt]);
  useEffect(()=>{
    if(!ref.current||volume.remote&&(!remote||remote.key!==remoteKey))return;
    let image;
    if(remote){const pixels=new Uint8ClampedArray(remote.width*remote.height*4);for(let i=0;i<remote.values.length;i++){const n=remote.values[i],gray=Number.isFinite(n)?Math.max(0,Math.min(255,Math.round((n-state.center+state.width/2)/Math.max(1,state.width)*255))):0,value=volume.invert?255-gray:gray;pixels.set([value,value,value,255],i*4);}image={width:remote.width,height:remote.height,pixels};}
    else image=slicePixels(volume,axis,state.slices[axis],state.center,state.width);
    const canvas=ref.current;canvas.width=image.width;canvas.height=image.height;
    canvas.getContext('2d')?.putImageData(new ImageData(image.pixels,image.width,image.height),0,0);
    if(crosshair){const ctx=canvas.getContext('2d');if(ctx){ctx.strokeStyle='#46b5e5';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(crosshair[0]*image.width,0);ctx.lineTo(crosshair[0]*image.width,image.height);ctx.moveTo(0,crosshair[1]*image.height);ctx.lineTo(image.width,crosshair[1]*image.height);ctx.stroke();}}
  },[volume,axis,state.slices,state.center,state.width,remote,crosshair?.[0],crosshair?.[1]]);
  if(error)return <div className="source-view-empty" role="alert"><p>{error}</p><Button variant="outline" onClick={()=>setAttempt(n=>n+1)}>重试</Button></div>;
  const loading=!!volume.remote&&(!remote||remote.key!==remoteKey);
  const width=axis===2?volume.y:volume.x,height=axis===0?volume.y:volume.z;
  const physicalWidth=width*volume.spacing[axis===2?1:0],physicalHeight=height*volume.spacing[axis===0?1:2];
  const marks=separateReviewMarkers(sliceReviewMarkers(review?.marks||[],volume,axis,state.slices[axis]).map(mark=>{const rad=state.rotation*Math.PI/180,dx=(mark.u-.5)*box.width*state.zoom,dy=(mark.v-.5)*box.height*state.zoom;return {...mark,x:box.x+dx*Math.cos(rad)-dy*Math.sin(rad),y:box.y+dx*Math.sin(rad)+dy*Math.cos(rad)}}));
  return <>{loading&&<div className="source-slice-loading source-view-empty" role="status">正在加载影像切片…</div>}<canvas ref={ref} onClick={event=>{if(loading||!review?.placing||!volume.remote)return;const canvas=event.currentTarget,rect=canvas.getBoundingClientRect(),dx=(event.clientX-rect.left-rect.width/2)/state.zoom,dy=(event.clientY-rect.top-rect.height/2)/state.zoom,rad=-state.rotation*Math.PI/180,u=(dx*Math.cos(rad)-dy*Math.sin(rad))/canvas.offsetWidth+.5,v=(dx*Math.sin(rad)+dy*Math.cos(rad))/canvas.offsetHeight+.5;if(u<0||u>1||v<0||v>1)return;const voxel:Vec3=axis===0?[Math.round(u*(volume.x-1)),Math.round(v*(volume.y-1)),state.slices[0]]:axis===1?[Math.round(u*(volume.x-1)),state.slices[1],Math.round((1-v)*(volume.z-1))]:[state.slices[2],Math.round(u*(volume.y-1)),Math.round((1-v)*(volume.z-1))];review.onPick({kind:'slice',assetId:volume.remote.assetId,seriesId:volume.remote.seriesId,axis,voxel,center:state.center,width:state.width});}} className="source-slice-canvas" data-source-pixels="true" role="img" aria-label={`${axis===0?'源影像':axis===1?'Y轴':'X轴'}切片 ${state.slices[axis]+1}`} style={{visibility:loading?'hidden':undefined,'--source-slice-aspect':physicalWidth/physicalHeight,aspectRatio:physicalWidth/physicalHeight,transform:`translate(${state.pan[0]}px,${state.pan[1]}px) scale(${state.zoom}) rotate(${state.rotation}deg)`} as CSSProperties}/>{marks.some(mark=>mark.x!==mark.anchorX)&&<svg className="review-marker-guides" aria-hidden="true">{marks.filter(mark=>mark.x!==mark.anchorX).map(mark=><line key={mark.id} x1={mark.anchorX} y1={mark.anchorY} x2={mark.x} y2={mark.y}/>)}</svg>}{marks.map(mark=><button key={mark.id} data-review-id={mark.id} data-slice={mark.slice+1} className={'review-marker'+(mark.offSlice?' is-off-slice':'')+(mark.id===review?.selectedId?' is-selected':'')} style={{left:mark.x,top:mark.y}} aria-label={'定位建议 '+mark.label} aria-pressed={mark.id===review?.selectedId} title={'建议 '+mark.label+' · 第 '+(mark.slice+1)+' 层'+(mark.offSlice?'（其他切片，点击定位）':'')} onPointerDown={e=>e.stopPropagation()} onClick={()=>review?.onSelect(mark.id)}>{mark.label}</button>)}</>;
}

type ViewProps={
  taskId:string;tool:string;toolRevision:number;onDirty:()=>void;result?:ResultRef;review?:SpatialReview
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
function LoadedViews({taskId,item,tool,toolRevision,onDirty,result,review,generation,engineering,blocked,editable=false,onResultMetadata,resultFocusRequest=0}:ViewProps&{item:SourceItem&{volume:SourceVolume}}){
  const {user}=useAuth(),owner=user?.id||'',storage=useWorkspaceStorage(),volume=item.volume,storageKey='clinivol-reconstruction-source:'+taskId+':'+item.id;
  const [state,setState]=useState(()=>restore((editable?reconstructionDraft(storage,owner,storageKey):null)||storage.getItem(storageKey)||(item.legacyKey?storage.getItem('clinivol-reconstruction-source:'+taskId+':'+item.legacyKey):null),volume));
  const [saveError,setSaveError]=useState(''),[focus,setFocus]=useState<number|null>(null),[info,setInfo]=useState(true);
  useEffect(()=>{if(resultFocusRequest)setFocus(3)},[resultFocusRequest]);
  useEffect(()=>{if(engineering?.onPick||engineering?.focusRequest)setFocus(previous=>previous===null?null:3)},[!!engineering?.onPick,engineering?.focusRequest]);
  const stateRef=useRef(state),drag=useRef<{x:number;y:number;state:ViewState;action:string}|null>(null);
  stateRef.current=state;
  useEffect(()=>{const a=review?.marks.find(mark=>mark.id===review.selectedId)?.anchor;if(a?.kind==='slice'&&a.assetId===volume.remote?.assetId&&a.seriesId===volume.remote?.seriesId){setFocus(null);setState(current=>{const slices=[...current.slices];slices[a.axis]=a.voxel[[2,1,0][a.axis]];return {...current,slices,center:a.center,width:a.width,zoom:1,pan:[0,0],rotation:0}});}},[review?.selectedId,review?.focusRequest]);
  useEffect(()=>{if(editable&&reconstructionDraft(storage,owner,storageKey)!==null)onDirty()},[storageKey,editable]);
  const commit=(next:ViewState)=>{
    setState(next);stateRef.current=next;
    if(!editable)return;onDirty();
    try{stageReconstructionDraft(storage,owner,storageKey,JSON.stringify(next));setSaveError('');}
    catch{setSaveError('视图状态保存失败，请检查浏览器存储空间。');}
  };
  const action=useRef(()=>{});
  action.current=()=>{
    if(tool==='三位四窗')setFocus(null);
    if(tool==='重置视角'){setFocus(null);commit(defaults(volume));}
    if(tool==='四角信息显隐')setInfo(v=>!v);
    if(['顺时针90','逆时针90','旋转180'].includes(tool))commit({...stateRef.current,rotation:stateRef.current.rotation+({'顺时针90':90,'逆时针90':-90,'旋转180':180}[tool]||0)});
  };
  useEffect(()=>{if(toolRevision)action.current();},[tool,toolRevision]);
  const axial=volume.orientation.length===6&&[1,0,0,0,1,0].every((n,i)=>Math.abs(volume.orientation[i]-n)<.001);
  const titles=axial?['Axial · 轴状面','Coronal · 冠状面','Sagittal · 矢状面','3D View · 三维视图']:['原始切片','Y 轴切面','X 轴切面','3D View · 三维视图'];
  const changeSlice=(axis:number,index:number)=>{const next=[...stateRef.current.slices];next[axis]=clamp(index,0,[volume.z,volume.y,volume.x][axis]-1);commit({...stateRef.current,slices:next});};
  return <section className="view-area source-imaging-views" aria-label="订单源影像工作区">
    {item.error&&<div className="source-imaging-warning" role="alert">{item.error}</div>}
    {saveError&&<div className="source-imaging-warning" role="alert">{saveError}</div>}
    <div className={focus===null?'view-grid':'view-grid view-grid-focused'}>{titles.map((title,axis)=>{
      const available=axis===0||axis<3&&volume.z>1;
      return <div className={`medical-view view-${axis}${focus!==null&&focus!==axis?' medical-view-hidden':''}`} key={axis}>
        <div className="view-label"><span>{title}</span><button aria-label={`${focus===axis?'恢复':'放大'}${title}`} onClick={()=>setFocus(focus===axis?null:axis)}>{focus===axis?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button></div>
        {available?<><div className="source-canvas-area" onWheel={e=>{changeSlice(axis,stateRef.current.slices[axis]+Math.sign(e.deltaY));}} onContextMenu={e=>e.preventDefault()}
          onPointerDown={e=>{if(review?.placing||(e.target as Element).closest('button'))return;if(e.button!==0&&e.button!==2)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,state:stateRef.current,action:e.button===2?(e.ctrlKey?'缩放':'窗宽窗位调整'):tool};}}
          onPointerMove={e=>{const start=drag.current;if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;
            if(start.action==='移动图像')setState({...start.state,pan:[start.state.pan[0]+dx,start.state.pan[1]+dy]});
            if(start.action==='缩放')setState({...start.state,zoom:clamp(start.state.zoom*Math.exp(-dy/160),.25,8)});
            if(start.action==='窗宽窗位调整')setState({...start.state,center:start.state.center+dy,width:Math.max(1,start.state.width+dx*4)});
            if(['层切','浏览序列'].includes(start.action)){const slices=[...start.state.slices];slices[axis]=clamp(start.state.slices[axis]+Math.round(dy/5),0,[volume.z,volume.y,volume.x][axis]-1);setState({...start.state,slices});}}}
          onPointerUp={()=>{if(drag.current){drag.current=null;commit(stateRef.current);}}} onPointerCancel={()=>{drag.current=null;}}>
          <SliceCanvas volume={volume} axis={axis} state={state} review={review}/>
        </div>{info&&<div className="view-info"><span>{volume.format} · {axis===0?volume.x+' × '+volume.y:axis===1?volume.x+' × '+volume.z:volume.y+' × '+volume.z}</span><span>WL {Math.round(state.center)} / WW {Math.round(state.width)}</span></div>}
        <div className="source-slice-controls"><span>{state.slices[axis]+1} / {[volume.z,volume.y,volume.x][axis]}</span><Slider aria-label={title+'层切'} min={0} max={Math.max(1,[volume.z,volume.y,volume.x][axis]-1)} disabled={[volume.z,volume.y,volume.x][axis]===1} value={state.slices[axis]} onChange={v=>changeSlice(axis,Number(v))}/></div></>:axis===3&&result?<div className="professional-result-view" data-formal-version={result.version}>
          <SharedResultContent key={result.id+':'+result.version} result={result} review={review} navigation onMetadata={onResultMetadata} engineering={engineering}/>
        </div>:axis===3&&item.usable&&generation?<AutomaticReconstruction taskId={taskId} volume={volume} generation={generation} engineering={engineering} blocked={blocked}/>:axis===3&&volume.remote&&volume.z>1?<Suspense fallback={<div className="source-view-empty" role="status">正在打开源影像体显示…</div>}><SourceVolumePreview volume={volume} center={state.center} width={state.width}/></Suspense>:<div className="source-view-empty"><p>{axis===3?'尚无重建模型':'仅有单层源影像'}</p><span>{volume.z===1?'请补充完整 DICOM 序列后进行三维重建。':'源影像已载入，尚未生成三维重建成果。'}</span></div>}
      </div>;
    })}</div>

  </section>;
}
