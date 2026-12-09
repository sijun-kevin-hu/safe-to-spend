const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { readSavingsTracker } = require('../dist/lib/savings-tracker');
const time = '2026-11-15T12:00:00.000Z';
const tracker = {goal:1000,current:100,contributions:[{id:'manual',amount:25,createdAt:time}]};
const row = {pay_period:null,balance:900,savings_goal:250,savings_amount:250,savings_percentage:null,bill_items:[],balance_updated_at:time,purchases:[],activity_revision:0};
function fixture({missing=false,storedTracker=tracker,planRow=row,failure=null}={}) {
 const writes=[];
 const client={from(table){return {select(fields){return {eq(){return {async maybeSingle(){
  if(table==='profiles')return {data:{tracking_preference:'purchases'},error:null};
  if(fields==='savings_tracker')return missing ? {data:null,error:{code:'42703',message:'column savings_tracker does not exist'}} : {data:{savings_tracker:storedTracker},error:failure};
  if(fields.includes('savings_income_percentage'))return {data:{savings_income_percentage:null,income_savings_reserved:0,savings_income_amount:null},error:null};
  return {data:planRow,error:null};
 }}}};},async upsert(data){writes.push({table,data});return {error:null};}};}};
 const routes={};
 const app={use(){},get(path,...handlers){routes[`GET ${path}`]=handlers.at(-1);},put(path,...handlers){routes[`PUT ${path}`]=handlers.at(-1);},listen(){}};
 const express=()=>app;express.json=()=>()=>{};
 function load(file) {
  const output = {};
  const filename = require('node:path').resolve('dist', file);
  new Function('require', 'exports', fs.readFileSync(filename, 'utf8'))(name => {
   if (name === 'express') return express;
   if (name.endsWith('/middleware/require-auth')) return { requireAuth() {} };
   if (name.endsWith('/middleware/cors')) return { allowCrossOrigin() {} };
   if (name.startsWith('./routes/')) return load(name + '.js');
   return require(require('node:path').resolve(require('node:path').dirname(filename), name));
  }, output);
  return output;
 }
 load('server.js');
 async function request(method,body,version) {
  const res={locals:{user:{id:'preview'},supabase:client},code:200,status(value){this.code=value;return this;},json(value){this.body=value;}};
  await routes[`${method} /plan`]({body,headers: version ? {"x-plan-version": version} : {}},res);
  return res;
 }
 return {client,writes,request};
}
const input=()=>({balance:900,balanceUpdatedAt:time,trackingPreference:'purchases',purchases:[],billItems:[],savingsAmount:250,savingsPercentage:null,savingsIncomePercentage:null,savingsIncomeAmount:null,incomeSavingsReserved:0,savingsTracker:tracker});
test('tracker storage handles missing migration and surfaces unrelated errors',async()=>{
 const missing=fixture({missing:true});
 assert.equal((await readSavingsTracker(missing.client,'preview')).supported,false);
 assert.equal((await missing.request('GET')).code,200);
 const failure={code:'42501',message:'permission denied'};
 assert.equal((await readSavingsTracker(fixture({failure}).client,'preview')).error,failure);
});
test('GET preserves tracker and legacy data but returns zero reserves and retires old capabilities',async()=>{
 const f=fixture(),res=await f.request('GET');
 assert.equal(res.code,200);assert.deepEqual(res.body.savingsTracker,tracker);
 assert.equal(res.body.savingsAmount,250);assert.equal(res.body.balance,900);
 assert.equal(res.body.savingsReserved,0);assert.equal(res.body.supportsSavingsTracker,true);
 assert.equal(res.body.supportsIncomeSavings,false);assert.equal(res.body.supportsSavingsTasks,false);
 assert.deepEqual(f.writes,[],'GET never rewrites user data');
});
test('only completed transfers seed savings, without changing historical balances',async()=>{
 const income={id:'income',kind:'income',amount:200,createdAt:time,savingsAllocated:50,savingsSavedAt:time,balanceBefore:750,balanceAfter:950};
 const transfer={id:'saved-income',kind:'savings_transfer',amount:50,createdAt:time,savingsSourceId:'income',balanceBefore:950,balanceAfter:900};
 const f=fixture({storedTracker:null,planRow:{...row,purchases:[transfer,income]}});
 const result=(await f.request('GET')).body;
 assert.deepEqual(result.savingsTracker,{goal:null,current:50,contributions:[]});
 assert.deepEqual(result.purchases,[transfer,income]);assert.equal(result.balance,900);assert.deepEqual(f.writes,[]);
});
test('empty accounts start without automatic settings, target or contributions',async()=>{
 const result=(await fixture({planRow:null,storedTracker:null}).request('GET')).body;
 assert.deepEqual(result.savingsTracker,{goal:null,current:0,contributions:[]});
 assert.equal(result.savingsIncomePercentage,null);assert.equal(result.savingsReserved,0);
});
test('PUT stores manual savings separately and preserves legacy savings_goal',async()=>{
 const f=fixture(),sent=input();
 sent.savingsTracker={...tracker,current:125,contributions:[{id:'new',amount:25,createdAt:time},...tracker.contributions]};
 const result=await f.request('PUT',sent);
 assert.equal(result.code,200);assert.deepEqual(result.body.savingsTracker,sent.savingsTracker);
 assert.equal(result.body.balance,900);assert.equal(result.body.savingsReserved,0);
 const saved=f.writes.find(w=>w.table==='plans').data;
 assert.deepEqual(saved.savings_tracker,sent.savingsTracker);assert.equal(saved.balance,900);
 assert.equal(saved.savings_amount,250);assert.equal('savings_goal' in saved,false);assert.deepEqual(saved.purchases,[]);
});
test('old clients cannot overwrite a tracker; missing storage cannot silently discard it',async()=>{
 const sent=input();delete sent.savingsTracker;
 const f=fixture();assert.equal((await f.request('PUT',sent)).code,409);assert.deepEqual(f.writes,[]);
 const old=fixture({missing:true});assert.equal((await old.request('PUT',input())).code,503);assert.deepEqual(old.writes,[]);
});

