// Throwaway-database check for migrations 0001..0008 (no real DB involved).
//
//   npm i @electric-sql/pglite   (in a temp dir, NOT in the repo)
//   node supabase/tests/migrations.test.mjs   (resolve pglite via NODE_PATH or run from that dir)
//
// Stubs auth.users / auth.uid() / the anon + authenticated roles, applies the
// chain in order, re-applies 0006-0008 and compares a schema fingerprint, then
// exercises tombstones, cascades, sync_pull scoping and source_ref uniqueness.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
let ok = 0;
const pass = (m) => { ok += 1; console.log('PASS', m); };

const BOOT = `
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to authenticated;
`;
const GRANTS = `grant all on all tables in schema public to authenticated;
  grant execute on function public.sync_pull(text,bigint,int) to authenticated;`;
const mk = async () => { const d = new PGlite(); await d.exec(BOOT); return d; };
let db = await mk();

const fingerprint = async () => {
  const q = async (s) => JSON.stringify((await db.query(s)).rows);
  return [
    await q(`select table_name, column_name, data_type, is_nullable, column_default
               from information_schema.columns where table_schema='public' order by 1,2`),
    await q(`select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint
              where connamespace='public'::regnamespace order by 1,2`),
    await q(`select indexname, indexdef from pg_indexes where schemaname='public' order by 1`),
    await q(`select tgrelid::regclass::text, tgname from pg_trigger where not tgisinternal order by 1,2`),
    await q(`select polrelid::regclass::text, polname from pg_policy order by 1,2`),
    await q(`select proname, md5(prosrc) from pg_proc where pronamespace='public'::regnamespace order by 1`),
    await q(`select id, name from public.categories order by id`),
    await q(`select version from public.app_migrations order by 1`),
  ].join('\n');
};

// 1. whole chain in order
for (const f of files) await db.exec(readFileSync(join(dir, f), 'utf8'));
await db.exec(GRANTS);
pass(`chain applies in order: ${files.join(', ')}`);

// 2. idempotent. (a) each new file run twice in a row on a fresh chain: 2nd run is a no-op
const sql = (f) => readFileSync(join(dir, f), 'utf8');
const mainDb = db;
for (const f of files.filter((x) => /^000[6789]/.test(x))) {
  db = await mk();
  for (const g of files.filter((x) => x <= f)) await db.exec(sql(g));
  const once = await fingerprint();
  await db.exec(sql(f));
  assert.equal(await fingerprint(), once, `${f} changed something on 2nd run`);
  pass(`${f}: second run in a row is a no-op`);
  await db.close();
}
// (b) re-running the whole new chain 0006..0008 in order on the finished DB is a no-op
db = mainDb;
const before = await fingerprint();
for (const f of files.filter((x) => /^000[6789]/.test(x))) await db.exec(sql(f));
assert.equal(await fingerprint(), before, 're-running 0006-0008 changed something');
pass('re-running 0006, 0007, 0008 in order on the finished DB is a no-op');
const applied = (await db.query(`select version from public.app_migrations order by 1`)).rows.map((r) => r.version);
assert.ok(['0006_bills', '0007_wallets', '0008_debts', '0009_tool_items'].every((v) => applied.includes(v)));
pass('app_migrations records 0006, 0007, 0008');

