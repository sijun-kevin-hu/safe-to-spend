const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file) {
 const exports = {};
 new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(exports,name=>load(path.resolve(path.dirname(file),name+'.ts')));
 return exports;
}
const {receiveTransaction, payBill, saveMoney, movementTracker, pendingSavings, savingsToSetAside, reconcileSavings} = load('src/lib/money-movements.ts');
const {reviseActivity} = load('src/lib/activity.ts');
const {updateTrackingBalance} = load('src/lib/plan.ts');
const {billsReserved} = load('src/lib/pay-period.ts');
const time='2026-12-08T12:00:00.000Z';
const tracker=()=>({goal:500,current:50,contributions:[]});
const state=()=>updateTrackingBalance({balance:0,balanceUpdatedAt:null,purchases:[],incomeSavingsReserved:0},1000,time,'start');
const income=(amount=100,id='income')=>({id,kind:'income',amount,createdAt:time,note:'Pay'});
const contribution=(amount=25,id='saving')=>({id,amount,createdAt:time});
const period={frequency:'monthly',nextPayday:'2026-12-20'};
const available=(s,t,bills=[])=>s.balance-billsReserved(bills,period,'2026-12-08')-savingsToSetAside(t);
const rule=(kind='percentage',value=10)=>({...movementTracker(tracker()),incomeRule:{kind,value}});

test('bill payments deduct once and release the reserve without double reducing safe to spend',()=>{
 const bills=[{id:'phone',name:'Phone',amount:75,dueDate:'2026-12-10'}];
 const before=state(), t=tracker();
 const next=payBill(before,t,bills,'phone',false,time,'paid','next');
 assert.equal(next.tracking.balance,925); assert.equal(available(before,t,bills),925);
 assert.equal(available(next.tracking,next.tracker,next.bills),925);
 assert.equal(next.tracking.purchases[0].billId,'phone');
 assert.deepEqual(payBill(next.tracking,next.tracker,next.bills,'phone',false,time,'retry','next'),next);
 const reflected=payBill(before,t,bills,'phone',true,time,'paid','next');
 assert.equal(reflected.tracking.balance,1000);assert.deepEqual(reflected.tracking.purchases,before.purchases);
});
test('new savings reduce balance and spendable money; already-reflected transfers only increase saved total',()=>{
 for(const reflected of [false,true]){
  const before=state(),t=tracker(),next=saveMoney(before,t,contribution(),reflected);
  assert.equal(next.tracking.balance,reflected?1000:975); assert.equal(next.tracker.current,75);
  assert.equal(available(next.tracking,next.tracker),reflected?1000:975);
  assert.equal(next.tracking.purchases[0].kind,'savings');
  assert.deepEqual(saveMoney(next.tracking,next.tracker,contribution(),reflected),next);
 }
 assert.throws(()=>saveMoney({...state(),balanceUpdatedAt:null},tracker(),contribution(),false));
});
test('future incomes get persistent percentage or fixed targets capped only by income',()=>{
 for(const [kind,value,amount] of [['percentage',10,10],['fixed',25,25],['fixed',200,100]]){
  const next=receiveTransaction(state(),rule(kind,value),income());
  assert.equal(savingsToSetAside(next.tracker),amount); assert.equal(next.tracking.balance,1100);
  assert.equal(available(next.tracking,next.tracker),1100-amount);
  assert.deepEqual(receiveTransaction(next.tracking,next.tracker,income()),next);
  assert.equal(pendingSavings(JSON.parse(JSON.stringify(next.tracker)))[0].remaining,amount);
 }
 const noRule=receiveTransaction(state(),tracker(),income());assert.equal(savingsToSetAside(noRule.tracker),0);
 const capped=receiveTransaction(state(),{...rule('fixed',50),current:480},income());assert.equal(savingsToSetAside(capped.tracker),50);
 const full=receiveTransaction(capped.tracking,capped.tracker,income(100,'second'));assert.equal(full.tracker.incomeTargets.length,2);assert.equal(savingsToSetAside(full.tracker),100);
 const reached=receiveTransaction(state(),{...rule('fixed',50),current:500},income());assert.equal(savingsToSetAside(reached.tracker),50);
 const legacy={...capped.tracker,incomeTargets:[{...capped.tracker.incomeTargets[0],amount:20,limit:20}]};
 assert.equal(reconcileSavings(legacy,capped.tracking.purchases,capped.tracking.purchases).incomeTargets[0].amount,20);
 const enabled={...movementTracker(noRule.tracker),incomeRule:{kind:'percentage',value:10}};assert.deepEqual(enabled.incomeTargets,[]);
});
test('set-aside confirmation exchanges pending reserve for actual savings without a second deduction',()=>{
 const next=receiveTransaction(state(),rule(),income());
 const target=pendingSavings(next.tracker)[0];
 const saved=saveMoney(next.tracking,next.tracker,contribution(10),false,target.id);
 assert.equal(saved.tracking.balance,1090);assert.equal(saved.tracker.current,60);assert.equal(savingsToSetAside(saved.tracker),0);
 assert.equal(available(saved.tracking,saved.tracker),available(next.tracking,next.tracker));
 const manual=saveMoney(next.tracking,next.tracker,contribution(4),false);
 assert.equal(savingsToSetAside(manual.tracker),6);
 assert.equal(available(manual.tracking,manual.tracker),1090);
 const skipped={...next.tracker,incomeTargets:next.tracker.incomeTargets.map(t=>({...t,dismissed:true}))};
 assert.equal(savingsToSetAside(skipped),0);assert.equal(skipped.current,50);
});
test('corrections/deletions keep savings totals, pending targets and later balance anchors consistent',()=>{
 const received=receiveTransaction(state(),rule(),income());
 const saved=saveMoney(received.tracking,received.tracker,contribution(6),false);
 const edited=reviseActivity(saved.tracking,'saved-saving',{amount:4,note:'Correction'});
 const corrected=reconcileSavings(saved.tracker,saved.tracking.purchases,edited.purchases);
 assert.equal(edited.balance,1096);assert.equal(corrected.current,54);assert.equal(savingsToSetAside(corrected),6);
 const removed=reviseActivity(saved.tracking,'saved-saving',null);
 const undone=reconcileSavings(saved.tracker,saved.tracking.purchases,removed.purchases);
 assert.equal(removed.balance,1100);assert.equal(undone.current,50);assert.equal(savingsToSetAside(undone),10);
 const changedIncome=reviseActivity(saved.tracking,'income',{amount:50,note:'Half'});
 const changedTarget=reconcileSavings(saved.tracker,saved.tracking.purchases,changedIncome.purchases);
 assert.equal(changedTarget.incomeTargets[0].amount,5);assert.equal(changedTarget.current,56);assert.equal(savingsToSetAside(changedTarget),0);
 const deletedIncome=reviseActivity(saved.tracking,'income',null);
 const noIncome=reconcileSavings(saved.tracker,saved.tracking.purchases,deletedIncome.purchases);
 assert.equal(deletedIncome.balance,994);assert.equal(noIncome.current,56);assert.deepEqual(noIncome.incomeTargets,[]);
 const anchored=updateTrackingBalance(saved.tracking,900,time,'check');
 assert.equal(reviseActivity(anchored,'saved-saving',null).balance,900);
 const reflected=saveMoney(state(),tracker(),contribution(),true);
 assert.equal(reviseActivity(reflected.tracking,'saved-saving',null).balance,1000);
});
test('legacy savings history and allocations are never applied again when adopting new settings',()=>{
 const s={...state(),incomeSavingsReserved:40,purchases:[{...income(),savingsAllocated:40},...state().purchases]};
 const next=receiveTransaction(s,tracker(),income(20,'new'));
 assert.equal(next.tracking.balance,1020); assert.equal(next.tracker.current,50); assert.equal(savingsToSetAside(next.tracker),0);
});
module.exports={load};

