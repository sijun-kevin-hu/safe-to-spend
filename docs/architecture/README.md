# Sprint 5 architecture diagram

Use `safe-to-spend-architecture.png` in the project notebook. The PNG is 4160 × 3480 pixels; the SVG is a scalable, editable alternative. Both depict the same implementation.

## Suggested notebook caption

The Android and iOS apps share a React Native/Expo frontend that maintains the working balance, projects recurring bills within the selected planning window, reserves savings, and calculates Safe to Spend. CSV files are parsed and previewed on the device; confirmed imports add historical activity without changing the working balance. Valid plan snapshots pass through the authenticated Express API on Vercel to Supabase PostgreSQL, where owner Row Level Security restricts access. The diagram expands the profiles and plans tables and the JSON fields used for bills, planning periods, and activity. Users currently provide bank information manually or through exported CSV files; automatic bank syncing is deferred.

## Interpretation

- `profiles.id` and `plans.user_id` identify the authenticated user. The arrows show identity and ownership associations, with one profile and one plan per user; they do not imply that the client directly queries application tables.
- The API uses the user's token when querying profiles and plans. Supabase Auth issues sessions and verifies bearer-token identities for API requests.
- Only selected database columns are shown. `pay_period`, `bill_items`, and `purchases` are JSON fields inside `plans`, not separate tables. The legacy column `savings_goal` is omitted; the API continues populating it for compatibility.
- The `purchases` array contains purchases, income, balance check-ins, and savings-transfer entries. `historyOnly` identifies imported historical purchase/income entries.
- The API derives the savings reserve. The client derives the bill-window reserve and Safe to Spend. Expected future income is never added automatically.
- Regular windows end before payday; irregular windows include their selected end date. Outstanding overdue bills remain reserved. An irregular plan requests review on its end date.
- Bank syncing and behavioral analytics are not implemented. Notifications are outside the current evaluation scope and are not shown.

## Owning implementation

- Authentication and routes: `backend/src/middleware/require-auth.ts`, `backend/src/server.ts`
- Stored fields and validation: `backend/src/types/plan.ts`, `backend/src/types/bill.ts`, `backend/src/schemas/plan.ts`, `supabase/migrations/`
- Plan state, financial actions, and saving: `src/context/plan-context.tsx`, `src/lib/plan.ts`, `src/lib/plan-api.ts`, `src/lib/autosave.ts`
- Planning windows: `src/lib/pay-period.ts`
- CSV import: `src/lib/activity-csv.ts`, `src/components/home/csv-import.tsx`

Prepared from the current implementation on December 6, 2026. No application or database changes were made for this diagram.
