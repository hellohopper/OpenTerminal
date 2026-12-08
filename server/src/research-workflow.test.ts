import {describe,it,expect} from 'vitest';
import {opportunityInput,expectationInput,evaluateExpectations,observation,changesSince,type Expectation} from './research-workflow.js';
import type {FinancialValue,fundamentals} from './providers/fundamentals.js';
const input:Expectation={symbol:'AAPL',eventDate:'2026-05-01',periodStart:'2026-01-01',periodEnd:'2026-03-31',frequency:'quarterly',thesisId:null,notes:'',expectations:[{metric:'revenue',low:100,high:140},{metric:'revenueGrowth',low:15,high:25},{metric:'netMargin',low:15,high:25},{metric:'operatingCashFlow',low:1,high:10}]};
const fact=(value:number,start='2026-01-01',end='2026-03-31'):FinancialValue=>({value,periodStart:start,periodEnd:end,filed:'2026-05-01',filingUrl:'https://www.sec.gov/filing',componentUrls:[],derived:false});
const row=(end:string,revenue:FinancialValue|null,netIncome:FinancialValue|null=null,operatingCashFlow:FinancialValue|null=null)=>({end,revenue,netIncome,operatingCashFlow,capex:null,freeCashFlow:null,assets:null,liabilities:null,netMargin:null,revenueYoY:null});
const data=():Awaited<ReturnType<typeof fundamentals>>=>({symbol:'AAPL',name:'Apple',currency:'USD',frequency:'quarterly',sourceUrl:'https://data.sec.gov/facts',retrievedAt:'2026-05-02T00:00:00Z',rows:[row('2026-03-31',fact(120),fact(24),fact(20)),row('2025-03-31',fact(100,'2025-01-01','2025-03-31'))]});
const evaluate=(d=data())=>evaluateExpectations(input,d,new Date('2026-05-02T00:00:00Z')).rows;
describe('earnings actuals',()=>{
 it('compares exact periods, ratios in percent and retains original evidence',()=>{const rows=evaluate();expect(rows.map(r=>r.status)).toEqual(['within','within','within','above']);expect(rows[1].actual).toBeCloseTo(20);expect(rows[2].actual).toBe(20);expect(rows[1].facts).toHaveLength(2);expect(rows[0].facts[0].filingUrl).toContain('sec.gov');});
 it('withholds mismatched cumulative periods, future filings, and noncomparable prior periods',()=>{const d=data();d.rows[0].revenue!.periodStart='2025-10-01';d.rows[0].operatingCashFlow!.filed='2026-05-03';expect(evaluate(d).map(r=>r.actual)).toEqual([null,null,null,null]);const prior=data();prior.rows[1].revenue!.periodStart='2024-10-01';expect(evaluate(prior)[1].actual).toBeNull();});
 it('withholds ratios for zero denominators and rejects wrong sources',()=>{const d=data();d.rows[0].revenue!.value=0;d.rows[1].revenue!.value=0;expect(evaluate(d)[2].actual).toBeNull();expect(evaluate(d)[1].actual).toBeNull();d.symbol='MSFT';expect(()=>evaluate(d)).toThrow('does not match');});
 it('retains derived-quarter components and compares inclusive bounds',()=>{const d=data();d.rows[0].revenue={...fact(100),derived:true,componentUrls:['https://www.sec.gov/quarter1','https://www.sec.gov/quarter2']};expect(evaluate(d)[0]).toMatchObject({status:'within',facts:[{derived:true,componentUrls:d.rows[0].revenue.componentUrls}]});});
});
it('validates dates, duration, duplicate metrics and ranges',()=>{
 for(const patch of [{eventDate:'2026-02-30'},{periodStart:'2025-01-01'},{eventDate:'2026-03-01'},{expectations:[input.expectations[0],input.expectations[0]]},{expectations:[{metric:'revenue',low:2,high:1}]}])expect(expectationInput.safeParse({...input,...patch}).success).toBe(false);
 expect(expectationInput.safeParse(input).success).toBe(true);
 expect(opportunityInput.safeParse({symbol:'AAPL',status:'price',reason:'',catalyst:'',reviewDate:null,currency:'USD',buyLow:20,buyHigh:10,thesisId:null,valuationId:null}).success).toBe(false);
});
it('detects content beyond truncated previews and distinguishes records removed from scope',()=>{
 const a=observation('thesis',1,'Thesis','2026-01-01','x'.repeat(1500)+'old'),b=observation('thesis',1,'Thesis','2026-01-02','x'.repeat(1500)+'new');expect(a.text).toBe(b.text);expect(a.truncated).toBe(true);expect(changesSince([a],[b])[0].status).toBe('changed');expect(changesSince([a],[])[0].status).toBe('unavailable');expect(changesSince([],[b])[0].status).toBe('added');expect(changesSince([a],[{...a,updatedAt:'later'}])).toEqual([]);
});
