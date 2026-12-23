export type FilePickerWindow = Window & {
  showDirectoryPicker?: (options:{mode:'readwrite'})=>Promise<FileSystemDirectoryHandle>
}
// Keep a directory grant in memory only while the export dialog is open.
export async function saveInFolder(directory:FileSystemDirectoryHandle,name:string,data:BlobPart){
  const ext=name.lastIndexOf('.')
  for(let i=1;i<=1000;i++){
    const candidate=i===1?name:name.slice(0,ext)+'_'+i+name.slice(ext)
    try{
      await directory.getFileHandle(candidate)
      continue
    }catch(e){
      if(e instanceof DOMException&&e.name==='TypeMismatchError')continue
      if(!(e instanceof DOMException&&e.name==='NotFoundError'))throw e
    }
    const file=await directory.getFileHandle(candidate,{create:true})
    const stream=await file.createWritable()
    try{
      await stream.write(new Blob([data]))
      await stream.close()
      return candidate
    }catch(e){
      await stream.abort().catch(()=>{})
      throw e
    }
  }
  throw Error('文件名重复次数过多，请更换文件名或目录。')
}
