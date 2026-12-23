import {useState} from 'react'
import {Alert, Button, Dialog, Input, MessagePlugin, Radio, Select, Transfer} from 'tdesign-react'
import {zipSync} from 'fflate'
import {annotationLabels, type EngineeringAnnotation} from './engineeringAnnotations'
import {bytes, download, nameOf, type Bench} from './useBench'
import {DialogHint} from './DialogHint'
import './exportDialog.css'

import {saveInFolder,type FilePickerWindow} from './saveInFolder'

const clean = (name:string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().replace(/\.+$/,'')
function measurementCsv(item:EngineeringAnnotation,model:string) {
  const cell=(value:string)=>{
    const safe=/^\s*[=+\-@]/.test(value)?"'"+value:value
    return '"'+safe.replaceAll('"','""')+'"'
  }
  return '\ufeff名称,类型,测量值,单位,关联模型,坐标点 (mm),备注\r\n'+
    [cell(item.name),cell(annotationLabels[item.type]),item.value??'',cell(item.unit??''),cell(model),
      cell(item.points.map(point=>point.join(', ')).join(' / ')),cell(item.note??'')].join(',')+'\r\n'
}

export function ExportDialog({b}:{b:Bench}) {
  const measure=b.dialog==='导出测量结果', batch=b.dialog==='批量导出 STL'
  const item=measure?b.controls.annotations.find(a=>a.id===b.ids[0]):undefined
  const [chosen,choose]=useState(()=>b.ids.filter(id=>b.models.some(m=>m.fileId===id)))
  const [directory,setDirectory]=useState<FileSystemDirectoryHandle>()
  const [individual,setIndividual]=useState(true)
  const loose=!!directory&&batch&&individual
  const pickerWindow=window as FilePickerWindow
  const pick=async()=>{
    if(!pickerWindow.showDirectoryPicker)return
    try{
      setDirectory(await pickerWindow.showDirectoryPicker({mode:'readwrite'}))
      b.setError('')
    }catch(e){
      if(!(e instanceof DOMException&&e.name==='AbortError'))b.setError('未获得目录写入权限，请另选目录或使用浏览器下载。')
    }
  }
  const [format,setFormat]=useState(measure?'csv':batch?'zip':'stl')
  const [name,rename]=useState(()=>clean(batch?'三维模型':item?.name||(b.selected?nameOf(b.selected):'')))
  const model=b.models.find(m=>m.fileId===(item?.sourceFileId||item?.fileId))||b.g.model
  const base=clean(name).replace(/\.(csv|json|zip|stl)$/i,'')
  const disabled=!!b.busy||!loose&&(!base||clean(name)!==name.trim())||(measure?!item:!chosen.length)
  const save=()=>b.run('正在导出',async()=>{
    if(disabled)return
    const filename=base+'.'+format
    const written:string[]=[]
    async function output(data:BlobPart,file:string){
      if(!directory)return download(data,file)
      try{
        written.push(await saveInFolder(directory,file,data))
      }catch{
        throw Error((written.length?'已写入 '+written.length+' 个文件。':'')+'无法写入「'+file+'」，请检查目录权限及可用空间。')
      }
    }
    if(item){
      const owner=model?nameOf(model):''
      await output(format==='json'?JSON.stringify({...item,关联模型:owner},null,2):measurementCsv(item,owner),filename)
    }else{
      const entries:Record<string,Uint8Array>={}
      const models=b.models.filter(row=>chosen.includes(row.fileId))
      if(!models.length||models.length!==chosen.length)throw Error('模型列表已更新，请重新选择。')
      for(const row of models){
        const asset=b.assets[row.fileId]??await b.api({mode:'fetch',fileId:row.fileId})
        const label=clean(nameOf(row))||'模型'
        let file=label+'.stl',index=1
        while(entries[file])file=label+'_'+(++index)+'.stl'
        const data=bytes(asset.surface)
        if(loose)await output(data,file)
        else if(batch)entries[file]=data
        else await output(data,filename)
      }
      if(batch&&!loose)await output(new Uint8Array(zipSync(entries)),filename)
    }
    if(directory)void MessagePlugin.success(written.length===1?'已保存「'+written[0]+'」':'已保存 '+written.length+' 个文件')
    b.close()
  })
  return <Dialog visible header={b.dialog} width={batch?672:480} className="bench-dialog bench-export"
    closeOnOverlayClick={false} onClose={()=>{if(!b.busy)b.close()}} onConfirm={save}
    cancelBtn={{content:'取消',variant:'outline',disabled:!!b.busy}} confirmBtn={{content:'开始导出',disabled,loading:!!b.busy}}>
    <DialogHint>{measure?'将所选测量结果导出为 CSV 或 JSON 文件。':'按模型当前坐标导出，导入时请选择毫米（mm）。'}</DialogHint>
    {b.error&&<Alert theme="error" message={b.error}/>}
    <div className="bench-form">
      {batch?<Transfer title={['可选模型','待导出模型']} data={b.models.map(m=>({value:m.fileId,label:nameOf(m)}))}
        value={chosen} disabled={!!b.busy} onChange={v=>choose(v.map(String))} search={b.models.length>8}
        empty={['已全部添加','请选择要导出的模型']}/>:
        <div className="bench-readout"><span>{measure?'测量名称':'三维模型'}</span><span>{item?.name||(b.selected&&nameOf(b.selected))}</span></div>}
      {pickerWindow.showDirectoryPicker&&<div className="bench-readout"><span>输出目录</span><div className="bench-export-destination">
        <span title={directory?.name}>{directory?.name||'浏览器下载'}</span>
        {directory&&<Button theme="default" variant="outline" disabled={!!b.busy} onClick={()=>{setDirectory(undefined);b.setError('')}}>恢复默认</Button>}
        <Button theme="default" variant="outline" disabled={!!b.busy} onClick={pick}>选择目录</Button>
      </div></div>}
      {!loose&&<label>文件名<Input disabled={!!b.busy} value={name} maxlength={100} onChange={rename} suffix={'.'+format}
        status={clean(name)!==name.trim()?'error':undefined} tips={clean(name)!==name.trim()?'文件名包含无效字符。':undefined}/></label>}
      {measure?<label>输出格式<Select disabled={!!b.busy} value={format} onChange={v=>setFormat(String(v))}
        options={[{value:'csv',label:'CSV 表格 (.csv)'},{value:'json',label:'JSON 数据 (.json)'}]}/></label>:
        batch&&directory?<label>输出格式<Radio.Group value={Number(individual)} disabled={!!b.busy} onChange={v=>setIndividual(!!v)}
          options={[{label:'独立 STL 文件',value:1},{label:'ZIP 压缩包',value:0}]}/></label>:
        <div className="bench-readout"><span>输出格式</span><span>{batch?'STL 文件组 (.zip)':'STL 文件 (.stl)'}</span></div>}
    </div>
  </Dialog>
}
