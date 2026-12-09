// Build backend first, serve a web export at ONBOARDING_URL, and run with Playwright on NODE_PATH.
// Remote requests are intercepted; only synthetic profiles/plans are used.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { fixture } = require('./onboarding.cjs');
const { planSchema } = require('../../backend/dist/schemas/plan.js');
const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
const field = (p, name) => p.getByRole('textbox', { name, exact: true });
const fixtures = new WeakMap();
async function saved(p) {
  const state = fixtures.get(p), deadline = Date.now() + 15000;
  state.confirmed = state.f.confirmedSaves();
  while (state.f.confirmedSaves() <= state.confirmed && Date.now() < deadline) await p.waitForTimeout(25);
  assert.ok(state.f.confirmedSaves() > state.confirmed, 'a new snapshot must reach storage');
  state.confirmed = state.f.confirmedSaves();
  await p.getByText('All changes saved automatically.', { exact: true }).filter({ visible: true }).first().waitFor();
}
const tab = (p, name) => p.getByText(name, { exact: true }).first().click();
const options = () => ({ validatePlan: sent => planSchema.parse(sent) });
const starting = mode => ({ balance: 1000, balanceUpdatedAt: new Date().toISOString(),
  trackingPreference: mode, payPeriod: { frequency: 'monthly', nextPayday: '2099-01-20' },
  supportsCsvImport: true });

