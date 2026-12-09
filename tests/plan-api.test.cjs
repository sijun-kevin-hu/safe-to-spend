const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const pathUtils = require('node:path');
function loadApi(path) {
  const source = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const output = {};
  new Function('exports', 'require', source)(output, (name) => {
    if (name !== './supabase') {
      return loadApi(pathUtils.resolve(pathUtils.dirname(path), name + '.ts'));
    }
    return {
      supabase: { auth: { getSession: async () => ({ data: {
        session: { user: { id: 'preview' }, access_token: 'mock' },
      } }) } },
    };
  });
  return output;
}

const { requestPlan } = loadApi('src/lib/plan-api.ts');
const { requestProfile } = loadApi('src/lib/profile-api.ts');
const input = {
  balance: 87.66, savingsAmount: null, savingsPercentage: null, billItems: [],
  trackingPreference: 'purchases', balanceUpdatedAt: '2026-09-15T12:00:00.000Z',
  purchases: [{ id: 'one', amount: 12.34, createdAt: '2026-09-15T12:01:00.000Z' }],
};

for (const mode of ['purchases', 'balance']) {
  test(`${mode} onboarding confirms the full snapshot and rejects a discarded preference`, async () => {
    const originalFetch = global.fetch;
    const plan = { ...input, trackingPreference: mode, balance: 1000,
      payPeriod: { frequency: 'monthly', nextPayday: '2099-01-20' },
      purchases: [{ id: 'start', kind: 'balance_check_in', amount: 0,
        balanceBefore: null, balanceAfter: 1000, createdAt: input.balanceUpdatedAt }],
      savingsTracker: { goal: 500, current: 50, contributions: [] } };
    let response = { ...plan, savingsReserved: 0, supportsSavingsTracker: true, supportsPayPeriod: true };
    global.fetch = async (_url, options) => {
      assert.equal(options.headers.Authorization, 'Bearer mock');
      if (options.method === 'PUT') assert.deepEqual(JSON.parse(options.body), plan);
      return { ok: true, json: async () => response };
    };
    try {
      assert.equal((await requestPlan('preview', plan)).trackingPreference, mode);
      assert.equal((await requestPlan('preview')).trackingPreference, mode);
      response = { ...response, trackingPreference: null };
      await assert.rejects(requestPlan('preview', plan), /did not save your balance or transactions/);
    } finally { global.fetch = originalFetch; }
  });
}

test('save confirmation accepts JSONB key order but rejects missing tracking and wrong balances', async () => {
  const originalFetch = global.fetch;
  let response = { ...input, savingsReserved: 0, purchases: [{
    createdAt: input.purchases[0].createdAt, amount: 12.34, id: 'one',
  }] };
  global.fetch = async () => ({ ok: true, json: async () => response });
  try {
    assert.equal((await requestPlan('preview', input)).balance, 87.66);
    await assert.rejects(requestPlan('preview', {
      ...input, purchases: [{ ...input.purchases[0], note: 'Coffee' }],
    }), 'an old API must not silently discard a purchase description');
    response = { ...response, balance: 100 };
    await assert.rejects(requestPlan('preview', input));
    response = { balance: 87.66, savingsAmount: null, savingsPercentage: null, savingsReserved: 0, billItems: [] };
    await assert.rejects(requestPlan('preview', input));
    const legacy = await requestPlan('preview');
    assert.equal(legacy.supportsIncome, false);
    assert.equal(legacy.trackingPreference, null);
    assert.equal(legacy.balanceUpdatedAt, null);
    assert.deepEqual(legacy.purchases, []);
  } finally { global.fetch = originalFetch; }
});

test('profile loading supports incomplete accounts and confirms saved identity fields', async () => {
  const originalFetch = global.fetch;
  let response = null;
  global.fetch = async () => ({ ok: true, json: async () => response });
  try {
    assert.equal(await requestProfile('preview'), null);
    const profile = { displayName: 'Kevin Hu', dateOfBirth: '2000-02-29' };
    response = profile;
    assert.deepEqual(await requestProfile('preview', profile), profile);
    response = { ...profile, displayName: 'Someone Else' };
    await assert.rejects(requestProfile('preview', profile));
  } finally {
    global.fetch = originalFetch;
  }
});

