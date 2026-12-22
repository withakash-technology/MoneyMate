# Tools contract (read before building a tool)

Also read `docs/feature-contract.md` for money, DB and test conventions. Where the two differ, this file wins.

## What exists (do not edit)
- Tools tab `app/(tabs)/tools.js`, registry `constants/tools.js`, routes under `app/tools/`.
- Data: one table `tool_items`, already synced. No schema, table or migration changes.
  `const { items, add, update, remove } = useTool('<kind>')` from `lib/tools/useTool.js`.
  Item: `{ id, kind, title, data: {}, due_date: ISO|null, created_at, updated_at }`.
  `add({ title, data, due_date })`; `update(id, { title?, data?, due_date? })` merges `data`.
  Choose kind names prefixed by your tool slug, e.g. `bazar_item`, `medicine`, `bike_fuel`.
  Keep each item small (under 60 KB); never store images or base64 in `data`.
- UI kit `components/tools/ToolKit.js`: `ToolScreen`, `Group`, `ItemRow`, `FormSheet`, `DateField`.
  Also `components/ui/*` (Input, Button, Chip, Toggle, SegmentedControl, EmptyState, Sheet),
  `useToast()` from `components/ui/Toast`, `Alert` from `lib/alert` (never React Native's),
  `formatAmount(major, currency)` from `utils/currency`, `parseAmountInput` / `toInputText` from `lib/money`.
- Money to a transaction: `router.push({ pathname: '/add-transaction', params: { type: 'expense', amount: '120', title: 'Rice' } })`.
  Tools never write transactions, wallets or debts directly.
- Reminders: if your tool has a stub `lib/tools/planners/<slug>.js`, implement it as a PURE default export
  `plan({ items, now, windowEnd }) => [{ id, date: Date, title, body, url: '/tools/<slug>' }]`.
  `items` holds every tool's items: filter by your kind. Ids must be stable and unique. Window is 30 days,
  200 reminders in total across all tools, so repeating reminders (daily) emit at most 7 days.

## Rules
- Trust first: no new permissions, no location, contacts, SMS or call log, no network calls, no analytics.
  Never log item contents (`logError(tag, error)` only).
- Money is integer minor units (`lib/money.js`), never float sums. Store amounts as `..._minor`.
- Style: `themedStyles` + theme tokens (`constants/theme.js`), works in dark and light. Sentence case,
  no emoji, no gradients, no glows, no uppercase tracked labels. Touch targets at least 44.
- UI strings are short, plain English like the rest of the app; Bangla names in Latin letters are fine.
- Every screen needs a useful empty state with a button to add the first record.
- Put pure logic in `lib/tools/<slug>.js` and test it in `__tests__/tools/<slug>.test.js`.
- Touch only the files your brief lists (your `app/tools/<slug>.js`, `lib/tools/<slug>.js`, your planner,
  your components under `components/tools/<slug>/`, your tests). `package.json`, `app.json` and shared files
  belong to the lead unless your brief says otherwise. Dependencies you may need are already installed.
- Run `bun run test` before finishing. Commit on your branch. Never push, never switch or merge branches,
  never run `expo prebuild` or gradle. Commit messages end with
  `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`.
- Final report: what you built, what you verified and how, what you could not verify, anything needed from the lead.
