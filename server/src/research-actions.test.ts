import {it,expect} from 'vitest';
import {opportunityTasks,inboxInput} from './research-actions.js';
import {applyTaskStates} from './today.js';
const now=new Date('2026-12-02T12:00:00Z');
const row={id:1,version:3,updated_at:'',payload:{symbol:'AAPL',status:'price' as const,reason:'Watch',catalyst:'',reviewDate:'2026-12-01',currency:'USD' as const,buyLow:100,buyHigh:120,thesisId:null,valuationId:null}};
const quote={symbol:'AAPL',price:100,currency:'USD',stale:false,retrievedAt:now.toISOString()};
it('creates separate due, price-range and earnings tasks with stable revision identity',()=>{
 const tasks=opportunityTasks([row],[quote],[{symbol:'AAPL',nextEarningsDate:Date.parse('2026-12-05')/1000}],now);
 expect(tasks.map(t=>t.key)).toEqual(['opportunity:1:3:review','opportunity:1:3:price','opportunity:1:3:earnings:2026-12-05']);expect(tasks.every(t=>t.record?.kind==='opportunity'&&t.record.id===1)).toBe(true);
 const state={id:9,version:1,updated_at:'',payload:{key:tasks[0].key,status:'done' as const,until:null}};
 expect(applyTaskStates(tasks,[state],now).find(t=>t.key===state.payload.key)?.status).toBe('done');
 expect(applyTaskStates(opportunityTasks([{...row,version:4}],[],[],now),[state],now)[0].status).toBe('pending');
});
it('rejects stale, wrong-currency, missing and out-of-range quote evidence',()=>{
 for(const patch of [{stale:true},{currency:'EUR'},{price:null},{price:99},{price:121},{price:Infinity},{retrievedAt:'bad'},{retrievedAt:'2026-12-02T11:57:59Z'},{retrievedAt:'2026-12-02T12:06:00Z'}])expect(opportunityTasks([row],[{...quote,...patch}],[],now,false)).toEqual([]);
 expect(opportunityTasks([{...row,payload:{...row.payload,status:'excluded'}}],[quote],[],now)).toEqual([]);
 expect(opportunityTasks([{...row,payload:{...row.payload,buyLow:null,buyHigh:null}}],[quote],[],now,false)).toEqual([]);
});
it('accepts only explicit web source links and useful inbox content',()=>{
 const input={captureId:'9d064ae5-5da2-48db-9133-b698205a9099',symbol:null,title:'Idea',url:'https://example.com/story',excerpt:'',note:'',capturedAt:now.toISOString()};
 expect(inboxInput.safeParse(input).success).toBe(true);
 for(const url of ['javascript:alert(1)','file:///private/a','https://user:password@example.com','not a url',''])expect(inboxInput.safeParse({...input,url}).success).toBe(false);
 expect(inboxInput.safeParse({...input,url:'',note:'Remember this'}).success).toBe(true);
});
