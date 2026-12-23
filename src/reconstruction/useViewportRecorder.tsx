import {useEffect, useRef, useState, type RefObject} from 'react'
import {Button, Dialog, DialogPlugin, Input, MessagePlugin, Select} from 'tdesign-react'
import {DialogHint} from './DialogHint'

import {saveInFolder, type FilePickerWindow} from './saveInFolder'
import './exportDialog.css'

const labels=['轴状位','冠状位','矢状位','三维视图','整个应用']
const whole=4
function visibleCanvas(root:HTMLElement|null,axis:number) {
  const selector=axis===3?'.business-model-viewer canvas:not(.bench-ruler), .source-volume-preview canvas':'canvas.source-slice-canvas'
  const view=root?.querySelector('.medical-view.view-'+axis+':not(.medical-view-hidden)')
  return Array.from(view?.querySelectorAll<HTMLCanvasElement>(selector)??[]).find(canvas=>
    canvas.clientWidth>0 && canvas.clientHeight>0 && getComputedStyle(canvas).visibility==='visible' &&
    !canvas.closest('[aria-hidden=true]'))
}
function encoders(){
  const supported=(types:string[])=>types.find(type=>window.MediaRecorder?.isTypeSupported?.(type))
  return [
    {label:'WebM',value:'webm',mime:supported(['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'])},
    {label:'MP4',value:'mp4',mime:supported(['video/mp4;codecs=avc1.42E028','video/mp4'])},
  ].filter(item=>item.mime)
}

function captureView(root:RefObject<HTMLElement|null>,axis:number,fps:number){
  const source=visibleCanvas(root.current,axis)
  if(!source)throw Error('视口已不可用')
  const area=axis===3?source:source.closest<HTMLElement>('.source-canvas-area')!
  const canvas=document.createElement('canvas')
  const scale=Math.min(devicePixelRatio,1920/area.clientWidth,1080/area.clientHeight)
  canvas.width=Math.max(2,Math.floor(area.clientWidth*scale/2)*2)
  canvas.height=Math.max(2,Math.floor(area.clientHeight*scale/2)*2)
  const ctx=canvas.getContext('2d',{alpha:false})
  if(!ctx)throw Error('无法初始化视频画布')
  // Fit each live frame without stretching it. Include CSS slice transforms
  // while keeping unrelated UI and identifying sidebars out of the stream.
  const draw=()=>{
    const image=visibleCanvas(root.current,axis)
    if(!image)throw Error('当前视口已关闭')
    const bounds=(axis===3?image:image.closest<HTMLElement>('.source-canvas-area')!).getBoundingClientRect()
    const rect=image.getBoundingClientRect()
    const factor=Math.min(canvas.width/bounds.width,canvas.height/bounds.height)
    ctx.resetTransform();ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.translate(canvas.width/2,canvas.height/2);ctx.scale(factor,factor)
    ctx.translate(rect.x+rect.width/2-bounds.x-bounds.width/2,rect.y+rect.height/2-bounds.y-bounds.height/2)
    const matrix=new DOMMatrix(getComputedStyle(image).transform==='none'?undefined:getComputedStyle(image).transform)
    ctx.transform(matrix.a,matrix.b,matrix.c,matrix.d,0,0)
    ctx.drawImage(image,-image.clientWidth/2,-image.clientHeight/2,image.clientWidth,image.clientHeight)
  }
  draw()
  return {stream:canvas.captureStream(fps),draw}
}
type Session={recorder:MediaRecorder;dispose:()=>void}
type Clip={url:string;name:string;blob:Blob}
type CaptureDevices=MediaDevices & {
  setCaptureHandleConfig?:(config:{handle?:string;permittedOrigins?:string[]})=>void
}
type CaptureTrack=MediaStreamTrack & {getCaptureHandle?:()=>{handle?:string}|null}
const release=(stream?:MediaStream)=>stream?.getTracks().forEach(track=>track.stop())

// Browser selection stays user-initiated. Reject screens/windows even if the
// browser ignored picker hints. Where available, match this tab by a fresh handle.
async function captureApp(fps:number){
  const devices=navigator.mediaDevices as CaptureDevices
  const options={
    audio:false,video:{displaySurface:'browser',frameRate:{ideal:fps,max:fps}},
    preferCurrentTab:true,selfBrowserSurface:'include',monitorTypeSurfaces:'exclude',surfaceSwitching:'exclude',
  }
  const handle=devices.setCaptureHandleConfig?crypto.randomUUID():undefined
  if(handle)devices.setCaptureHandleConfig?.({handle,permittedOrigins:[location.origin]})
  let stream:MediaStream|undefined
  try{
    stream=await devices.getDisplayMedia(options)
    const track=stream.getVideoTracks()[0] as CaptureTrack|undefined
    if(!track||track.readyState!=='live'||track.getSettings().displaySurface!=='browser'||
        handle&&track.getCaptureHandle?.()?.handle!==handle){
      throw Error('请选择当前 CliniVol 标签页。')
    }
    return stream
  }catch(error){
    release(stream)
    throw error
  }finally{
    if(handle)devices.setCaptureHandleConfig?.({})
  }
}

