"use client";
import {useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {apiGet,apiPost,apiDelete} from '../lib/api';
import {useI18n} from '../lib/use-i18n';
import {useResearchDraft} from '../lib/use-research-draft';
import ResearchDraftStatus from './ResearchDraftStatus';
export const decisionLabels:Record<string,string>={buy:'Buy',add:'Add to position',reduce:'Reduce position',wait:'Keep waiting',pass:'Pass on this company'};
type Row={id:number;version:number;payload:{symbol:string;action:string;reason:string;capturedAt:string;reviewDate:string|null;nextReviewDate:string|null;snapshots:unknown;reviews:{at:string;note:string;nextReviewDate:string|null}[]}};
export default function DecisionLog({symbol,targetId}:{symbol:string;targetId?:number}){
 const {t}=useI18n(),qc=useQueryClient(),[generation,setGeneration]=useState(0);
 const q=useQuery({queryKey:['decisions',symbol],queryFn:()=>apiGet<Row[]>(`/api/research-actions/decisions?symbol=${encodeURIComponent(symbol)}`)});
 const refresh=()=>{void qc.invalidateQueries({queryKey:['decisions',symbol]});void qc.invalidateQueries({queryKey:['today']});void qc.invalidateQueries({queryKey:['research-hub',symbol]});};
 return <div className="p-2 space-y-3"><p className="dim">{t('Record why you act or wait. The original decision and linked research are frozen; later reviews are appended. This does not place a trade.')}</p>
 <DecisionCapture key={`${symbol}:${generation}`} symbol={symbol} saved={()=>{refresh();setGeneration(v=>v+1);}}/>
 <button className="term-btn" onClick={()=>void q.refetch()}>{t('Reload decisions')}</button>{q.error&&<p role="alert">{t(q.error.message)}</p>}
 {targetId&&q.data&&!q.data.some(r=>r.id===targetId)&&<p role="status">{t('This record is unavailable or belongs to another symbol.')}</p>}
 {q.data?.slice().sort((a,b)=>Number(b.id===targetId)-Number(a.id===targetId)).map(row=><DecisionCard key={row.id} row={row} refresh={refresh}/>)}
 {q.data&&!q.data.length&&<p>{t('No decisions recorded yet.')}</p>}</div>;
}
function DecisionCapture({symbol,saved}:{symbol:string;saved:()=>void}){
 const {t}=useI18n(),[initial]=useState(()=>({captureId:crypto.randomUUID(),action:'wait',reason:'',reviewDate:'',thesisId:'',valuationId:''})),draft=useResearchDraft(`decision:${symbol}`,initial);
 const [action,setAction]=draft.field('action'),[reason,setReason]=draft.field('reason'),[reviewDate,setReviewDate]=draft.field('reviewDate'),[thesisId,setThesisId]=draft.field('thesisId'),[valuationId,setValuationId]=draft.field('valuationId');
 const links=useQuery({queryKey:['research-hub',symbol],queryFn:()=>apiGet<{entries:{kind:string;id:number;title:string}[]}>(`/api/research-hub/${encodeURIComponent(symbol)}`)});
 const save=useMutation({networkMode:'always',retry:false,mutationFn:()=>apiPost('/api/research-actions/decisions',{...draft.value,symbol,reviewDate:reviewDate||null,thesisId:thesisId?Number(thesisId):null,valuationId:valuationId?Number(valuationId):null}),onSuccess:()=>{draft.reset();saved();}});
 return <form onSubmit={e=>{e.preventDefault();save.mutate();}} className="space-y-2"><fieldset disabled={save.isPending} className="min-w-0 space-y-2"><ResearchDraftStatus draft={{...draft,reset:()=>{draft.reset();saved();}}}/>
 <label className="block">{t('Decision')}<select aria-label={t('Decision')} value={action} onChange={e=>setAction(e.target.value)}>{Object.entries(decisionLabels).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select></label>
 <label className="block">{t('Decision reason')}<textarea aria-label={t('Decision reason')} required maxLength={4000} className="w-full" value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <label className="block">{t('Review decision on')}<input type="date" value={reviewDate} onChange={e=>setReviewDate(e.target.value)}/></label>
 {([['thesis','Linked thesis',thesisId,setThesisId],['valuation-scenario','Linked valuation',valuationId,setValuationId]] as const).map(([kind,label,value,set])=><label className="block" key={kind}>{t(label)}<select aria-label={t(label)} value={value} onChange={e=>set(e.target.value)}><option value="">{t('None')}</option>{value&&!links.data?.entries.some(r=>r.kind===kind&&String(r.id)===value)&&<option value={value}>#{value} · {t('Unavailable')}</option>}{links.data?.entries.filter(r=>r.kind===kind).map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>)}
 <p className="dim">{t('The current opportunity card is included automatically when available.')}</p><button className="term-btn">{t('Freeze decision')}</button></fieldset>{save.error&&<p role="alert">{t(save.error.message)}</p>}{links.error&&<p role="alert">{t(links.error.message)}</p>}</form>;
}
function DecisionCard({row,refresh}:{row:Row;refresh:()=>void}){
 const {t}=useI18n(),[note,setNote]=useState(''),[date,setDate]=useState(''),[reviewVersion,setReviewVersion]=useState(row.version),p=row.payload;
 const action=useMutation({networkMode:'always',retry:false,mutationFn:async(remove:boolean):Promise<Row|void>=>remove?apiDelete(`/api/research-actions/decisions/${row.id}?version=${row.version}`):apiPost<Row>(`/api/research-actions/decisions/${row.id}/review`,{version:reviewVersion,note,nextReviewDate:date||null}),onSuccess:(result,remove)=>{if(!remove){setNote('');setDate('');setReviewVersion((result as Row).version);}refresh();}});
 return <article className="border border-[var(--border)] p-2 space-y-2"><h3 className="amber">{p.symbol} · {t(decisionLabels[p.action])} · #{row.id}</h3><p>{t('Captured')} {p.capturedAt}</p><p className="whitespace-pre-wrap">{p.reason}</p><p>{t('Next decision review')}: {p.nextReviewDate??'—'}</p>
 <details><summary>{t('Frozen research evidence')}</summary><pre className="whitespace-pre-wrap break-words">{JSON.stringify(p.snapshots,null,2)}</pre></details>
 {p.reviews.map((r,i)=><blockquote className="border-l border-[var(--border)] pl-2" key={i}><p>{r.at}</p><p className="whitespace-pre-wrap">{r.note}</p></blockquote>)}
 <form onSubmit={e=>{e.preventDefault();action.mutate(false);}}><fieldset disabled={action.isPending} className="space-y-2 min-w-0">
 <label className="block">{t('Decision review note')}<textarea aria-label={t('Decision review note')} required maxLength={4000} className="w-full" value={note} onChange={e=>{if(!note)setReviewVersion(row.version);setNote(e.target.value);}}/></label>
 <label className="block">{t('Next decision review')}<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
 <p className="dim">{t('Leave the next date empty to finish this review cycle.')}</p><button className="term-btn">{t('Append decision review')}</button>
 {reviewVersion!==row.version&&<button type="button" className="term-btn" onClick={()=>{if(confirm(t('I reviewed the latest decision and want to append my draft.')))setReviewVersion(row.version);}}>{t('Use reviewed decision version')}</button>}
 </fieldset></form><button className="term-btn" disabled={action.isPending} onClick={()=>{if(confirm(t('Delete this decision and all its reviews?')))action.mutate(true);}}>{t('Delete decision')}</button>{action.error&&<p role="alert">{t(action.error.message)}</p>}</article>;
}
