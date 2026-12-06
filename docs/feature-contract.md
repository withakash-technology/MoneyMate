# Feature contract (read before touching anything)

Stack: Expo SDK 55 / RN 0.83, expo-router, **SQLite** on device (`lib/db`), Supabase sync (`lib/sync`),
money as **integer minor units** (`lib/money.js`, never floats), plain JS, Jest (`bun run test`).
All data writes go through `saveRow` / `removeRow` (`lib/db/write.js`): row + outbox entry in one transaction.
Per-feature data modules plug into `lib/data/store.js` via `lib/data/features/<name>.js` (stub files already registered;
overwrite only your own). UI hooks into the app through three pre-wired slots, each already pointing at a stub file you own:
`components/home/featureCards.js` (Home cards), `components/settings/featureSections.js` (Settings sections, props
`{ Section, Row, RowToggle }`), and routes pre-registered in `app/_layout.js` (`bills`, `wallets`, `debts`, `sms-review`).
Read `lib/data/store.js`, `lib/db/tables.js`, `lib/db/schema.js`, `__tests__/dataStore.test.js` for patterns.
Use `useFeature(name)` from `context/data/DataProvider.js` to read your slice/api in components.

## SQLite schema (already migrated, DO NOT edit lib/db/schema.js or lib/db/tables.js)
- `transactions` gained `wallet_id`, `to_wallet_id`, `source_ref` (unique when set). `type` may be `'expense' | 'income' | 'transfer'`.
  For a transfer: `wallet_id` = from, `to_wallet_id` = to, amount in `amount_minor`; transfers are NOT income/expense (stats ignore them).
- `recurring_transactions` gained `remind_days_before` (int, null = no reminder) and `auto_post` (1/0, 0 = remind only, do not auto-create). `frequency` may now be `'yearly'`.
- `wallets(id,user_id,profile_id,name,kind,icon,color,opening_balance_minor,fee_pct,is_default,is_archived,sort_order,currency,...)`;
  kind in cash|bkash|nagad|rocket|bank|card|other. `fee_pct` = cash-out charge percent (e.g. 1.85), nullable.
  Default wallet per profile: kind 'cash', id = `uuidFrom(profileId + ':cash')` (utils/uuid). Transactions with `wallet_id` null count toward it.
- `people(id,user_id,profile_id,name,phone,note,...)`
- `debt_entries(id,user_id,profile_id,person_id,wallet_id,kind,amount_minor,note,entry_date,due_date,...)`,
  kind: `lent` (you gave; person owes you), `borrowed` (you received; you owe), `got_back` (they paid you back), `paid_back` (you paid them back).
  Person balance = lent - got_back - borrowed + paid_back; positive = "Pabo" (they owe you), negative = "Dibo".
  Wallet effect (wallet_id set): lent -amt, borrowed +amt, got_back +amt, paid_back -amt. NOT income/expense.
- Wallet balance = opening_balance + income - expense - transfers out + transfers in (+ debt effects above), all integer minor units.
  Fee/charge on a transfer is a separate expense in default category `00000000-0000-0000-0001-000000000010` ("Fees & Charges").

## Add-transaction route params (owned by the wallets branch, used by reminders/sms)
`/add-transaction?type=&amount=&title=&category_id=&recurring_id=&wallet_id=&date=` prefill the form (amount as plain decimal text).

## Rules
- Work ONLY in your own worktree/branch; touch ONLY the files listed as yours in your brief. Shared files (`app/_layout.js`,
  `app/(tabs)/settings.js`, `app/(tabs)/index.js`, `lib/data/store.js`, `lib/db/*`, `context/data/DataProvider.js`,
  `package.json`/`bun.lock`/`app.json` except where your brief says) are the lead's; if you truly need a change there, put
  the exact snippet in your final report instead of editing.
- First run `bun install` in your worktree. Run `bun run test` before finishing; add Jest tests for your logic
  (test DB helper: `__tests__/helpers/sqliteTestAdapter.js`, fake server: `__tests__/helpers/fakeSupabase.js`).
- Commit on your branch with a clear message ending in `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
  Do not push, do not touch main or other branches, do not run `expo prebuild`/gradle (the lead builds the APK).
- User-facing strings in English, matching the app's existing tone. Use `logError` (lib/log.js), never silent `catch {}`.
- Final report: branch name, files changed, what was tested, anything you could not verify or need from the lead.