export function useViewportRecorder(root:RefObject<HTMLElement|null>){
  const [stage,setStage]=useState<'idle'|'pick'|'sharing'|'recording'|'stopping'|'preview'>('idle')
  const [filename,setFilename]=useState('')
  const [fps,setFps]=useState(24)
  const [paused,pause]=useState(false)
  const [axis,setAxis]=useState(0)
  const [seconds,setSeconds]=useState(0)
  const [clip,setClip]=useState<Clip>()
  const [directory,setDirectory]=useState<FileSystemDirectoryHandle>()
  const [saving,setSaving]=useState(false)
  const [formats]=useState(encoders)
  const [format,setFormat]=useState(formats[0]?.value)
  const session=useRef<Session>()
  const url=useRef('')
  const request=useRef(0)
  const mime=formats.find(item=>item.value===format)?.mime
  const base=filename.trim().replace(/\.(?:mp4|webm)$/i,'').trim()
  const invalid=!base||/[\\/:*?"<>|\u0000-\u001f]/.test(base)
  const sharing=stage==='sharing'
  const pickerWindow=window as FilePickerWindow
  const canShare=typeof navigator.mediaDevices?.getDisplayMedia==='function'
  const canRecord=typeof HTMLCanvasElement.prototype.captureStream==='function'
  const reason=!mime||!canRecord&&!canShare?'当前浏览器缺少录像能力或可用的视频编码器':''
  const choices=()=>labels.flatMap((label,value)=>
    (value===whole?canShare:canRecord&&visibleCanvas(root.current,value))?[{label,value}]:[])
  const stop=()=>{
    const current=session.current
    if(current&&current.recorder.state!=='inactive'){setStage('stopping');current.recorder.stop()}
  }
  const show=()=>{
    if(session.current){stop();return}
    if(stage!=='idle')return
    const available=choices()
    if(!available.length){void MessagePlugin.warning('没有可录制的视口，请先加载影像或模型');return}
    pause(false)
    setFilename('CliniVol-'+Date.now())
    setAxis(available[0].value);setStage('pick')
  }
  const close=()=>{
    if(saving)return
    request.current++
    if(url.current)URL.revokeObjectURL(url.current)
    url.current='';setClip(undefined);setStage('idle');setDirectory(undefined)
  }
  const pickDirectory=async()=>{
    if(!pickerWindow.showDirectoryPicker)return
    const id=request.current
    try{
      const folder=await pickerWindow.showDirectoryPicker({mode:'readwrite'})
      if(id===request.current)setDirectory(folder)
    }catch(e){
      if(!(e instanceof DOMException&&e.name==='AbortError'))void MessagePlugin.warning('未获得目录写入权限，可使用浏览器下载。')
    }
  }
  const save=async()=>{
    if(!clip||!directory||saving)return
    setSaving(true)
    try{
      const name=await saveInFolder(directory,clip.name,clip.blob)
      void MessagePlugin.success('已保存「'+name+'」')
    }catch{
      void MessagePlugin.error('写入失败，可下载录像或检查目录权限后重试。')
    }finally{setSaving(false)}
  }
  useEffect(()=>()=>{
    request.current++
    session.current?.dispose()
    if(url.current)URL.revokeObjectURL(url.current)
  },[])
  const start=async()=>{
    if(session.current||invalid||sharing||!mime)return
    const id=++request.current
    let frame=0,stream:MediaStream|undefined,recorder:MediaRecorder|undefined,draw:(()=>void)|undefined
    const dispose=()=>{
      cancelAnimationFrame(frame)
      stream?.getTracks().forEach(track=>track.removeEventListener('ended',stop))
      if(recorder){
        recorder.onstop=recorder.onerror=recorder.ondataavailable=null
        if(recorder.state!=='inactive')recorder.stop()
      }
      release(stream)
      session.current=undefined
    }
    const fail=(message:string)=>{dispose();setStage('pick');void MessagePlugin.error('录像失败，'+message)}
    try{
      if(axis===whole){
        setStage('sharing')
        stream=await captureApp(fps)
        if(id!==request.current){release(stream);return}
        stream.getVideoTracks()[0].addEventListener('ended',stop)
      }else{
        const view=captureView(root,axis,fps)
        stream=view.stream;draw=view.draw
      }
      recorder=new MediaRecorder(stream,{mimeType:mime})
      const chunks:Blob[]=[]
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recorder.onerror=e=>fail((e as ErrorEvent).error?.message||'浏览器编码失败')
      recorder.onstop=()=>{
        const blob=new Blob(chunks,{type:recorder!.mimeType||mime})
        dispose()
        if(!blob.size){fail('视频数据为空');return}
        url.current=URL.createObjectURL(blob)
        setClip({url:url.current,name:base+'.'+format,blob})
        setStage('preview')
      }
      recorder.start(1000)
      session.current={recorder,dispose}
      setSeconds(0);setStage('recording')
      let since=performance.now()
      let previous=since
      const tick=(now:number)=>{
        if(!recorder||recorder.state==='inactive')return
        if(recorder.state==='paused'){
          since+=now-previous;previous=now;frame=requestAnimationFrame(tick);return
        }
        if(now-previous>=1000/fps){
          if(draw&&root.current?.querySelector('.view-'+axis+':not(.medical-view-hidden) .source-slice-loading')){
            frame=requestAnimationFrame(tick);return
          }
          if(draw&&!visibleCanvas(root.current,axis)){void MessagePlugin.warning('视口已隐藏，已停止录制');stop();return}
          try{draw?.()}catch(error){fail((error as Error).message);return}
          previous=now;setSeconds(Math.floor((now-since)/1000))
        }
        frame=requestAnimationFrame(tick)
      }
      frame=requestAnimationFrame(tick)
    }catch(error){
      if(id!==request.current){release(stream);return}
      if(error instanceof DOMException&&['NotAllowedError','AbortError'].includes(error.name)){
        dispose();setStage('pick')
        void MessagePlugin.info('未授权录制，可重新选择当前标签页或改录单个视口。')
      }else fail((error as Error).message)
    }
  }
  const active=stage==='recording'||stage==='stopping'
  useEffect(()=>{
    if(!active&&!clip)return
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[active,clip])
  const time=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
  const guard=()=>{
    if(active){stop();void MessagePlugin.info('请先检查并保存录像，再离开工作区');return false}
    if(stage!=='preview')return true
    return new Promise<boolean>(resolve=>{
      const finish=(ok:boolean)=>{dialog.destroy();resolve(ok)}
      const dialog=DialogPlugin.confirm({header:'离开录像预览',body:'离开后未保存的视频将被释放，确定离开吗？',
        confirmBtn:'确认离开',cancelBtn:'返回预览',theme:'warning',onConfirm:()=>finish(true),onClose:()=>finish(false)})
    })
  }
  return {active,reason,guard,show,ui:<>
    {active&&<div className="reconstruction-recording" role="status">
      <span>{labels[axis]} · {paused?'已暂停':'录制中'} {time}</span>
      <Button size="small" variant="outline" disabled={stage==='stopping'} onClick={()=>{
        const r=session.current?.recorder
        if(r?.state==='paused'){r.resume();pause(false)}
        else if(r?.state==='recording'){r.pause();pause(true)}
      }}>{paused?'继续录制':'暂停录制'}</Button>
      <Button size="small" variant="outline" onClick={stop} disabled={stage==='stopping'}>停止录制</Button>
    </div>}
    {(stage==='pick'||sharing)&&<Dialog visible header="录像" width={520} className="bench-dialog" closeOnOverlayClick={false}
        cancelBtn={{content:'取消',theme:'default',variant:'outline'}} confirmBtn={{content:'开始录制',disabled:invalid||sharing,loading:sharing}} onConfirm={start} onClose={close}>
      <DialogHint>{axis===whole?'请在共享窗口选择当前标签页。录像将包含侧栏中的患者信息。':'选择录制范围和保存位置，开始后可在视图中操作。'}</DialogHint>
      <div className="bench-form">
        <label>录制范围<Select disabled={sharing} aria-label="录制视口" value={axis} options={choices()} onChange={value=>setAxis(Number(value))}/></label>
        <label>帧率<Select disabled={sharing} options={[15,24,30].map(value=>({value,label:value+' 帧 / 秒'}))} value={fps} onChange={v=>setFps(Number(v))}/></label>
        <label>输出格式<Select disabled={sharing} options={formats} value={format} onChange={v=>setFormat(String(v))}/></label>
        {pickerWindow.showDirectoryPicker&&<div className="bench-readout"><span>输出目录</span><div className="bench-export-destination">
          <span title={directory?.name}>{directory?.name||'浏览器下载'}</span>
          {directory&&<Button theme="default" variant="outline" disabled={sharing} onClick={()=>setDirectory(undefined)}>恢复默认</Button>}
          <Button theme="default" variant="outline" disabled={sharing} onClick={pickDirectory}>选择目录</Button>
        </div></div>}
        <label>文件名<Input disabled={sharing} maxlength={80} suffix={'.'+format} value={filename} onChange={setFilename}
          status={invalid?'error':'default'} tips={invalid?'请输入不含路径符号的文件名。':''}/></label>
      </div>
    </Dialog>}
    {clip&&<Dialog visible header="录像预览" onClose={close} width="min(760px,85vw)" closeOnOverlayClick={false}
      footer={<>
        {directory&&<Button tag="a" href={clip.url} download={clip.name} disabled={saving} theme="default" variant="outline">下载录像</Button>}
        <Button theme="default" variant="outline" disabled={saving} onClick={close}>取消</Button>
        {directory?<Button theme="primary" loading={saving} onClick={save}>保存录像</Button>
          :<Button tag="a" href={clip.url} download={clip.name} theme="primary">下载录像</Button>}
      </>}>
      <DialogHint>{directory?'保存至「'+directory.name+'」 · '+clip.name:'请在关闭预览前下载录像。'}</DialogHint>
      <video style={{width:'100%',maxHeight:'min(60dvh, max(120px, 100dvh - 240px))'}} src={clip.url} controls playsInline/>
    </Dialog>}
  </>}
}
