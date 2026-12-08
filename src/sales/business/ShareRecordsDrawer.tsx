import {useEffect,useState} from 'react';
import {Alert,Drawer} from 'tdesign-react';
import {ShareVisitsTable} from '../../business/ShareVisitsTable';
import {formatDateTime} from '../../dateTime';
import {presentShareVisitor,presentShareOutcome} from './shareRecordPresentation';
import {business} from './client';
import {StageLabel} from '../../projects/ProjectPages';
export type ShareStats={copyCount:number;accessCount:number;successCount:number;uniqueViewerCount:number;lastViewedAt:string|null};
type VisitRow={id:string;visitorId:string|null;visitorName:string;visitorRole:string;maskedPhone:string;at:string;outcome:string};
type Records={share:{resultName:string;orderId:string;businessNo:string|null;surgery:string;hospital:string;stage:string;initiatorName:string;recipientName:string;resultVersion:string;createdAt:string};stats:ShareStats;rows:VisitRow[];page:number;pageSize:number;total:number};
export function ShareRecordsDrawer({visible,token,onClose,onStats}:{visible:boolean;token:string;onClose:()=>void;onStats:(stats:ShareStats)=>void}){
  const [data,setData]=useState<Records|null>(null),[pagination,setPagination]=useState({page:1,pageSize:6}),[loading,setLoading]=useState(false),[error,setError]=useState('');
  useEffect(()=>{setPagination(p=>({...p,page:1}));setData(null)},[token,visible]);
  useEffect(()=>{if(!visible||!token)return;let active=true;const load=async(initial=false)=>{if(initial)setLoading(true);try{const value=await business<Records>(`share-records?token=${encodeURIComponent(token)}&page=${pagination.page}&pageSize=${pagination.pageSize}`);if(active){setData(value);onStats(value.stats);setError('');if(value.page!==pagination.page)setPagination(p=>({...p,page:value.page}))}}catch(e){if(active)setError((e as Error).message)}finally{if(active&&initial)setLoading(false)}};void load(true);const timer=setInterval(()=>void load(),5000);return()=>{active=false;clearInterval(timer)}},[visible,token,pagination.page,pagination.pageSize,onStats]);
  const stage=(['三维重建','CAD 设计','有限元分析','3D 打印'] as const).find(value=>value.replace(/ /g,'')===data?.share.stage?.replace(/ /g,''));
  return <Drawer className="share-records-drawer" visible={visible} header="成果分享记录" placement="right" size="min(720px, 100vw)" footer={false} closeOnEscKeydown closeOnOverlayClick onClose={onClose}>
    <div className="share-records">
      {data&&<section className="share-record-basic"><h3>基本资料</h3><dl className="share-record-meta">
        <div><dt>订单编号</dt><dd>{data.share.businessNo||'-'}</dd></div>
        <div><dt>项目名称</dt><dd>{data.share.surgery||'-'}</dd></div>
        <div><dt>成果名称</dt><dd>{data.share.resultName||'-'}</dd></div>
        <div><dt>医院</dt><dd>{data.share.hospital||'-'}</dd></div>
        <div><dt>设计阶段</dt><dd>{stage?<StageLabel stage={stage}/>:'-'}</dd></div>
        <div><dt>成果版本</dt><dd>{data.share.resultVersion||'-'}</dd></div>
        <div><dt>分享发起人</dt><dd>{data.share.initiatorName||'-'}</dd></div>
        <div><dt>成果查看次数</dt><dd>{data.stats.successCount}</dd></div>
        <div><dt>最近查看时间</dt><dd>{data.stats.lastViewedAt?formatDateTime(data.stats.lastViewedAt):'-'}</dd></div>
      </dl></section>}
      {error&&<Alert theme="error" message={error}/>}
      <section className="share-record-visits"><h3>访问记录</h3><ShareVisitsTable identity={token} visible={visible} loading={loading} rows={(data?.rows||[]).map(row=>({id:row.id,...presentShareVisitor(row),at:row.at,outcome:presentShareOutcome(row.outcome)}))} server={{...pagination,total:data?.total||0,onChange:setPagination}}/></section>
    </div>
  </Drawer>;
}
