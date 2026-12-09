// Local web export only; all remote API requests use intercepted synthetic data.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {fixture} = require('./onboarding.cjs');
const {planSchema} = require('../../backend/dist/schemas/plan.js');
const click = (p,name) => { if(p.testFixture) confirmed.set(p.testFixture,p.testFixture.confirmedSaves()); return p.getByRole('button',{name,exact:true}).click(); };
const field = (p,name) => p.getByRole('textbox',{name,exact:true});
const tab = (p,name) => p.getByText(name,{exact:true}).first().click();
const confirmed = new WeakMap();
async function saved(f) {
 const until=Date.now()+15000;
 while(Date.now()<until) {
  if(await f.page.getByText('All changes saved automatically.',{exact:true}).filter({visible:true}).count() && f.confirmedSaves()>(confirmed.get(f) ?? 0)) { confirmed.set(f,f.confirmedSaves()); return; }
  await f.page.waitForTimeout(50);
 }
 throw Error('Save did not finish');
}
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try {for (const mode of ['balance','purchases']) {
  const f=await fixture(browser,{
   balance:1000,balanceUpdatedAt:new Date().toISOString(),trackingPreference:mode,
   payPeriod:{frequency:'monthly',nextPayday:'2099-01-20'},
   savingsTracker:{goal:500,current:500,contributions:[],version:2,incomeRule:null,incomeTargets:[]}
  },false,{validatePlan:p=>planSchema.parse(p)}),p=f.page;
  p.testFixture=f;
  try {
   await tab(p,'Plan'); await click(p,'Open Savings');
   await p.waitForTimeout(800); assert.equal(f.writes.length,0);
   assert.equal(await field(p,'Savings goal').count(),0);
   assert.equal(await field(p,'Current savings').count(),0);
   await click(p,'View savings history'); await p.getByText('Your recorded savings will appear here.',{exact:true}).waitFor();
   await click(p,'Hide savings history');
   await click(p,'Add savings'); await click(p,'Record savings');
   await p.getByRole('alert').filter({hasText:'Enter an amount'}).waitFor();
   assert.equal(f.writes.length,0);
   await field(p,'Savings contribution').fill('25'); await click(p,'Already included in my balance');
   await p.getByText('Your spending balance will stay the same.',{exact:true}).waitFor();
   await click(p,'Record savings'); await saved(f);
   await p.getByRole('button',{name:'Add savings',exact:true}).waitFor();
   assert.equal(f.stored().balance,1000); assert.equal(f.stored().savingsTracker.current,525);
   await click(p,'Edit saved total'); await field(p,'Current savings').fill('600'); await click(p,'Update total'); await saved(f);
   assert.equal(f.stored().balance,1000); assert.equal(f.stored().savingsTracker.current,600);
   await click(p,'Percent'); await field(p,'Savings percentage per income').fill('101'); await click(p,'Save settings');
   await p.getByRole('alert').filter({hasText:'up to 100'}).waitFor();
   await field(p,'Savings percentage per income').fill('10');
   await p.getByText('Set aside $100.00 for savings.',{exact:true}).waitFor();
   await click(p,'Amount'); assert.equal(await field(p,'Savings per income').inputValue(),'');
   await field(p,'Savings per income').fill('25');
   await click(p,'Percent'); assert.equal(Number(await field(p,'Savings percentage per income').inputValue()),10);
   await click(p,'Save settings'); await saved(f);
   assert.deepEqual(f.stored().savingsTracker.incomeRule,{kind:'percentage',value:10});
   for (const width of [320,390,1280]) {
    await p.setViewportSize({width,height:844});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await p.evaluate(()=>document.querySelectorAll('*').forEach(el=>{if(el.scrollTop)el.scrollTop=0}));
    await p.screenshot({path:`/private/tmp/sts-simple-savings-${mode}-${width}.png`,fullPage:true});
   }
   await p.setViewportSize({width:390,height:844});
   await tab(p,'Home'); if(mode==='balance')await click(p,'Log activity');
   await click(p,'Income'); await field(p,'Income amount').fill('100'); await click(p,'Add income');
   await p.getByText('Income logged · $100.00',{exact:true}).waitFor();
   assert.equal(f.stored().savingsTracker.incomeTargets[0].amount,10,'retired goal must not cap new income');
   await tab(p,'Plan'); if(await p.getByRole('button',{name:'Open Savings',exact:true}).count())await click(p,'Open Savings');
   await click(p,'Off'); await click(p,'Save settings'); await saved(f);
   assert.equal(f.stored().savingsTracker.incomeRule,null); assert.equal(f.stored().savingsTracker.incomeTargets.length,1);
   const snapshot=structuredClone(f.stored()); await p.reload(); await p.getByRole('button',{name:'Open Savings',exact:true}).waitFor();
   await click(p,'Open Savings'); await p.waitForTimeout(800); assert.deepEqual(f.stored(),snapshot); assert.deepEqual(f.errors,[]);
   console.log(`PASS ${mode}: no goal fields/mount writes, history empty state, amount validation, reflected transfer, total correction, percentage validation/example, separate drafts, legacy goal retired, Off preserves targets, reload, 320/390/1280px`);
  } catch(e) {console.error((await p.locator('body').innerText()).slice(-4000));throw e;} finally {await f.context.close();}
 }} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
