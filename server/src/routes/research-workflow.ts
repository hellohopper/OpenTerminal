import {Router} from 'express';
import {z} from 'zod';
import {db} from '../db.js';
import {asyncRoute} from '../async-route.js';
import {records,addRecord,updateRecord,removeRecord} from '../records.js';
import {symbolSchema} from '../validation.js';
import {opportunityInput,expectationInput,evaluateExpectations,digest,observation,changesSince,type Opportunity,type Expectation,type Observation} from '../research-workflow.js';
import {researchEntries} from '../research-hub.js';
import {fundamentals} from '../providers/fundamentals.js';
export const researchWorkflowRouter = Router();
const version = z.number().int().nonnegative();
const symbolParam = (value:unknown) => symbolSchema.parse(value);
const errorText = (error:unknown) => error instanceof z.ZodError ? error.issues[0].message : (error as Error).message;
async function linked(kind:string,id:number|null,symbol:string) {
  if(id===null)return null;
  const row=(await records<any>(kind)).find(r=>r.id===id);
  if(!row || (row.payload.symbol??row.payload.input?.symbol)!==symbol)throw new Error('Linked record is missing or belongs to another company.');
  return {id:row.id,version:row.version,title:row.payload.title??row.payload.name,payload:row.payload};
}
researchWorkflowRouter.get('/opportunities',asyncRoute(async(_req,res)=>res.json(await records('opportunity'))));
researchWorkflowRouter.post('/opportunities',asyncRoute(async(req,res)=>{
  try {
    const input=opportunityInput.parse(req.body), expected=version.parse(req.body.version), recordId=z.number().int().positive().nullable().parse(req.body.recordId);
    const row=await db.transaction(async()=>{
      const rows=await records<Opportunity>('opportunity'), prior=rows.find(r=>r.payload.symbol===input.symbol);
      if((prior?.version??0)!==expected||(prior?.id??null)!==recordId)throw new Error('Opportunity changed. Reload before saving.');
      await linked('thesis',input.thesisId,input.symbol);await linked('valuation-scenario',input.valuationId,input.symbol);
      if(prior)await updateRecord('opportunity',prior.id,expected,input);
      else {if(rows.length>=200)throw new Error('Keep up to 200 opportunity cards.');await addRecord('opportunity',input,input.symbol);}
      return (await records<Opportunity>('opportunity')).find(r=>r.payload.symbol===input.symbol)!;
    })();res.json(row);
  }catch(e){res.status(e instanceof z.ZodError?400:409).json({error:errorText(e)});}
}));
researchWorkflowRouter.delete('/opportunities/:id',asyncRoute(async(req,res)=>{
  try {const expected=version.parse(Number(req.query.version));await db.transaction(async()=>{
    const row=(await records('opportunity')).find(r=>r.id===Number(req.params.id));
    if(!row||row.version!==expected)throw new Error('Opportunity changed. Reload before deleting.');
    await removeRecord('opportunity',row.id);
  })();res.json({ok:true});}catch(e){res.status(409).json({error:errorText(e)});}
}));

type Baseline={symbol:string;seenAt:string;entries:Observation[]};
async function changePreview(symbol:string) {
  const research=await researchEntries(symbol);
  const entries=research.entries.filter(e=>['decision','research-inbox','opportunity','thesis','valuation-scenario','filing','earnings-review','earnings-expectation','price-alert-event'].includes(e.kind))
    .map(e=>observation(e.kind,e.id,e.title,e.updatedAt,e.body)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||b.id-a.id).slice(0,100);
  const baseline=(await records<Baseline>('research-baseline')).find(r=>r.payload.symbol===symbol);
  return {symbol,version:baseline?.version??0,since:baseline?.payload.seenAt??null,entries,
    token:digest(entries),changes:baseline?changesSince(baseline.payload.entries,entries):[],
    coverage:'Latest 100 retained opportunity, thesis, valuation, filing, earnings and price-trigger records per company. Missing records may have been deleted or aged out. Text previews are limited to 1200 characters; hashes cover full content. Viewing does not mark changes as read.'};
}
researchWorkflowRouter.get('/changes/:symbol',asyncRoute(async(req,res)=>{
  try{res.json(await db.transaction(()=>changePreview(symbolParam(req.params.symbol)))());}catch(e){res.status(400).json({error:errorText(e)});}
}));
researchWorkflowRouter.post('/changes/:symbol/seen',asyncRoute(async(req,res)=>{
  try{const symbol=symbolParam(req.params.symbol),p=z.object({version,token:z.string().length(64)}).parse(req.body);
    await db.transaction(async()=>{
      const preview=await changePreview(symbol);
      if(preview.version!==p.version||preview.token!==p.token)throw new Error('Research changed. Refresh and review before marking it read.');
      const all=await records<Baseline>('research-baseline'),prior=all.find(r=>r.payload.symbol===symbol),seenAt=new Date().toISOString();
      const payload={symbol,seenAt,entries:preview.entries};
      if(prior)await updateRecord('research-baseline',prior.id,p.version,payload);
      else {if(all.length>=100)throw new Error('Up to 100 company baselines.');await addRecord('research-baseline',payload,symbol);}
      if(preview.changes.length){await addRecord('research-change-log',{symbol,seenAt,since:preview.since,changes:preview.changes});
        for(const row of (await records('research-change-log')).slice(50))await removeRecord('research-change-log',row.id);}
    })();res.json({ok:true});
  }catch(e){res.status(e instanceof z.ZodError?400:409).json({error:errorText(e)});}
}));
researchWorkflowRouter.get('/weekly',asyncRoute(async(req,res)=>{
  try{const symbols=z.array(symbolSchema).max(200).parse(typeof req.query.symbols==='string'?req.query.symbols.split(',').filter(Boolean):[]);
    const since=new Date(Date.now()-7*86400000).toISOString();
    const reports=(await records<{symbol:string;seenAt:string}>('research-change-log')).filter(r=>r.payload.seenAt>=since&&(!symbols.length||symbols.includes(r.payload.symbol)));
    res.json({since,reports,coverage:'Reviewed changes captured in the last seven days, from the latest 50 retained change batches. This is not a complete market-event history.'});
  }catch(e){res.status(400).json({error:errorText(e)});}
}));