test('increasing a savings correction covers earlier pending targets without spending the reserve twice',()=>{
 const received=receiveTransaction(state(),rule(),income());
 const saved=saveMoney(received.tracking,received.tracker,contribution(3),false);
 const changed=reviseActivity(saved.tracking,'saved-saving',{amount:5,note:'Correct amount'});
 const t=reconcileSavings(saved.tracker,saved.tracking.purchases,changed.purchases);
 assert.equal(changed.balance,1095);assert.equal(t.current,55);assert.equal(savingsToSetAside(t),5);
 assert.equal(available(changed,t),available(saved.tracking,saved.tracker));
 const laterIncome=receiveTransaction(saved.tracking,saved.tracker,{...income(100,'later'),createdAt:'2026-12-09T12:00:00.000Z'});
 const more=reviseActivity(laterIncome.tracking,'saved-saving',{amount:20,note:'Correction'});
 const capped=reconcileSavings(laterIncome.tracker,laterIncome.tracking.purchases,more.purchases);
 assert.equal(pendingSavings(capped).find(x=>x.incomeId==='later').remaining,10);
 const other=saveMoney(saved.tracking,saved.tracker,contribution(7,'other'),false);
 const updated=reviseActivity(other.tracking,'saved-saving',{amount:5,note:'Correction'});
 const retained=reconcileSavings(other.tracker,other.tracking.purchases,updated.purchases);
 assert.equal(retained.contributions.find(c=>c.id==='other').allocations[0].amount,7);
 assert.equal(savingsToSetAside(retained),0);
});
