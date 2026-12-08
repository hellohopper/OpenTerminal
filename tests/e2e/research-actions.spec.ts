import {test,expect,type Page,type Locator} from '@playwright/test';
import {signIn,blank} from './helpers';
const headers={origin:'http://127.0.0.1:3100'};
async function post(page:Page,path:string,data:unknown){const r=await page.request.post(path,{headers,data});expect(r.ok(),await r.text()).toBe(true);return r.json();}
async function choose(dialog:Locator,name:string){await expect(dialog).toBeVisible();const button=dialog.getByRole('button',{name,exact:true}).first();if(!await button.isVisible())await dialog.locator('nav summary').click();await button.click();}
async function openInbox(page:Page){await page.getByRole('button',{name:'Research inbox',exact:true}).click();const d=page.getByRole('dialog',{name:'Research inbox',exact:true});await expect(d).toBeVisible();return d;}
const capture=(symbol:string|null,title:string)=>({captureId:crypto.randomUUID(),symbol,title,url:'https://example.com/evidence',excerpt:'Original source excerpt',note:'Thought from the phone',capturedAt:new Date().toISOString()});

test('opportunity due dates and matching prices become actionable TODAY tasks',async({page})=>{
 await signIn(page);const quotes=await(await page.request.get('/api/quotes?symbols=RTAKE')).json();const q=quotes.find((q:any)=>q.symbol==='RTAKE');expect(q.price).toBeGreaterThan(0);
 const card=await post(page,'/api/research-workflow/opportunities',{symbol:'RTAKE',version:0,recordId:null,status:'price',reason:'Action task fixture',catalyst:'',reviewDate:'2020-01-01',currency:q.currency,buyLow:q.price-1,buyHigh:q.price+1,thesisId:null,valuationId:null});
 const result=await(await page.request.get('/api/today?symbols=RTAKE')).json();expect(result.tasks.some((t:any)=>t.key===`opportunity:${card.id}:1:price`)).toBe(true);
 await blank(page,'Opportunity tasks');await page.getByRole('button',{name:'TODAY',exact:true}).click();const task=page.locator('article').filter({hasText:'RTAKE · review'});await expect(task).toBeVisible();await task.getByRole('button',{name:'Snooze 1 hour',exact:true}).click();await expect(task).toHaveCount(0);await page.getByLabel('Today task filter').selectOption('snoozed');await task.getByRole('button',{name:'Complete',exact:true}).click();await page.getByLabel('Today task filter').selectOption('done');await task.getByRole('button',{name:'Open source',exact:true}).click();const dialog=page.getByRole('dialog',{name:'RTAKE research',exact:true});await expect(dialog.getByLabel('Why I am watching')).toHaveValue('Action task fixture');
});

test('freezes decisions, includes evidence and finishes a review cycle without modifying the decision',async({page})=>{
 await signIn(page);const thesis=await post(page,'/api/theses',{symbol:'DLOG',title:'Decision evidence',rationale:'Cash flow evidence',metrics:'',catalysts:'',invalidation:'',reviewDate:'2020-01-01',status:'active'});
 await page.goto('/?research=DLOG');const d=page.getByRole('dialog',{name:'DLOG research',exact:true});await choose(d,'Decisions');await d.getByLabel('Decision',{exact:true}).selectOption('wait');await d.getByLabel('Decision reason',{exact:true}).fill('Wait for a stronger balance sheet');await d.getByLabel('Review decision on',{exact:true}).fill('2020-01-01');await d.getByLabel('Linked thesis',{exact:true}).selectOption(String(thesis.id));await d.getByRole('button',{name:'Freeze decision',exact:true}).click();const card=d.locator('article').filter({hasText:'Wait for a stronger balance sheet'});await expect(card).toBeVisible();await card.getByText('Frozen research evidence',{exact:true}).click();await expect(card.locator('pre')).toContainText('Cash flow evidence');
 let tasks=await(await page.request.get('/api/today?symbols=DLOG')).json();expect(tasks.tasks.some((t:any)=>t.record?.kind==='decision')).toBe(true);
 await card.getByLabel('Decision review note',{exact:true}).fill('Evidence improved; review complete');await card.getByRole('button',{name:'Append decision review',exact:true}).click();await expect(card.locator('blockquote')).toContainText('Evidence improved; review complete');await expect(card).toContainText('Wait for a stronger balance sheet');tasks=await(await page.request.get('/api/today?symbols=DLOG')).json();expect(tasks.tasks.some((t:any)=>t.record?.kind==='decision')).toBe(false);
});