test('income survives reload and save confirmation rejects APIs that discard its kind', async () => {
  const originalFetch = global.fetch;
  const plan = { ...input, balance: 300, purchases: [
    { ...input.purchases[0], id: 'pay', kind: 'income', amount: 200, note: 'Paycheck' },
    input.purchases[0],
  ] };
  let response = { ...plan, savingsReserved: 0, supportsIncome: true };
  global.fetch = async () => ({ ok: true, json: async () => response });
  try {
    assert.deepEqual((await requestPlan('preview', plan)).purchases, plan.purchases);
    assert.equal((await requestPlan('preview')).supportsIncome, true);
    assert.deepEqual((await requestPlan('preview')).purchases, plan.purchases);
    response = { ...response, purchases: plan.purchases.map(({ kind, ...entry }) => entry) };
    await assert.rejects(requestPlan('preview', plan), /did not save/);
    response = { ...response, purchases: [{ ...plan.purchases[0], kind: 'refund' }] };
    await assert.rejects(requestPlan('preview'), /invalid tracking data/);
  } finally { global.fetch = originalFetch; }
});

test('balance history survives reload and save confirmation checks before/after details', async () => {
  const originalFetch = global.fetch;
  const entry = { id: 'check-in', kind: 'balance_check_in', amount: -7.66,
    balanceBefore: 87.66, balanceAfter: 80, createdAt: input.balanceUpdatedAt };
  const plan = { ...input, balance: 80, purchases: [entry, ...input.purchases] };
  let response = { ...plan, savingsReserved: 0 };
  global.fetch = async () => ({ ok: true, json: async () => response });
  try {
    assert.deepEqual((await requestPlan('preview', plan)).purchases, plan.purchases);
    assert.deepEqual((await requestPlan('preview')).purchases[0], entry);
    response = { ...response, purchases: [{ ...entry, balanceBefore: 100 }] };
    await assert.rejects(requestPlan('preview'), /invalid tracking data/);
    response = { ...response, purchases: [{ ...entry, balanceBefore: undefined, balanceAfter: undefined }] };
    await assert.rejects(requestPlan('preview'), /invalid tracking data/);
    const income = { ...entry, id: 'pay', kind: 'income', amount: 20, balanceBefore: 80, balanceAfter: 100 };
    const withIncome = { ...input, balance: 100, purchases: [income] };
    response = { ...withIncome, savingsReserved: 0, purchases: [{ ...income, balanceBefore: undefined, balanceAfter: undefined }] };
    await assert.rejects(requestPlan('preview', withIncome), /did not save/);
  } finally { global.fetch = originalFetch; }
});

test('bill save confirmation preserves schedules and rejects APIs that drop recurrence', async () => {
  const originalFetch = global.fetch;
  const bill = { id: 'rent', name: 'Rent', amount: 1000, dueDate: '2027-01-31', recurrence: {
    frequency: 'monthly', name: 'Rent', amount: 1000, anchorDate: '2027-01-31', nextDueDate: '2027-02-28',
  } };
  const plan = { ...input, billItems: [bill] };
  let response = { ...plan, savingsReserved: 0, supportsRecurringBills: true, billItems: [{
    recurrence: { nextDueDate: '2027-02-28', anchorDate: '2027-01-31', amount: 1000, name: 'Rent', frequency: 'monthly' },
    dueDate: bill.dueDate, amount: 1000, name: 'Rent', id: 'rent',
  }] };
  global.fetch = async () => ({ ok: true, json: async () => response });
  try {
    assert.equal((await requestPlan('preview', plan)).supportsRecurringBills, true);
    assert.deepEqual((await requestPlan('preview')).billItems[0].recurrence, bill.recurrence);
    response = { ...response, billItems: [{ ...bill, recurrence: undefined }] };
    await assert.rejects(requestPlan('preview', plan), /did not save your bills/);
    response = { ...response, billItems: [{ ...bill, recurrence: { ...bill.recurrence, nextDueDate: '2027-01-01' } }] };
    await assert.rejects(requestPlan('preview'), /invalid plan/);
    response = { ...response, billItems: [bill, bill] };
    await assert.rejects(requestPlan('preview'), /invalid plan/);
  } finally { global.fetch = originalFetch; }
});

