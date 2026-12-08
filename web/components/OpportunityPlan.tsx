"use client";
import {useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {apiGet,apiPost,apiDelete,fmt} from '../lib/api';
import {useI18n} from '../lib/use-i18n';
import {useTerminal} from '../store/terminal';
import ResearchWeekly from './ResearchWeekly';
export type Plan={symbol:string;status:string;reason:string;catalyst:string;reviewDate:string|null;currency:string;buyLow:number|null;buyHigh:number|null;thesisId:number|null;valuationId:number|null};
type Row={id:number;version:number;payload:Plan};
const statuses=['research','price','earnings','excluded'];
export const statusLabels:Record<string,string>={research:'To research',price:'Waiting for price',earnings:'Waiting for earnings',excluded:'Excluded for now'};
const empty=(symbol:string):Plan=>({symbol,status:'research',reason:'',catalyst:'',reviewDate:null,currency:'USD',buyLow:null,buyHigh:null,thesisId:null,valuationId:null});
export default function OpportunityPlan({symbol}:{symbol:string}) {
 const {t}=useI18n(),q=useQuery({queryKey:['opportunities'],queryFn:()=>apiGet<Row[]>('/api/research-workflow/opportunities')});
 if(q.error&&!q.data)return <p role="alert">{t(q.error.message)} <button onClick={()=>void q.refetch()}>{t('Retry')}</button></p>;
 if(!q.data)return <p>{t('Loading…')}</p>;
 return <PlanEditor key={symbol} symbol={symbol} row={q.data.find(r=>r.payload.symbol===symbol)} reload={async()=>{const result=await q.refetch();if(result.error)throw result.error;return result.data?.find(r=>r.payload.symbol===symbol);}}/>;
}
function PlanEditor({symbol,row,reload}:{symbol:string;row?:Row;reload:()=>Promise<Row|undefined>}) {
 const {t}=useI18n(),qc=useQueryClient(),[form,setForm]=useState<Plan>(row?.payload??empty(symbol)),[base,setBase]=useState(row?.version??0),[savedId,setSavedId]=useState(row?.id),[message,setMessage]=useState(''),[reloading,setReloading]=useState(false),[reloadError,setReloadError]=useState('');
 const links=useQuery({queryKey:['research-hub',symbol],queryFn:()=>apiGet<{entries:{kind:string;id:number;title:string}[]}>(`/api/research-hub/${encodeURIComponent(symbol)}`)});
 const action=useMutation({mutationFn:async(remove:boolean)=>{
   if(remove){await apiDelete(`/api/research-workflow/opportunities/${savedId}?version=${base}`);setForm(empty(symbol));setBase(0);setSavedId(undefined);setMessage(t('Opportunity removed.'));}
   else {const result=await apiPost<Row>('/api/research-workflow/opportunities',{...form,version:base,recordId:savedId??null});setBase(result.version);setSavedId(result.id);setMessage(t('Opportunity saved.'));}
 },onSuccess:()=>{void qc.invalidateQueries({queryKey:['opportunities']});void qc.invalidateQueries({queryKey:['research-hub',symbol]});void qc.invalidateQueries({queryKey:['research-changes',symbol]});}});
 const field=<K extends keyof Plan>(key:K,value:Plan[K])=>setForm(f=>({...f,[key]:value}));
 return <form className="p-2 space-y-3" onSubmit={e=>{e.preventDefault();setMessage('');action.mutate(false);}}>
 <p className="dim">{t('One shared opportunity card per company. Buy ranges are your assumptions, not trading instructions. Links refer to saved research.')}</p>
 {((row?.version??0)!==base||row?.id!==savedId)&&<p className="amber">{t('A newer card is available. Reload it before replacing your draft.')}</p>}
 <fieldset disabled={action.isPending||reloading} className="space-y-2 min-w-0">
 <label className="block">{t('Research status')} <select aria-label={t('Research status')} value={form.status} onChange={e=>field('status',e.target.value)}>{statuses.map(s=><option key={s} value={s}>{t(statusLabels[s])}</option>)}</select></label>
 <label className="block">{t('Why I am watching')}<textarea className="w-full" maxLength={2000} rows={3} value={form.reason} onChange={e=>field('reason',e.target.value)}/></label>
 <div className="flex flex-wrap gap-2"><label>{t('Buy range low')}<input type="number" step="any" min="0" value={form.buyLow??''} onChange={e=>field('buyLow',e.target.value===''?null:Number(e.target.value))}/></label><label>{t('Buy range high')}<input type="number" step="any" min="0" value={form.buyHigh??''} onChange={e=>field('buyHigh',e.target.value===''?null:Number(e.target.value))}/></label><label>{t('Currency')}<select aria-label={t('Currency')} value={form.currency} onChange={e=>field('currency',e.target.value)}>{['USD','EUR','GBP','JPY','CHF','CAD','AUD','CNY','HKD'].map(c=><option key={c}>{c}</option>)}</select></label></div>
 <label className="block">{t('Next catalyst')}<input className="w-full" maxLength={500} value={form.catalyst} onChange={e=>field('catalyst',e.target.value)}/></label>
 <label className="block">{t('Review on')}<input type="date" value={form.reviewDate??''} onChange={e=>field('reviewDate',e.target.value||null)}/></label>
 {(['thesisId','valuationId'] as const).map(key=><label className="block" key={key}>{t(key==='thesisId'?'Linked thesis':'Linked valuation')}<select aria-label={t(key==='thesisId'?'Linked thesis':'Linked valuation')} value={form[key]??''} onChange={e=>field(key,e.target.value?Number(e.target.value):null)}><option value="">{t('None')}</option>{form[key]&&!links.data?.entries.some(r=>r.id===form[key])&&<option value={form[key]!}>#{form[key]} · {t('Unavailable')}</option>}{links.data?.entries.filter(r=>r.kind===(key==='thesisId'?'thesis':'valuation-scenario')).map(r=><option key={r.id} value={r.id}>{r.title} #{r.id}</option>)}</select></label>)}
 <div className="flex flex-wrap gap-2"><button className="term-btn" type="submit">{t('Save opportunity')}</button><button className="term-btn" type="button" onClick={async()=>{if(!window.confirm(t('Replace unsaved edits with the latest saved card?')))return;setReloading(true);setReloadError('');try{const latest=await reload();setForm(latest?.payload??empty(symbol));setBase(latest?.version??0);setSavedId(latest?.id);setMessage('');action.reset();}catch(error){setReloadError((error as Error).message);}finally{setReloading(false);}}}>{t('Reload saved card')}</button>{savedId&&<button type="button" className="term-btn" onClick={()=>{if(window.confirm(t('Delete this shared opportunity card?')))action.mutate(true);}}>{t('Delete opportunity')}</button>}</div>
 </fieldset>{reloadError&&<p role="alert">{t(reloadError)}</p>}{links.error&&<p role="alert">{t(links.error.message)}</p>}{action.error&&<p role="alert">{t(action.error.message)}</p>}{message&&<p role="status">{message}</p>}
 </form>;
}
export function OpportunityBoard({symbols}:{symbols:string[]}) {
 const {t}=useI18n(),[open,setOpen]=useState(false),[filter,setFilter]=useState(''),[selected,setSelected]=useState('');
 const q=useQuery({queryKey:['opportunities'],queryFn:()=>apiGet<Row[]>('/api/research-workflow/opportunities'),enabled:open});
 const active=symbols.includes(selected)?selected:symbols[0];
 return <details className="p-2 border-b border-[var(--border)]" onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('Opportunity checklist')}</summary>{open&&<div className="space-y-2">
 <label>{t('Filter opportunities')}<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{t('All')}</option>{statuses.map(s=><option key={s} value={s}>{t(statusLabels[s])}</option>)}</select></label>
 {q.error&&<p role="alert">{t(q.error.message)}</p>}{symbols.filter(s=>!filter||q.data?.find(r=>r.payload.symbol===s)?.payload.status===filter).map(symbol=>{const row=q.data?.find(r=>r.payload.symbol===symbol),p=row?.payload;return <div key={symbol} className="flex flex-wrap gap-2 border-b border-[var(--border)] py-2"><button className="amber" onClick={()=>setSelected(symbol)}>{symbol}</button><span>{p?t(statusLabels[p.status]):t('No opportunity card')}</span>{p&&<><span>{fmt(p.buyLow)}–{fmt(p.buyHigh)} {p.currency}</span>{p.reviewDate&&<span className={p.reviewDate<=new Date().toISOString().slice(0,10)?'amber':'dim'}>{t('Review on')} {p.reviewDate}</span>}</>}<button className="term-btn" onClick={()=>useTerminal.getState().openResearch(symbol,row?{kind:'opportunity',id:row.id}:undefined)}>{t('Research')}</button></div>;})}
 {active&&<><label>{t('Edit opportunity')}<select value={active} onChange={e=>setSelected(e.target.value)}>{symbols.map(s=><option key={s}>{s}</option>)}</select></label><OpportunityPlan key={active} symbol={active}/></>}
 <ResearchWeekly symbols={symbols}/>
 </div>}</details>;
}
