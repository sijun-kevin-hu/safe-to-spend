# Safe to Spend API

Express and TypeScript REST API for authenticated Safe to Spend plans stored in Supabase.

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and add the Supabase project URL and publishable key.

3. Start the development server:

   ```bash
   npm run dev
   ```

The API runs at `http://localhost:3000` by default.

## Commands

- `npm run dev` starts the TypeScript development server with automatic reloads.
- `npm run check` checks TypeScript without producing build files.
- `npm test` builds the API and runs all backend tests.
- `npm run build` compiles TypeScript into `dist`.
- `npm start` runs the compiled production server.

## Code layout

`src/server.ts` configures Express and registers the routes in `src/routes/`. Request validation lives in `src/schemas/`; database compatibility helpers live in `src/lib/`.

## Endpoints

- `GET /health` returns the service status.
- `GET /auth/me` validates a Supabase bearer token and returns the current user.
- `GET /profile` returns the authenticated user's completed identity profile or `null`.
- `PUT /profile` validates and saves the authenticated user's display name and date of birth.
- `GET /plan` returns the authenticated user's stored plan or an empty plan.
- `PUT /plan` validates and saves the authenticated user's plan.

Protected endpoints require this header:

```text
Authorization: Bearer <supabase-access-token>
```

## Database migrations and deployment

Apply `sql/001_savings_percentage.sql` in the Supabase SQL editor **before** deploying this API version. It adds nullable `savings_amount` and `savings_percentage` columns and migrates existing nonzero goals into fixed amounts.

Tracking preferences now belong to `profiles`, while balances and purchase history remain in `plans`. Apply migrations in this order:

1. Apply `sql/002_tracking_preference.sql` if it has not already run.
2. Apply `sql/003_profiles.sql` once to create and backfill profiles.
3. Deploy this API version, which reads and writes preferences through `profiles`.
4. Apply `sql/004_drop_plan_tracking_preference.sql` to remove the unused column from `plans`.
5. Apply `sql/005_profile_identity.sql` before deploying the profile-onboarding client. It adds the date-of-birth field and identity validation constraints.

This project does not preserve tracking preferences previously stored in `plans`.

The nullable `savings_tracker` JSONB column (migration `20261207020627_independent_savings_tracker.sql`) retains legacy tracker data. Migration `20261209032715_money_movements.sql` adds a trigger protecting v2 savings contributions, income targets, linked income, and bill/savings activity against stale overwrites. Both migrations are applied; all 12 pre-existing plans were unchanged by the new migration and live checks. Owner RLS is unchanged.

Current `GET /plan` advertises `supportsMoneyMovements: true`. Tracker v2 adds `version: 2`, optional-rule selection (`incomeRule: null | { kind: "percentage" | "fixed", value }`), and `incomeTargets` with income IDs, captured rules/goal limits, and optional dismissal. Contributions may link to a `kind: "savings"` activity and allocations against pending targets. A savings activity reduces balance unless `balanceApplied: false`; that flag corresponds to a contribution recorded as `alreadyReflected: true`. Bill payments use purchase activity with `billId`. Whole-plan validation checks linked amounts, dates, IDs, and balance deltas. The server stores the supplied result without applying money a second time.

`savingsReserved` is derived from outstanding v2 targets minus their allocated contributions, excluding dismissed targets. It is zero for v1 trackers; legacy settings/reserves remain stored but are not reactivated. Null trackers still derive a starting saved total from completed legacy transfers only, without writing on read. A savings goal/current-total correction has no balance effect.

V2 reads require `X-Plan-Version: 2`. V2 writes require that header plus `moneyMovementVersion: 2` and a complete v2 tracker. Older clients receive 409 before overwriting or displaying a v2 plan. V1 plans remain readable by build 5. CORS permits the version header. The client verifies every persisted movement field and capability before confirming success. Explicit corrections/deletions advance the existing `activityRevision`; identical retries remain valid. Avoid rolling the API back to a pre-v2 version after v2 plans exist.

