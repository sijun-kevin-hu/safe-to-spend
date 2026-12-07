# Onboarding persistence investigation — December 7, 2026

## Cause and error path

The screenshot shows a plan autosave error before onboarding was submitted.
Selecting either tracking mode only changes the local `choice` draft. It does
not call the API until setup finishes.

`Autosave` compared snapshots with raw `JSON.stringify`. Earlier provider code
(for example, commit `8760dab`) initialized the saved snapshot with `payPeriod`
first, but built the current snapshot with that property after
`trackingPreference`. Those objects contain the same values but serialize
differently. Mounting onboarding therefore scheduled an unnecessary PUT.
The current provider happens to construct both objects in matching order;
that incidental ordering did not fix the underlying comparison defect.

A rejected PUT or a failed response-confirmation check makes `requestPlan`
throw. `Autosave.flush()` catches that exception, sets `saveState` to `error`,
and retries every five seconds. `SaveStatus` converts that state into the exact
reported message: “Changes not saved yet. Retrying automatically. Keep the app
open.” The preference screen disabled Continue whenever that shared state was
not `saved`, so an unrelated save failure blocked local draft navigation.
This affects both `balance` and `purchases`.

The comparison failure is reproduced by the new tests against the original
autosave implementation: the unchanged plan is written and retried repeatedly.
The screenshot's original HTTP response is unavailable. Recent available
production logs did not recover that request, so its specific rejection
(HTTP error versus response-confirmation failure) cannot be established.
One existing, intentional compatibility guard returns HTTP 409 when an old
client omits `savingsTracker` after the independent-savings migration; the guard
remains in place to protect saved data. It is a possible rejection, not a
confirmed cause of this screenshot.

## Fix

- Compare canonical JSON snapshots with recursively sorted object keys.
  Preserve array ordering and every value, so actual edits still save.
- Allow tracking/frequency draft navigation, and entry into guided setup,
  regardless of a background save's status. Back retains the existing drafts.
- Retain the final save guard, duplicate-submission guard, automatic retry,
  and confirmation requirement before opening Home.

No API, schema, authentication, or RLS changes were necessary. Read-only hosted
inspection found the expected plan/profile columns and constraints, including
nullable tracking preferences and the savings tracker column, and owner-scoped
SELECT/INSERT/UPDATE policies. No production accounts or plans were changed.

## Regression checks

- Frontend: 80 tests; backend: 29 tests; both TypeScript checks, backend build,
  and web/iOS/Android exports.
- Comparison tests fail against the original autosave implementation and pass
  with the fix, including nested JSONB ordering and real array/value edits.
- Component tests render the real onboarding component with saved, pending,
  saving, and error states to check draft navigation remains available.
- API contract tests confirm both tracking preferences and reject a response
  that discards the selected mode.
- Browser: both modes, no mount/partial save, selections/date/balance retained
  through Back, failed final save, automatic retry of the identical snapshot,
  reload, and one starting balance entry. Replay/skip also checks irregular
  planning and preservation of existing balance, bills, history, and savings.
  All network requests use synthetic data and are intercepted.

Run unit checks with `npm test`; backend checks with `npm run check`,
`npm run build`, and `node --test tests/*.test.cjs` from `backend/`.
For browser regression, export web to a temporary directory and serve it locally.
With Playwright available, run
`ONBOARDING_URL=http://127.0.0.1:8094 node tests/browser/onboarding.cjs` from the
repository root. The export and test must use the same Supabase URL configuration;
the script reads the root `.env` or `EXPO_PUBLIC_SUPABASE_URL` environment variable.

## Release needs

Ship/reload the updated client to use the fix. No new backend deployment or SQL
migration is needed. Nothing was pushed or deployed. Physical-device and live
authenticated persistence checks remain unverified by this local regression.
