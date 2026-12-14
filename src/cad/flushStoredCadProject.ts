import {cadSessionModel} from './cadModelSession'
import {cadLocalStorage} from './cadLocalModel'
import {cadProjectCompatibility,saveCadProject} from './cadProject'
/** Inactive tabs have already left their scene; validate and flush existing engineering only. */
export function flushStoredCadProject(storage:Storage,owner:string,taskId:string){
 const local=cadSessionModel(owner,taskId),store=local?cadLocalStorage(storage,local.hash):storage
 const value=store.getItem('clinivol-cad-project-'+taskId);if(!value)return
 const project=JSON.parse(value)
 if(!project||project.taskId!==taskId||cadProjectCompatibility(taskId,project.upstreamModelId,project.upstreamVersion,store).status!=='normal')throw Error('CAD 工程格式异常，请先返回原任务检查。')
 saveCadProject(project,store)
}