test('keeps offline browser drafts and retries a lost upload response without duplicating server records',async({page})=>{
 await signIn(page);let d=await openInbox(page);await d.getByLabel('Capture title',{exact:true}).fill('Durable mobile capture');await d.getByLabel('Related symbol (optional)',{exact:true}).fill('INBX');await d.getByLabel('Source link',{exact:true}).fill('https://example.com/research');await d.getByLabel('My thought',{exact:true}).fill('Keep my offline idea');await page.context().setOffline(true);await d.getByRole('button',{name:'Upload to research inbox',exact:true}).click();await expect(d.getByRole('alert')).toBeVisible();await expect(d.getByLabel('My thought',{exact:true})).toHaveValue('Keep my offline idea');await page.context().setOffline(false);await page.reload();d=await openInbox(page);await expect(d.getByLabel('Capture title',{exact:true})).toHaveValue('Durable mobile capture');
 await page.route('**/api/research-actions/inbox',async route=>{if(route.request().method()==='POST'){await route.fetch();await route.abort('failed');}else await route.continue();});await d.getByRole('button',{name:'Upload to research inbox',exact:true}).click();await expect(d.getByRole('alert')).toBeVisible();await page.unroute('**/api/research-actions/inbox');await d.getByRole('button',{name:'Upload to research inbox',exact:true}).click();await expect(d.getByLabel('Capture title',{exact:true})).toHaveValue('');const rows=await(await page.request.get('/api/research-actions/inbox?symbol=INBX')).json();expect(rows).toHaveLength(1);
 const item=d.locator('article').filter({hasText:'Durable mobile capture'});await item.getByText('Organize this item',{exact:true}).click();await item.getByRole('button',{name:'Create record and archive',exact:true}).click();await expect(item).toHaveCount(0);await d.getByLabel('Inbox filter').selectOption('archived');await expect(item.getByRole('button',{name:'Open organized record'})).toBeVisible();const journal=await(await page.request.get('/api/journal?symbol=INBX')).json();expect(journal.entries).toHaveLength(1);expect(journal.entries[0].body).toContain('https://example.com/research');expect(journal.entries[0].body).toContain('Keep my offline idea');
});

test('organizing a remotely changed inbox item preserves choices and requires the reviewed version',async({page})=>{
 await signIn(page);const row=await post(page,'/api/research-actions/inbox',capture('CNEW','Conflict capture'));const d=await openInbox(page),item=d.locator('article').filter({hasText:'Conflict capture'});await item.getByText('Organize this item',{exact:true}).click();await item.getByLabel('Organize as').selectOption('opportunity');await item.getByLabel('Opportunity reason preview').fill('Reviewed opportunity rationale');await post(page,`/api/research-actions/inbox/${row.id}/state`,{version:1,status:'inbox'});await item.getByRole('button',{name:'Create record and archive',exact:true}).click();await expect(item.getByRole('alert')).toContainText('Inbox item changed');await d.getByRole('button',{name:'Reload inbox',exact:true}).click();await expect(item.getByLabel('Opportunity reason preview')).toHaveValue('Reviewed opportunity rationale');page.once('dialog',dialog=>dialog.accept());await item.getByRole('button',{name:'Use reviewed inbox version',exact:true}).click();await item.getByRole('button',{name:'Create record and archive',exact:true}).click();await expect(item).toHaveCount(0);
 const cards=await(await page.request.get('/api/research-workflow/opportunities')).json();expect(cards.find((r:any)=>r.payload.symbol==='CNEW').payload.reason).toBe('Reviewed opportunity rationale');
});

test('Chinese mobile inbox fits its viewport and source links open archived captures',async({page})=>{
 await signIn(page);const row=await post(page,'/api/research-actions/inbox',capture('MOBI','手机研究资料'));await post(page,`/api/research-actions/inbox/${row.id}/state`,{version:1,status:'archived'});
 await page.evaluate(()=>{const key='openterminal-display',value=JSON.parse(localStorage.getItem(key)!);value.state.language='zh';localStorage.setItem(key,JSON.stringify(value));});await page.setViewportSize({width:390,height:844});await page.goto(`/?research=MOBI&recordKind=research-inbox&recordId=${row.id}`);const d=page.getByRole('dialog',{name:'MOBI research',exact:true});await expect(d.getByText('手机研究资料 · MOBI',{exact:true})).toBeVisible();await expect(d.getByRole('button',{name:'上传到研究收件箱',exact:true})).toBeVisible();expect(await d.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);await page.screenshot({path:test.info().outputPath('mobile-inbox.png')});
});

test('research action endpoints require authorization and reject foreign-origin mutations',async({page,request})=>{
 expect((await request.get('/api/research-actions/inbox')).status()).toBe(401);await signIn(page);expect((await page.request.post('/api/research-actions/decisions',{headers:{origin:'https://foreign.example'},data:{}})).status()).toBe(403);
});

test('a paired phone can upload a capture for a separate browser session to organize', async ({page, request}) => {
  await signIn(page);
  const pairing = await request.post('/api/mobile/session', {
    headers,
    data: {password: 'fixture owner password', name: 'Inbox phone'},
  });
  expect(pairing.status()).toBe(201);
  const credential = await pairing.json();
  const phoneHeaders = {...headers, authorization: `Bearer ${credential.token}`};
  const upload = await request.post('/api/research-actions/inbox', {
    headers: phoneHeaders,
    data: capture('PHON', 'From the paired phone'),
  });
  expect(upload.ok()).toBe(true);
  const row = await upload.json();

  await page.context().clearCookies();
  await page.goto('/?inbox=1');
  await page.getByLabel('Terminal password').fill('fixture owner password');
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  const inbox = page.getByRole('dialog', {name: 'Research inbox', exact: true});
  const item = inbox.locator('article').filter({hasText: 'From the paired phone'});
  await item.getByText('Organize this item', {exact: true}).click();
  await item.getByRole('button', {name: 'Create record and archive', exact: true}).click();
  await expect(item).toHaveCount(0);
  const saved = await request.get('/api/research-actions/inbox?symbol=PHON', {headers: phoneHeaders});
  expect(saved.ok()).toBe(true);
  expect(await saved.json()).toMatchObject([{id: row.id, payload: {status: 'archived', conversion: {kind: 'journal'}}}]);
});