The production API is READY at deployment `dpl_8vWB6yb6urXV3r83WJYs23tXTnkT`, uploaded from the local backend source based on `bc02332` (the commit alone does not contain this uncommitted change). December 8 live checks in both modes passed bill/savings deductions, percentage/fixed targets, completion/retry, stale/old-client rejection, corrections, already-reflected savings, fresh sign-in/reload, and two-account isolation. Both temporary auth accounts and cascading data were deleted. See `../docs/demo-readiness.md` for client availability and phone rehearsal.

Frontend changes save automatically through `PUT /plan`; the API still validates the whole plan and uses the authenticated user's RLS policy. There is no database migration runner configured, so deploying code alone does not apply the SQL.

Run contract checks with:

```bash
npm run build
node --test tests/plan.test.cjs
```

## Purchase and income logging

The existing `purchases` array holds purchase, income, and balance_check_in activity entries. Purchase/income entries contain a positive `amount`, `id`, ISO `createdAt`, optional `note` (up to 120 characters), and optional `kind` (`purchase` or `income`). New entries include `balanceBefore` and `balanceAfter`. Balance check-ins use `kind: "balance_check_in"`, require before/after balances, and store a signed change in `amount` (including zero). A starting balance has `balanceBefore: null` and `amount: 0`. Validation rejects partial or inconsistent snapshots. Entries without a kind remain legacy purchases.

The client applies each entry once to the working balance and sends the resulting balance and complete history together in `PUT /plan`. The API validates and stores that snapshot without applying amounts again. A balance check-in replaces the working balance while retaining history. New savings transfers affect the balance; pending v2 income targets reserve spending money. Legacy percentage settings stay inactive.

Plan responses advertise `supportsIncome: true`. The client prevents income submission against older APIs and checks that saved entry kinds were preserved. This change reuses the existing JSONB column and requires no additional database migration. Deploy the API before the income-aware client, and avoid older API/client versions once income entries exist.

Production was updated on November 15, 2026. Health returns 200, and plan/profile/auth endpoints reject unauthenticated requests with 401. Signed-in production writes have not been tested in this task.

Balance check-in history and before/after snapshots were deployed to production on November 15, 2026. Existing JSONB storage supports the new entry shape without a database migration. Older entries are retained without reconstructing unknown balance details.

## Recurring bills

Each bill may include `recurrence` with `frequency` (`weekly`, `biweekly`, `monthly`, `yearly`), future `name` and `amount` defaults, `anchorDate`, and `nextDueDate`. Dates are valid local calendar strings (`YYYY-MM-DD`); the next repeat must be after the current due date. One-time bills omit this object. Bill IDs are unique within a plan.

The client reserves one outstanding occurrence per bill. Mark paid removes a one-time bill or replaces a recurring occurrence with the next one and a new ID. The payment is logged as a purchase and deducted from balance, unless the user explicitly chooses Already reflected. Overdue schedules advance a single payment at a time, and monthly/yearly calculations preserve the anchor through shorter months and leap years.

Editing this bill preserves future defaults. Editing future bills preserves the current payment; amount/name-only changes keep the original anchor. Stopping recurrence retains the current unpaid occurrence. Removing a recurring bill removes the current occurrence and template together.

The API returns `supportsRecurringBills: true`. Recurrence is stored inside the existing `bill_items` JSONB, so no new SQL migration is required. Client save confirmation checks all bill and recurrence fields; deploy this API before enabling recurring setup. Production deployment on November 15, 2026 is READY; health/auth checks pass, and signed-in production persistence/account isolation have been verified.

## Historical income-based savings (superseded by tracker v2)

Apply `../supabase/migrations/20261115164407_income_based_savings.sql` after legacy migrations 001–005. This additive migration is applied and recorded in production. Existing financial values were preserved. Legacy migrations were applied outside Supabase migration history; do not replay the profile-creation migration against the hosted database.

`supportsIncomeSavings` is true only when both new columns exist. `savingsIncomePercentage` selects From income; `incomeSavingsReserved` stores the accumulated virtual reserve. Logging income adds the rounded share once and stores optional `savingsAllocated` on that activity entry. Gross income still increases the balance fully. Purchases and check-ins preserve the reserve. Rate changes affect future entries, and the user can adjust Already reserved after moving money out of the tracked balance.

Deploy the schema before this API and client. Legacy clients cannot overwrite an active income strategy: omitted new fields return 409; partial fields return 400. Missing schema disables the strategy while legacy methods remain available. Whole-plan snapshot writes retain the existing concurrency model.

