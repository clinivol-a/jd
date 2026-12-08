import {randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';

export const initialProjectNames=[['external-brace','体外支具'],['surgical-guide','手术导板'],['craniofacial-repair','颅颌面修补'],['bone-plate','接骨板设计'],['scoliosis-correction','脊椎侧弯矫形'],['orthodontics','牙科正畸'],['orthotic-insole','鞋垫矫形']].map(([id,name])=>({id:'PN-'+id,name}));
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const clone=v=>structuredClone(v);
const normalized=value=>String(value||'').normalize('NFKC').trim().replace(/\s+/gu,' ');
const nameKey=value=>normalized(value).replace(/\s/gu,'').toLocaleLowerCase('en');
export class ProjectNameCatalog{
 constructor({directory,now=Date.now}={}){this.directory=directory;this.now=now;this.state={schema:1,items:[],events:[]};if(directory)mkdirSync(directory,{recursive:true,mode:0o700});if(!this.reload()){const at=new Date(now()).toISOString();this.state.items=initialProjectNames.map(row=>({...row,status:'已启用',version:1,createdAt:at,updatedAt:at,createdBy:'system'}));this.persist()}}
 reload(){const file=this.directory&&join(this.directory,'project-names.json');if(!file||!existsSync(file))return false;const next=JSON.parse(readFileSync(file,'utf8'));if(next.schema!==1||!Array.isArray(next.items)||!Array.isArray(next.events))throw Error('Invalid project-name directory');this.state=next;return true}
 persist(){if(!this.directory)return;const file=join(this.directory,'project-names.json'),temp=file+'.tmp';writeFileSync(temp,JSON.stringify(this.state),{mode:0o600});renameSync(temp,file)}
 snapshot(){this.reload();return clone(this.state)}
 list(actor){if(actor?.status!=='approved')fail('请先登录。',401);const all=actor.role==='super_admin';if(!all&&!(actor.role==='sales'&&actor.permissions?.includes('sales:landing')))fail('无项目名称目录访问权限。',403);return {items:this.snapshot().items.filter(row=>all||row.status==='已启用')}}
 command(actor,{action,id,version,name,status}){
  if(actor?.status!=='approved'||actor.role!=='super_admin')fail('仅超级管理员可管理项目名称。',403);
  this.reload();const beforeState=clone(this.state);try{
   const at=new Date(this.now()).toISOString();let row=this.state.items.find(row=>row.id===id),before=row?clone(row):null;
   if(action!=='create'&&(!row||row.version!==version))fail(row?'记录已更新，请刷新后重试。':'项目名称不存在。',row?409:404);
   if(action==='create'||action==='edit'){
    const value=normalized(name);if(value.length<2||value.length>60||/[\u0000-\u001f<>\u200b-\u200f\u202a-\u202e\u2060\ufeff]/u.test(value)||!/[\p{L}\p{N}]/u.test(value))fail('请填写2至60字的有效项目名称。',422);
    if(this.state.items.some(item=>(action==='create'||item.id!==id)&&nameKey(item.name)===nameKey(value)))fail('项目名称已存在。',409);
    if(action==='create'){row={id:'PN-'+randomUUID(),name:value,status:'已启用',version:1,createdAt:at,updatedAt:at,createdBy:actor.id};this.state.items.push(row)}
    else{if(row.name===value)return {item:clone(row)};row.name=value;row.version++;row.updatedAt=at;row.updatedBy=actor.id}
   }else if(action==='status'){
    if(!['已启用','已停用'].includes(status))fail('项目名称状态无效。',422);if(row.status===status)return {item:clone(row)};row.status=status;row.version++;row.updatedAt=at;row.updatedBy=actor.id;
   }else fail('项目名称不支持此操作。',400);
   this.state.events.push({id:randomUUID(),type:'project-name-'+action,title:action==='create'?'项目名称已新增':action==='edit'?'项目名称已修改':status==='已启用'?'项目名称已启用':'项目名称已停用',category:'业务配置',objectId:row.id,objectName:row.name,actorId:actor.id,actor:actor.name,role:actor.role,at,result:'成功',before,after:clone(row),source:'project-name-directory'});
   this.persist();return {item:clone(row)};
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
