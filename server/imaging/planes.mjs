import {open} from 'node:fs/promises';
import {join} from 'node:path';

// Indexing already establishes canonical voxel order. Reading a view only
// selects those saved float32 bytes; it does not decode or resample DICOM again.
export async function* indexedPlane(directory,series,axis,index,isAborted=()=>false){
 if(!/^IS-[a-f0-9]{32}\.f32$/.test(series.file||''))throw Object.assign(Error('影像索引文件无效。'),{status:409});
 const file=await open(join(directory,series.file),'r'),{x,y,z}=series;
 try{
  if((await file.stat()).size!==x*y*z*4)throw Object.assign(Error('影像索引数据不完整，请重新解析。'),{status:409});
  const read=async(buffer,position)=>{let received=0;while(received<buffer.length){if(isAborted())throw Object.assign(Error('影像读取已取消。'),{status:499});const {bytesRead}=await file.read(buffer,received,buffer.length-received,position+received);if(!bytesRead)throw Object.assign(Error('影像切片数据不完整。'),{status:409});received+=bytesRead;}return buffer;};
  if(axis===0){
   const start=index*x*y*4,length=x*y*4;
   for(let offset=0;offset<length;offset+=262144)yield await read(Buffer.allocUnsafe(Math.min(262144,length-offset)),start+offset);
  }else if(axis===1){
   for(let k=z-1;k>=0;k--)yield await read(Buffer.allocUnsafe(x*4),(k*y+index)*x*4);
  }else{
   const rowsPerBlock=Math.max(1,Math.floor(1_048_576/(x*4)));
   const scratch=Buffer.allocUnsafe(Math.min(y,rowsPerBlock)*x*4);
   for(let k=z-1;k>=0;k--){
    const row=Buffer.allocUnsafe(y*4);
    for(let j=0;j<y;j+=rowsPerBlock){
     const rows=Math.min(rowsPerBlock,y-j),block=await read(scratch.subarray(0,rows*x*4),(k*y+j)*x*4);
     for(let r=0;r<rows;r++)row.writeUInt32LE(block.readUInt32LE((r*x+index)*4),(j+r)*4);
    }
    yield row;
   }
  }
 }finally{await file.close();}
}
