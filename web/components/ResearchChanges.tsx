"use client";
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {apiGet,apiPost} from '../lib/api';
import {useI18n} from '../lib/use-i18n';
import {researchLink} from '../lib/research-link';
export type Observed={id:number;kind:string;title:string;updatedAt:string;text:string;truncated:boolean};
export type Change={status:string;before:Observed|null;after:Observed|null};
type Preview={symbol:string;version:number;since:string|null;token:string;changes:Change[];coverage:string};
export function ChangeList({changes,symbol}:{changes:Change[];symbol:string}) {
 const {t}=useI18n();return <div>{changes.map((change,i)=>{const entry=change.after??change.before!;return <article className="border-b border-[var(--border)] py-2 space-y-1" key={`${entry.kind}:${entry.id}:${i}`}><p><strong>{entry.title}</strong> · <span>{t(change.status==='added'?'Added':change.status==='changed'?'Changed':'No longer in retained scope')}</span></p><p className="dim">{entry.kind} · {entry.updatedAt}</p>
 <details><summary>{t('Before / after')}</summary><div className="grid gap-2 md:grid-cols-2">{[change.before,change.after].map((value,j)=><section key={j}><h4>{t(j?'After':'Before')}</h4><pre className="whitespace-pre-wrap break-words">{value?.text??'—'}</pre>{value?.truncated&&<p className="dim">{t('Preview truncated; open the source for retained details.')}</p>}</section>)}</div></details>
 {change.after&&<a className="amber" href={researchLink(symbol,{kind:entry.kind,id:entry.id})}>{t('Open source record')}</a>}</article>;})}</div>;
}
export default function ResearchChanges({symbol}:{symbol:string}) {
 const {t}=useI18n(),qc=useQueryClient(),key=['research-changes',symbol],q=useQuery({queryKey:key,queryFn:()=>apiGet<Preview>(`/api/research-workflow/changes/${encodeURIComponent(symbol)}`)});
 const seen=useMutation({mutationFn:(p:Preview)=>apiPost(`/api/research-workflow/changes/${encodeURIComponent(p.symbol)}/seen`,{version:p.version,token:p.token}),onSuccess:()=>{void qc.invalidateQueries({queryKey:key});void qc.invalidateQueries({queryKey:['research-weekly']});}});
 return <div className="p-2 space-y-2"><p className="dim">{t('Compare saved research since your last explicit review. The baseline is shared across your devices.')}</p><button className="term-btn" disabled={q.isFetching||seen.isPending} onClick={()=>void q.refetch()}>{t('Refresh changes')}</button>{q.error&&<p role="alert">{t(q.error.message)}</p>}{seen.error&&<p role="alert">{t(seen.error.message)}</p>}{q.data&&<><p>{q.data.since?`${t('Last reviewed')}: ${q.data.since}`:t('No baseline yet. Save the current research as your starting point.')}</p>{q.data.since&&!q.data.changes.length&&<p>{t('No changes in retained research.')}</p>}<ChangeList symbol={symbol} changes={q.data.changes}/><p className="dim">{t(q.data.coverage)}</p><button className="term-btn" disabled={seen.isPending||q.isFetching||q.isError} onClick={()=>seen.mutate(q.data!)}>{t(q.data.since?'Mark reviewed changes as read':'Start tracking changes')}</button>{seen.isSuccess&&<p role="status">{t('Research baseline saved.')}</p>}</>}</div>;
}
