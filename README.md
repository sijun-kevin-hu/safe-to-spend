# Safe to Spend

Safe to Spend is a privacy-first Expo and React Native app that shows how much money remains after accounting for upcoming bills, and pending savings set-asides, with savings goals and progress tracking. It uses Supabase for authentication and database storage and an Express REST API deployed on Vercel.

## Requirements

- Node.js 22.13+ on the 22.x line, 24.3+ on the 24.x line, or 26+
- npm
- An SDK 58-compatible Expo Go app on an iOS or Android device
- A Supabase project URL and publishable key from the project owner

If you use nvm, run `nvm use` to select the Node 22.17.1 version in `.nvmrc`.

## Run the mobile app

1. Clone the repository and enter its  directory:

   ```bash
   git clone https://github.com/sijun-kevin-hu/safe-to-spend.git
   cd safe-to-spend
   ```

2. Install the mobile dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env`:

   ```bash
   cp .env.example .env
   ```

4. Add the supplied Supabase project URL and publishable key to `.env`. Keep the deployed API URL as shown:

   ```text
   EXPO_PUBLIC_SUPABASE_URL=your-project-url
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   EXPO_PUBLIC_API_URL=https://safe-to-spend-chi.vercel.app
   ```

   Only use the Supabase publishable key in the mobile app. Never put a secret or service-role key here.

5. Start Expo with a cleared cache:

   ```bash
   npx expo start --clear
   ```

6. Connect the phone and computer to the same network. Open Expo Go and scan the QR code shown by Expo. If local network discovery does not work, start with `npx expo start --tunnel` instead.

7. Create an account and sign in. If email confirmation is enabled, confirm the email before signing in. Edit the balance on Home and bills or savings on Plan. Plan changes save automatically; savings details and contributions have explicit save buttons.

## Google sign-in

1. In Google Cloud, create a **Web application** OAuth client. Register your Supabase Auth callback, `https://<project-ref>.supabase.co/auth/v1/callback`, as an authorized redirect URI.
2. Enable Google in the Supabase Auth provider settings and enter the Google client ID and secret there.
3. In Supabase **Auth → URL Configuration**, add `safetospend:///` to the redirect allow list. For web, also add the exact app root URL for each environment, including the trailing slash.
4. Test native sign-in in a development build or installed app. Expo Go can still be used for email sign-in. On web, test from the app's configured origin.

## Run the backend locally (optional)

The mobile app uses the deployed API by default, so running the backend locally is not required. To work on the backend:

1. Enter the backend directory and install its dependencies:

   ```bash
   cd backend
   npm install
   ```

2. Copy `backend/.env.example` to `backend/.env` and enter the Supabase project URL and publishable key.

3. Start the development server:

   ```bash
   npm run dev
   ```

The local API runs at `http://localhost:3000`. To make the mobile app use it, change `EXPO_PUBLIC_API_URL` in the root `.env` to an address your phone can reach, such as your computer's local network IP address, and restart Expo.

## Useful commands

- `npm start` starts Expo.
- `npm run ios` opens the iOS target.
- `npm run android` opens the Android target.
- `npm run web` opens the web target.
- `npx tsc --noEmit` checks the mobile TypeScript code.
- From `backend`, `npm run check` checks the backend TypeScript code.
- From `backend`, `npm run build` builds the backend.

## Backend API

Production API: [https://safe-to-spend-chi.vercel.app](https://safe-to-spend-chi.vercel.app)

- `GET /health` checks service availability.
- `GET /auth/me` returns the authenticated user.
- `GET /plan` retrieves the authenticated user's plan and tracking preference.
- `PUT /plan` validates and saves plan data while storing the tracking preference in the user's profile.

Protected endpoints require a Supabase access token. Plan and profile data are separated by user through Supabase Row Level Security.

## Bills and savings

Safe to spend = spending-account balance − upcoming bill reserve − pending income savings. Exclude money already in savings when entering a starting balance or balance check-in.

- **Mark paid** records a bill purchase, subtracts its amount from the balance, and removes/advances the unpaid bill. Paying an already-reserved bill leaves safe to spend unchanged. Choose **Already reflected in my balance** if the payment was logged separately or included in a balance check-in.
- **Add savings** increases the saved total and subtracts from the balance. It covers pending income savings first. The alternate **Already reflected in my balance** records the saved amount without another balance deduction. The app does not move real money between accounts.
- Goal/current-savings details correct money already saved and do not change the spending balance.
- **Save from each income** supports an optional percentage or fixed amount. Only future income logged in the app creates a Home reminder, capped by that income and the remaining goal. Pending amounts are immediately excluded from safe to spend. **Mark set aside** subtracts the confirmed transfer from the balance and releases its reserve, leaving safe to spend unchanged. Skipping releases the reserve without changing money. Turning the rule off keeps existing reminders. A goal alone creates no reminders.
- Activity corrections/deletions adjust linked savings totals and pending targets. Later balance check-ins remain anchors; deleting an income does not undo money already moved to savings. Bill-payment corrections do not recreate the bill schedule.

The existing savings-tracker migration and additive `supabase/migrations/20261209032715_money_movements.sql` are applied. The API is deployed with `supportsMoneyMovements: true`. Clients send `X-Plan-Version: 2` and write `moneyMovementVersion: 2`; once a plan uses the new flows, older clients must update. Historical settings, allocations, contributions, and transfers are preserved and never automatically applied again.

Use **TestFlight 1.0.0 (7)** for these changes; it is valid and available to internal testers. Rehearsal steps are in [demo readiness](docs/demo-readiness.md). Build 5 remains the prior independent-savings version. Expo Go can run the current checkout with email sign-in; Google requires an installed/development build.

## Verification

See [the final-demo readiness record](docs/demo-readiness.md) for the December 8 checks, current TestFlight status, and the phone rehearsal.

Android core flows were also verified natively in SDK 58 Expo Go on an Android 14 emulator, including onboarding, date pickers/system Back, bills, savings, purchases/income, Home modes, history, reopening, and sign-out. No standalone Android APK/Play build is prepared; use the current checkout in Expo Go with email sign-in. Physical-phone reminders and CSV selection still need verification.

Sprint 5 passes local unit/API checks, TypeScript, backend build, all three platform exports, synthetic browser save/retry/reload flows, and a disposable PostgreSQL preservation check. December 8 live checks verified authenticated profile/plan/savings/transaction persistence, fresh sign-in/reload, and two-account isolation; temporary test accounts were deleted afterward. Current-client physical-device behavior still needs a rehearsal.

Earlier releases were tested on a physical device for account creation/sign-in, saving a plan, restoring the plan after restarting, signing out, and keeping two users' plans separate.

## Technology

- Expo SDK 58 and React Native 0.88
- TypeScript and Expo Router
- Express REST API
- Supabase Auth and PostgreSQL
- Vercel backend deployment

This project was developed with assistance from Codex. See `PROJECT.md` for the product rationale, interview findings, implementation decisions, and debugging notes.