test('income savings and per-entry allocations survive reload and require exact save confirmation', async () => {
  const originalFetch = global.fetch;
  const plan = { ...input, balance: 1500, savingsIncomePercentage: 10, incomeSavingsReserved: 200,
    purchases: [{ id: 'pay', kind: 'income', amount: 500, createdAt: input.balanceUpdatedAt,
      balanceBefore: 1000, balanceAfter: 1500, savingsAllocated: 50 }] };
  let response = { ...plan, savingsReserved: 200, supportsIncomeSavings: true };
  global.fetch = async () => ({ ok: true, json: async () => response });
  try {
    const loaded = await requestPlan('preview', plan);
    assert.equal(loaded.savingsReserved, 200);
    assert.equal(loaded.supportsIncomeSavings, true);
    assert.equal((await requestPlan('preview')).incomeSavingsReserved, 200);
    response = { ...response, incomeSavingsReserved: 150 };
    await assert.rejects(requestPlan('preview', plan), /did not save your savings/);
    response = { ...response, incomeSavingsReserved: 200, purchases: [{ ...plan.purchases[0], savingsAllocated: undefined }] };
    await assert.rejects(requestPlan('preview', plan), /did not save your balance or transactions/);
    response = { ...response, purchases: [{ ...plan.purchases[0], savingsAllocated: 501 }] };
    await assert.rejects(requestPlan('preview'), /invalid tracking data/);
  } finally { global.fetch = originalFetch; }
});

test('fixed-income savings and transfer receipts require exact server confirmation', async () => {
  const originalFetch = global.fetch;
  const income = { id:'pay', kind:'income', amount:500, createdAt:input.balanceUpdatedAt, balanceBefore:1000, balanceAfter:1500, savingsAllocated:50, savingsSavedAt:input.balanceUpdatedAt };
  const transfer = { id:'saved-pay', kind:'savings_transfer', amount:50, createdAt:input.balanceUpdatedAt, balanceBefore:1500, balanceAfter:1450, savingsSourceId:'pay' };
  const plan = { ...input, balance:1450, savingsIncomeAmount:50, incomeSavingsReserved:0, purchases:[transfer,income] };
  let response = { ...plan, savingsReserved:0, supportsSavingsTasks:true };
  global.fetch = async () => ({ ok:true, json:async()=>response });
  try {
    assert.equal((await requestPlan('preview',plan)).supportsSavingsTasks,true);
    response = { ...response, savingsIncomeAmount:null };
    await assert.rejects(requestPlan('preview',plan), /did not save your savings/);
    response = { ...response, savingsIncomeAmount:50, purchases:[transfer,{...income,savingsSavedAt:undefined}] };
    await assert.rejects(requestPlan('preview',plan), /did not save your balance or transactions/);
    response = { ...response, purchases:[{...transfer,savingsSourceId:'wrong'},income] };
    await assert.rejects(requestPlan('preview',plan), /did not save your balance or transactions/);
  } finally { global.fetch=originalFetch; }
});

test('activity corrections require the API to confirm the revision', async () => {
  const originalFetch = global.fetch;
  const corrected = {...input,activityRevision:1};
  let response = {...corrected,savingsReserved:0,supportsActivityEditing:true};
  global.fetch = async () => ({ok:true,json:async()=>response});
  try {
    assert.equal((await requestPlan('preview',corrected)).activityRevision,1);
    assert.equal((await requestPlan('preview',corrected)).supportsActivityEditing,true);
    response = {...response,activityRevision:0};
    await assert.rejects(requestPlan('preview',corrected));
    response = {...response,activityRevision:-1};
    await assert.rejects(requestPlan('preview'));
  } finally {global.fetch=originalFetch;}
});

test('CSV imports require the server to preserve history-only semantics', async () => {
  const originalFetch=global.fetch;
  const sent={...input,purchases:[{id:'csv-test',kind:'purchase',amount:5,createdAt:'2026-11-01T12:00:00.000Z',historyOnly:true}]};
  let response={...sent,savingsReserved:0,supportsCsvImport:true};
  global.fetch=async()=>({ok:true,json:async()=>response});
  try {
    assert.equal((await requestPlan('preview',sent)).supportsCsvImport,true);
    response={...response,purchases:[{...sent.purchases[0],historyOnly:undefined}]};
    await assert.rejects(requestPlan('preview',sent));
  }finally{global.fetch=originalFetch;}
});


