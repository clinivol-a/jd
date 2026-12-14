import { Alert } from 'tdesign-react'

/** Immediately below the tool header, outside the scrolling parameter list. */
export default function CadToolAlert({message,theme='error'}:{message?:string;theme?:'error'|'warning'}) {
  return message ? <div className="cad-tool-alert" role="alert"><Alert theme={theme} message={message}/></div> : null
}
