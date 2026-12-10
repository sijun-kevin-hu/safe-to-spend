# December 9 final demo

Updated December 9, 2026. The current uncommitted checkout based on `818fe5348f1abfd95a0e4ee9be7c14f37d09976b` includes the simplified savings page, Home Savings category, and one-tap set-asides. These changes are now in TestFlight build 9. Earlier money-flow and independent-savings checks below are identified separately.

## Client to use

Use a current TestFlight build or the current checkout in SDK 58-compatible Expo Go. TestFlight **1.0.0 (4)** was built November 18, before independent savings tracking; it omits the required tracker when saving and the current backend rejects that old contract. Do not use build 4 for the demo.

Use TestFlight **1.0.0 (9)** for the latest savings flow: goals removed from setup/Plan; Save from each income retained; separate Purchase / Income / Savings logging; compact pending savings grouped with the relevant controls; direct checkmarked completion; and distinct Savings activity entries. EAS build `f352bc8e-38ac-4d2d-9b68-9e8e03d12b0d` finished successfully. Submission `eb4c57e2-a6b0-4c33-8837-c13d9bf3fea1` uploaded that exact build. Apple confirms `processingState: VALID`, `internalState: IN_BETA_TESTING`, `externalState: READY_FOR_BETA_SUBMISSION`, and `expired: false`. Update Safe to Spend in TestFlight and confirm build **9** before presenting. [EAS build](https://expo.dev/accounts/kevinideas/projects/safe-to-spend/builds/f352bc8e-38ac-4d2d-9b68-9e8e03d12b0d).

The archive matched all 72 current client/config files and excluded local environment, signing and session files. This release reused the existing profile and managed credentials. The first upload stayed queued for over 30 minutes after the build completed and was canceled/retried using the same signed binary; Expo’s normal submission queue then showed about 55 minutes. No further build, paid-plan change, credentials reset, external beta review, or public release was performed. Local checks passed 92 frontend tests, TypeScript, iOS/Android/web exports, and both-mode browser savings/failure/retry/reload checks at 320/390/1280px. Physical-device installation, keyboard, touch and screen-reader behavior for this UI remain unverified.

Build **7** is the earlier bill-payment/savings-transfer release and lacks the December 9 simplified UI.

Build **6** was uploaded but is superseded by build 7, which also corrects upward edits to saved transfers so existing pending targets are covered. Build **5** is valid and available internally but retains the old independent-only savings behavior. No external beta review or public release is requested.

## Updated bill and savings checks

- Frontend/backend TypeScript and backend build pass. 88 frontend tests and 32 backend tests pass, including movement accounting, receipt validation, corrections/deletions, compatibility guards, and exact save confirmation.
- iOS, Android, and web production exports pass. Browser rehearsals pass in both modes: bill payment deduction and recurrence, savings deduction and failed-save retry, percentage income target, Home reminder after reload, set-aside completion, activity edit/delete, CSV, and reload. Layouts pass at 320/390/1280px.
- The additive money-movements trigger passes disposable PostgreSQL tests for receipt/target protection, stale rejection, correction, retry, and downgrade prevention. It is applied in production with no existing row changes.
- Production backend deployment `dpl_8vWB6yb6urXV3r83WJYs23tXTnkT` is READY from local source. Authenticated live checks pass in both modes for payments, savings transfers, percentage/fixed targets, pending/completed reserves, idempotent retries, old/stale-client rejection, corrections, already-reflected savings, fresh sign-in/reload, and isolation. The two temporary accounts and cascading data were deleted; all 12 pre-existing plans remain unchanged.
- Focused browser checks also pass fixed-amount rule entry, partial funding, upward savings correction, already-reflected bill/savings actions, skip, and reload in both modes.
- Updated native Android UI checks pass in Expo Go on Android 14 using a local synthetic API and the real backend validator: bill payment changes balance $1,000 → $800 while safe to spend remains $800; $100 income produces a $10 Home set-aside and $890 safe to spend; completion gives balance $890, savings $60, pending $0 with unchanged safe to spend. Manual $25 savings gives balance $865 and savings $85. No production accounts were created for this follow-up. The earlier live Android checks below cover shared auth/navigation/input flows. Physical-phone interaction still needs the rehearsal below.

## Verified checks

- The earlier independent-savings baseline passed 80 frontend tests and 29 backend tests. Frontend/backend TypeScript checks and the backend production build pass.
- Production exports succeed for iOS, Android, and web.
- Browser rehearsals use synthetic accounts and the actual backend plan validator. Both tracking modes pass bill creation, monthly recurrence, payment advancement, stopping repeats, removal, independent savings details/contributions, failed-save retry without duplicate contributions, purchases/income, activity corrections/deletion, CSV import, and save/reload. Layouts pass at 320, 390, and 1280 pixels.
- Guided onboarding passes in both modes, including Back/draft preservation, failed-save retry, reload, and irregular-period setup. Opening/reloading existing plans creates no unsolicited saves.
- Sign-in validation/retry, missing-profile setup, failed-profile-save draft retention, initial-plan-load failure/retry, and sign-out pass with intercepted requests.
- Expired irregular-plan review passes in both modes, including failed-save retry, keeping the review sheet open until confirmation, and avoiding duplicate balance history when the balance is unchanged.
- Production API health returns 200. Unauthenticated plan/profile access returns 401. Browser PUT preflight returns 204 with the expected CORS headers.
- The earlier production deployment matched the checked commit. Hosted savings/irregular-period migrations are present. Plans/profiles have RLS enabled with ownership checks, including update checks.
- Live production checks passed in both tracking modes with two explicitly approved temporary accounts: profile creation/reload, plan/bill/savings persistence, contribution retry without duplicates, income/purchase persistence, invalid-input rejection without changing stored data, and fresh email sign-in/reload. Direct Data API checks confirmed each account could read only its own plans and profiles.
- Both temporary accounts were signed out and deleted. Cleanup verified zero remaining test accounts/plans/profiles; all 12 pre-existing plans remain. Existing users' financial data was not edited.
- Email and Google providers are enabled. Email confirmation is currently disabled.
- The current app renders the sign-in screen in the local iPhone simulator. Automated native runtime inspection was inconclusive because the local debugger rejected the tooling connection; this is not a verified native end-to-end test.

## Android follow-up

Earlier independent-savings release: verified the app in SDK 58 Expo Go on a Pixel 6 / Android 14 emulator. Native checks passed for email sign-in, profile setup and birthday picker, onboarding/system Back, pay-period selection, balance/bill/savings setup, decimal input and keyboard dismissal, purchase/income sheets and confirmed saves, manual savings contributions (prior behavior), Plan navigation/system Back, switching Home modes, Activity history, saved-session/plan restoration after restarting the app, and sign-out. The final dummy plan had a $1,090 balance, one $200 bill, $890 safe to spend, $75 savings, one contribution, and three Activity entries. Stored values were independently confirmed in the hosted database.

The local emulator needed software graphics and explicit DNS; these were test-environment workarounds, with no app/backend code changes. A temporary network tunnel was removed before the final income/savings/reopen checks. The additional test account, sessions, plan, profile, and private test credentials were deleted afterward; all 12 pre-existing plans remain.

Android currently runs through Expo Go; no standalone Android APK/Play build is configured or recorded in EAS. Use email sign-in in Expo Go; Google sign-in requires an installed/development build. A physical Android phone, notification delivery, and native CSV file selection still need a rehearsal.

## Flow review

The revised flow now records bill payments and savings movements. **Already reflected** prevents double subtraction when a payment/transfer was logged separately or included in a later balance check-in. Safe to spend deducts pending income savings as well as bills; confirming a reserved payment/set-aside releases its reserve while reducing balance. Existing historical data is never applied again. Wait for the saved status before closing; unsaved edits are not a durable offline queue.

## Phone rehearsal before presenting

The December 9 savings UI described below is now in TestFlight build **9**. Build 7 retains the earlier controls.

1. Install/update to **TestFlight 1.0.0 (9)** and verify the build number. Use a dummy demo account. Google requires an installed/development build; use email sign-in in Expo Go.
2. Set a $1,000 spending-account balance (excluding existing savings), a payday after the bill date, and a $200 bill before payday. Home should show $800 safe to spend.
3. In Savings, use **Edit saved total → $50 → Update total**. This keeps balance $1,000 and safe to spend $800. **Add savings → $25 → Record savings** should give balance $975, savings $75, and safe to spend $775.
4. Mark the $200 bill paid and choose **Pay and subtract from balance**. Balance becomes $775; the bill reserve is released and safe to spend stays $775.
5. In Savings, choose **Percent → 10 → Save settings**. Log $100 income. Balance becomes $875; Home shows a $10 set-aside reminder and $865 safe to spend. The saved total remains $75.
6. Move the money yourself, then **Savings → ✓ Mark set aside** (or use the task inside Your balance in balance mode). Balance becomes $865, savings $85, and safe to spend stays $865. Use **More options → Balance already includes this** if your balance already includes that movement.
7. Wait for confirmation, close/reopen, and verify the same totals and Activity receipts. Check date picker, keyboard dismissal, scrolling, and sheets on the demo phone. In balance mode, purchase, income and savings entry are under **Log activity**.
8. If demonstrating notifications or CSV, rehearse actual notification permission/delivery and native file selection. A complete live Google sign-in, physical-phone notifications/background behavior, and native CSV selection remain unverified here.

## Follow-up after the demo

Expo Doctor passes 19/20 checks; its dependency check recommends newer SDK 58 package patches/minors. Versions were kept unchanged for this rehearsal. No critical database advisories were returned; warnings cover trigger-function execute grants, password protection configuration, and profile-policy query optimization. Evaluate these separately from the demo release.

## Repeat browser checks

Build the backend and export the app, then serve the export with clean-URL support (for example Expo's production server). With Playwright available on `NODE_PATH`, run from the project root:

```sh
ONBOARDING_URL=http://127.0.0.1:8094 node tests/browser/onboarding.cjs
ONBOARDING_URL=http://127.0.0.1:8094 node tests/browser/demo.cjs
ONBOARDING_URL=http://127.0.0.1:8094 node tests/browser/money-corrections.cjs
ONBOARDING_URL=http://127.0.0.1:8094 node tests/browser/savings.cjs
ONBOARDING_URL=http://127.0.0.1:8094 node tests/browser/home-savings.cjs
```

All remote browser requests are intercepted, and only synthetic account data is used.