// helpers
const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const id = (n) => `00000000-0000-0000-00aa-${String(n).padStart(12, '0')}`;
const as = async (u) => { await db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','${u}',false);`); };
const su = () => db.exec('reset role');
await db.exec(`insert into auth.users values ('${A}'),('${B}')`);

const seed = async (u, p, n) => {
  await as(u);
  await db.exec(`
    insert into profiles (id,user_id,name) values ('${id(p)}','${u}','P${p}');
    insert into wallets (id,user_id,profile_id,name,kind,opening_balance,fee_pct) values
      ('${id(p + 1)}','${u}','${id(p)}','Cash','cash',100.50,null),
      ('${id(p + 2)}','${u}','${id(p)}','bKash','bkash',0,1.85);
    insert into people (id,user_id,profile_id,name) values ('${id(p + 3)}','${u}','${id(p)}','Rahim');
    insert into debt_entries (id,user_id,profile_id,person_id,wallet_id,kind,amount) values
      ('${id(p + 4)}','${u}','${id(p)}','${id(p + 3)}','${id(p + 1)}','lent',250);
    insert into recurring_transactions (id,user_id,profile_id,type,amount,frequency,start_date,next_due_date,remind_days_before,auto_post)
      values ('${id(p + 5)}','${u}','${id(p)}','expense',10,'yearly',now(),now(),3,false);
    insert into transactions (id,user_id,profile_id,wallet_id,to_wallet_id,source_ref,type,amount,title) values
      ('${id(p + 6)}','${u}','${id(p)}','${id(p + 1)}','${id(p + 2)}','sms:${n}','transfer',40,'move');
  `);
};
await seed(A, 100, 'a');
await seed(B, 200, 'a'); // same source_ref for a different user is fine
pass('new columns/tables accept inserts (yearly, remind/auto_post, transfer, wallets, people, debts); same source_ref across users ok');

// 3. unique (user_id, source_ref)
await as(A);
await assert.rejects(
  db.exec(`insert into transactions (id,user_id,type,amount,source_ref) values ('${id(900)}','${A}','expense',1,'sms:a')`),
  (e) => e.code === '23505');
pass('duplicate (user_id, source_ref) rejected with 23505');
await db.exec(`insert into transactions (id,user_id,type,amount) values ('${id(901)}','${A}','expense',1),('${id(902)}','${A}','expense',1)`);
pass('multiple rows with null source_ref are allowed');
await assert.rejects(db.exec(`insert into transactions (id,user_id,type,amount) values ('${id(903)}','${A}','bogus',1)`));
await assert.rejects(db.exec(`insert into recurring_transactions (id,user_id,type,amount,frequency,start_date,next_due_date) values ('${id(904)}','${A}','expense',1,'hourly',now(),now())`));
await assert.rejects(db.exec(`insert into wallets (id,user_id,profile_id,name,kind) values ('${id(905)}','${A}','${id(100)}','x','crypto')`));
await assert.rejects(db.exec(`insert into debt_entries (id,user_id,profile_id,person_id,kind,amount) values ('${id(906)}','${A}','${id(100)}','${id(103)}','gift',1)`));
await assert.rejects(db.exec(`insert into debt_entries (id,user_id,profile_id,person_id,kind,amount) values ('${id(907)}','${A}','${id(100)}','${id(103)}','lent',-1)`));
pass('type / frequency / wallet kind / debt kind / amount>=0 checks enforced');

// 4. default category
await su();
const cat = (await db.query(`select * from categories where id='00000000-0000-0000-0001-000000000010'`)).rows;
assert.equal(cat.length, 1);
assert.deepEqual([cat[0].name, cat[0].icon, cat[0].color, cat[0].type, cat[0].is_default, cat[0].user_id],
  ['Fees & Charges', 'receipt-outline', '#94A3B8', 'expense', true, null]);
pass("default category 'Fees & Charges' present");

// 5. sync_pull: pages every table, scoped to caller
const pullAll = async (u, table) => {
  await as(u);
  const rows = []; let since = 0; let pages = 0;
  for (;;) {
    const r = (await db.query(`select public.sync_pull('${table}', ${since}, 1) j`)).rows[0].j;
    rows.push(...r.rows); pages += 1; since = r.next_since;
    if (!r.has_more) break;
    assert.ok(pages < 50);
  }
  return rows;
};
const expectCount = { profiles: 1, wallets: 2, people: 1, debt_entries: 1, recurring_transactions: 1, transactions: 3 }; // A has 3 txns, B has 1 (see below)
for (const [t, n] of Object.entries(expectCount)) {
  for (const u of [A, B]) {
    const rows = await pullAll(u, t);
    assert.equal(rows.length, t === 'transactions' && u === B ? 1 : n, `${t} count for ${u}`);
    assert.ok(rows.every((r) => r.user_id === u), `${t} leaked another user's row`);
  }
}
const cats = await pullAll(A, 'categories');
assert.ok(cats.some((c) => c.id === '00000000-0000-0000-0001-000000000010'));
assert.ok(cats.every((c) => c.user_id === null || c.user_id === A));
pass('sync_pull pages (limit 1) all 7 tables, only own rows (+ shared default categories)');
await as(A);
await assert.rejects(db.query(`select public.sync_pull('app_versions', 0, 10)`), (e) => e.code === '22023');
pass('sync_pull rejects non-whitelisted tables');
await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false); set role authenticated`);
await assert.rejects(db.query(`select public.sync_pull('wallets', 0, 10)`), (e) => e.code === '28000');
pass('sync_pull rejects unauthenticated caller');
await as(B);
assert.equal((await db.query(`select count(*)::int c from wallets where user_id='${A}'`)).rows[0].c, 0);
await assert.rejects(db.exec(`insert into people (id,user_id,profile_id,name) values ('${id(950)}','${A}','${id(200)}','x')`));
pass('RLS: B cannot read or write A rows on new tables');
// pull since: wallet seq advances
await as(A);
const w = (await db.query(`select public.sync_pull('wallets', 0, 100) j`)).rows[0].j;
assert.ok(w.rows.every((r) => 'server_seq' in r && 'fee_pct' in r && 'opening_balance' in r));
pass('sync_pull rows carry server_seq and wallet columns');

// 6. tombstones on delete of each new table
await as(A);
await db.exec(`delete from debt_entries where id='${id(104)}'; delete from people where id='${id(103)}';
               delete from wallets where id='${id(102)}'`);
const tomb = async (t) => (await db.query(`select row_id from sync_tombstones where table_name='${t}' and user_id='${A}'`)).rows.map((r) => r.row_id);
assert.deepEqual(await tomb('debt_entries'), [id(104)]);
assert.deepEqual(await tomb('people'), [id(103)]);
assert.deepEqual(await tomb('wallets'), [id(102)]);
const pw = (await db.query(`select public.sync_pull('wallets', 0, 100) j`)).rows[0].j;
assert.deepEqual(pw.tombstones.map((t) => t.row_id), [id(102)]);
pass('deletes on wallets, people, debt_entries create tombstones (and sync_pull returns them)');

// wallet delete sets transaction wallet refs null and stamps the txn
const tx = (await db.query(`select wallet_id, to_wallet_id from transactions where id='${id(106)}'`)).rows[0];
assert.deepEqual([tx.wallet_id, tx.to_wallet_id], [id(101), null]);
pass('deleting a wallet nulls transactions.to_wallet_id (on delete set null)');

// 7. person delete cascades entries (re-seed), then profile cascade
await db.exec(`insert into people (id,user_id,profile_id,name) values ('${id(110)}','${A}','${id(100)}','Karim');
               insert into debt_entries (id,user_id,profile_id,person_id,kind,amount) values ('${id(111)}','${A}','${id(100)}','${id(110)}','borrowed',5);
               delete from people where id='${id(110)}'`);
assert.ok((await tomb('debt_entries')).includes(id(111)));
pass('deleting a person cascades to debt_entries with tombstone');

await db.exec(`insert into people (id,user_id,profile_id,name) values ('${id(120)}','${A}','${id(100)}','Salam');
               insert into debt_entries (id,user_id,profile_id,person_id,kind,amount) values ('${id(121)}','${A}','${id(100)}','${id(120)}','lent',5);
               insert into wallets (id,user_id,profile_id,name,kind) values ('${id(122)}','${A}','${id(100)}','Bank','bank')`);
await db.exec(`delete from profiles where id='${id(100)}'`);
for (const [t, rid] of [['wallets', id(101)], ['wallets', id(122)], ['people', id(120)], ['debt_entries', id(121)], ['transactions', id(106)]]) {
  assert.ok((await tomb(t)).includes(rid), `${t} ${rid} tombstone after profile delete`);
}
assert.equal((await db.query(`select count(*)::int c from wallets where profile_id='${id(100)}'`)).rows[0].c, 0);
pass('profile delete cascades tombstones to wallets / people / debt_entries / transactions');

// B untouched
await as(B);
assert.equal((await pullAll(B, 'wallets')).length, 2);
pass("A's deletes did not touch B");

// 8. purge covers new tables, delete_user still works
await su();
await db.exec(`update sync_tombstones set deleted_at = now() - interval '200 days' where table_name in ('wallets','people','debt_entries')`);
const purged = (await db.query(`select public.purge_sync_tombstones(90) n`)).rows[0].n;
assert.ok(Number(purged) >= 3);
assert.equal((await db.query(`select count(*)::int c from sync_tombstones where table_name in ('wallets','people','debt_entries')`)).rows[0].c, 0);
pass('purge_sync_tombstones removes aged tombstones of the new tables');

await as(B);
await db.exec('select public.delete_user()');
await su();
assert.equal((await db.query(`select count(*)::int c from sync_tombstones where user_id='${B}'`)).rows[0].c, 0);
assert.equal((await db.query(`select count(*)::int c from wallets where user_id='${B}'`)).rows[0].c, 0);
pass('delete_user cascades new tables and clears tombstones');

console.log(`\nALL OK (${ok} checks)`);