test('pay periods require validation and exact server confirmation', async () => {
  const previous = global.fetch;
  const payPeriod = { frequency: 'biweekly', nextPayday: '2026-11-27' };
  const plan = { ...input, payPeriod };
  let response = { ...plan, savingsReserved: 0, supportsPayPeriod: true };
  global.fetch = async () => ({ ok: true, json: async () => response });
  try {
    assert.deepEqual((await requestPlan('preview', plan)).payPeriod, payPeriod);
    response = { ...response, payPeriod: null };
    await assert.rejects(requestPlan('preview', plan));
    response = { ...response, payPeriod: { ...payPeriod, nextPayday: '2026-02-30' } };
    await assert.rejects(requestPlan('preview'));
    response = { ...response, payPeriod: { ...payPeriod, frequency: 'weekly' } };
    await assert.rejects(requestPlan('preview', plan));
  } finally { global.fetch = previous; }
});

test('irregular periods require an explicit API capability and exact saved end date', async () => {
  const originalFetch=global.fetch;
  const plan={...input,payPeriod:{frequency:'irregular',nextPayday:'2027-06-01'}};
  let response={...plan,savingsReserved:0,supportsPayPeriod:true,supportsIrregularPeriods:true};
  global.fetch=async()=>({ok:true,json:async()=>response});
  try {
    assert.equal((await requestPlan('preview',plan)).supportsIrregularPeriods,true);
    response={...response,supportsIrregularPeriods:false};await assert.rejects(requestPlan('preview',plan));
    response={...response,supportsIrregularPeriods:true,payPeriod:{frequency:'irregular',nextPayday:'2027-06-02'}};
    await assert.rejects(requestPlan('preview',plan));
  } finally { global.fetch=originalFetch; }
});

test('savings save confirmation preserves goals and contributions, rejecting discarded or altered data',async()=>{
 const originalFetch=global.fetch;
 const savingsTracker={goal:500,current:100,contributions:[{id:'manual',amount:25,createdAt:input.balanceUpdatedAt}]};
 const sent={...input,savingsTracker};
 let response={...sent,savingsReserved:0,supportsSavingsTracker:true,
  savingsTracker:{contributions:[{createdAt:input.balanceUpdatedAt,amount:25,id:'manual'}],current:100,goal:500}};
 global.fetch=async()=>({ok:true,json:async()=>response});
 try {
  assert.deepEqual((await requestPlan('preview',sent)).savingsTracker,savingsTracker);
  assert.deepEqual((await requestPlan('preview')).savingsTracker,savingsTracker);
  for(const patch of [
   {savingsTracker:undefined},{supportsSavingsTracker:false},
   {savingsTracker:{...savingsTracker,current:99}},
   {savingsTracker:{...savingsTracker,goal:1000}},
   {savingsTracker:{...savingsTracker,contributions:[]}},
   {savingsTracker:{...savingsTracker,contributions:[{...savingsTracker.contributions[0],amount:20}]}},
  ]) { const previous=response;response={...response,...patch};await assert.rejects(requestPlan('preview',sent));response=previous; }
  response={...response,savingsTracker:{...savingsTracker,current:-1}};
  await assert.rejects(requestPlan('preview'),/invalid savings data/);
 } finally {global.fetch=originalFetch;}
});

test('money movement saves require v2 capability and exact receipt/allocation metadata', async () => {
 const originalFetch=global.fetch;
 const time='2026-12-08T12:00:00.000Z';
 const plan={...input,moneyMovementVersion:2,balance:90,purchases:[{id:'saved',kind:'savings',amount:10,createdAt:time,balanceBefore:100,balanceAfter:90,savingsContributionId:'contribution'}],savingsTracker:{version:2,goal:500,current:10,incomeRule:null,incomeTargets:[],contributions:[{id:'contribution',activityId:'saved',amount:10,createdAt:time,alreadyReflected:false,allocations:[]}]}};
 let response={...structuredClone(plan),supportsSavingsTracker:true,supportsMoneyMovements:true,savingsReserved:0};
 global.fetch=async(_url,options)=>{assert.equal(options.headers['X-Plan-Version'],'2');return{ok:true,json:async()=>response};};
 try{
  assert.equal((await requestPlan('preview',plan)).balance,90);
  response.supportsMoneyMovements=false;await assert.rejects(requestPlan('preview',plan));
  response.supportsMoneyMovements=true;delete response.purchases[0].savingsContributionId;await assert.rejects(requestPlan('preview',plan));
  response={...structuredClone(plan),supportsSavingsTracker:true,supportsMoneyMovements:true,savingsReserved:0};delete response.savingsTracker.contributions[0].activityId;await assert.rejects(requestPlan('preview',plan));
 }finally{global.fetch=originalFetch;}
});


