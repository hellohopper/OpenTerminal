"use client";
import {useQuery} from '@tanstack/react-query';
import {apiGet} from '../lib/api';
import {useI18n} from '../lib/use-i18n';
import {ChangeList,type Change} from './ResearchChanges';
type Weekly={since:string;coverage:string;reports:{id:number;payload:{symbol:string;seenAt:string;since:string;changes:Change[]}}[]};
export default function ResearchWeekly({symbols}:{symbols:string[]}) {
 const {t}=useI18n(),q=useQuery({queryKey:['research-weekly',symbols],queryFn:()=>apiGet<Weekly>(`/api/research-workflow/weekly?symbols=${encodeURIComponent(symbols.join(','))}`),enabled:false});
 const download=()=>{if(!q.data)return;const text=[t('Weekly research review'),`${t('Since')}: ${q.data.since}`,t(q.data.coverage),...q.data.reports.flatMap(r=>[`${r.payload.symbol} · ${r.payload.seenAt}`,...r.payload.changes.map(c=>`${c.status}: ${(c.after??c.before)!.title}\n${t('Before')}: ${c.before?.text??'—'}\n${t('After')}: ${c.after?.text??'—'}`)])].join('\n\n');const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='research-weekly.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <section className="space-y-2"><h3 className="amber">{t('Weekly research review')}</h3><button className="term-btn" disabled={!symbols.length||q.isFetching} onClick={()=>void q.refetch()}>{t('Load reviewed changes this week')}</button>{q.error&&<p role="alert">{t(q.error.message)}</p>}{q.data&&<><p className="dim">{t(q.data.coverage)}</p>{!q.data.reports.length&&<p>{t('No reviewed change batches in this period.')}</p>}{q.data.reports.map(r=><details key={r.id}><summary>{r.payload.symbol} · {r.payload.seenAt}</summary><ChangeList changes={r.payload.changes} symbol={r.payload.symbol}/></details>)}<button className="term-btn" onClick={download}>{t('Export weekly review')}</button></>}</section>;
}
