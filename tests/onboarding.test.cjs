const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

// Render the real onboarding component with a failing/pending plan context.
// Capturing button props avoids needing a native UI runtime for this check.
function renderOnboarding(saveState, trackingPreference = null) {
  const buttons = [], writes = [];
  const output = {};
  const context = {
    trackingPreference, payPeriod: null, supportsPayPeriod: true,
    balance: '0', balanceUpdatedAt: null, purchases: [], billItems: [],
    savingsTracker: { goal: null, current: 0, contributions: [] }, saveState,
    setTrackingPreference: value => writes.push(value),
  };
  const source = ts.transpileModule(fs.readFileSync('src/components/tracking-preference.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const load = name => {
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    if (name === 'react-native') return { View: ({ children }) => children, Text: ({ children }) => children, StyleSheet: { create: value => value } };
    if (name === '@/context/plan-context') return { usePlan: () => context };
    if (name === '@/components/app-button') return { AppButton: props => { buttons.push(props); return null; } };
    if (name === '@/components/screen') return { Screen: ({ children }) => children };
    if (name === '@/constants/design') return { palette: {}, ui: {} };
    if (name === '@/lib/pay-period') return { payFrequencies: [] };
    if (name === './pay-period-picker') return { defaultPayPeriod: () => ({ frequency: 'biweekly', nextPayday: '2099-01-01' }), PayFrequencyPicker: () => null };
    if (name === '@/components/plan/save-status') return { SaveStatus: () => null };
    return {};
  };
  new Function('exports', 'require', source)(output, load);
  renderToStaticMarkup(React.createElement(output.TrackingOnboarding));
  return { buttons, writes };
}

for (const state of ['saved', 'pending', 'saving', 'error']) {
  test(`tracking and frequency draft navigation stay available while autosave is ${state}`, () => {
    const tracking = renderOnboarding(state);
    assert.notEqual(tracking.buttons.find(button => button.title === 'Continue').disabled, true);
    for (const name of ['Log purchases & income', 'Update my balance']) {
      assert.ok(tracking.buttons.some(button => button.title.includes(name)));
    }
    assert.deepEqual(tracking.writes, []);
    const frequency = renderOnboarding(state, 'purchases');
    assert.notEqual(frequency.buttons.find(button => button.title === 'Continue').disabled, true);
    assert.deepEqual(frequency.writes, []);
  });
}