test('plan and profile requests reject a mismatched account before making a network request', async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls++; throw new Error('must not send'); };
  try {
    await assert.rejects(requestPlan('another-account'), /Please sign in again/);
    await assert.rejects(requestProfile('another-account'), /Please sign in again/);
    assert.equal(calls, 0);
  } finally { global.fetch = originalFetch; }
});

test('shared transport preserves resource errors and clears its timeout after every response', async () => {
  const originalFetch = global.fetch;
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  let scheduled = 0, cleared = 0, status = 500;
  global.setTimeout = (_callback, delay) => {
    assert.equal(delay, 15000);
    return ++scheduled;
  };
  global.clearTimeout = () => { cleared++; };
  global.fetch = async () => ({ ok: false, status });
  try {
    await assert.rejects(requestPlan('preview'), /Unable to connect to your plan/);
    await assert.rejects(requestProfile('preview'), /Unable to load your profile/);
    await assert.rejects(requestProfile('preview', { displayName: 'Test User', dateOfBirth: '2000-01-01' }), /Unable to save your profile/);
    status = 401;
    await assert.rejects(requestPlan('preview'), /Your session expired/);
    await assert.rejects(requestProfile('preview'), /Your session expired/);
    global.fetch = async () => ({ ok: true, json: async () => { throw new SyntaxError('invalid JSON'); } });
    await assert.rejects(requestPlan('preview'), /invalid JSON/);
    global.fetch = async () => { throw new Error('offline'); };
    await assert.rejects(requestProfile('preview'), /offline/);
    assert.equal(scheduled, 7);
    assert.equal(cleared, scheduled);
  } finally {
    global.fetch = originalFetch;
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  }
});

test('shared transport aborts a stalled request and clears the timeout', async () => {
  const originalFetch = global.fetch;
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  let abort, cleared = false;
  global.setTimeout = callback => { abort = callback; return 1; };
  global.clearTimeout = () => { cleared = true; };
  global.fetch = async (_url, options) => {
    abort();
    assert.equal(options.signal.aborted, true);
    throw new Error('request aborted');
  };
  try {
    await assert.rejects(requestPlan('preview'), /request aborted/);
    assert.equal(cleared, true);
  } finally {
    global.fetch = originalFetch;
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  }
});

const { createPlanInput } = loadApi('src/lib/plan-snapshot.ts');
test('plan snapshots retain compatibility data while separating API capabilities from editable fields', () => {
  const loaded = { ...input, supportsMoneyMovements: true, supportsSavingsTracker: true,
    savingsAmount: 25, savingsPercentage: null, savingsIncomeAmount: 10,
    incomeSavingsReserved: 15, savingsReserved: 999,
    savingsTracker: { goal: 500, current: 80, contributions: [] } };
  const original = structuredClone(loaded);
  const baseline = createPlanInput(loaded);
  assert.deepEqual(createPlanInput(loaded, baseline), baseline, 'loading and saving use identical defaults');
  const updated = createPlanInput(loaded, { balance: 100 });
  assert.equal(updated.balance, 100);
  assert.equal(updated.moneyMovementVersion, 2);
  assert.equal(updated.activityRevision, 0);
  assert.equal(updated.payPeriod, null);
  assert.deepEqual(updated.savingsTracker, loaded.savingsTracker);
  assert.deepEqual(updated.purchases, loaded.purchases);
  assert.equal(updated.savingsIncomeAmount, 10);
  assert.equal(updated.incomeSavingsReserved, 15);
  assert.equal(updated.savingsAmount, 25);
  assert.equal('supportsMoneyMovements' in updated, false);
  assert.equal('savingsReserved' in updated, false);
  assert.deepEqual(loaded, original, 'creating a snapshot never mutates the loaded plan');

  const legacy = createPlanInput({ ...loaded, supportsMoneyMovements: false, supportsSavingsTracker: false });
  assert.equal('moneyMovementVersion' in legacy, false);
  assert.equal('savingsTracker' in legacy, false);
});
