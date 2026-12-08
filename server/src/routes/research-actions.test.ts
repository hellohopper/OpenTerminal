import {it,expect,beforeAll,afterAll,beforeEach,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
let directory:string,router:any,db:any,add:any,records:any,update:any;
beforeAll(async()=>{directory=mkdtempSync(join(tmpdir(),'research-actions-'));process.env.DATA_DIR=directory;db=(await import('../db')).db;router=(await import('./research-actions')).researchActionsRouter;({addRecord:add,records,updateRecord:update}=await import('../records'));});
afterAll(async()=>{await db.close();rmSync(directory,{recursive:true,force:true});});
beforeEach(async()=>{await db.exec('DELETE FROM research_records');await db.exec('DELETE FROM journal_entries');});
async function call(method:string,path:string,body?:unknown,params={},query={}){const res={status:vi.fn().mockReturnThis(),json:vi.fn().mockReturnThis()};const layer=router.stack.find((l:any)=>l.route?.path===path&&l.route.methods[method]);await layer.route.stack[0].handle({body,params,query},res,(e:unknown)=>{throw e});return res;}
const body=(r:any)=>r.json.mock.calls[0][0];
const capture=()=>({captureId:randomUUID(),symbol:'AAPL',title:'Research from phone',url:'https://example.com/source',excerpt:'Original excerpt',note:'My thought',capturedAt:'2026-12-01T00:00:00Z'});
it('deduplicates concurrent uploads and refuses changed retries or resurrection after deletion',async()=>{
 const input=capture(),replies=await Promise.all([call('post','/inbox',input),call('post','/inbox',input)]);expect(body(replies[0]).id).toBe(body(replies[1]).id);expect(await records('research-inbox')).toHaveLength(1);
 expect((await call('post','/inbox',{...input,note:'Changed'})).status).toHaveBeenCalledWith(409);
 const row=body(replies[0]);expect((await call('delete','/inbox/:id',undefined,{id:row.id},{version:2})).status).toHaveBeenCalledWith(409);
 await call('delete','/inbox/:id',undefined,{id:row.id},{version:1});expect((await call('post','/inbox',input)).status).toHaveBeenCalledWith(409);expect(await records('research-inbox')).toHaveLength(0);
});
it('freezes decision evidence and appends guarded reviews without changing original reason',async()=>{
 const thesisId=await add('thesis',{symbol:'AAPL',title:'Original thesis'}),valuationId=await add('valuation-scenario',{input:{symbol:'AAPL'},name:'Original valuation'});
 const input={captureId:randomUUID(),symbol:'AAPL',action:'wait',reason:'Wait for evidence',reviewDate:'2026-12-02',thesisId,valuationId};
 const row=body(await call('post','/decisions',input));await update('thesis',thesisId,1,{symbol:'AAPL',title:'Changed'});expect(body(await call('post','/decisions',input)).payload.snapshots.thesis.payload.title).toBe('Original thesis');
 const review=body(await call('post','/decisions/:id/review',{version:1,note:'Evidence arrived',nextReviewDate:null,reason:'Replace original'},{id:row.id}));expect(review.payload.reason).toBe(input.reason);expect(review.payload.reviewDate).toBe(input.reviewDate);expect(review.payload.nextReviewDate).toBeNull();expect(review.payload.reviews).toHaveLength(1);
 expect((await call('post','/decisions/:id/review',{version:1,note:'Stale',nextReviewDate:null},{id:row.id})).status).toHaveBeenCalledWith(409);
 expect(body(await call('get','/decisions',undefined,{}, {symbol:'MSFT'}))).toEqual([]);
});
it('rejects foreign evidence without storing a decision or receipt',async()=>{
 const thesisId=await add('thesis',{symbol:'MSFT',title:'Other'});expect((await call('post','/decisions',{captureId:randomUUID(),symbol:'AAPL',action:'buy',reason:'Reason',reviewDate:null,thesisId,valuationId:null})).status).toHaveBeenCalledWith(409);expect(await records('decision')).toHaveLength(0);expect(await records('capture-receipt')).toHaveLength(0);
});
it('organizes one note atomically and makes lost-response retries safe',async()=>{
 const row=body(await call('post','/inbox',capture())),input={version:1,kind:'journal',symbol:'AAPL'};
 const replies=await Promise.all([call('post','/inbox/:id/convert',input,{id:row.id}),call('post','/inbox/:id/convert',input,{id:row.id})]);expect(body(replies[0]).id).toBe(body(replies[1]).id);
 const journal=await db.prepare('SELECT * FROM journal_entries').all();expect(journal).toHaveLength(1);expect(journal[0].body).toContain('https://example.com/source');expect(journal[0].body).toContain('Original excerpt');expect(journal[0].version).toBeTruthy();
 const saved=(await records('research-inbox'))[0];expect(saved.payload.status).toBe('archived');expect(saved.payload.conversion.id).toBe(journal[0].id);
 await call('delete','/inbox/:id',undefined,{id:row.id},{version:2});expect(await db.prepare('SELECT * FROM journal_entries').all()).toHaveLength(1);
});
it('creates opportunities from reviewed text, never overwrites existing cards and guards archive conflicts',async()=>{
 const first=body(await call('post','/inbox',capture()));await call('post','/inbox/:id/state',{version:1,status:'archived'},{id:first.id});
 expect((await call('post','/inbox/:id/convert',{version:1,kind:'opportunity',symbol:'AAPL',reason:'Reviewed reason'},{id:first.id})).status).toHaveBeenCalledWith(409);
 const converted=body(await call('post','/inbox/:id/convert',{version:2,kind:'opportunity',symbol:'AAPL',reason:'Reviewed reason'},{id:first.id}));expect(converted.kind).toBe('opportunity');expect((await records('opportunity'))[0].payload.reason).toBe('Reviewed reason');
 const second=body(await call('post','/inbox',capture()));expect((await call('post','/inbox/:id/convert',{version:1,kind:'opportunity',symbol:'AAPL',reason:'Replace'},{id:second.id})).status).toHaveBeenCalledWith(409);expect((await records('research-inbox'))[0].payload.status).toBe('inbox');expect((await records('opportunity'))[0].version).toBe(1);
});
it('preserves inbox, decision snapshots and upload receipts through complete backup',async()=>{
 const input=capture();await call('post','/inbox',input);await call('post','/decisions',{captureId:randomUUID(),symbol:'AAPL',action:'pass',reason:'Not suitable',reviewDate:null,thesisId:null,valuationId:null});
 const {createBackup,restoreBackup}=await import('../storage/backup');const backup=await createBackup(db);await db.exec('DELETE FROM research_records');await restoreBackup(db,backup);await call('post','/inbox',input);expect(await records('research-inbox')).toHaveLength(1);expect(await records('decision')).toHaveLength(1);expect(await records('capture-receipt')).toHaveLength(2);
});
