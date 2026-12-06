# MoneyMate

Premium personal expense tracker with offline-first sync via Supabase.

## Quick start

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go on your Android device.

## Tech

- **React Native 0.83 / Expo SDK 55**, expo-router (file-based routing), plain JavaScript
- **Supabase** (self-hosted on Coolify) for auth + cloud sync
- **expo-sqlite** is the on-device database: offline-first, one SQLite file
- **Money is stored as integers** (minor units, `lib/money.js`) - no floats in sums
- **Sync v2** (`lib/sync/`): an outbox of local changes pushed in order, and a
  cursor-based pull (`sync_pull` RPC) that also delivers deletes (tombstones)
- **Sentry** (optional) for crash reports, with amounts/titles/notes/emails scrubbed
- **Reanimated 4**, **react-native-svg** custom charts

## Folder map

```
app/                 expo-router screens
  (auth)/            welcome (Continue with Google)
  (tabs)/            index, history, analytics, categories, settings
  add-transaction.js modal sheet
  transaction/[id].js
  sync-issues.js     changes that could not upload (retry / discard)
components/          UI primitives + feature components
context/             AuthContext, ThemeContext, data/DataProvider (domain contexts + useData facade)
lib/db/              SQLite adapter, versioned schema, table mapping, atomic writes
lib/data/            store (all data logic, no React) and stats
lib/sync/            outbox, pull, engine (state machine), auto-sync wiring
lib/                 supabase client, secure session storage, auth flow, backup, updates, export
plugins/             Expo config plugins (ABI splits, release signing)
supabase/            migrations/ (apply in order), legacy/, seed/, docs/
```

## Environment variables (`.env`, see `.env.example`)

```bash
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_ANON_KEY=...
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=...
EXPO_PUBLIC_SENTRY_DSN=...        # optional; empty = no crash reporting
```

`SENTRY_AUTH_TOKEN` (source-map upload) is only ever set in your shell; add
`SENTRY_DISABLE_AUTO_UPLOAD=true` to build without a Sentry account.

## Database (Supabase)

Run the files in `supabase/migrations/` **in order**, once each, taking a
`pg_dump` first. They are idempotent and end with a commented rollback.
`0001` base schema, `0002` migration log, `0003` sync v2 (server_seq,
tombstones, `sync_pull`), `0004` money columns `numeric(14,2)`, `0005`
`app_versions.apk_sha256`. Tables: `profiles`, `categories`,
`recurring_transactions`, `transactions`, `user_settings`, `app_versions`,
plus `sync_tombstones` / `sync_meta`.

## Build a release APK

Release builds are signed with **your own keystore** and fail without it
(`plugins/with-release-signing.js`). Create it once and keep it (and its
passwords) somewhere safe - losing it means installed apps can never be
updated:

```bash
keytool -genkeypair -v -storetype JKS -keystore ~/moneymate-release.jks \
  -alias moneymate -keyalg RSA -keysize 2048 -validity 10000
```

Put the values in `~/.gradle/gradle.properties` (never in the repo):

```
MONEYMATE_UPLOAD_STORE_FILE=/Users/you/moneymate-release.jks
MONEYMATE_UPLOAD_STORE_PASSWORD=...
MONEYMATE_UPLOAD_KEY_ALIAS=moneymate
MONEYMATE_UPLOAD_KEY_PASSWORD=...
```

Then:

```bash
bun install
bun run test
bunx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease
apksigner verify --print-certs app/build/outputs/apk/release/app-arm64-v8a-release.apk
shasum -a 256 app/build/outputs/apk/release/*.apk
```

Add the release keystore's SHA-1 (`keytool -list -v -keystore ...`) to the
Android OAuth client in Google Cloud or Google sign-in fails with
`DEVELOPER_ERROR`.

## Releasing an update

Bump `version` (package.json + app.json) and `android.versionCode`, build,
publish the APK on GitHub Releases, then update the `app_versions` row
(`apk_url`, `apk_sha256`, `release_notes`). The in-app updater only opens
https links on GitHub hosts and shows the SHA-256 for comparison.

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
(`supabase/docs/coolify-auth-env.md` lists the exact lines):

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

Every write goes to SQLite and the outbox in one transaction; reads come from the local database. Sync runs shortly after a change, on reconnect, on app foreground and every 5 minutes. A change that keeps failing is retried with backoff and then moved to **Sync issues**, where it can be retried or discarded. Deletes propagate to other devices through server tombstones.
