import {createRoot} from 'react-dom/client'
import {useState} from 'react'
import ProfessionalInputNumber from '../../src/professional/ProfessionalInputNumber'
import {ReadOnlyModel,type PreviewModel} from '../../src/sales/business/ReadOnlyModel'
import {SourceVolumePreview} from '../../src/reconstruction/SourceVolumePreview'
let root:ReturnType<typeof createRoot>|undefined,host:HTMLDivElement|undefined
export function unmount(){root?.unmount();host?.remove();root=undefined;host=undefined}
function Numbers(){const [value,setValue]=useState<number|string>(2);return <div style={{display:'flex',gap:24,padding:24,background:'var(--td-bg-color-container)',color:'var(--td-text-color-primary)'}}>{[196,260,328].map(width=><section key={width} style={{width,display:'grid',gap:16}}><ProfessionalInputNumber aria-label={'参数'+width} value={value} onChange={setValue} min={-2} max={4} decimalPlaces={3} step={.1}/><ProfessionalInputNumber value={2} disabled/><ProfessionalInputNumber value={2} status="error" tips="请输入有效数值"/></section>)}</div>}
export function mount(kind:'numbers'|'model'|'volume',model?:PreviewModel){unmount();host=document.createElement('div');host.id='round5-fixture';Object.assign(host.style,{position:'fixed',inset:'140px 24px 48px 24px',zIndex:'2000',background:'var(--td-bg-color-container)',overflow:'auto'});document.body.append(host);root=createRoot(host);root.render(kind==='numbers'?<Numbers/>:kind==='model'?<ReadOnlyModel model={model!} navigation/>:<SourceVolumePreview volume={{remote:{fixture:'cube'},previewShape:[12,12,12],x:12,y:12,z:12,spacing:[1,1,1]} as never} center={128} width={256}/>)}

/** The actual production ViewGrid subtree, including its real quick toolbar and result loader. */
export async function mountViewGrid(result:{id:string;version:string}){
 unmount();const {ViewGrid}=await import('../../src/App');host=document.createElement('div');host.id='round5-viewgrid-fixture';Object.assign(host.style,{position:'fixed',inset:'114px 224px 32px',zIndex:'2000',display:'grid',gridTemplateColumns:'minmax(0,1fr)',gridTemplateRows:'minmax(0,1fr)'});document.body.append(host);root=createRoot(host);root.render(<ViewGrid result={result} hiddenModels={[]} taskId="round5-viewgrid" tool="" toolRevision={0} activeObject="" comments={[]} onSelectComment={()=>{}} onChooseTool={()=>{}}/>);
}
