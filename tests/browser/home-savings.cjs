// Run against a local web export. All remote requests are intercepted by the fixture.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { fixture } = require('./onboarding.cjs');
const { planSchema } = require('../../backend/dist/schemas/plan.js');
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const field = (page, name) => page.getByRole('textbox', { name, exact: true });
async function until(check) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Expected confirmed save');
}
async function save(f, name) {
  const count = f.confirmedSaves();
  await click(f.page, name);
  await until(() => f.confirmedSaves() > count);
  await until(async () => !(await f.page.getByText(/Changes waiting to save|Saving changes|Changes not saved yet/).filter({ visible: true }).count()));
}
async function openLog(f, mode, kind) {
  if (mode === 'balance') await click(f.page, 'Log activity');
  await click(f.page, kind);
}
async function income(f, mode, amount) {
  await openLog(f, mode, 'Income');
  await field(f.page, 'Income amount').fill(String(amount));
  await save(f, 'Add income');
  await f.page.getByText(`Income logged · $${amount.toFixed(2)}`, { exact: true }).filter({ visible: true }).waitFor();
}
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    for (const mode of process.env.SAVINGS_TEST_MODE ? [process.env.SAVINGS_TEST_MODE] : ['purchases', 'balance']) {
      const f = await fixture(browser, {
        balance: 1000, balanceUpdatedAt: new Date().toISOString(), trackingPreference: mode,
        payPeriod: { frequency: 'monthly', nextPayday: '2099-01-20' },
        savingsTracker: { goal: null, current: 50, contributions: [], version: 2,
          incomeRule: { kind: 'percentage', value: 10 }, incomeTargets: [] },
      }, false, { validatePlan: value => planSchema.parse(value) });
      const p = f.page;
      try {
        await p.getByRole('button', { name: 'How is this calculated?', exact: true }).waitFor();
        await p.waitForTimeout(750);
        assert.equal(f.writes.length, 0);
        await openLog(f, mode, 'Savings');
        for (const name of ['Purchase', 'Income', 'Savings']) assert.equal(await p.getByRole('button', { name, exact: true }).count(), 1);
        assert.equal(await p.getByRole('button', { name: 'Savings', exact: true }).getAttribute('aria-selected'), 'true');
        assert.equal(await field(p, 'Purchase amount').count(), 0);
        assert.equal(await field(p, 'Income description (optional)').count(), 0);
        await click(p, 'Record savings');
        await p.getByRole('alert').filter({ hasText: 'at least $0.01' }).waitFor();
        assert.equal(f.writes.length, 0);
        await field(p, 'Savings amount').fill('25');
        f.failSave(); await click(p, 'Record savings');
        await p.getByText('Changes not saved yet. Retrying automatically. Keep the app open.', { exact: true }).filter({ visible: true }).first().waitFor();
        assert.equal(Number(await field(p, 'Savings amount').inputValue()), 25, 'retain failed draft');
        assert.equal(await p.getByRole('button', { name: 'Record savings', exact: true }).isDisabled(), true);
        assert.equal(await p.getByText('Savings logged · $25.00', { exact: true }).count(), 0);
        if (mode === 'balance') assert.ok(await p.getByRole('dialog').count() > 0);
        const failed = structuredClone(f.writes.at(-1));
        f.recover();
        await p.getByText('Savings logged · $25.00', { exact: true }).filter({ visible: true }).waitFor();
        assert.deepEqual(f.writes.at(-1), failed);
        assert.equal(f.stored().balance, 975); assert.equal(f.stored().savingsTracker.current, 75);
        assert.equal(f.stored().savingsTracker.contributions.length, 1);
        assert.equal(f.stored().purchases[0].kind, 'savings');
        if (mode === 'balance') assert.equal(await p.getByRole('dialog').count(), 0);

        await openLog(f, mode, 'Savings');
        await field(p, 'Savings amount').fill('5'); await click(p, 'Already included in my balance');
        await save(f, 'Record savings');
        await p.getByText('Savings logged · $5.00', { exact: true }).filter({ visible: true }).waitFor();
        assert.equal(f.stored().balance, 975); assert.equal(f.stored().savingsTracker.current, 80);
        await income(f, mode, 100); await income(f, mode, 20);
        if (mode === 'purchases') await click(p, 'Savings · $12.00 to set aside →');
        await p.getByRole('heading', { name: 'To set aside', exact: true }).waitFor();
        assert.equal(await p.getByRole('button', { name: '✓ Mark set aside', exact: true }).count(), 2);
        assert.equal(await p.getByText('Has your balance already been updated to include this transfer?', { exact: true }).count(), 0);
        for (const width of [320, 390, 1280]) {
          await p.setViewportSize({ width, height: 844 });
          assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
          await p.getByRole('heading', { name: 'To set aside', exact: true }).scrollIntoViewIfNeeded();
          await p.screenshot({ path: `/private/tmp/sts-home-savings-${mode}-${width}.png` });
        }
        await p.setViewportSize({ width: 390, height: 844 });
        f.failSave(); await p.getByRole('button', { name: '✓ Mark set aside', exact: true }).first().click();
        await p.getByText('Changes not saved yet. Retrying automatically. Keep the app open.', { exact: true }).filter({ visible: true }).first().waitFor();
        const pending = structuredClone(f.writes.at(-1)), count = f.confirmedSaves();
        assert.equal(f.stored().savingsTracker.current, 80);
        assert.equal(await p.getByRole('button', { name: '✓ Mark set aside', exact: true }).isDisabled(), true);
        f.recover(); await until(() => f.confirmedSaves() > count);
        await until(async () => await p.getByRole('button', { name: '✓ Mark set aside', exact: true }).isEnabled());
        assert.deepEqual(f.writes.at(-1), pending);
        assert.equal(f.stored().balance, 1085); assert.equal(f.stored().savingsTracker.current, 90);
        assert.equal(f.stored().savingsTracker.contributions.length, 3);
        await click(p, 'More options'); await save(f, 'Balance already includes this');
        assert.equal(f.stored().balance, 1085); assert.equal(f.stored().savingsTracker.current, 92);
        await income(f, mode, 50);
        if (mode === 'purchases') await click(p, 'Savings · $5.00 to set aside →');
        await click(p, 'More options'); await save(f, 'Skip this set-aside');
        assert.equal(f.stored().balance, 1135); assert.equal(f.stored().savingsTracker.current, 92);
        assert.equal(f.stored().savingsTracker.incomeTargets.at(-1).dismissed, true);
        assert.equal(await p.getByRole('heading', { name: 'To set aside', exact: true }).count(), 0);
        await p.getByText('Activity', { exact: true }).first().click();
        await p.getByRole('button', { name: /^Moved to savings, Savings,/ }).first().waitFor();
        await p.getByText(/^Savings · /).first().waitFor();
        const snapshot = structuredClone(f.stored()), writes = f.writes.length;
        await p.reload(); await p.getByRole('button', { name: 'Import transactions', exact: true }).waitFor();
        await p.waitForTimeout(750); assert.deepEqual(f.stored(), snapshot); assert.equal(f.writes.length, writes);
        assert.deepEqual(f.errors, []);
        console.log(`PASS ${mode}: separate Savings category/history, validation, failed-save draft/retry, reflected transfer, multiple inline set-asides, one-tap completion/retry, reflected completion, skip, reload, 320/390/1280px`);
      } catch (error) {
        console.error(f.errors, (await p.locator('body').innerText()).slice(-4000));
        throw error;
      } finally { await f.context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