Verification: 47 unit/API tests, frontend/backend TypeScript, backend build, web export, browser flows at 320px, local PostgreSQL migration/constraint/RLS checks, and live authenticated two-account profile/plan persistence, allocation, retry, reload, recurrence metadata, validation and RLS isolation passed. Native-device testing remains pending.

Existing Supabase advisor findings remain unchanged: trigger-function execution grants ([linter guidance](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)) and disabled [leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). No authentication settings were changed.

## Historical savings cards and fixed allocations (superseded)

Migration `../supabase/migrations/20261115175430_income_savings_tasks.sql` adds `savings_income_amount`, extends the mutually exclusive strategy constraint, and protects completed transfer receipts against deletion by stale snapshots/older clients. It is applied in production. All six existing plans and their previous columns were preserved byte-for-byte; legacy reserve choices remain readable until the user explicitly chooses an income method. No historical allocations are recalculated.

The client offers Percentage or Fixed amount per income. Fixed allocations are capped at the received income. Each positive `savingsAllocated` on an income entry creates a pending card. Completing it adds `savingsSavedAt` to that income and a linked `savings_transfer` activity receipt, while reducing balance and reserve by the same amount. Duplicate IDs/completions are idempotent. An unallocated prior reserve appears as a carryover card; carryover transfer receipts remain in Saved and Activity. These are manual records of money moved elsewhere, not bank transfers initiated by the app.

`supportsSavingsTasks` gates the new controls; older clients cannot overwrite an active fixed-per-income setting. The API checks completed income/transfer pairs. The existing whole-plan snapshot model remains; conflicting stale writes are rejected rather than allowed to erase completed receipts and may require reopening the app.

Optional local reminders are device/account specific, off by default, and request permission only on opt-in. At most one daily 6 PM notification is scheduled while a confirmed saved snapshot has pending cards. It is cancelled when cards are completed, reminders disabled, or the account signs out. Web shows the native-app availability message. No remote push service or notification database is required. Native notification delivery/permission flows require device validation and a rebuild with the new Expo Notifications plugin.

Validation: 53 unit/API tests, TypeScript, backend build, web/iOS/Android exports, PostgreSQL constraint and stale-snapshot trigger checks, and synthetic-account browser flows covering allocation, cancel/confirm, failed save/retry, unchanged safe-to-spend, persistence, history, method switching, web fallback, and 320px layout. Current feature writes were not tested with a live signed-in production account. Existing advisor findings are unchanged (see links above).


## Activity corrections

Migration `../supabase/migrations/20261115181450_activity_editing.sql` adds `activity_revision` (default 0). It is applied to the hosted database. Deploy the API before enabling the client: `supportsActivityEditing` gates the controls, and `activityRevision` is included in plan snapshots and verified on save. The API is deployed READY in production as of November 15, 2026. Migration `../supabase/migrations/20261115185546_activity_conflict_response.sql` is also applied: conflicts use `PT409` so PostgREST returns HTTP 409 immediately instead of treating a rejected stale snapshot as a retryable transaction rollback. Local migration filenames match hosted migration history.

An explicit edit/delete increments the activity revision by exactly one; retries reuse it. After a correction, same-revision snapshots must preserve existing entries (normal logging and savings completion remain allowed). Stale, conflicting, or skipped revisions return 409. The trigger still protects completed savings receipts for clients that have not performed corrections. No existing plan contents are rewritten by the migration. This protects deliberate corrections; it does not implement general concurrent-device merging.

Corrections replay activity in saved ledger order, keeping check-ins as absolute anchors and preserving unknown snapshots for legacy entries. Income edits preserve the recorded allocation unless explicitly corrected; linked transfer amounts stay in sync. Deleting an income removes its linked transfer; deleting a savings transfer restores its pending savings allocation. Deleting a carryover transfer restores that reserve. These actions correct manual records and do not initiate bank transfers.