async function layouts(p, label) {
  for (const width of [320, 390, 1280]) {
    await p.setViewportSize({ width, height: 844 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: overflow at ${width}`);
  }
  await p.setViewportSize({ width: 390, height: 844 });
}

async function demo(browser, mode) {
  const f = await fixture(browser, starting(mode), false, options()), p = f.page;
  fixtures.set(p, { f, confirmed: 0 });
  try {
    await p.getByRole('button', { name: 'How is this calculated?', exact: true }).waitFor();
    await p.waitForTimeout(750);
    assert.equal(f.writes.length, 0, 'opening a saved plan must not write');
    await layouts(p, `${mode} Home`);
    await click(p, 'How is this calculated?');
    await p.getByText('Money already moved to savings is excluded from your balance.', { exact: true }).waitFor();

    await tab(p, 'Plan'); await click(p, 'Open Upcoming bills'); await click(p, 'Add bill');
    await field(p, 'Bill name').fill('Demo phone'); await field(p, 'Bill amount').fill('75');
    // Use a date in the current reserve window, relative to the day this check runs.
    const date = new Date(); date.setDate(date.getDate() + 1);
    const due = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    await p.getByLabel('Choose a due date', { exact: true }).fill(due);
    await click(p, 'Repeats: Never'); await p.getByRole('radio', { name: 'Monthly', exact: true }).click();
    await click(p, 'Add bill'); await saved(p);
    assert.equal(f.stored().billItems[0].recurrence.frequency, 'monthly');
    assert.equal(f.stored().balance, 1000);
    await layouts(p, `${mode} bills`);
    await click(p, 'Mark paid'); await click(p, 'Pay and subtract from balance'); await saved(p);
    assert.equal(f.stored().balance, 925, 'bill payment deducts once');
    assert.ok(f.stored().billItems[0].dueDate > due);
    await click(p, 'Manage'); await click(p, 'Stop repeating'); await saved(p);
    assert.equal(f.stored().billItems[0].recurrence, undefined);
    await click(p, 'Manage'); await click(p, 'Remove bill'); await click(p, 'Confirm removal'); await saved(p);
    assert.equal(f.stored().billItems.length, 0);

    await click(p, '‹ Back to Plan'); await click(p, 'Open Savings');
    await field(p, 'Savings goal').fill('500'); await field(p, 'Current savings').fill('50');
    await click(p, 'Save savings details'); await saved(p);
    assert.equal(f.stored().savingsTracker.goal, 500); assert.equal(f.stored().savingsTracker.current, 50);
    const before = structuredClone(f.stored());
    await field(p, 'Savings contribution').fill('25'); f.failSave(); await click(p, 'Add savings');
    await p.getByText('Changes not saved yet. Retrying automatically. Keep the app open.', { exact: true }).filter({ visible: true }).first().waitFor();
    assert.equal(await p.getByText('Savings contribution recorded.', { exact: true }).count(), 0, 'no early success');
    const failed = structuredClone(f.writes.at(-1));
    f.recover(); await saved(p);
    assert.deepEqual(f.writes.at(-1), failed, 'retry must use the same contribution ID');
    assert.equal(f.stored().savingsTracker.current, 75);
    assert.equal(f.stored().savingsTracker.contributions.length, 1);
    assert.equal(f.stored().balance, before.balance - 25);
    assert.equal(f.stored().purchases[0].kind, 'savings');
    await layouts(p, `${mode} savings`);

    await click(p, 'Percentage of income'); await field(p, 'Savings percentage per income').fill('10');
    await click(p, 'Save income savings target'); await saved(p);
    await tab(p, 'Home');
    if (mode === 'balance') await click(p, 'Log purchase or income');
    await field(p, 'Purchase amount').fill('10');
    await field(p, 'Purchase description (optional)').fill('Demo coffee');
    await click(p, 'Add purchase');
    await p.getByText('Purchase logged · $10.00', { exact: true }).waitFor();
    assert.equal(f.stored().balance, 890);
    if (mode === 'balance') { assert.equal(await p.getByRole('dialog').count(), 0); await click(p, 'Log purchase or income'); }
    await click(p, 'Income'); await field(p, 'Income amount').fill('100');
    await field(p, 'Income description (optional)').fill('Demo income'); await click(p, 'Add income');
    await p.getByText('Income logged · $100.00', { exact: true }).waitFor();
    assert.equal(f.stored().balance, 990);
    assert.equal(f.stored().savingsTracker.current, 75);
    assert.equal(f.stored().savingsTracker.incomeTargets[0].amount, 10);
    await p.reload(); await p.getByRole('heading', { name: 'Savings to set aside', exact: true }).waitFor();
    await click(p, 'Mark set aside'); await click(p, 'Set aside and subtract from balance'); await saved(p);
    assert.equal(f.stored().balance, 980); assert.equal(f.stored().savingsTracker.current, 85);

    await tab(p, 'Activity'); await p.getByRole('button', { name: /^Demo coffee,/ }).click();
    await field(p, 'Activity amount').fill('20'); await click(p, 'Save changes');
    await p.getByText('Activity updated', { exact: true }).waitFor();
    assert.equal(f.stored().balance, 970);
    await p.getByRole('button', { name: /^Demo coffee,/ }).click();
    await click(p, 'Delete activity');
    await p.getByRole('button', { name: 'Delete activity', exact: true }).first().click();
    await p.getByText('Activity deleted', { exact: true }).waitFor();
    assert.equal(f.stored().balance, 990);
    await layouts(p, `${mode} Activity`);

    await click(p, 'Import transactions');
    const chooserPromise = p.waitForEvent('filechooser'); await click(p, 'Choose CSV file');
    await (await chooserPromise).setFiles({ name: 'demo.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Date,Description,Amount\n2026-12-01,CSV coffee,-4.50\n2026-12-02,CSV income,20.00\n') });
    await p.getByRole('heading', { name: '2 transactions ready to add', exact: true }).waitFor();
    await click(p, 'Add 2 transactions'); await p.getByText('Imported 2 transactions', { exact: true }).waitFor();
    assert.equal(f.stored().balance, 990, 'CSV only adds history');
    assert.equal(f.stored().purchases.filter(x => x.historyOnly).length, 2);
    assert.equal(f.stored().savingsTracker.current, 85);
    const snapshot = structuredClone(f.stored()), count = f.writes.length;
    await p.reload(); await p.getByRole('button', { name: 'Import transactions', exact: true }).waitFor();
    await p.waitForTimeout(750);
    assert.deepEqual(f.stored(), snapshot); assert.equal(f.writes.length, count);
    assert.deepEqual(f.errors, []);
    console.log(`PASS ${mode}: bills/repeats/payment/removal, savings deduction/retry, per-income reminder/confirmation, purchase/income, edit/delete, CSV, reload, 320/390/1280px`);
  } catch (error) {
    await p.screenshot({ path: `/private/tmp/sts-demo-failure-${mode}.png`, fullPage: true });
    console.error((await p.locator('body').innerText()).slice(-4000));
    throw error;
  } finally { await f.context.close(); }
}

async function main() {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    for (const mode of ['balance', 'purchases']) await demo(browser, mode);
    const auth = await fixture(browser, starting('balance'), false, {
      ...options(), signedOut: true, authFailures: 1, profile: null, failProfileSave: true,
    });
    try {
      const p = auth.page;
      await click(p, 'Sign in'); await p.getByText('Enter your email and password.', { exact: true }).waitFor();
      await field(p, 'Email').fill('synthetic@example.invalid'); await field(p, 'Password').fill('synthetic-password');
      await click(p, 'Sign in'); await p.getByText('Invalid login credentials', { exact: true }).waitFor();
      await click(p, 'Sign in'); await p.getByText('Tell us about you', { exact: true }).waitFor();
      await click(p, 'Finish setup'); await p.getByText('Enter your full name.', { exact: true }).waitFor();
      await field(p, 'Full name').fill('Synthetic Tester');
      await p.getByLabel('Choose your date of birth', { exact: true }).fill('2000-01-01');
      await click(p, 'Finish setup'); await p.getByText('Unable to save your profile. Please try again.', { exact: true }).waitFor();
      assert.equal(await field(p, 'Full name').inputValue(), 'Synthetic Tester');
      assert.equal(auth.profile(), null);
      auth.recoverProfile(); await click(p, 'Finish setup');
      await p.getByRole('button', { name: 'Update balance', exact: true }).waitFor();
      assert.deepEqual(auth.profile(), { displayName: 'Synthetic Tester', dateOfBirth: '2000-01-01' });
      assert.equal(auth.writes.length, 0); assert.deepEqual(auth.errors, []);
      console.log('PASS sign-in/profile: blank and rejected credentials, retry, missing profile, failed profile save retains draft');
    } finally { await auth.context.close(); }
    for (const mode of ['balance', 'purchases']) {
      const review = await fixture(browser, { ...starting(mode), payPeriod: { frequency: 'irregular', nextPayday: '2026-01-01' } }, true, options());
      try {
        const p = review.page;
        await click(p, 'Review your plan'); await click(p, 'Save and return Home');
        await p.getByText('Changes not saved yet. Retrying automatically. Keep the app open.', { exact: true }).filter({ visible: true }).first().waitFor();
        assert.equal(await p.getByRole('dialog', { name: 'Review your plan', exact: true }).count(), 1);
        review.recover();
        await p.getByRole('dialog', { name: 'Review your plan', exact: true }).waitFor({ state: 'hidden', timeout: 15000 });
        await p.getByRole('button', { name: 'How is this calculated?', exact: true }).waitFor();
        assert.equal(review.stored().balance, 1000); assert.equal(review.stored().purchases.length, 0);
        assert.ok(review.stored().payPeriod.nextPayday > '2026-01-01'); assert.deepEqual(review.errors, []);
        console.log(`PASS ${mode}: expired irregular plan review, failure/retry, unchanged balance creates no activity`);
      } finally { await review.context.close(); }
    }
    const f = await fixture(browser, starting('balance'), false, { ...options(), failLoads: 1 });
    try {
      await f.page.getByText('Unable to load your plan. Check your connection and retry.', { exact: true }).waitFor();
      assert.equal(f.writes.length, 0);
      await click(f.page, 'Retry'); await f.page.getByRole('button', { name: 'Update balance', exact: true }).waitFor();
      assert.equal(f.writes.length, 0);
      await tab(f.page, 'Plan'); await click(f.page, 'Sign out');
      await f.page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
      assert.deepEqual(f.errors, []);
      console.log('PASS failed initial load: edits blocked, retry preserves plan, sign-out returns to auth');
    } finally { await f.context.close(); }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
