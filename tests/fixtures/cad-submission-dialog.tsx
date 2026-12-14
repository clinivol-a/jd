// Presentation-only QA. Never imported by the application router.
import {createRoot} from 'react-dom/client'
import CadSubmissionDialog from '../../src/cad/CadSubmissionDialog'
import type {CadProject} from '../../src/cad/cadProject'
export function mount(project:CadProject){
 const host=document.createElement('div');host.id='cad-submission-fixture';document.body.append(host)
 const root=createRoot(host),close=()=>{root.unmount();host.remove()}
 root.render(<CadSubmissionDialog project={project} version={1} onClose={close} onSubmitted={close} onInspect={id=>{host.dataset.inspectedId=id}}/>)
}
