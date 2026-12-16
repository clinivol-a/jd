import type { Screen } from '../App'
export function readProjectRoute():Screen {
  const [path,query]=window.location.hash.replace(/^#/,'').split('?');const [kind,id]=path.split('/');const params=new URLSearchParams(query)
  if(import.meta.env?.DEV&&kind==='fea-local')return {kind:'fea-local'}
  if(kind==='projects')return {kind:'tasks'}
  if(kind==='project'&&id)return {kind:'project',projectId:decodeURIComponent(id),taskId:params.get('taskId')||undefined,eventId:params.get('eventId')||undefined}
  if(['task','workspace','cad'].includes(kind)&&id)return {kind:kind==='task'?'detail':kind==='cad'?'cad-workspace':'workspace',taskId:decodeURIComponent(id)}
  if(kind==='reviews')return {kind:'reviews'}
  if(kind==='recent-projects'||kind==='notices')return {kind}
  return {kind:'home'}
}
export function projectUrl(screen:Screen) {
  if(import.meta.env?.DEV&&screen.kind==='fea-local')return '#fea-local'
  const focus=new URLSearchParams()
  if(screen.kind==='project'){if(screen.taskId)focus.set('taskId',screen.taskId);if(screen.eventId)focus.set('eventId',screen.eventId)}
  return screen.kind==='tasks'?'#projects':screen.kind==='project'?`#project/${encodeURIComponent(screen.projectId)}${focus.size?`?${focus}`:''}`:screen.kind==='detail'?`#task/${screen.taskId}`:screen.kind==='workspace'?`#workspace/${screen.taskId}`:screen.kind==='cad-workspace'?`#cad/${screen.taskId}`:screen.kind==='reviews'?'#reviews':screen.kind==='recent-projects'?'#recent-projects':screen.kind==='notices'?'#notices':'#home'
}
