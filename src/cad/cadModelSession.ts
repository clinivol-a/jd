import type {CadLocalModel} from './cadLocalModel'
import type {CadCamera} from './cadProject'

// App-session memory only. Never serialize raw STL arrays into web storage.
const models=new Map<string,CadLocalModel>()
const active=new Map<string,string>()
const presentation=new Map<string,{selectedId:string|null;camera?:CadCamera}>()
const taskKey=(owner:string,task:string)=>JSON.stringify([owner,task])
export function cadSessionModel(owner:string,task:string){return models.get(active.get(taskKey(owner,task))||'')||null}
export function setCadSessionModel(owner:string,task:string,model:CadLocalModel|null){
 const key=taskKey(owner,task),previous=active.get(key)
 if(previous){const old=models.get(previous);if(old&&old.hash!==model?.hash)presentation.delete(JSON.stringify([owner,task,'local:'+old.hash]));models.delete(previous)}
 active.delete(key)
 if(model){const id=JSON.stringify([owner,task,model.hash]);models.set(id,model);active.set(key,id)}
}
export function cadSessionView(owner:string,task:string,source:string){return presentation.get(JSON.stringify([owner,task,source]))}
export function setCadSessionView(owner:string,task:string,source:string,value:{selectedId:string|null;camera?:CadCamera}){presentation.set(JSON.stringify([owner,task,source]),value)}
export function clearCadTaskSession(owner:string,task:string){
 setCadSessionModel(owner,task,null)
 for(const key of presentation.keys()){const [account,id]=JSON.parse(key);if(account===owner&&id===task)presentation.delete(key)}
}
export function clearCadAccountSession(owner:string){
 for(const key of active.keys()){const [account,task]=JSON.parse(key);if(account===owner)clearCadTaskSession(owner,task)}
 for(const key of presentation.keys())if(JSON.parse(key)[0]===owner)presentation.delete(key)
}
