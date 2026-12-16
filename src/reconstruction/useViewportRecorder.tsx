import {useEffect, useRef, useState, type RefObject} from 'react'
import {Button, Dialog, MessagePlugin, Select} from 'tdesign-react'

const labels=['轴状面','冠状面','矢状面','三维视图']
function visibleCanvas(root:HTMLElement|null,axis:number) {
  const selector=axis===3?'.business-model-viewer canvas, .source-volume-preview canvas':'canvas.source-slice-canvas'
  const view=root?.querySelector('.medical-view.view-'+axis+':not(.medical-view-hidden)')
  return Array.from(view?.querySelectorAll<HTMLCanvasElement>(selector)??[]).find(canvas=>
    canvas.clientWidth>0 && canvas.clientHeight>0 && getComputedStyle(canvas).visibility==='visible' &&
    !canvas.closest('[aria-hidden=true]'))
}
function encoding(){
  return ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4']
    .find(type=>window.MediaRecorder?.isTypeSupported?.(type))
}
type Session={recorder:MediaRecorder;dispose:()=>void}

export function useViewportRecorder(root:RefObject<HTMLElement|null>){
  const [stage,setStage]=useState<'idle'|'pick'|'recording'|'stopping'|'preview'>('idle')
  const [axis,setAxis]=useState(0)
  const [seconds,setSeconds]=useState(0)
  const [clip,setClip]=useState<{url:string;name:string}>()
  const session=useRef<Session>()
  const url=useRef('')
  const mime=encoding()
  const reason=!mime||!HTMLCanvasElement.prototype.captureStream?'当前浏览器缺少画布录制或可用的视频编码器':''
  const choices=()=>labels.flatMap((label,value)=>visibleCanvas(root.current,value)?[{label,value}]:[])
  const stop=()=>{
    const current=session.current
    if(current?.recorder.state==='recording'){setStage('stopping');current.recorder.stop()}
  }
  const show=()=>{
    if(session.current){stop();return}
    const available=choices()
    if(!available.length){void MessagePlugin.warning('没有可录制的视口，请先加载影像或模型');return}
    setAxis(available[0].value);setStage('pick')
  }
  const close=()=>{
    if(url.current)URL.revokeObjectURL(url.current)
    url.current='';setClip(undefined);setStage('idle')
  }
  useEffect(()=>()=>{session.current?.dispose();if(url.current)URL.revokeObjectURL(url.current)},[])
  const start=()=>{
    if(session.current)return
    let frame=0,stream:MediaStream|undefined,recorder:MediaRecorder|undefined
    const dispose=()=>{
      cancelAnimationFrame(frame)
      if(recorder){
        recorder.onstop=recorder.onerror=recorder.ondataavailable=null
        if(recorder.state!=='inactive')recorder.stop()
      }
      stream?.getTracks().forEach(track=>track.stop())
      session.current=undefined
    }
    const fail=(message:string)=>{dispose();setStage('idle');void MessagePlugin.error('录像失败，'+message)}
    try{
      const source=visibleCanvas(root.current,axis)
      if(!source||!mime)throw Error(reason||'视口已不可用')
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
      stream=canvas.captureStream(24)
      recorder=new MediaRecorder(stream,{mimeType:mime})
      const chunks:Blob[]=[]
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recorder.onerror=e=>fail((e as ErrorEvent).error?.message||'浏览器编码失败')
      recorder.onstop=()=>{
        const blob=new Blob(chunks,{type:recorder!.mimeType||mime})
        dispose()
        if(!blob.size){fail('视频数据为空');return}
        url.current=URL.createObjectURL(blob)
        setClip({url:url.current,name:'CliniVol-'+labels[axis]+'-'+Date.now()+(mime.includes('mp4')?'.mp4':'.webm')})
        setStage('preview')
      }
      recorder.start(1000)
      session.current={recorder,dispose}
      setSeconds(0);setStage('recording')
      const since=performance.now()
      let previous=since
      const tick=(now:number)=>{
        if(recorder?.state!=='recording')return
        if(now-previous>=1000/24){
          if(root.current?.querySelector('.view-'+axis+':not(.medical-view-hidden) .source-slice-loading')){
            frame=requestAnimationFrame(tick);return
          }
          if(!visibleCanvas(root.current,axis)){void MessagePlugin.warning('视口已隐藏，已停止录制');stop();return}
          try{draw()}catch(error){fail((error as Error).message);return}
          previous=now;setSeconds(Math.floor((now-since)/1000))
        }
        frame=requestAnimationFrame(tick)
      }
      frame=requestAnimationFrame(tick)
    }catch(error){fail((error as Error).message)}
  }
  const active=stage==='recording'||stage==='stopping'
  useEffect(()=>{
    if(!active&&!clip)return
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[active,clip])
  const time=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
  const guard=()=>{
    if(active){stop();void MessagePlugin.info('请先检查并下载录像，再离开工作区');return false}
    return stage!=='preview'||window.confirm('离开后未下载的视频将被释放，确定离开吗？')
  }
  return {active,reason,guard,show,ui:<>
    {active&&<div className="reconstruction-recording" role="status">
      <span>{labels[axis]} · 录制中 {time}</span><Button size="small" variant="outline" onClick={stop} disabled={stage==='stopping'}>停止录制</Button>
    </div>}
    {stage==='pick'&&<Dialog visible header="录制视口" confirmBtn="开始录制" onConfirm={start} onClose={close}>
      <Select aria-label="录制视口" value={axis} options={choices()} onChange={value=>setAxis(Number(value))}/>
      <p>仅录制所选视口的影像或模型画面。视频保存在浏览器中，请在关闭预览前下载。</p>
    </Dialog>}
    {clip&&<Dialog visible header="录像预览" footer={false} onClose={close} width="min(760px,85vw)">
      <video style={{width:'100%',maxHeight:'60vh'}} src={clip.url} controls playsInline/>
      <Button tag="a" href={clip.url} download={clip.name}>下载录像</Button>
    </Dialog>}
  </>}
}
