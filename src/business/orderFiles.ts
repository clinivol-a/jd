import type {Attachment,Order} from '../sales/model';
import {getFile} from '../sales/files';
import {unifiedRequest} from './unifiedClient';
export async function fileContent(file:Blob):Promise<string>{return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('文件读取失败，请重试。'));reader.readAsDataURL(file);});}
/** Archive actual browser bytes before saving a shared order; retries reuse the server receipt. */
export async function archiveOrderFiles(owner:string,order:Order):Promise<Order>{
 const receipts=new Map<string,Attachment>();
 const archive=async(file:Attachment)=>{
  if(file.storage!=='browser')return file;
  if(receipts.has(file.id))return receipts.get(file.id)!;
  const bytes=await getFile(owner,file),stored=await unifiedRequest<Attachment>('order-upload',{orderId:order.id,file:{name:file.name,content:await fileContent(bytes)}});
  receipts.set(file.id,stored);return {...file,...stored};
 };
 return {...order,materials:await Promise.all(order.materials.map(archive)),...(order.clinicalContent?{clinicalContent:{...order.clinicalContent,blocks:await Promise.all(order.clinicalContent.blocks.map(async block=>('file'in block&&block.file)?{...block,file:await archive(block.file)}:block))}}:{})};
}
