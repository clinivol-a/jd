import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';

export const initialProjectNames=[['external-brace','体外支具'],['surgical-guide','手术导板'],['craniofacial-repair','颅颌面修补'],['bone-plate','接骨板设计'],['scoliosis-correction','脊椎侧弯矫形'],['orthodontics','牙科正畸'],['orthotic-insole','鞋垫矫形']].map(([id,name])=>({id:'PN-'+id,name}));
export const defaultFeaMaterials=Object.freeze(['塑料','钛合金','不锈钢','铝合金']);
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const clone=v=>structuredClone(v);
const normalized=value=>String(value||'').normalize('NFKC').trim().replace(/\s+/gu,' ');
const nameKey=value=>normalized(value).replace(/\s/gu,'').toLocaleLowerCase('en');
const invalidName=/[\u0000-\u001f<>\u200b-\u200f\u202a-\u202e\u2060\ufeff]/u;
function projectName(raw){
 const value=normalized(raw);
 if(value.length<2||value.length>60||invalidName.test(value)||!/[\p{L}\p{N}]/u.test(value))fail('请填写2至60字的有效项目名称。',422);
 return value;
}
function materialName(raw){
 // Keep formula subscripts and punctuation intact. Normalize compatibility forms only for deduplication.
 const value=typeof raw==='string'?raw.trim().replace(/\s+/gu,' '):'';
 if(!value||value.length>120||invalidName.test(raw)||!/[\p{L}\p{N}]/u.test(value))fail('请填写 1 至 120 字的有效材料名称。',422);
 return value;
}
const projects={key:'items',label:'项目名称',prefix:'PN-',event:'project-name',validate:projectName};
const materials={key:'feaMaterials',label:'有限元材料',prefix:'FM-',event:'fea-material',validate:materialName};
const newRow=(id,name,at,createdBy)=>({id,name,status:'已启用',version:1,createdAt:at,updatedAt:at,createdBy});
function initialMaterials(items){
 // Before the global list, each project either supplied its own options or used the defaults.
 // IDs must survive repeated reads before the first write, even across server restarts.
 const rows=new Map();
 for(const item of items.length?items:[{}]){
  for(const value of Array.isArray(item.materials)?item.materials:defaultFeaMaterials){
   if(typeof value!=='string'||!value.trim())continue;
   const key=nameKey(value);
   if(rows.has(key))continue;
   const id=materials.prefix+createHash('sha256').update(key).digest('hex').slice(0,32);
   rows.set(key,newRow(id,value.trim(),item.updatedAt||item.createdAt,'system'));
  }
 }
 return [...rows.values()];
}
export class ProjectNameCatalog{
 constructor({directory,now=Date.now}={}){
  this.directory=directory;
  this.now=now;
  if(directory)mkdirSync(directory,{recursive:true,mode:0o700});
  if(!this.reload()){
   const at=new Date(now()).toISOString();
   const items=initialProjectNames.map(row=>newRow(row.id,row.name,at,'system'));
   this.state={schema:1,items,feaMaterials:initialMaterials(items),events:[]};
   this.persist();
  }
 }
 reload(){
  const file=this.directory&&join(this.directory,'project-names.json');
  if(!file||!existsSync(file))return false;
  const next=JSON.parse(readFileSync(file,'utf8'));
  if(next.schema!==1||!Array.isArray(next.items)||!Array.isArray(next.events))throw Error('Invalid project-name directory');
  // Migrate in memory only. Keep historical audit snapshots byte-for-byte on read.
  next.feaMaterials??=initialMaterials(next.items);
  if(!Array.isArray(next.feaMaterials))throw Error('Invalid material directory');
  for(const row of next.items)delete row.materials;
  this.state=next;
  return true;
 }
 persist(){if(!this.directory)return;const file=join(this.directory,'project-names.json'),temp=file+'.tmp';writeFileSync(temp,JSON.stringify(this.state),{mode:0o600});renameSync(temp,file)}
 snapshot(){this.reload();return clone(this.state)}
 list(actor){
  if(actor?.status!=='approved')fail('请先登录。',401);
  const all=actor.role==='super_admin';
  if(!all&&!(actor.role==='sales'&&actor.permissions?.includes('sales:landing')))fail('无项目名称目录访问权限。',403);
  return {items:this.snapshot().items.filter(row=>all||row.status==='已启用')};
 }
 listMaterials(actor){
  if(actor?.status!=='approved')fail('请先登录。',401);
  if(actor.role!=='super_admin')fail('无有限元材料目录访问权限。',403);
  return {items:this.snapshot().feaMaterials};
 }
 command(actor,body){return this.#change(actor,body,projects)}
 materialCommand(actor,body){return this.#change(actor,body,materials)}
 #change(actor,{action,id,version,name,status},field){
  if(actor?.status!=='approved'||actor.role!=='super_admin')fail('仅超级管理员可管理'+field.label+'。',403);
  this.reload();
  const beforeState=clone(this.state);
  try{
   const rows=this.state[field.key],at=new Date(this.now()).toISOString();
   let row=action==='create'?null:rows.find(item=>item.id===id);
   const before=row?clone(row):null;
   if(action!=='create'&&(!row||row.version!==version))fail(row?'记录已更新，请刷新后重试。':field.label+'不存在。',row?409:404);
   if(action==='create'||action==='edit'){
    const value=field.validate(name);
    if(rows.some(item=>item!==row&&nameKey(item.name)===nameKey(value)))fail(field.label+'已存在。',409);
    if(action==='create'){
     row=newRow(field.prefix+randomUUID(),value,at,actor.id);
     rows.push(row);
    }else{
     if(row.name===value)return {item:clone(row)};
     row.name=value;
    }
   }else if(action==='status'){
    if(!['已启用','已停用'].includes(status))fail(field.label+'状态无效。',422);
    if(row.status===status)return {item:clone(row)};
    row.status=status;
   }else fail(field.label+'不支持此操作。',400);
   if(before){row.version++;row.updatedAt=at;row.updatedBy=actor.id}
   const title=field.label+(action==='create'?'已新增':action==='edit'?'已修改':status);
   this.state.events.push({id:randomUUID(),type:field.event+'-'+action,title,category:'业务配置',objectId:row.id,objectName:row.name,actorId:actor.id,actor:actor.name,role:actor.role,at,result:'成功',before,after:clone(row),source:field.event+'-directory'});
   this.persist();
   return {item:clone(row)};
  }catch(error){this.state=beforeState;throw error}
 }
}

/** New orders use IDs; historical names remain immutable snapshots until explicitly reselected. */
export function projectNameSelection(incoming,previous,catalog,{submit=false,fixtureSeed=false,legacyImport=false}={}){
 const id=incoming.projectNameId||'';
 if(previous?.projectNameId&&id===previous.projectNameId)return {projectNameId:id,projectNameSnapshot:previous.projectNameSnapshot||previous.name,name:previous.projectNameSnapshot||previous.name,projectNamePolicy:previous.projectNamePolicy||1};
 if(id){const selected=catalog.find(row=>row.id===id&&row.status==='已启用');if(!selected)fail('请选择当前启用的项目名称。',422);return {projectNameId:id,projectNameSnapshot:selected.name,name:selected.name,projectNamePolicy:1}}
 if(previous&&!previous.projectNamePolicy&&!previous.projectNameId&&(!incoming.name||incoming.name===previous.name)||legacyImport||fixtureSeed)return {name:incoming.name??previous?.name??'',projectNamePolicy:previous?.projectNamePolicy||0};
 if(submit)fail('请选择项目名称。',422);
 return {projectNameId:'',projectNameSnapshot:'',name:'',projectNamePolicy:1};
}
