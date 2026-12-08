import {z} from 'zod';
import {calendarDate, type Opportunity} from './research-workflow.js';
import {symbolSchema} from './validation.js';
import type {RecordRow} from './records.js';
import type {TodayTask} from './today.js';
export const decisionInput=z.object({
  captureId:z.string().uuid(),symbol:symbolSchema,action:z.enum(['buy','add','reduce','wait','pass']),
  reason:z.string().trim().min(1).max(4000),reviewDate:calendarDate.nullable(),
  thesisId:z.number().int().positive().nullable(),valuationId:z.number().int().positive().nullable(),
});
export type Decision=z.infer<typeof decisionInput>&{capturedAt:string;nextReviewDate:string|null;snapshots:unknown;reviews:{at:string;note:string;nextReviewDate:string|null}[]};
export const inboxInput=z.object({
  captureId:z.string().uuid(),symbol:symbolSchema.nullable(),title:z.string().trim().min(1).max(120),
  url:z.string().trim().max(2000).refine(value=>{
    if(!value)return true;
    try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}
  },'Use an HTTP or HTTPS source link without credentials.'),
  excerpt:z.string().max(10000),note:z.string().max(4000),capturedAt:z.string().datetime(),
}).refine(v=>!!(v.url||v.excerpt.trim()||v.note.trim()),'Add a source link, excerpt or thought.');
export type Inbox=z.infer<typeof inboxInput>&{receivedAt:string;image?:string|null;inputHash?:string;status:'inbox'|'archived';conversion:{kind:'journal'|'opportunity';id:number;symbol:string;inputVersion:number;reason:string}|null};
type Quote={symbol:string;price:number|null;currency?:string|null;stale?:boolean;retrievedAt?:string};
type Earnings={symbol:string;nextEarningsDate:number|null};
export function opportunityTasks(rows:RecordRow<Opportunity>[],quotes:Quote[],earnings:Earnings[],now=new Date(),includeDue=true):TodayTask[]{
  const tasks:TodayTask[]=[],today=now.toISOString().slice(0,10);
  for(const row of rows){
    const p=row.payload;if(p.status==='excluded')continue;
    const task=(reason:string,detail:string,suffix='')=>tasks.push({key:`opportunity:${row.id}:${row.version}:${reason}${suffix}`,kind:'opportunity',title:`${p.symbol} · ${reason}`,detail,symbol:p.symbol,target:'quote',record:{kind:'opportunity',id:row.id}});
    if(includeDue&&p.reviewDate&&p.reviewDate<=today)task('review',`Review due ${p.reviewDate}`);
    const q=quotes.find(q=>q.symbol===p.symbol),age=now.getTime()-Date.parse(q?.retrievedAt??'');
    if(q&&q.price!==null&&Number.isFinite(q.price)&&q.price>0&&!q.stale&&q.currency===p.currency&&Number.isFinite(age)&&age>=-300000&&age<=120000&&(p.buyLow!==null||p.buyHigh!==null)&&(p.buyLow===null||q.price>=p.buyLow)&&(p.buyHigh===null||q.price<=p.buyHigh))
      task('price',`${q.price} ${q.currency} is inside your range ${p.buyLow??'—'}–${p.buyHigh??'—'}. Retrieved ${q.retrievedAt}; provider observation time may differ.`);
    const e=earnings.find(e=>e.symbol===p.symbol);
    if(e?.nextEarningsDate&&e.nextEarningsDate*1000>=Date.parse(today)&&e.nextEarningsDate*1000<=now.getTime()+7*86400000){const date=new Date(e.nextEarningsDate*1000).toISOString().slice(0,10);task('earnings',`Expected ${date}; release session unverified`,`:${date}`);}
  }
  return tasks;
}
