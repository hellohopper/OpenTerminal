import {Router} from 'express';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {db} from '../db.js';
import {asyncRoute} from '../async-route.js';
import {records,addRecord,updateRecord,removeRecord} from '../records.js';
import {calendarDate,digest,opportunityInput} from '../research-workflow.js';
import {decisionInput,inboxInput,type Decision,type Inbox} from '../research-actions.js';
import {normalizeInbox,type InboxItem} from '../research-inbox.js';
import {symbolSchema} from '../validation.js';
export const researchActionsRouter=Router();
const revision=z.object({version:z.number().int().positive().safe()});
const idParam=(id:unknown)=>z.coerce.number().int().positive().safe().parse(id);
const fail=(res:any,error:unknown)=>res.status(error instanceof z.ZodError?400:409).json({error:error instanceof z.ZodError?error.issues[0].message:(error as Error).message});
async function rowById<T>(kind:string,id:number){return (await records<T>(kind)).find(r=>r.id===id);}
async function snapshot(kind:string,id:number|null,symbol:string){
  if(id===null)return null;
  const row=await rowById<any>(kind,id);
  if(!row||(row.payload.symbol??row.payload.input?.symbol)!==symbol)throw new Error('Linked record is missing or belongs to another company.');
  return row;
}
// Receipts are small durable hashes, including after deletion. A lost response must not resurrect a deleted capture.
async function capture<T>(kind:string,captureId:string,input:unknown,build:()=>Promise<T>){
  const hash=digest(input),key=`${kind}:${captureId}`;
  const stored=await db.prepare('SELECT payload FROM research_records WHERE kind=? AND record_key=?').get('capture-receipt',key);
  if(stored){const receipt=JSON.parse(stored.payload);if(receipt.hash!==hash)throw new Error('This capture was already uploaded with different content. Start a new capture.');const row=await rowById<T>(kind,receipt.id);if(!row)throw new Error('This capture was already uploaded and then deleted. Discard the local draft.');return row;}
  if((await records(kind)).length>=200)throw new Error('Keep up to 200 records in this collection.');
  const id=await addRecord(kind,await build(),captureId);await addRecord('capture-receipt',{id,hash},key);
  return (await rowById<T>(kind,id))!;
}
researchActionsRouter.get('/decisions',asyncRoute(async(req,res)=>{
  try{const symbol=req.query.symbol?symbolSchema.parse(req.query.symbol):null;res.json((await records<Decision>('decision')).filter(r=>!symbol||r.payload.symbol===symbol));}catch(e){fail(res,e);}
}));
researchActionsRouter.post('/decisions',asyncRoute(async(req,res)=>{
  try{const p=decisionInput.parse(req.body);const row=await db.transaction(()=>capture('decision',p.captureId,p,async()=>{
    const thesis=await snapshot('thesis',p.thesisId,p.symbol),valuation=await snapshot('valuation-scenario',p.valuationId,p.symbol),opportunity=(await records<any>('opportunity')).find(r=>r.payload.symbol===p.symbol)??null;
    return {...p,capturedAt:new Date().toISOString(),nextReviewDate:p.reviewDate,snapshots:{thesis,valuation,opportunity},reviews:[]};
  }))();res.json(row);}catch(e){fail(res,e);}
}));
researchActionsRouter.post('/decisions/:id/review',asyncRoute(async(req,res)=>{
  try{const id=idParam(req.params.id),p=revision.extend({note:z.string().trim().min(1).max(4000),nextReviewDate:calendarDate.nullable()}).parse(req.body);
    const result=await db.transaction(async()=>{const row=await rowById<Decision>('decision',id);if(!row||row.version!==p.version)throw new Error('Decision changed. Reload before reviewing.');if(row.payload.reviews.length>=20)throw new Error('Keep up to 20 reviews per decision.');
      await updateRecord('decision',id,p.version,{...row.payload,nextReviewDate:p.nextReviewDate,reviews:[...row.payload.reviews,{at:new Date().toISOString(),note:p.note,nextReviewDate:p.nextReviewDate}]});return rowById<Decision>('decision',id);
    })();res.json(result);
  }catch(e){fail(res,e);}
}));
researchActionsRouter.get('/inbox',asyncRoute(async(req,res)=>{
  try{const symbol=req.query.symbol?symbolSchema.parse(req.query.symbol):null;res.json((await records<Inbox|InboxItem>('research-inbox')).map(r=>{const {image,inputHash,...payload}=normalizeInbox(r.payload);return {...r,payload:{...payload,hasImage:!!image}};}).filter(r=>!symbol||r.payload.symbol===symbol));}catch(e){fail(res,e);}
}));
researchActionsRouter.post('/inbox',asyncRoute(async(req,res)=>{
  try{const p=inboxInput.parse(req.body),row=await db.transaction(async()=>{
    const other=await db.prepare('SELECT id FROM research_records WHERE kind=? AND record_key=?').get('inbox-receipt',p.captureId);
    if(other||(await records<Inbox|InboxItem>('research-inbox')).some(r=>normalizeInbox(r.payload).captureId===p.captureId&&normalizeInbox(r.payload).inputHash))throw new Error('This capture was already uploaded with different content. Start a new capture.');
    return capture('research-inbox',p.captureId,p,async()=>({...p,receivedAt:new Date().toISOString(),status:'inbox' as const,conversion:null}));
  })();res.json(row);}catch(e){fail(res,e);}
}));
researchActionsRouter.post('/inbox/:id/state',asyncRoute(async(req,res)=>{
  try{const id=idParam(req.params.id),p=revision.extend({status:z.enum(['inbox','archived'])}).parse(req.body);await db.transaction(async()=>{const row=await rowById<Inbox|InboxItem>('research-inbox',id);if(!row||row.version!==p.version)throw new Error('Inbox item changed. Reload before editing.');await updateRecord('research-inbox',id,p.version,{...normalizeInbox(row.payload),status:p.status});})();res.json({ok:true});}catch(e){fail(res,e);}
}));
researchActionsRouter.post('/inbox/:id/convert',asyncRoute(async(req,res)=>{
  try{const id=idParam(req.params.id),p=revision.extend({kind:z.enum(['journal','opportunity']),symbol:symbolSchema,reason:z.string().trim().max(2000).default('')}).parse(req.body);
    const result=await db.transaction(async()=>{
      const row=await rowById<Inbox|InboxItem>('research-inbox',id);if(!row)throw new Error('Inbox item is unavailable.');
      const source=normalizeInbox(row.payload);
      const prior=source.conversion;
      if(prior){if(prior.kind===p.kind&&prior.symbol===p.symbol&&prior.inputVersion===p.version&&prior.reason===p.reason)return prior;throw new Error('This item has already been organized. Open its saved record.');}
      if(row.version!==p.version)throw new Error('Inbox item changed. Reload before editing.');
      let targetId:number;
      if(p.kind==='journal'){
        const body=[source.url,source.excerpt,source.note,`Inbox #${id} · captured ${source.capturedAt}`].filter(Boolean).join('\n\n');
        targetId=Number((await db.prepare('INSERT INTO journal_entries (symbol,title,body,kind,image,version) VALUES (?,?,?,?,?,?)').run(p.symbol,source.title,body,'research',source.image??null,randomUUID())).lastInsertRowid);
      }else{
        if(!p.reason)throw new Error('Write a reason before creating an opportunity.');const cards=await records<any>('opportunity');
        if(cards.some(r=>r.payload.symbol===p.symbol))throw new Error('This company already has an opportunity card. Open it to merge your notes.');
        if(cards.length>=200)throw new Error('Keep up to 200 opportunity cards.');
        targetId=await addRecord('opportunity',opportunityInput.parse({symbol:p.symbol,status:'research',reason:p.reason,catalyst:'',reviewDate:null,currency:'USD',buyLow:null,buyHigh:null,thesisId:null,valuationId:null}),p.symbol);
      }
      const conversion={kind:p.kind,id:targetId,symbol:p.symbol,inputVersion:p.version,reason:p.reason};
      await updateRecord('research-inbox',id,row.version,{...source,symbol:p.symbol,status:'archived',conversion});return conversion;
    })();res.json(result);
  }catch(e){fail(res,e);}
}));
for(const [path,kind] of [['decisions','decision'],['inbox','research-inbox']])researchActionsRouter.delete(`/${path}/:id`,asyncRoute(async(req,res)=>{
  try{const id=idParam(req.params.id),p=revision.parse({version:Number(req.query.version)});await db.transaction(async()=>{const row=await rowById(kind,id);if(!row||row.version!==p.version)throw new Error('Record changed. Reload before deleting.');await removeRecord(kind,id);})();res.json({ok:true});}catch(e){fail(res,e);}
}));
