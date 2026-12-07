const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const output = {};
new Function('exports', ts.transpileModule(fs.readFileSync('src/lib/plan.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(output);
const {recordTransaction, updateTrackingBalance, initialSavingsTracker, addSavingsContribution, savingsProgress, savingsAmountError} = output;
const time = '2026-11-15T12:00:00.000Z';
const initial = {balance:1000,balanceUpdatedAt:time,purchases:[],incomeSavingsReserved:150};
const income = {id:'pay',kind:'income',amount:500,createdAt:time};

test('income, purchases, and balance updates preserve legacy savings without allocating',()=>{
 for (const settings of [{savingsAmount:150},{savingsPercentage:10},{savingsIncomePercentage:10},{savingsIncomeAmount:50}]) {
  const state = {...initial,...settings};
  const received=recordTransaction(state,income);
  assert.equal(received.balance,1500);
  assert.equal(received.incomeSavingsReserved,150);
  assert.equal(received.purchases[0].savingsAllocated,undefined);
  assert.equal(recordTransaction(received,income),received);
  const spent=recordTransaction(received,{...income,id:'coffee',kind:'purchase',amount:25});
  assert.equal(spent.balance,1475);assert.equal(spent.incomeSavingsReserved,150);
  const checked=updateTrackingBalance(spent,1400,time,'check');
  assert.equal(checked.incomeSavingsReserved,150);
  assert.equal(checked.purchases[0].savingsAllocated,undefined);
 }
});
test('new income cannot copy obsolete allocation metadata',()=>{
 const received=recordTransaction(initial,{...income,savingsAllocated:50,savingsSavedAt:time,savingsSourceId:'old'});
 assert.equal(received.purchases[0].savingsAllocated,undefined);
 assert.equal(received.purchases[0].savingsSavedAt,undefined);
});
test('tracker preserves existing goals, totals, and contributions exactly',()=>{
 const tracker={goal:2000,current:350,contributions:[{id:'manual',amount:50,createdAt:time}]};
 assert.equal(initialSavingsTracker({savingsTracker:tracker,purchases:[]}),tracker);
 assert.deepEqual(initialSavingsTracker(JSON.parse(JSON.stringify({savingsTracker:tracker,purchases:[]}))),tracker);
});
test('only completed legacy transfers seed current savings; settings and pending allocations stay intact',()=>{
 const purchases=[{...income,savingsAllocated:50},
  {id:'saved',kind:'savings_transfer',amount:25,createdAt:time},
  {id:'carry',kind:'savings_transfer',amount:0.1,createdAt:time}];
 const state={...initial,purchases,savingsAmount:200};
 const snapshot=JSON.stringify(state);
 assert.deepEqual(initialSavingsTracker(state),{goal:null,current:25.1,contributions:[]});
 assert.equal(JSON.stringify(state),snapshot);
 assert.deepEqual(initialSavingsTracker({purchases:[]}),{goal:null,current:0,contributions:[]});
});
test('manual savings never changes the budget, balance, transactions or legacy reserve in either mode',()=>{
 for (const trackingPreference of ['purchases','balance']) {
  const plan={...initial,trackingPreference,savingsTracker:{goal:2000,current:50,contributions:[]},billItems:[{amount:100}]};
  const before=JSON.stringify(plan);
  const contribution={id:'manual',amount:25.126,createdAt:time};
  const next={...plan,savingsTracker:addSavingsContribution(plan.savingsTracker,contribution)};
  assert.equal(next.balance,plan.balance);
  assert.equal(next.balance-100,900);
  assert.equal(next.purchases,plan.purchases);
  assert.equal(next.incomeSavingsReserved,150);
  assert.equal(next.savingsTracker.current,75.13);
  assert.equal(next.savingsTracker.contributions[0].amount,25.13);
  assert.equal(addSavingsContribution(next.savingsTracker,contribution),next.savingsTracker,'retry is idempotent');
  assert.equal(JSON.stringify(plan),before);
  assert.deepEqual(initialSavingsTracker(JSON.parse(JSON.stringify(next))),next.savingsTracker);
 }
});
test('manual amounts validate and progress handles missing, zero and exceeded goals',()=>{
 const tracker={goal:100,current:25,contributions:[]};
 assert.equal(savingsProgress(tracker),0.25);
 assert.equal(savingsProgress({...tracker,current:150}),1);
 assert.equal(savingsProgress({...tracker,goal:null}),0);
 assert.equal(savingsProgress({...tracker,goal:0}),0);
 assert.equal(savingsAmountError('',true),'');
 assert.equal(savingsAmountError('0'),'');
 for(const value of ['', '-1','abc','Infinity','1000000000001'])assert.ok(savingsAmountError(value));
 for(const amount of [0,-1,NaN,Infinity,1e13])assert.throws(()=>addSavingsContribution(tracker,{id:'bad',amount,createdAt:time}));
 assert.throws(()=>addSavingsContribution({...tracker,current:1e12},{id:'too-large',amount:1,createdAt:time}));
});

test('retired savings reminders cancel old alerts on mount, foreground and sign-out without scheduling new ones',async()=>{
 let effect,foreground,removed=false;
 const cancelled=[];
 const notifications={cancelScheduledNotificationAsync:async id=>{cancelled.push(id);if(cancelled.length===1)throw Error('OS temporarily unavailable');}};
 const native={AppState:{addEventListener:(name,callback)=>{assert.equal(name,'change');foreground=callback;return {remove(){removed=true;}};}}};
 const source=ts.transpileModule(fs.readFileSync('src/lib/savings-reminders.native.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 const exports={};
 new Function('require','exports',source)(name=>name==='react'?{useEffect:fn=>{effect=fn;}}:name==='react-native'?native:notifications,exports);
 exports.useRetireSavingsReminders('sample');
 const cleanup=effect();await new Promise(setImmediate);
 foreground('background');assert.equal(cancelled.length,1);
 foreground('active');await new Promise(setImmediate);assert.equal(cancelled.length,2);
 cleanup();await new Promise(setImmediate);
 assert.equal(removed,true);assert.deepEqual(cancelled,Array(3).fill('savings-reminder-sample'));
});