const movementTracker = {version:2,goal:500,current:50,contributions:[],incomeRule:{kind:'percentage',value:10},incomeTargets:[{id:'target',incomeId:'income',amount:10,createdAt:time,rule:{kind:'percentage',value:10},limit:450}]};
const movementRow = {...row,balance:1100,purchases:[{id:'income',kind:'income',amount:100,createdAt:time,balanceBefore:1000,balanceAfter:1100}]};
test('v2 plans require capable clients and derive pending savings on GET without changing stored money',async()=>{
 const f=fixture({storedTracker:movementTracker,planRow:movementRow});
 assert.equal((await f.request('GET')).code,409);
 const result=await f.request('GET',undefined,'2');
 assert.equal(result.code,200); assert.equal(result.body.balance,1100);assert.equal(result.body.savingsReserved,10);
 assert.equal(result.body.supportsMoneyMovements,true);assert.deepEqual(result.body.savingsTracker,movementTracker);assert.deepEqual(f.writes,[]);
});
test('v2 PUT confirms complete metadata and refuses older snapshots before writing',async()=>{
 const f=fixture({storedTracker:movementTracker,planRow:movementRow});
 const sent={...input(),balance:1100,purchases:movementRow.purchases,savingsTracker:movementTracker,moneyMovementVersion:2};
 assert.equal((await f.request('PUT',sent)).code,409);
 assert.equal((await f.request('PUT',{...sent,moneyMovementVersion:undefined},'2')).code,409);
 assert.equal((await f.request('PUT',input(),'2')).code,409); assert.deepEqual(f.writes,[]);
 const result=await f.request('PUT',sent,'2');assert.equal(result.code,200);assert.equal(result.body.savingsReserved,10);
 assert.deepEqual(f.writes.find(w=>w.table==='plans').data.savings_tracker,movementTracker);
});
