import {it,expect,beforeAll,afterAll,beforeEach,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const provider=vi.hoisted(()=>vi.fn());
vi.mock('../providers/fundamentals.js',()=>({fundamentals:provider}));
let directory:string,router:any,db:any,add:any,records:any,update:any;
beforeAll(async()=>{directory=mkdtempSync(join(tmpdir(),'research-workflow-'));process.env.DATA_DIR=directory;db=(await import('../db')).db;router=(await import('./research-workflow')).researchWorkflowRouter;({addRecord:add,records,updateRecord:update}=await import('../records'));});
afterAll(async()=>{await db.close();rmSync(directory,{recursive:true,force:true});});
beforeEach(async()=>{await db.exec('DELETE FROM research_records');provider.mockReset();});
async function call(method:string,path:string,body?:unknown,params={},query={}){const res={status:vi.fn().mockReturnThis(),json:vi.fn().mockReturnThis()};const layer=router.stack.find((l:any)=>l.route?.path===path&&l.route.methods[method]);await layer.route.stack[0].handle({body,params,query},res,(e:unknown)=>{throw e});return res;}
const body=(res:any)=>res.json.mock.calls[0][0];
const plan={symbol:'AAPL',status:'price',reason:'Watch cash flow',catalyst:'Earnings',reviewDate:'2026-12-31',currency:'USD',buyLow:100,buyHigh:110,thesisId:null,valuationId:null,version:0,recordId:null};
const prediction={symbol:'AAPL',eventDate:'2020-05-01',periodStart:'2020-01-01',periodEnd:'2020-03-31',frequency:'quarterly',thesisId:null,notes:'Original prediction',expectations:[{metric:'revenue',low:10,high:20}]};
const preview=async(symbol='AAPL')=>body(await call('get','/changes/:symbol',undefined,{symbol}));
const seen=async(p:any)=>call('post','/changes/:symbol/seen',p,{symbol:p.symbol});
it('creates one shared card atomically and prevents stale writes, deletes and delete/recreate overwrites',async()=>{
 const replies=await Promise.all([call('post','/opportunities',plan),call('post','/opportunities',plan)]);expect(replies.filter(r=>r.status.mock.calls[0]?.[0]===409)).toHaveLength(1);
 let row=(await records('opportunity'))[0];expect(row.version).toBe(1);
 expect((await call('post','/opportunities',{...plan,version:1,recordId:row.id,reason:'Updated'})).status).not.toHaveBeenCalled();
 expect((await call('delete','/opportunities/:id',undefined,{id:row.id},{version:1})).status).toHaveBeenCalledWith(409);
 await call('delete','/opportunities/:id',undefined,{id:row.id},{version:2});
 const next=body(await call('post','/opportunities',plan));expect(next.id).not.toBe(row.id);
 expect((await call('post','/opportunities',{...plan,version:1,recordId:row.id})).status).toHaveBeenCalledWith(409);
 expect((await records('opportunity'))[0].payload.reason).toBe(plan.reason);
});
it('rejects foreign company links and invalid dates without writing',async()=>{
 const id=await add('thesis',{symbol:'MSFT',title:'Other'});
 expect((await call('post','/opportunities',{...plan,thesisId:id})).status).toHaveBeenCalledWith(409);
 expect((await call('post','/opportunities',{...plan,reviewDate:'2026-02-30'})).status).toHaveBeenCalledWith(400);
 expect(await records('opportunity')).toHaveLength(0);
});
it('advances only acknowledged baselines and rejects data or version changes during review',async()=>{
 const first=await preview();expect(first.since).toBeNull();await seen(first);
 const initial=await preview();expect(initial.changes).toEqual([]);expect(initial.version).toBe(1);
 await call('post','/opportunities',plan);const changed=await preview();expect(changed.changes[0].status).toBe('added');expect(changed.version).toBe(1);
 expect((await seen(initial)).status).toHaveBeenCalledWith(409);
 await seen(changed);expect((await seen(changed)).status).toHaveBeenCalledWith(409);
 expect((await preview()).changes).toEqual([]);
 const weekly=body(await call('get','/weekly',undefined,{}, {symbols:'AAPL'}));expect(weekly.reports).toHaveLength(1);
 expect(body(await call('get','/weekly',undefined,{}, {symbols:'MSFT'})).reports).toHaveLength(0);
 const row=(await records('opportunity'))[0];await call('delete','/opportunities/:id',undefined,{id:row.id},{version:row.version});expect((await preview()).changes[0].status).toBe('unavailable');
});
it('limits baselines and weekly retained history and excludes older weeks',async()=>{
 for(let i=0;i<105;i++)await add('thesis',{symbol:'AAPL',title:`Thesis ${i}`});expect((await preview()).entries).toHaveLength(100);await seen(await preview());
 for(let i=0;i<50;i++)await add('research-change-log',{symbol:'AAPL',seenAt:new Date().toISOString(),changes:[]});
 await add('thesis',{symbol:'AAPL',title:'New'});await seen(await preview());expect(await records('research-change-log')).toHaveLength(50);
 await add('research-change-log',{symbol:'AAPL',seenAt:'2000-01-01T00:00:00Z',changes:[]});expect(body(await call('get','/weekly')).reports).toHaveLength(50);
});
it('freezes predictions and thesis snapshots while versioning actuals and cleaning up history',async()=>{
 const thesisId=await add('thesis',{symbol:'AAPL',title:'Before'});const row=body(await call('post','/expectations',{...prediction,thesisId}));
 await update('thesis',thesisId,1,{symbol:'AAPL',title:'After'});expect(row.payload.thesis.title).toBe('Before');expect(row.payload.timing).toBe('retrospective');
 provider.mockResolvedValue({symbol:'AAPL',frequency:'quarterly',currency:'USD',sourceUrl:'https://data.sec.gov/facts',retrievedAt:new Date().toISOString(),rows:[]});
 for(let version=1;version<=12;version++)expect((await call('post','/expectations/:id/refresh',{version,notes:'Alter prediction',expectations:[]},{id:row.id})).status).not.toHaveBeenCalled();
 const saved=(await records('earnings-expectation'))[0];expect(saved.payload.notes).toBe(prediction.notes);expect(saved.payload.expectations).toEqual(prediction.expectations);expect(saved.payload.analysis.rows[0].actual).toBeNull();expect(saved.payload.thesis.title).toBe('Before');expect(await records(`expectation-history:${row.id}`)).toHaveLength(10);
 expect((await call('delete','/expectations/:id',undefined,{id:row.id},{version:1})).status).toHaveBeenCalledWith(409);
 await call('delete','/expectations/:id',undefined,{id:row.id},{version:13});expect(await records(`expectation-history:${row.id}`)).toEqual([]);
});
it('rejects a stale refresh after provider I/O and prevents early actuals',async()=>{
 const future=body(await call('post','/expectations',{...prediction,eventDate:'2999-01-01'}));expect(future.payload.timing).toBe('prospective');expect((await call('post','/expectations/:id/refresh',{version:1},{id:future.id})).status).toHaveBeenCalledWith(409);expect(provider).not.toHaveBeenCalled();
 const row=body(await call('post','/expectations',prediction));provider.mockImplementation(async()=>{await call('delete','/expectations/:id',undefined,{id:row.id},{version:1});return {symbol:'AAPL',frequency:'quarterly',currency:'USD',rows:[]};});
 expect((await call('post','/expectations/:id/refresh',{version:1},{id:row.id})).status).toHaveBeenCalledWith(409);expect(await records(`expectation-history:${row.id}`)).toEqual([]);
});
it('includes workflow records and checkpoints in complete backups',async()=>{
 await call('post','/opportunities',plan);await call('post','/expectations',prediction);await seen(await preview());
 const {createBackup,restoreBackup}=await import('../storage/backup');const backup=await createBackup(db);await db.exec('DELETE FROM research_records');await restoreBackup(db,backup);
 expect(await records('opportunity')).toHaveLength(1);expect(await records('earnings-expectation')).toHaveLength(1);expect((await preview()).version).toBeGreaterThan(1);expect((await preview()).changes).toEqual([]);
});
