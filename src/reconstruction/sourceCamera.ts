import {createContext, useContext, useLayoutEffect, useRef, type MutableRefObject} from 'react'
import {MathUtils, OrthographicCamera, PerspectiveCamera, Vector3} from 'three'
import type {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {orbitViewCubeAdapter} from '../professional/orbitViewCubeAdapter'
import {syncOrbitUp} from '../professional/viewCubeMotion'
import {yUpFaces,zUpFaces,type CubeVector,type ViewCubeAdapter} from '../professional/viewCubeGeometry'

export type Projection='orthographic'|'perspective'
export type Viewpoint='front'|'back'|'left'|'right'|'top'|'bottom'|'iso'
export type CameraPose={position:CubeVector;target:CubeVector;up:CubeVector;zoom:number;frustumHeight?:number}
export type SourceCamera=PerspectiveCamera|OrthographicCamera
export type SceneController={
  direction:(view:Viewpoint)=>void
  locate:(target:'model'|'annotation'|'review')=>void
  projection:(projection:Projection)=>void
  snapshot:()=>CameraPose
  restore:(projection:Projection,pose?:CameraPose)=>void
  triangles?:(visible:boolean)=>void
}
type SourceScene={
  cut?:{slices:number[];directions:number[]}
  reference?:number[]
  window?:{center:number;width:number}
  controller:MutableRefObject<SceneController|undefined>
  navigation:boolean;projection:Projection;triangles:boolean;camera?:CameraPose
  onPose:(pose:CameraPose,projection:Projection)=>void
}

// Scope toolbar commands to the active reconstruction surface only. The same viewer
// can also be mounted by sales or behind a submitted result in the workspace.
export const SourceSceneContext=createContext<SourceScene|null>(null)
export function useSourceScene(){
  const context=useContext(SourceSceneContext)
  const latest=useRef(context)
  latest.current=context
  useLayoutEffect(()=>{
    context?.controller.current?.triangles?.(context.triangles)
  },[context?.triangles])
  useLayoutEffect(()=>{context?.controller.current?.restore(context.projection)},[context?.projection])
  return latest
}

export function directionFor(view:Viewpoint,axis:'y'|'z'):CubeVector {
  if(view==='iso')return axis==='z'?[1,-1,1]:[1,1,1]
  const faces=axis==='z'?zUpFaces:yUpFaces
  const name={front:'前',back:'后',left:'左',right:'右',top:'上',bottom:'下'}[view]
  return faces.find(face=>face.name===name)!.normal
}

const projectionOf=(camera:SourceCamera):Projection=>camera instanceof OrthographicCamera?'orthographic':'perspective'
export function readPose(camera:SourceCamera,target:Vector3):CameraPose {
  return {position:camera.position.toArray(),target:target.toArray(),up:camera.up.toArray(),zoom:camera.zoom,
    ...(camera instanceof OrthographicCamera?{frustumHeight:camera.top-camera.bottom}:{})}
}

// Match the dimensions of the plane through the orbit target when changing projection.
export function projectCamera(current:SourceCamera,target:Vector3,mode:Projection,aspect:number,fov:number,pose?:CameraPose){
  const heightFactor=2*Math.tan(MathUtils.degToRad(fov/2))
  const height=current instanceof OrthographicCamera?current.top-current.bottom:heightFactor*current.position.distanceTo(target)
  const half=(pose?.frustumHeight??height/current.zoom)/2
  const next=mode==='perspective'
    ?new PerspectiveCamera(fov,aspect,current.near,current.far)
    :new OrthographicCamera(-half*aspect,half*aspect,half,-half,current.near,current.far)
  next.position.copy(current.position)
  next.up.copy(current.up)
  if(pose){
    target.fromArray(pose.target)
    next.position.fromArray(pose.position)
    next.up.fromArray(pose.up).normalize()
    next.zoom=pose.zoom
  }else if(next instanceof PerspectiveCamera){
    next.position.sub(target).setLength(2*half/heightFactor).add(target)
  }
  next.far=Math.max(next.far,2*next.position.distanceTo(target))
  next.lookAt(target)
  next.updateProjectionMatrix()
  next.updateMatrixWorld()
  return next
}

export function configureSourceCamera(options:{
  initial:PerspectiveCamera;axis:'y'|'z';controls:OrbitControls<SourceCamera>
  adapter:MutableRefObject<ViewCubeAdapter|null>;surface:MutableRefObject<SourceScene|null>
  render:()=>void;selectCamera:(camera:SourceCamera)=>void
  locate:SceneController['locate'];triangles?:SceneController['triangles']
}){
  const {initial,axis,controls,adapter,surface,render,selectCamera}=options
  let camera:SourceCamera=initial,aspect=initial.aspect,settled:ReturnType<typeof setTimeout>|undefined
  function persist(){
    clearTimeout(settled)
    surface.current?.onPose(readPose(camera,controls.target),projectionOf(camera))
  }
  function connectCube(){
    const cube=orbitViewCubeAdapter(camera,controls,()=>{
      render()
      if(surface.current){clearTimeout(settled);settled=setTimeout(persist,60)}
    },axis==='z'?[0,0,1]:[0,1,0])
    return cube
  }
  let cube=connectCube()
  // A projection switch can preserve the exact quaternion. Forward through a
  // stable adapter even when React has no new cube orientation to render.
  adapter.current={
    direction:normal=>cube.adapter.direction(normal),
    turn:(direction,degrees)=>cube.adapter.turn(direction,degrees),
    beginDrag:()=>cube.adapter.beginDrag(),
    drag:(dx,dy)=>cube.adapter.drag(dx,dy),
    endDrag:()=>cube.adapter.endDrag(),
  }
  function project(mode:Projection,pose?:CameraPose){
    if(!pose&&mode===projectionOf(camera))return
    clearTimeout(settled)
    cube.dispose()
    camera=projectCamera(camera,controls.target,mode,aspect,initial.fov,pose)
    controls.object=camera
    syncOrbitUp(controls)
    selectCamera(camera)
    cube=connectCube()
    controls.update()
    render()
  }
  const controller:SceneController={
    direction:view=>cube.adapter.direction(directionFor(view,axis)),
    locate:target=>{cube.adapter.beginDrag();options.locate(target);if(target!=='review')persist()},
    projection:mode=>{project(mode);persist()},
    snapshot:()=>readPose(camera,controls.target),
    restore:project,
    triangles:options.triangles,
  }
  const active=surface.current
  if(active){
    controls.minZoom=.01
    controls.maxZoom=100
    active.controller.current=controller
    options.triangles?.(active.triangles)
    project(active.projection,active.camera)
  }
  let moved=false
  const start=()=>{moved=false}
  const changed=()=>{moved=true}
  const end=()=>{if(moved)persist()}
  controls.addEventListener('start',start)
  controls.addEventListener('change',changed)
  controls.addEventListener('end',end)
  return {
    persist,project,
    resize:(ratio:number)=>{
      aspect=ratio
      if(camera instanceof OrthographicCamera){
        camera.right=camera.top*aspect
        camera.left=-camera.right
      }else camera.aspect=aspect
      camera.updateProjectionMatrix()
    },
    dispose:()=>{
      clearTimeout(settled)
      if(active?.controller.current===controller)active.controller.current=undefined
      controls.removeEventListener('start',start)
      controls.removeEventListener('change',changed)
      controls.removeEventListener('end',end)
      cube.dispose()
      adapter.current=null
    },
  }
}
