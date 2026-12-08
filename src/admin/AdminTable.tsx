import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronRightIcon} from '../design-system/tdesign';
import {fixedColumn} from './institutionRules.mjs';
import {useViewportPagination} from '../tables/useViewportPagination';
import {useWorkspaceStorage} from '../auth/AuthContext';
import type {ReactNode} from 'react';
import {Empty,Pagination,Table} from 'tdesign-react';
const displayCell=(value:ReactNode)=>value===null||value===undefined||value===''||value==='—'?'-':value;
export type Column<T>={key:string;label:string;width?:number;render:(row:T)=>ReactNode};
export function AdminTable<T extends {id:string}>({rows,columns,paginate=true,fixedPageSize,expandedRow,expandedRowKeys,onExpandChange,fixedLeadingColumns=3,showExpandIcon=false,focusRowKey,empty}:{rows:T[];columns:Column<T>[];paginate?:boolean;fixedPageSize?:number;expandedRow?:(row:T)=>ReactNode;expandedRowKeys?:string[];onExpandChange?:(keys:string[])=>void;fixedLeadingColumns?:number;showExpandIcon?:boolean;focusRowKey?:string;empty?:ReactNode}){
 const storage=useWorkspaceStorage();
 const identity=location.hash+columns.map(c=>c.key).join('|');
 const key='admin-table-page:'+Array.from(identity).reduce((h,c)=>Math.imul(h,31)+c.charCodeAt(0)|0,0);
 const readPage=()=>Math.max(1,Number(storage.getItem(key))||1);
 const initialPage=useRef({key,page:readPage()});
 const [page,setPage]=useState(readPage),total=rows.length;
 const paging=useViewportPagination(total,key,{enabled:paginate&&!fixedPageSize,page,onChange:value=>{setPage(value);storage.setItem(key,String(value))}}),size=fixedPageSize||paging.pageSize;
 useEffect(()=>{const reset=()=>{storage.setItem(key,'1');setPage(1)};window.addEventListener('clinivol-admin-reset-pages',reset);return()=>window.removeEventListener('clinivol-admin-reset-pages',reset)},[key,storage]);
 useLayoutEffect(()=>{const saved=initialPage.current.key===key?initialPage.current.page:readPage();initialPage.current={key,page:saved};const frame=requestAnimationFrame(()=>{setPage(saved);storage.setItem(key,String(saved))});return()=>cancelAnimationFrame(frame)},[key]);
 const safePage=Math.min(page,Math.max(1,Math.ceil(total/size))),visible=paginate?rows.slice((safePage-1)*size,safePage*size):rows;
 useEffect(()=>{if(!focusRowKey||!paginate)return;const index=rows.findIndex(row=>row.id===focusRowKey);if(index<0)return;const next=Math.floor(index/size)+1;setPage(next);storage.setItem(key,String(next));},[focusRowKey,size,key]);
 return <div className={`admin-data-table viewport-table ${paginate&&!fixedPageSize?'admin-full-table':'admin-embedded-table'}`} ref={paging.ref} data-total={total} data-page-size={size}><Table<T> expandOnRowClick={showExpandIcon?false:undefined} expandedRow={expandedRow?({row})=>expandedRow(row):undefined} expandIcon={expandedRow?(showExpandIcon?({row}:{row:T})=><button type="button" className="leader-expand-button" aria-label={expandedRowKeys?.includes(row.id)?'收起专业任务':'展开专业任务'} aria-expanded={expandedRowKeys?.includes(row.id)||false}><ChevronRightIcon size={16}/></button>:false):undefined} expandedRowKeys={expandedRowKeys} onExpandChange={onExpandChange?(keys)=>onExpandChange(keys.map(String)):undefined} rowKey="id" data={visible} columns={columns.map((c,index)=>({colKey:c.key,title:c.label,width:c.width||(['action','actions'].includes(c.key)?110:160),fixed:fixedLeadingColumns===3?fixedColumn(index,columns.length):index===columns.length-1?'right' as const:index<fixedLeadingColumns?'left' as const:undefined,align:'left' as const,className:['action','actions'].includes(c.key)?'business-action-cell admin-action-cell':undefined,ellipsis:['action','actions'].includes(c.key)?false:{attach:'body'},cell:({row}:{row:T})=>displayCell(c.render(row))}))} tableLayout="fixed" hover bordered={false} className="app-table" empty={empty??<Empty title="暂无数据" description={null}/>}/>{(fixedPageSize?paginate&&total>size:paging.showPagination)&&<div className="table-pagination" data-viewport-pagination><Pagination current={safePage} pageSize={size} total={total} showPageSize={false} showJumper={false} onCurrentChange={value=>{setPage(value);storage.setItem(key,String(value))}}/></div>}</div>
}
export function FullText({children}:{children:string}){return <span>{String(displayCell(children))}</span>}
