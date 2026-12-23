import {subscribeBusinessChanges} from './businessSync';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MessagePlugin } from 'tdesign-react';
import {useWorkspaceStorage} from '../auth/AuthContext';
import {cacheLinkedDesigner} from './linkedCatalog';
import type { Dispatch, SetStateAction } from 'react';
import type { Task, FlowEvent, Notice } from '../App';
import { unifiedRequest } from './unifiedClient';
import type { SharedDesigner } from './unifiedClient';
export function useUnifiedDesigner(accountId: string, setTasks: Dispatch<SetStateAction<Task[]>>, setEvents: Dispatch<SetStateAction<FlowEvent[]>>, setNotices?:Dispatch<SetStateAction<Notice[]>>) {
    const [catalogMode, setCatalogMode] = useState<'loading' | 'linked-only' | 'mixed'>('loading')
    const storage=useWorkspaceStorage(), failureShown=useRef(false),requestSeq=useRef(0),mounted=useRef(true);
    useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;requestSeq.current++}},[accountId]);
    const refresh = useCallback(async () => {
        const version=++requestSeq.current,result = await unifiedRequest<SharedDesigner>('designer');
        if(!mounted.current||version!==requestSeq.current)return result;
        failureShown.current=false;
        setCatalogMode(result.catalogMode ?? 'mixed')
        setNotices?.(current => {
            const local = result.catalogMode === 'linked-only' ? [] : current.filter(n => !n.sharedBusiness)
            const previous = new Map(current.map(n => [n.eventId, n]))
            const next: Notice[] = result.events.filter(e => e.taskId && [
                'assigned','assignee-adjusted','assignment-and-plan-adjusted','task-unlocked',
                'review-submit','review-pass','review-return','review-comment-added',
                'review-comment-replied','review-comment-modified','review-comment-resolve',
            ].includes(e.type)).map(e => {
                const id = Array.from(e.id).reduce((n,c) => (n*31+c.charCodeAt(0))>>>0, 0)
                const old = previous.get(e.id)
                return {
                    id, sharedBusiness: true, title: e.name,
                    detail: e.description || result.tasks.find(t=>t.id===e.taskId)?.title || '',
                    time: e.at, createdAt: e.at, eventId: e.id, projectId: e.orderNo, taskId: e.taskId,
                    tone: e.type==='review-return'?'warning':e.type==='review-pass'?'success':'info',
                    unread: old?.unread ?? true, dismissed: old?.dismissed,
                }
            })
            const ids = new Set(next.map(n => n.eventId))
            next.push(...local.filter(n => !n.eventId || !ids.has(n.eventId)))
            return JSON.stringify(next)===JSON.stringify(current) ? current : next
        })
        setTasks(current => { const next = [...(result.catalogMode==='linked-only'?[]:current.filter(t => !t.sharedBusiness)), ...result.tasks]; return JSON.stringify(current) === JSON.stringify(next) ? current : next; });
        setEvents(current => { const next = [...(result.catalogMode==='linked-only'?[]:current.filter(e => e.source !== 'isolated-shared')), ...result.events]; return JSON.stringify(current) === JSON.stringify(next) ? current : next; });
        if (result.catalogMode === 'linked-only') cacheLinkedDesigner(storage, result)
        return result;
    }, [accountId, setTasks, setEvents, setNotices, storage]);
    useEffect(() => { let alive = true; const sync = () => { if (alive && !document.hidden)
        void refresh().catch(error => {if(alive&&!failureShown.current){failureShown.current=true;void MessagePlugin.error((error as Error).message||'业务数据同步失败，请稍后重试。')}}); }; sync(); const unsubscribe=subscribeBusinessChanges(sync); const timer = window.setInterval(sync, 8000); window.addEventListener('focus', sync); return () => { alive = false; unsubscribe(); window.clearInterval(timer); window.removeEventListener('focus', sync); }; }, [refresh]);
    return { refresh, catalogMode };
}