type Scorecard=Expectation&{capturedAt:string;timing:string;thesis:unknown;analysis:ReturnType<typeof evaluateExpectations>|null};
researchWorkflowRouter.get('/expectations/:symbol',asyncRoute(async(req,res)=>{
  try{const symbol=symbolParam(req.params.symbol);res.json((await records<Scorecard>('earnings-expectation')).filter(r=>r.payload.symbol===symbol));}
  catch(e){res.status(400).json({error:errorText(e)});}
}));
researchWorkflowRouter.post('/expectations',asyncRoute(async(req,res)=>{
  try{const input=expectationInput.parse(req.body),row=await db.transaction(async()=>{
    if((await records('earnings-expectation')).length>=100)throw new Error('Up to 100 expectation scorecards.');
    const thesis=await linked('thesis',input.thesisId,input.symbol),now=new Date();
    const id=await addRecord('earnings-expectation',{...input,thesis,capturedAt:now.toISOString(),timing:input.eventDate>now.toISOString().slice(0,10)?'prospective':'retrospective',analysis:null});
    return (await records<Scorecard>('earnings-expectation')).find(r=>r.id===id)!;
  })();res.status(201).json(row);}catch(e){res.status(400).json({error:errorText(e)});}
}));
researchWorkflowRouter.post('/expectations/:id/refresh',asyncRoute(async(req,res)=>{
  try{const expected=version.parse(req.body.version),row=(await records<Scorecard>('earnings-expectation')).find(r=>r.id===Number(req.params.id));
    if(!row||row.version!==expected)throw new Error('Scorecard changed. Reload before refreshing.');
    if(row.payload.eventDate>=new Date().toISOString().slice(0,10))throw new Error('Refresh actuals after the event UTC date completes.');
    const data=await fundamentals(row.payload.symbol,row.payload.frequency),analysis=evaluateExpectations(row.payload,data);
    await db.transaction(async()=>{
      const current=(await records<Scorecard>('earnings-expectation')).find(r=>r.id===row.id);
      if(!current||current.version!==expected)throw new Error('Scorecard changed during refresh. Reload before retrying.');
      if(current.payload.analysis){await addRecord(`expectation-history:${row.id}`,current.payload.analysis);
        for(const old of (await records(`expectation-history:${row.id}`)).slice(10))await removeRecord(`expectation-history:${row.id}`,old.id);}
      await updateRecord('earnings-expectation',row.id,expected,{...current.payload,analysis});
    })();res.json(analysis);
  }catch(e){res.status(409).json({error:errorText(e)});}
}));
researchWorkflowRouter.get('/expectations/:id/history',asyncRoute(async(req,res)=>res.json(await records(`expectation-history:${Number(req.params.id)}`))));
researchWorkflowRouter.delete('/expectations/:id',asyncRoute(async(req,res)=>{
  try{const expected=version.parse(Number(req.query.version));await db.transaction(async()=>{
    const row=(await records('earnings-expectation')).find(r=>r.id===Number(req.params.id));
    if(!row||row.version!==expected)throw new Error('Scorecard changed. Reload before deleting.');
    for(const old of await records(`expectation-history:${row.id}`))await removeRecord(`expectation-history:${row.id}`,old.id);
    await removeRecord('earnings-expectation',row.id);
  })();res.json({ok:true});}catch(e){res.status(409).json({error:errorText(e)});}
}));
