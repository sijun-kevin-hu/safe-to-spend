# Safe to Spend

Safe to Spend helps you answer **“How much can I spend?”** without connecting a bank account. It is built with Expo, React Native, and TypeScript, with an Express API and Supabase for sign-in and storage.

```text
Safe to spend = spending-account balance − upcoming bills − pending savings set-asides
```

## What the app does

- **Home:** see your spending room and log purchases, income, or savings in separate categories, or check in with your current balance.
- **Plan:** manage recurring bills, a payday or custom planning window, and your saved total. Optionally set aside a fixed amount or percentage of newly logged income.
- **Activity:** view, correct, or delete entries and import historical transactions from CSV without changing your balance.

Enter your spending-account balance, excluding money already in savings. Bill payments and savings transfers subtract from that balance. For a transfer already included in your balance, select **Already included in my balance**; bill payments offer **Already reflected in my balance**. Saved-total corrections do not change your spending balance. The app records money movements; it does not transfer money between bank accounts.

Changes save to your account automatically after you confirm a form. Keep the app open until it shows that changes are saved; failed saves retry automatically.

## Run locally

### 1. Install

You need **Node.js** (recommended: 22.17.1 from `.nvmrc`), npm, and either a browser or an Expo Go app compatible with **Expo SDK 58**. After cloning, use `nvm use` if you manage Node with nvm.

```bash
git clone https://github.com/sijun-kevin-hu/safe-to-spend.git
cd safe-to-spend
npm ci
cp .env.example .env
```

### 2. Configure

Use the Supabase URL and **publishable** key supplied by the project owner. The app and API must use the same Supabase project.

```dotenv
EXPO_PUBLIC_SUPABASE_URL=your-supabase-project-url
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
EXPO_PUBLIC_API_URL=https://safe-to-spend-chi.vercel.app
```

The deployed API is the default, so you do not need to run a backend to try the app. It uses real account storage. Never put a Supabase secret or service-role key in the app's environment file.

### 3. Start

```bash
npm start
```

Press **w** for a browser, or scan the QR code with Expo Go on a phone connected to the same network. Create an account, confirm your email if prompted, and complete setup. Email sign-in works in Expo Go; [Google sign-in requires additional configuration](docs/google-sign-in.md).

If the phone cannot connect, try `npx expo start --tunnel`. After changing `.env`, restart with `npx expo start --clear`.

## Run the API locally (optional)

In a second terminal, from the repository root:

```bash
cd backend
npm ci
cp .env.example .env
```

Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `backend/.env` to the same project used by the app, then start the API:

```bash
npm run dev
```

Check [http://localhost:3000/health](http://localhost:3000/health); it should return `{"status":"ok"}`. The API still needs a configured Supabase project and schema. See [backend setup and migration details](backend/README.md); there is no automatic database setup command.

Set `EXPO_PUBLIC_API_URL` in the root `.env` and restart Expo:

| Running the app on | Local API URL |
| --- | --- |
| Browser or iOS simulator on your Mac | `http://localhost:3000` |
| Android emulator | `http://10.0.2.2:3000` |
| Physical phone | `http://YOUR_COMPUTERS_LAN_IP:3000` |

For a phone, keep both devices on the same network and allow port 3000 through your computer's firewall. `localhost` on a phone refers to the phone itself.

## Development checks

From the repository root:

```bash
npm test                  # App logic, API client, autosave, and onboarding
npm run check             # App TypeScript
npm test --prefix backend # Build and test the API
npm run check --prefix backend
npm run build --prefix backend
```

`npm run ios`, `npm run android`, and `npm run web` start the corresponding Expo target. The iOS simulator requires macOS and Xcode; the Android emulator requires Android Studio.

## Code map

| Location | Purpose |
| --- | --- |
| `src/app/` | Home, Plan, Activity, and navigation |
| `src/components/` | Screen sections and reusable controls |
| `src/context/` | Authentication and shared plan state |
| `src/hooks/` | Shared React hooks |
| `src/lib/` | Financial rules, API clients, plan snapshots, and autosave |
| `backend/src/routes/` | Profile and plan endpoints |
| `backend/src/schemas/` | API input validation and financial consistency checks |
| `backend/sql/`, `supabase/migrations/` | Database changes |
| `tests/`, `backend/tests/` | Automated checks |

The app signs in through Supabase Auth and sends plan/profile requests through Express. The API validates snapshots and stores them using the signed-in user's token; Supabase Row Level Security keeps accounts separate. See [backend API details](backend/README.md), [project decisions](PROJECT.md), and [demo/test records](docs/demo-readiness.md) for more detail.

Developed for CS4261 with assistance from Codex.
