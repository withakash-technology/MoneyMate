# MoneyMate

Premium personal expense tracker with offline-first sync via Supabase.

## Quick start

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go on your Android device.

## Tech

- **React Native** (Expo SDK 51, expo-router file-based routing)
- **Supabase** for auth + cloud sync (`ronshlkujncivanmvbdz.supabase.co`)
- **AsyncStorage** offline-first cache; queue-based sync
- **Reanimated 3** for spring animations & gestures
- **react-native-svg** for custom pie/bar/line charts (no chart-kit dependency at runtime)

## Folder map

```
app/                 — expo-router screens
  (auth)/            — welcome (Continue with Google)
  (tabs)/            — index (dashboard), history, analytics, categories, settings
  add-transaction.js — modal sheet
  transaction/[id].js
components/          — UI primitives + feature components
context/             — AuthContext, DataContext (single source of truth)
lib/                 — supabase client, syncManager, notifications, recurring, export
utils/               — currency, date, haptics, uuid
constants/           — theme, default categories, icon picker set
```

## Design system

See `constants/theme.js` — Midnight Purple aesthetic with 1px white-opacity borders, restrained purple glows, diagonal gradients on the hero card and FAB only.

## Build APK

```bash
npm install -g eas-cli
eas login
eas build:configure
eas build -p android --profile preview
```

## Supabase tables (already provisioned server-side)

- `transactions` (id, user_id, type, amount, title, note, category_id, date, recurring_id, updated_at)
- `categories` (id, user_id, name, icon, color, type, is_default, updated_at)
- `recurring_transactions` (id, user_id, type, amount, title, note, category_id, frequency, start_date, next_due_date, end_date, is_active, updated_at)
- `user_settings` (id, user_id, currency, monthly_budget, alert_threshold, notifications_enabled, updated_at)

RLS policies and the auto-default-categories trigger run server-side.

## Google sign-in (the only way in)

Accounts are Google-only — no passwords, no email codes. The app shows
Google's native account sheet and exchanges the ID token with Supabase
(`signInWithIdToken`), so there is no browser redirect, callback URL or
redirect allow-list to maintain.

It needs a **development / release build** (`bunx expo run:android`); it does
not run in Expo Go.

**1. Google Cloud Console → Credentials** create two OAuth client IDs:

- **Web application** — its client ID goes in `.env` and on the server (below).
  Add `https://<your-supabase-host>/auth/v1/callback` as an authorized redirect
  URI (Supabase insists the provider be configured with one).
- **Android** — package name `com.akash.moneymate` + the SHA-1 of the keystore
  the build is signed with (`cd android && ./gradlew signingReport`; the debug
  and release keystores have different SHA-1s, add both).

**2. App `.env`** (see `.env.example`)

```bash
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<web client id>
```

**3. Supabase server** — enable the Google provider with the *web* client ID.
On self-hosted Coolify these are the `supabase-auth` service's variables
(`supabase/coolify-auth-env.md` lists the exact lines):

```bash
GOTRUE_EXTERNAL_GOOGLE_ENABLED=true
GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=<web client id>
GOTRUE_EXTERNAL_GOOGLE_SECRET=<web client secret>
GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI=https://<your-supabase-host>/auth/v1/callback
```

Server variables live only on the server — never in the app's `.env`.

An existing email account is linked automatically when the same Google
address signs in, so its data is kept.

## Offline behavior

An account is required: sign in with Google once (needs internet). After that the app works fully offline.

Every write hits AsyncStorage first, then enqueues a sync action. Reads come from local cache. When network returns, the queue drains automatically. App-foreground & 5-minute interval also trigger `fullSync`.
