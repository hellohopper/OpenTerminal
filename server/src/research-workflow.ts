import {createHash} from 'node:crypto';
import {z} from 'zod';
import {symbolSchema} from './validation.js';
import type {FinancialValue, fundamentals} from './providers/fundamentals.js';

export const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v, 'Use a valid calendar date.');
const id = z.number().int().positive().nullable();
export const opportunityInput = z.object({
  symbol: symbolSchema, status: z.enum(['research','price','earnings','excluded']),
  reason: z.string().trim().max(2000), catalyst: z.string().trim().max(500),
  reviewDate: calendarDate.nullable(), currency: z.enum(['USD','EUR','GBP','JPY','CHF','CAD','AUD','CNY','HKD']),
  buyLow: z.number().finite().positive().max(1e12).nullable(), buyHigh: z.number().finite().positive().max(1e12).nullable(),
  thesisId: id, valuationId: id,
}).refine(v => v.buyLow === null || v.buyHigh === null || v.buyLow <= v.buyHigh, 'Buy range must be ascending.');
export type Opportunity = z.infer<typeof opportunityInput>;
export const metrics = ['revenue','revenueGrowth','netMargin','operatingCashFlow'] as const;
export const expectationInput = z.object({
  symbol: symbolSchema, eventDate: calendarDate, periodStart: calendarDate, periodEnd: calendarDate,
  frequency: z.enum(['quarterly','annual']), thesisId: id, notes: z.string().trim().max(2000),
  expectations: z.array(z.object({metric: z.enum(metrics), low: z.number().finite().min(-1e15).max(1e15), high: z.number().finite().min(-1e15).max(1e15)}).refine(v => v.low <= v.high, 'Expected range must be ascending.')).min(1).max(4),
}).superRefine((v, ctx) => {
  const days = (Date.parse(v.periodEnd) - Date.parse(v.periodStart)) / 86400000;
  if (days < (v.frequency === 'annual' ? 300 : 60) || days > (v.frequency === 'annual' ? 400 : 110) || v.periodEnd > v.eventDate)
    ctx.addIssue({code:'custom',message:'Choose a complete fiscal period ending on or before the event date.'});
  if (new Set(v.expectations.map(e => e.metric)).size !== v.expectations.length)
    ctx.addIssue({code:'custom',message:'Choose each metric only once.'});
});
export type Expectation = z.infer<typeof expectationInput>;
export function evaluateExpectations(input: Expectation, data: Awaited<ReturnType<typeof fundamentals>>, now = new Date()) {
  if (data.symbol !== input.symbol || data.frequency !== input.frequency || data.currency !== 'USD') throw new Error('Financial source does not match this company, frequency and USD basis.');
  const today = now.toISOString().slice(0,10), row = data.rows.find(r => r.end === input.periodEnd);
  const usable = (v: FinancialValue | null | undefined, start = input.periodStart, end = input.periodEnd) =>
    v && v.periodStart === start && v.periodEnd === end && v.filed <= today && Number.isFinite(v.value) ? v : null;
  const revenue = usable(row?.revenue), income = usable(row?.netIncome), cash = usable(row?.operatingCashFlow);
  const prior = data.rows.find(r => {
    const value = r.revenue;
    if (!value?.periodStart || !usable(value,value.periodStart,r.end)) return false;
    const shift = (Date.parse(input.periodEnd)-Date.parse(r.end))/86400000;
    const durationDifference = Math.abs((Date.parse(r.end)-Date.parse(value.periodStart))-(Date.parse(input.periodEnd)-Date.parse(input.periodStart)))/86400000;
    return shift >= 350 && shift <= 380 && durationDifference <= 14;
  })?.revenue;
  const available = {
    revenue: {value: revenue?.value ?? null, facts: revenue ? [revenue] : []},
    operatingCashFlow: {value: cash?.value ?? null, facts: cash ? [cash] : []},
    netMargin: {value: revenue && revenue.value > 0 && income ? income.value/revenue.value*100 : null, facts: revenue && income ? [revenue,income] : []},
    revenueGrowth: {value: revenue && prior && prior.value > 0 ? (revenue.value/prior.value-1)*100 : null, facts: revenue && prior ? [revenue,prior] : []},
  };
  return {checkedAt:now.toISOString(), sourceUrl:data.sourceUrl, retrievedAt:data.retrievedAt,
    rows:input.expectations.map(e => {
      const actual = available[e.metric], value = Number.isFinite(actual.value) ? actual.value : null;
      return {...e, actual:value, unit:['revenue','operatingCashFlow'].includes(e.metric)?'USD':'%',
        status:value === null ? 'unknown' : value < e.low ? 'below' : value > e.high ? 'above' : 'within',
        reason:value === null ? 'Matching fiscal periods and comparable reported values are not available.' : null,
        facts:actual.facts};
    }),
    scope:'User expectations versus latest retained SEC US-GAAP facts. Percent metrics use percentage points; amounts use USD. Amendments may change actuals. This does not establish which figures were available at the announcement.'};
}
export type Observation = {key:string;kind:string;id:number;title:string;updatedAt:string;hash:string;text:string;truncated:boolean};
export const digest = (value:unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function observation(kind:string,id:number,title:string,updatedAt:string,body:unknown):Observation {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {key:`${kind}:${id}`,kind,id,title,updatedAt,hash:digest({title,text}),text:text.slice(0,1200),truncated:text.length>1200};
}
export function changesSince(before:Observation[],after:Observation[]) {
  const old = new Map(before.map(e=>[e.key,e])), current = new Map(after.map(e=>[e.key,e]));
  return [...after.filter(e=>old.get(e.key)?.hash!==e.hash).map(e=>({status:old.has(e.key)?'changed':'added',before:old.get(e.key)??null,after:e})),
    ...before.filter(e=>!current.has(e.key)).map(e=>({status:'unavailable',before:e,after:null}))];
}
