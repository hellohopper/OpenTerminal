import {test,expect,type Page,type Locator} from '@playwright/test';
import {signIn,blank} from './helpers';
const headers={origin:'http://127.0.0.1:3100'};
async function open(page:Page,symbol='AAPL',target='') {
 await page.goto(`/?research=${symbol}${target}`);
 const dialog=page.getByRole('dialog',{name:`${symbol} research`,exact:true});await expect(dialog).toBeVisible();return dialog;
}
async function choose(dialog:Locator,name:string){const button=dialog.getByRole('button',{name,exact:true}).first();if(!await button.isVisible())await dialog.locator('nav summary').click();await button.click();}
const rows=async(page:Page)=>{const r=await page.request.get('/api/research-workflow/opportunities');expect(r.ok()).toBe(true);return r.json();};
test('shared opportunities preserve edits, detect conflicts, reload the server and feed reviewed weekly changes',async({page})=>{
 await signIn(page);const dialog=await open(page);
 await choose(dialog,'Changes');await dialog.getByRole('button',{name:'Start tracking changes',exact:true}).click();await expect(dialog.getByText('Research baseline saved.',{exact:true})).toBeVisible();
 await choose(dialog,'Opportunity');await dialog.getByLabel('Why I am watching').fill('Cash generation');await dialog.getByLabel('Buy range low',{exact:true}).fill('100');await dialog.getByLabel('Buy range high',{exact:true}).fill('120');await dialog.getByLabel('Review on',{exact:true}).fill('2026-12-31');await dialog.getByLabel('Research status',{exact:true}).selectOption('price');await dialog.getByRole('button',{name:'Save opportunity',exact:true}).click();await expect(dialog.getByText('Opportunity saved.',{exact:true})).toBeVisible();
 await dialog.getByLabel('Why I am watching').fill('Keep this unsaved draft');await choose(dialog,'Changes');await expect(dialog.getByText('Added',{exact:false})).toBeVisible();await dialog.getByRole('button',{name:'Mark reviewed changes as read',exact:true}).click();await expect(dialog.getByText('No changes in retained research.',{exact:true})).toBeVisible();
 await choose(dialog,'Opportunity');await expect(dialog.getByLabel('Why I am watching')).toHaveValue('Keep this unsaved draft');
 const row=(await rows(page)).find((r:any)=>r.payload.symbol==='AAPL');const write=await page.request.post('/api/research-workflow/opportunities',{headers,data:{...row.payload,version:row.version,recordId:row.id,reason:'Updated on phone'}});expect(write.ok()).toBe(true);
 await dialog.getByRole('button',{name:'Save opportunity',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('Opportunity changed.');await expect(dialog.getByLabel('Why I am watching')).toHaveValue('Keep this unsaved draft');
 page.once('dialog',d=>d.accept());await dialog.getByRole('button',{name:'Reload saved card',exact:true}).click();await expect(dialog.getByLabel('Why I am watching')).toHaveValue('Updated on phone');
 await choose(dialog,'Changes');await dialog.getByRole('button',{name:'Refresh changes',exact:true}).click();await expect(dialog.getByText('Changed',{exact:true})).toBeVisible();await dialog.getByText('Before / after',{exact:true}).click();await expect(dialog.locator('pre').filter({hasText:'Updated on phone'})).toBeVisible();await dialog.getByRole('button',{name:'Mark reviewed changes as read',exact:true}).click();await expect(dialog.getByText('No changes in retained research.',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'Close research',exact:true}).click();await blank(page,'Research workflow');await page.getByRole('button',{name:'WATCHLIST',exact:true}).click();await page.getByText('Opportunity checklist',{exact:true}).click();await page.getByRole('button',{name:'Load reviewed changes this week',exact:true}).click();await expect(page.getByRole('button',{name:'Export weekly review',exact:true})).toBeVisible();const download=page.waitForEvent('download');await page.getByRole('button',{name:'Export weekly review',exact:true}).click();expect((await download).suggestedFilename()).toBe('research-weekly.txt');
});
test('freezes fiscal predictions, handles unavailable matching periods and keeps actuals history',async({page})=>{
 await signIn(page);const dialog=await open(page,'MSFT');await choose(dialog,'Expectations');
 await dialog.getByLabel('Expected release date',{exact:true}).fill('2020-05-01');await dialog.getByLabel('Fiscal period start',{exact:true}).fill('2020-01-01');await dialog.getByLabel('Fiscal period end',{exact:true}).fill('2020-03-31');await dialog.getByLabel('Revenue (USD) minimum',{exact:true}).fill('1000');await dialog.getByLabel('Revenue (USD) maximum',{exact:true}).fill('2000');await dialog.getByLabel('Prediction rationale',{exact:true}).fill('Frozen test rationale');await dialog.getByRole('button',{name:'Capture immutable expectations',exact:true}).click();
 const card=dialog.locator('article').filter({hasText:'Frozen test rationale'});await expect(card).toBeVisible();await expect(card).toContainText('Retrospective capture');await card.getByRole('button',{name:'Compare with SEC actuals',exact:true}).click();await expect(card).toContainText('Data unavailable');await card.getByRole('button',{name:'Compare with SEC actuals',exact:true}).click();await card.getByText('Previous actuals snapshots',{exact:true}).click();await expect(card.getByText('Actuals and filing sources',{exact:false})).toHaveCount(2);
 const cards=await(await page.request.get('/api/research-workflow/expectations/MSFT')).json();expect(cards[0].payload.expectations).toEqual([{metric:'revenue',low:1000,high:2000}]);expect(cards[0].version).toBe(3);
 page.once('dialog',d=>d.accept());await card.getByRole('button',{name:'Delete scorecard',exact:true}).click();await expect(card).toHaveCount(0);
});
test('direct opportunity links retain drafts across tabs and the Chinese mobile editor fits its viewport',async({page})=>{
 await signIn(page);await page.setViewportSize({width:390,height:844});const dialog=await open(page,'IBM','&recordKind=opportunity&recordId=1');
 await dialog.getByLabel('Why I am watching').fill('Draft from deep link');await choose(dialog,'Changes');await choose(dialog,'Opportunity');await expect(dialog.getByLabel('Why I am watching')).toHaveValue('Draft from deep link');
 expect(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);await dialog.getByRole('button',{name:'Save opportunity',exact:true}).click();await expect(dialog.getByText('Opportunity saved.',{exact:true})).toBeVisible();
 await page.evaluate(()=>{const key='openterminal-display';const value=JSON.parse(localStorage.getItem(key)!);value.state.language='zh';localStorage.setItem(key,JSON.stringify(value));});await page.reload();await expect(page.getByRole('button',{name:'保存机会卡',exact:true})).toBeVisible();await expect(page.getByLabel('关注理由')).toHaveValue('Draft from deep link');await page.screenshot({path:test.info().outputPath('mobile-opportunity.png')});
});
test('new workflow routes retain API and browser mutation authentication',async({page,request})=>{
 expect((await request.get('/api/research-workflow/opportunities')).status()).toBe(401);await signIn(page);
 const r=await page.request.post('/api/research-workflow/opportunities',{headers:{origin:'https://untrusted.example'},data:{}});expect(r.status()).toBe(403);
});
