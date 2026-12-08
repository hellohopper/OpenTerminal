"use client";
import {useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {apiGet,apiPost,apiDelete,fmt} from '../lib/api';
import {useI18n} from '../lib/use-i18n';
const metrics=['revenue','revenueGrowth','netMargin','operatingCashFlow'] as const;
const labels={revenue:'Revenue (USD)',revenueGrowth:'Revenue growth (%)',netMargin:'Net margin (%)',operatingCashFlow:'Operating cash flow (USD)'};
type Metric=typeof metrics[number];
type Expected={metric:Metric;low:number;high:number};
type Fact={value:number;filed:string;filingUrl:string;componentUrls:string[];periodStart:string;periodEnd:string;derived:boolean};
type Analysis={checkedAt:string;sourceUrl:string;retrievedAt:string;scope:string;rows:(Expected&{actual:number|null;status:string;unit:string;reason:string|null;facts:Fact[]})[]};
type Card={id:number;version:number;payload:{symbol:string;eventDate:string;periodStart:string;periodEnd:string;frequency:string;notes:string;capturedAt:string;timing:string;expectations:Expected[];thesis:{id:number;version:number;title:string}|null;analysis:Analysis|null}};
export default function EarningsExpectations({symbol}:{symbol:string}) {
 const {t}=useI18n(),qc=useQueryClient(),[eventDate,setEventDate]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[frequency,setFrequency]=useState('quarterly'),[thesisId,setThesisId]=useState(''),[notes,setNotes]=useState(''),[message,setMessage]=useState('');
 const [ranges,setRanges]=useState<Record<Metric,{enabled:boolean;low:string;high:string}>>({revenue:{enabled:true,low:'',high:''},revenueGrowth:{enabled:false,low:'',high:''},netMargin:{enabled:false,low:'',high:''},operatingCashFlow:{enabled:false,low:'',high:''}});
 const q=useQuery({queryKey:['earnings-expectations',symbol],queryFn:()=>apiGet<Card[]>(`/api/research-workflow/expectations/${encodeURIComponent(symbol)}`)});
 const links=useQuery({queryKey:['research-hub',symbol],queryFn:()=>apiGet<{entries:{kind:string;id:number;title:string}[]}>(`/api/research-hub/${encodeURIComponent(symbol)}`)});
 const action=useMutation({mutationFn:(fn:()=>Promise<unknown>)=>fn(),onSuccess:()=>{void qc.invalidateQueries({queryKey:['earnings-expectations',symbol]});void qc.invalidateQueries({queryKey:['research-hub',symbol]});void qc.invalidateQueries({queryKey:['research-changes',symbol]});}});
 return <div className="p-2 space-y-3"><p className="dim">{t('Capture your expected ranges before earnings. Saved expectations cannot be edited. Same-day and past captures are labeled retrospective. Actuals use matching SEC fiscal periods, not price reactions.')}</p>
 <form onSubmit={e=>{e.preventDefault();setMessage('');action.mutate(async()=>{const expectations=metrics.filter(m=>ranges[m].enabled).map(metric=>({metric,low:Number(ranges[metric].low),high:Number(ranges[metric].high)}));await apiPost('/api/research-workflow/expectations',{symbol,eventDate,periodStart:start,periodEnd:end,frequency,thesisId:thesisId?Number(thesisId):null,notes,expectations});setMessage(t('Immutable expectations captured.'));});}}>
 <fieldset disabled={action.isPending} className="space-y-2 min-w-0"><div className="flex flex-wrap gap-2">
 <label>{t('Expected release date')}<input type="date" required value={eventDate} onChange={e=>setEventDate(e.target.value)}/></label>
 <label>{t('Fiscal period start')}<input type="date" required value={start} onChange={e=>setStart(e.target.value)}/></label><label>{t('Fiscal period end')}<input type="date" required value={end} onChange={e=>setEnd(e.target.value)}/></label>
 <label>{t('Frequency')}<select value={frequency} onChange={e=>setFrequency(e.target.value)}><option value="quarterly">{t('Quarterly')}</option><option value="annual">{t('Annual')}</option></select></label></div>
 <label className="block">{t('Linked thesis')}<select value={thesisId} onChange={e=>setThesisId(e.target.value)}><option value="">{t('None')}</option>{links.data?.entries.filter(r=>r.kind==='thesis').map(r=><option value={r.id} key={r.id}>{r.title}</option>)}</select></label>
 <p>{t('Enter percent values as percentages (20 means 20%), and currency amounts in full USD.')}</p>
 {metrics.map(metric=><div className="flex flex-wrap gap-2" key={metric}><label><input type="checkbox" checked={ranges[metric].enabled} onChange={e=>setRanges(v=>({...v,[metric]:{...v[metric],enabled:e.target.checked}}))}/>{t(labels[metric])}</label>{ranges[metric].enabled&&(['low','high'] as const).map(bound=><label key={bound}>{t(bound==='low'?'Expected minimum':'Expected maximum')}<input aria-label={`${t(labels[metric])} ${t(bound==='low'?'minimum':'maximum')}`} type="number" step="any" required value={ranges[metric][bound]} onChange={e=>setRanges(v=>({...v,[metric]:{...v[metric],[bound]:e.target.value}}))}/></label>)}</div>)}
 <label className="block">{t('Prediction rationale')}<textarea className="w-full" rows={3} maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
 <button className="term-btn" disabled={!metrics.some(m=>ranges[m].enabled)}>{t('Capture immutable expectations')}</button></fieldset></form>
 {message&&<p role="status">{message}</p>}{(q.error||links.error||action.error)&&<p role="alert">{t(q.error?.message??links.error?.message??action.error?.message??'')}</p>}
 <button className="term-btn" disabled={q.isFetching||action.isPending} onClick={()=>void q.refetch()}>{t('Reload scorecards')}</button>
 {q.data?.map(card=><Scorecard key={card.id} card={card} pending={action.isPending} act={fn=>action.mutate(fn)}/>)}
 {q.data&&!q.data.length&&<p>{t('No saved expectations for this company.')}</p>}
 </div>;
}
function Scorecard({card,pending,act}:{card:Card;pending:boolean;act:(fn:()=>Promise<unknown>)=>void}) {
 const {t}=useI18n(),p=card.payload,a=p.analysis,[open,setOpen]=useState(false);
 const history=useQuery({queryKey:['expectation-history',card.id,card.version],queryFn:()=>apiGet<{id:number;payload:Analysis}[]>(`/api/research-workflow/expectations/${card.id}/history`),enabled:open});
 return <article className="border border-[var(--border)] rounded p-2 space-y-2"><h3 className="amber">{p.symbol} · {p.periodStart}–{p.periodEnd} · {t(p.frequency==='annual'?'Annual':'Quarterly')}</h3>
 <p>{t('Captured')} {p.capturedAt} · {t(p.timing==='prospective'?'Before declared event date':'Retrospective capture')}</p><p>{t('Expected release date')}: {p.eventDate}</p><p className="whitespace-pre-wrap">{p.notes}</p>
 {p.thesis&&<p>{t('Captured thesis')}: {p.thesis.title} · #{p.thesis.id} v{p.thesis.version}</p>}
 <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>{t('Metric')}</th><th>{t('Expected range')}</th><th>{t('Actual')}</th><th>{t('Comparison')}</th></tr></thead><tbody>{p.expectations.map(e=>{const result=a?.rows.find(r=>r.metric===e.metric);return <tr key={e.metric}><td>{t(labels[e.metric])}</td><td>{fmt(e.low)}–{fmt(e.high)}</td><td>{fmt(result?.actual)}</td><td>{t(result?{within:'Within expected range',below:'Below expected range',above:'Above expected range',unknown:'Data unavailable'}[result.status]??'Data unavailable':'Not checked')}</td></tr>;})}</tbody></table></div>
 <button className="term-btn" disabled={pending||p.eventDate>=new Date().toISOString().slice(0,10)} onClick={()=>act(()=>apiPost(`/api/research-workflow/expectations/${card.id}/refresh`,{version:card.version}))}>{t('Compare with SEC actuals')}</button>
 {a&&<ActualSources analysis={a}/>}
 <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Previous actuals snapshots')}</summary>{history.error&&<p role="alert">{t(history.error.message)}</p>}{history.data?.map(r=><ActualSources key={r.id} analysis={r.payload}/>)}{history.data&&!history.data.length&&<p>{t('No previous actuals snapshots.')}</p>}</details>
 <button className="term-btn" disabled={pending} onClick={()=>{if(window.confirm(t('Delete this expectation scorecard and its history?')))act(()=>apiDelete(`/api/research-workflow/expectations/${card.id}?version=${card.version}`));}}>{t('Delete scorecard')}</button></article>;
}
function ActualSources({analysis:a}:{analysis:Analysis}) {
 const {t}=useI18n();return <details><summary>{t('Actuals and filing sources')} · {a.checkedAt}</summary><p className="dim">{t(a.scope)}</p>{a.rows.map(r=><div key={r.metric} className="py-2"><p>{t(labels[r.metric])}: {fmt(r.actual)} {r.unit}</p>{r.reason&&<p>{t(r.reason)}</p>}{r.facts.map((fact,i)=><p key={i}>{fact.periodStart}–{fact.periodEnd} · {t('Filed')} {fact.filed} · {t(fact.derived?'Derived quarter':'Reported period')} {[...new Set([fact.filingUrl,...fact.componentUrls])].map((url,j)=><a className="amber mr-2" key={url} href={url} target="_blank" rel="noopener noreferrer">SEC {j+1}</a>)}</p>)}</div>)}</details>;
}
