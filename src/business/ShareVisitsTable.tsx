import {useEffect,useState} from 'react';
import {Empty,Pagination,Table,Tag} from 'tdesign-react';
import {formatDateTime} from '../dateTime';
import {useViewportPagination} from '../tables/useViewportPagination';
import './shareVisitsTable.css';

export type ShareVisitRow={id:string;name:string;role:string;at:string;outcome:string};
type Page={page:number;pageSize:number};
/** One table presentation for sales and administration; each caller retains its data scope. */
export function ShareVisitsTable({rows,identity,visible=true,loading=false,server}:{rows:ShareVisitRow[];identity:string;visible?:boolean;loading?:boolean;server?:Page&{total:number;onChange:(page:Page)=>void}}){
 const [page,setPage]=useState(1),total=server?.total??rows.length;
 const paging=useViewportPagination(total,identity,{enabled:visible,page:server?.page??page,onChange:value=>{if(server)server.onChange({page:value,pageSize:paging.pageSize});else setPage(value)}});
 useEffect(()=>{if(server&&server.pageSize!==paging.pageSize)server.onChange({page:1,pageSize:paging.pageSize})},[server?.pageSize,paging.pageSize]);
 const current=server?.page??paging.page,size=server?.pageSize??paging.pageSize;
 const data=server?rows:rows.slice((current-1)*size,current*size);
 return <div className="share-visits-table viewport-table" ref={paging.ref}>
  <Table<ShareVisitRow> className="app-table" rowKey="id" tableLayout="fixed" hover bordered={false} loading={loading} data={data} empty={<Empty title="暂无数据" description={null}/>} columns={[
   {colKey:'name',title:'访问者',width:140,ellipsis:{attach:'body'}},
   {colKey:'role',title:'访问身份',width:100,ellipsis:{attach:'body'}},
   {colKey:'at',title:'访问时间',width:155,cell:({row})=>formatDateTime(row.at)},
   {colKey:'outcome',title:'访问结果',width:130,cell:({row})=><Tag theme={row.outcome==='查看成功'?'success':'danger'} variant="light">{row.outcome}</Tag>}
  ]}/>
  {total>size&&<div className="table-pagination" data-viewport-pagination><Pagination current={current} pageSize={size} total={total} showPageSize={false} showJumper={false} onCurrentChange={value=>{if(server)server.onChange({page:value,pageSize:size});else setPage(value)}}/></div>}
 </div>;
}
