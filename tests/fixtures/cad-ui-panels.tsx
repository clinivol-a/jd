// Isolated QA fixture; never imported by the product router.
import React from 'react'
import {CloseIcon} from '../../src/design-system/tdesign'
import {createRoot} from 'react-dom/client'
import MedicalToolPanel from '../../src/cad/MedicalToolPanel'
import {medicalTools} from '../../src/cad/medicalCatalog'
import {emptySurfaceSelection} from '../../src/cad/medicalSelection'
let root:ReturnType<typeof createRoot>
export const cases=medicalTools.filter(t=>t.command.startsWith('medical:')&&t.id!=='clear-region').map(t=>({id:t.id,name:t.name,fields:t.parameters.map(f=>f.name)}))
export function mount(id:string){
 let host=document.getElementById('cad-ui-panel-fixture')
 if(!host){host=document.createElement('div');host.id='cad-ui-panel-fixture';host.className='cad-editor';host.style.cssText='position:fixed;inset:114px 0 32px;z-index:2000;display:block';document.body.append(host);root=createRoot(host)}
 const tool=medicalTools.find(t=>t.id===id)!
 root.render(<div className="cad-command-panel" style={{left:24,top:24,maxHeight:'min(490px, calc(100% - 28px))'}}><header className="cad-panel-header"><h2>{tool.name}</h2><button aria-label="关闭参数"><CloseIcon size={16}/></button></header><div className="cad-command-scroll"><MedicalToolPanel key={id} tool={tool} sourceName="手臂.stl" targetName="设计实体" designName="设计对象" selection={{...emptySurfaceSelection(),faces:[1,2,3],canUndo:true,canRedo:false}} diameter={10} onDiameter={()=>{}} onClear={()=>{}} onUndo={()=>{}} onRedo={()=>{}} onSave={()=>{}} onCancel={()=>{}} onCompute={()=>{}}/></div></div>)
}

export function unmount(){root?.unmount();document.getElementById('cad-ui-panel-fixture')?.remove()}
