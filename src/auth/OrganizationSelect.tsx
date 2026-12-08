import {useEffect,useState} from 'react';
import {Form,Select} from 'tdesign-react';
import {authRequest} from './client';

type Organization={id:string;name:string};
type Directory={doctor:boolean;items:Organization[];error:string};

export function OrganizationSelect({value,onChange,error:fieldError,doctor=false}:{value:string;onChange:(id:string,name:string)=>void;error?:string;doctor?:boolean}){
 const [directory,setDirectory]=useState<Directory|null>(null);
 const current=directory?.doctor===doctor?directory:null;
 const items=current?.items||[];
 useEffect(()=>{
  let active=true;
  void authRequest<{items:Organization[]}>('organizations'+(doctor?'?position=doctor':'')).then(r=>{
   if(active)setDirectory({doctor,items:r.items,error:''});
  }).catch(e=>{
   if(active)setDirectory({doctor,items:[],error:(e as Error).message});
  });
  return()=>{active=false};
 },[doctor]);
 const error=fieldError||current?.error;
 return <div className="auth-organization">
  <Form.FormItem className="auth-td-field" label={doctor?'医院':'所属组织'} labelAlign="top" labelWidth="auto" requiredMark rules={[{required:true}]} status={error?'error':undefined} tips={error} statusIcon={false} showErrorMessage>
   <Select size="large" value={value||undefined} loading={!current} disabled={!current||!!current.error} clearable filterable placeholder={doctor?'请选择医院':'请选择所属组织'} options={items.map(o=>({label:o.name,value:o.id}))} onChange={v=>{
    const id=String(v||'');onChange(id,items.find(o=>o.id===id)?.name||'');
   }}/>
  </Form.FormItem>
 </div>;
}
