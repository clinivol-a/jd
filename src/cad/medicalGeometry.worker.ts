import Module from 'manifold-3d'
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import {executeMedicalGeometry} from './medicalGeometry'
import type {GeometryRequest} from './medicalGeometry'
let kernel:ReturnType<typeof Module>|undefined
self.onmessage=async(event:MessageEvent<{id:number;request:GeometryRequest}>)=>{
 const {id,request}=event.data
 try{kernel??=Module({locateFile:()=>wasmUrl}).then(k=>{k.setup();return k});self.postMessage({id,result:executeMedicalGeometry(request,await kernel)})}
 catch(error){self.postMessage({id,error:error instanceof Error?error.message:'几何计算失败，请检查模型与参数。'})}
}
