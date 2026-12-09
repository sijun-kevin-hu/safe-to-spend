const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {fixture}=require('./onboarding.cjs');
const {planSchema}=require('../../backend/dist/schemas/plan');
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
const field=(p,name)=>p.getByRole('textbox',{name,exact:true});
async function saved(f){const count=f.confirmedSaves();await f.page.waitForFunction(()=>true);const until=Date.now()+15000;while(f.confirmedSaves()===count&&Date.now()<until)await f.page.waitForTimeout(25);assert.ok(f.confirmedSaves()>count);await f.page.getByText('All changes saved automatically.',{exact:true}).filter({visible:true}).first().waitFor();}
const tab=(p,name)=>p.getByText(name,{exact:true}).first().click();
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'chrome'});
 try{for(const mode of ['balance','purchases']){
  const f=await fixture(browser,{balance:1000,balanceUpdatedAt:new Date().toISOString(),trackingPreference:mode,payPeriod:{frequency:'monthly',nextPayday:'2099-01-20'},billItems:[{id:'phone',name:'Reflected phone',amount:20,dueDate:'2026-12-10'}]},false,{validatePlan:p=>planSchema.parse(p)}),p=f.page;
  try{
   await tab(p,'Plan');await click(p,'Open Upcoming bills');await click(p,'Mark paid');await click(p,'Already reflected in my balance');await saved(f);
   assert.equal(f.stored().balance,1000);assert.equal(f.stored().billItems.length,0);assert.equal(f.stored().purchases.length,0);
   await click(p,'‹ Back to Plan');await click(p,'Open Savings');
   await click(p,'Amount');await field(p,'Savings per income').fill('10');await click(p,'Save settings');await saved(f);
   await tab(p,'Home');if(mode==='balance')await click(p,'Log activity');await click(p,'Income');await field(p,'Income amount').fill('100');await click(p,'Add income');await p.getByText('Income logged · $100.00',{exact:true}).waitFor();
   assert.equal(f.stored().savingsTracker.incomeTargets[0].amount,10);
   await tab(p,'Plan');if(await p.getByRole('button',{name:'Open Savings',exact:true}).count())await click(p,'Open Savings');await click(p,'Add savings');await field(p,'Savings contribution').fill('3');await click(p,'Record savings');await saved(f);assert.equal(f.stored().balance,1097);
   await tab(p,'Activity');await p.getByRole('button',{name:/^Moved to savings,/}).click();await field(p,'Activity amount').fill('5');await click(p,'Save changes');await p.getByText('Activity updated',{exact:true}).waitFor();
   assert.equal(f.stored().balance,1095);assert.equal(f.stored().savingsTracker.current,5);assert.equal(f.stored().savingsTracker.contributions[0].allocations[0].amount,5);
   await tab(p,'Home');if(mode==='purchases')await click(p,'Savings · $5.00 to set aside →');await click(p,'More options');await click(p,'Balance already includes this');await saved(f);assert.equal(f.stored().balance,1095);assert.equal(f.stored().savingsTracker.current,10);
   if(mode==='balance')await click(p,'Log activity');await click(p,'Income');await field(p,'Income amount').fill('100');await click(p,'Add income');await p.getByText('Income logged · $100.00',{exact:true}).waitFor();
   if(mode==='purchases')await click(p,'Savings · $10.00 to set aside →');await click(p,'More options');await click(p,'Skip this set-aside');await saved(f);assert.equal(f.stored().balance,1195);assert.equal(f.stored().savingsTracker.current,10);assert.equal(f.stored().savingsTracker.incomeTargets.at(-1).dismissed,true);
   await p.reload();await p.getByRole('button',{name:'How is this calculated?',exact:true}).waitFor();assert.equal(await p.getByRole('heading',{name:'To set aside',exact:true}).count(),0);assert.deepEqual(f.errors,[]);
   console.log(`PASS ${mode}: reflected bill, fixed income target, partial savings, upward correction, reflected set-aside, skip, reload`);
  }finally{await f.context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
