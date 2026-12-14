import {useEffect,useState} from 'react'
import {readLayerNames,writeLayerName} from './layerNames'
export function useLayerNames(storage:Storage,scope:string){
 const [state,setState]=useState(()=>({scope,storage,names:readLayerNames(storage,scope)}))
 useEffect(()=>setState({scope,storage,names:readLayerNames(storage,scope)}),[storage,scope])
 const names=state.scope===scope&&state.storage===storage?state.names:readLayerNames(storage,scope)
 return {name:(id:string,fallback:string)=>names[id]||fallback,rename:(id:string,name:string)=>setState({scope,storage,names:writeLayerName(storage,scope,id,name)}),clear:(id:string)=>{if(names[id])setState({scope,storage,names:writeLayerName(storage,scope,id,null)})}}
}
