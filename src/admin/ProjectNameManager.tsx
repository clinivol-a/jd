import {formatDateTime} from '../dateTime';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Button,Card,Dialog,Form,Input,MessagePlugin,Tag} from 'tdesign-react';
import {AdminTable} from './AdminTable';
import {unifiedRequest} from '../business/unifiedClient';
import type {ProjectNameOption} from '../sales/model';
export function ProjectNameManager(){
 const [items,setItems]=useState<ProjectNameOption[]>([]),[query,setQuery]=useState(''),[edit,setEdit]=useState<ProjectNameOption|null|undefined>(),[disableTarget,setDisableTarget]=useState<ProjectNameOption>(),[name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');const flight=useRef(false);
 const refresh=useCallback(async()=>{const r=await unifiedRequest<{items:ProjectNameOption[]}>('project-names');setItems(r.items)},[]);
 useEffect(()=>{void refresh().catch(e=>setError((e as Error).message))},[refresh]);
 const command=async(body:unknown,success='已保存')=>{
  if(flight.current)return;flight.current=true;setBusy(true);setError('');
  try{
   const {item}=await unifiedRequest<{item:ProjectNameOption}>('project-name-command',body);
   setItems(current=>current.some(row=>row.id===item.id)?current.map(row=>row.id===item.id?item:row):[...current,item]);
   setEdit(undefined);setDisableTarget(undefined);void MessagePlugin.success(success);
   await refresh().catch(e=>setError('已保存，列表刷新失败：'+(e as Error).message));
  }catch(e){setError((e as Error).message);await refresh().catch(()=>{})}
  finally{flight.current=false;setBusy(false)}
 };
 return <Card bordered={false} className="project-list-card"><div className="project-page-heading"><h1>项目名称管理</h1><Button theme="primary" onClick={()=>{setEdit(null);setName('');setError('')}}>新增项目名称</Button></div><div className="project-filters"><label><span>项目名称</span><Input aria-label="搜索项目名称" placeholder="搜索项目名称" clearable value={query} onChange={setQuery}/></label></div>{error&&edit===undefined&&!disableTarget&&<p role="alert" className="project-name-error">{error}</p>}<AdminTable rows={items.filter(i=>i.name.includes(query.trim()))} columns={[{key:'name',label:'项目名称',width:280,render:row=>row.name},{key:'status',label:'当前状态',width:120,render:row=><Tag theme={row.status==='已启用'?'success':'default'} variant="light">{row.status==='已启用'?'已启用':'已停用'}</Tag>},{key:'createdAt',label:'创建时间',width:200,render:row=>formatDateTime(row.createdAt)},{key:'actions',label:'操作',width:220,render:row=><div className="admin-actions"><Button variant="text" theme="primary" disabled={busy} onClick={()=>{setEdit(row as ProjectNameOption);setName(String(row.name));setError('')}}>编辑</Button><Button variant="text" theme="primary" disabled={busy} onClick={()=>{setError('');if(row.status==='已启用')setDisableTarget(row as ProjectNameOption);else void command({action:'status',id:row.id,version:row.version,status:'已启用'},'已启用')}}>{row.status==='已启用'?'停用':'启用'}</Button></div>}]}/><Dialog visible={edit!==undefined} header={edit?'编辑项目名称':'新增项目名称'} confirmBtn={{content:'保存',loading:busy,disabled:busy||!name.trim()}} cancelBtn={{content:'取消',disabled:busy}} onClose={()=>{if(!busy)setEdit(undefined)}} onConfirm={()=>void command({action:edit?'edit':'create',id:edit?.id,version:edit?.version,name})}><Form labelAlign="top"><Form.FormItem label="项目名称" requiredMark status={error?'error':undefined} tips={error}><Input aria-label="项目名称" maxlength={60} value={name} onChange={setName}/></Form.FormItem></Form></Dialog><Dialog visible={!!disableTarget} header="停用项目名称" confirmBtn={{tag:'button',content:'确认停用',loading:busy,disabled:busy}} cancelBtn={{tag:'button',content:'取消',disabled:busy}} closeOnOverlayClick={!busy} closeOnEscKeydown={!busy} onClose={()=>{if(!flight.current){setDisableTarget(undefined);setError('')}}} onConfirm={()=>{if(disableTarget)void command({action:'status',id:disableTarget.id,version:disableTarget.version,status:'已停用'},'已停用')}}><p>确定停用“{disableTarget?.name}”吗？</p><p>停用后，该项目名称将不再出现在新建订单的可选列表中。已有订单及历史记录不受影响。</p>{error&&<p role="alert" className="project-name-error">{error}</p>}</Dialog></Card>
}
