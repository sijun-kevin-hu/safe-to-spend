// Run against a local web export with Playwright available on NODE_PATH:
// ONBOARDING_URL=http://127.0.0.1:8094 node tests/browser/onboarding.cjs
// All remote requests are intercepted; no real accounts or plans are changed.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');

const env = Object.fromEntries((fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '').split(/\r?\n/)
  .filter(line => /^EXPO_PUBLIC_\w+=/.test(line)).map(line => {
    const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1).replace(/^["']|["']$/g, '')];
  }));
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || env.EXPO_PUBLIC_SUPABASE_URL;
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
const baseUrl = process.env.ONBOARDING_URL || 'http://127.0.0.1:8094';
const initial = {
  balance: 0, balanceUpdatedAt: null, purchases: [], billItems: [], trackingPreference: null,
  payPeriod: null, activityRevision: 0, savingsAmount: null, savingsPercentage: null,
  savingsIncomePercentage: null, savingsIncomeAmount: null, incomeSavingsReserved: 0,
  savingsReserved: 0, savingsTracker: { goal: null, current: 0, contributions: [] },
  supportsMoneyMovements: true, supportsPayPeriod: true, supportsIrregularPeriods: true, supportsIncome: true,
  supportsRecurringBills: true, supportsSavingsTracker: true, supportsActivityEditing: true,
};
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const heading = (page, name) => page.getByRole('heading', { name, exact: true }).waitFor();

async function fixture(browser, overrides = {}, failSave = false, options = {}) {
  let stored = { ...initial, ...overrides }, allowSave = !failSave;
  let confirmedSaves = 0;
  let profile = options.profile === undefined ? { displayName: 'Synthetic Tester', dateOfBirth: '2000-01-01' } : options.profile;
  let allowProfileSave = !options.failProfileSave;
  const writes = [], errors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(({ key, signedOut }) => {
    if (signedOut) return;
    const id = '00000000-0000-4000-8000-000000000001', exp = Math.floor(Date.now() / 1000) + 86400;
    const token = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })) + '.' +
      btoa(JSON.stringify({ sub: id, role: 'authenticated', exp })) + '.synthetic-signature';
    localStorage.setItem(key, JSON.stringify({ access_token: token, refresh_token: 'synthetic',
      token_type: 'bearer', expires_at: exp, expires_in: 86400,
      user: { id, email: 'synthetic@example.invalid', aud: 'authenticated', role: 'authenticated',
        app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }));
  }, { key: storageKey, signedOut: options.signedOut });
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === new URL(baseUrl).origin) return route.continue();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,PUT,POST,OPTIONS', 'content-type': 'application/json' };
    const json = (body, status = 200) => route.fulfill({ status, headers, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname === '/auth/v1/token') {
      if (options.authFailures > 0) { options.authFailures--; return json({ message: 'Invalid login credentials', error_code: 'invalid_credentials' }, 400); }
      const id = '00000000-0000-4000-8000-000000000001', exp = Math.floor(Date.now() / 1000) + 86400;
      const token = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url') + '.' +
        Buffer.from(JSON.stringify({ sub: id, role: 'authenticated', exp })).toString('base64url') + '.synthetic-signature';
      return json({ access_token: token, refresh_token: 'synthetic', token_type: 'bearer', expires_in: 86400,
        user: { id, email: 'synthetic@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
    }
    if (url.pathname === '/profile') {
      if (req.method() === 'PUT') {
        if (!allowProfileSave) return json({ error: 'Unable to save profile.' }, 500);
        profile = req.postDataJSON();
      }
      return json(profile);
    }
    if (url.pathname === '/plan') {
      if (req.method() === 'PUT') {
        const sent = req.postDataJSON(); writes.push(sent);
        if (!allowSave) return json({ error: 'Unable to save plan.' }, 500);
        stored = { ...stored, ...(options.validatePlan ? options.validatePlan(sent) : sent) };
        confirmedSaves++;
      } else if (options.failLoads > 0) {
        options.failLoads--;
        return json({ error: 'Unable to load plan.' }, 500);
      }
      return json(stored);
    }
    if (url.pathname === '/auth/v1/logout') return json({});
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(baseUrl);
  return { page, context, writes, errors, stored: () => stored,
    confirmedSaves: () => confirmedSaves,
    profile: () => profile, recoverProfile: () => { allowProfileSave = true; },
    failSave: () => { allowSave = false; }, recover: () => { allowSave = true; } };
}

async function main() {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    for (const mode of ['purchases', 'balance']) {
      const f = await fixture(browser, {}, true), p = f.page;
      try {
        await heading(p, 'How would you like to track?');
        await click(p, mode === 'balance' ? 'Update my balance' : '✓ Log purchases & income');
        // Wait beyond the debounce: entering onboarding must never PUT the loaded plan.
        await p.waitForTimeout(900);
        assert.equal(f.writes.length, 0);
        await click(p, 'Continue');
        await click(p, 'Monthly');
        await click(p, 'Continue');
        const payday = p.getByLabel('Next payday', { exact: true });
        await payday.fill('2099-01-20');
        await click(p, 'Back');
        await click(p, 'Back');
        assert.equal(await p.getByRole('button', { name: `✓ ${mode === 'balance' ? 'Update my balance' : 'Log purchases & income'}`, exact: true }).count(), 1);
        await click(p, 'Continue');
        await click(p, 'Continue');
        await p.getByText('Monthly', { exact: true }).waitFor();
        assert.equal(await payday.inputValue(), '2099-01-20');
        await click(p, 'Continue');
        await p.getByRole('textbox', { name: 'Starting balance', exact: true }).fill('1000');
        await click(p, 'Back');
        await click(p, 'Continue');
        assert.equal(Number(await p.getByRole('textbox', { name: 'Starting balance', exact: true }).inputValue()), 1000);
        await click(p, 'Continue');
        await click(p, 'Skip for now');
        assert.equal(await p.getByRole('textbox', { name: 'Savings goal', exact: true }).count(), 0);
        await p.getByRole('textbox', { name: 'Current savings', exact: true }).fill('50');
        assert.equal(f.writes.length, 0, 'draft navigation never persists partial setup');
        await click(p, 'Finish setup');
        await heading(p, 'Saving your setup');
        await p.getByText('Changes not saved yet. Retrying automatically. Keep the app open.', { exact: true }).waitFor();
        assert.equal(f.stored().trackingPreference, null, 'failed saves cannot complete onboarding');
        f.recover();
        await p.getByRole('button', { name: 'How is this calculated?', exact: true }).waitFor({ timeout: 15000 });
        assert.ok(f.writes.length >= 2);
        assert.deepEqual(f.writes[0], f.writes[1], 'retry must persist the same snapshot');
        assert.equal(f.stored().trackingPreference, mode);
        assert.equal(f.stored().payPeriod.frequency, 'monthly');
        assert.equal(f.stored().payPeriod.nextPayday, '2099-01-20');
        assert.deepEqual(f.stored().savingsTracker, { goal: null, current: 50, contributions: [] });
        assert.equal(f.stored().purchases.length, 1, 'only one starting balance entry');
        await p.reload();
        await p.getByRole('button', { name: 'How is this calculated?', exact: true }).waitFor();
        await p.waitForTimeout(900);
        assert.equal(f.writes.length, 2, 'reload must not write again');
        assert.deepEqual(f.errors, []);
        console.log(`PASS ${mode}: no mount save; Back preserves drafts; final failure/retry; reload`);
      } finally { await f.context.close(); }
    }
    // Skipping setup must preserve an existing plan, including legacy savings/history.
    const existing = { balance: 800, balanceUpdatedAt: '2026-12-01T12:00:00.000Z',
      purchases: [{ id: 'old', amount: 2, createdAt: '2026-12-01T12:00:00.000Z' }],
      billItems: [{ id: 'rent', name: 'Rent', amount: 500, dueDate: '2099-01-01' }], savingsAmount: 25 };
    const f = await fixture(browser, existing), p = f.page;
    try {
      await heading(p, 'How would you like to track?');
      await click(p, 'Continue');
      await click(p, 'Irregular / no fixed payday');
      await click(p, 'Continue');
      await heading(p, 'How long should this money last?');
      await click(p, 'Continue');
      await click(p, 'Set up later');
      await p.getByRole('button', { name: 'How is this calculated?', exact: true }).waitFor();
      for (const key of Object.keys(existing)) assert.deepEqual(f.stored()[key], existing[key], key);
      assert.equal(f.stored().payPeriod.frequency, 'irregular');
      assert.deepEqual(f.errors, []);
      console.log('PASS replay/skip: irregular period, history, bills, balance and legacy savings preserved');
    } finally { await f.context.close(); }
  } finally { await browser.close(); }
}

module.exports = { fixture, initial };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