Validation: 44 frontend unit/API-client tests and 18 backend tests passed, along with frontend/backend TypeScript, backend build, web export, and browser checks at 320px. Browser checks cover amount/description edits, delete confirmation/cancel, persistence on reload, failed-save retry without early success, income allocations, check-in edits, invalid amounts, and overflow. PostgreSQL trigger tests are in `tests/sql/activity-editing.sql` and run in a rolled-back transaction after applying the migration to a local test database. Authenticated production checks passed for purchase edit/delete, linked income and transfer corrections, savings completion after an edit, reload persistence, identical retries, and stale-snapshot rejection. Disposable test accounts and their test data were removed afterward. Native-device verification remains pending.


## CSV activity history

Plan responses advertise `supportsCsvImport: true`. CSV entries are purchase/income records with `historyOnly: true`; they have no balance snapshots or savings allocations. The API preserves this marker and rejects historical check-ins, transfers, or attached financial snapshots/allocations. Client save confirmation requires the marker to survive, preventing an older API from silently changing the entry’s meaning. No new database migration is required.

The importer reads a CSV locally and sends only validated activity entries after the user reviews and confirms the import. Historical entries do not change the working balance or reserve. They count in monthly totals and date-filtered Activity, where the display is sorted by date without rearranging the financial ledger. Corrections skip historical entries when replaying financial activity. Avoid older clients after importing history: they do not understand the historical-entry semantics.

Validation: 55 frontend/parser/API-client tests, 19 backend tests, TypeScript, backend build, web/iOS exports, and synthetic-account browser checks passed. Browser checks cover local file selection, date presets/custom ranges, preview without mutation, confirmed import, failed-save retry without early success, reload, duplicate CSV import, invalid dates, historical editing without a balance change, and 320px layout. The production API is deployed READY (November 15, 2026). Live temporary-account checks passed for import/reload, unchanged balance and reserve, duplicate prevention, historical editing/deletion, and stale-snapshot rejection. All four existing Supabase migrations are confirmed applied; this feature adds no migration. Native file selection remains to be verified on device.


## Pay-period spending windows

`payPeriod` is nullable for existing/new accounts until onboarding, then `{ frequency, nextPayday }`. Frequencies: `weekly`, `biweekly`, `semimonthly` (1st/15th), `monthly`, `bimonthly` (every two months). `nextPayday` is an original calendar-date anchor, not a timestamp; clients roll it forward without changing balance. `supportsPayPeriod: true` enables the UI. Old clients that omit the field preserve the stored setting. Clients verify that saves return the same schedule.

The pay-period migration is applied to the hosted project. The production API was deployed READY on December 5, 2026, superseding the earlier blocked upload. Health returns 200 and protected plan/profile endpoints return 401 without authentication. The mobile calculation reserves outstanding overdue bills and projected repeats due before payday, with savings unchanged. Payday itself starts the next window; future income is not assumed.


## Irregular-income planning

`supportsIrregularPeriods: true` adds `frequency: "irregular"`. For this frequency, the existing `nextPayday` field stores a fixed, inclusive planning end date; it never rolls forward. Regular frequencies retain their original payday semantics. Older APIs without the capability hide irregular setup, and the client verifies the exact frequency and date after saving.

Migration `../supabase/migrations/20261205162717_irregular_planning_periods.sql` extends the pay-period constraint and documents the date semantics. It is applied in production. Its transactional row fingerprint check confirmed all nine existing plan rows were preserved; owner RLS is unchanged. The updated API is deployed READY as of December 5, 2026.

On the end date, Home prompts a review instead of showing an expired spending estimate. Users confirm their current balance and choose Two weeks, One month, or a custom future end date. The balance and date save together through the existing whole-plan snapshot. An unchanged balance creates no extra check-in; a changed balance creates one check-in. Bills, savings reserves, and previous activity carry forward. Failed saves keep the review open and retry the same snapshot. No income is inferred or added.

Validation: 75 frontend tests, 22 backend tests, frontend/backend TypeScript, backend build, web/iOS/Android exports, and synthetic-session browser checks at 320/390/1280px passed. Browser checks cover explicit Continue/Back, custom dates, both Home modes, review validation, changed/unchanged balances, preserved bills/savings/history, delayed/failed saves, retry, reload, old-API gating, and regular-schedule behavior. Production health/auth guards pass. Current-feature live authenticated save/reload remains unverified: automatic approval review rejected creating a disposable production auth account because auth-record creation and credential handling lacked explicit authorization; no account was created. Physical-device checks remain pending.
