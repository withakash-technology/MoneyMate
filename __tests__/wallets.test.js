import { createDataStore } from '../lib/data/store';
import { computeMonthlyStats } from '../lib/data/stats';
import { defaultWalletId } from '../lib/data/features/wallets';
import { makeTestDb } from './helpers/sqliteTestAdapter';

const setup = async () => {
  const db = await makeTestDb();
  const store = createDataStore({ db, getUserId: () => 'u1' });
  await store.init();
  return { db, store };
};
const queued = async (db, table) => (await db.all('SELECT * FROM outbox WHERE table_name = ?', [table])).length;

describe('wallets feature', () => {
  test('seeds one default Cash wallet per profile, idempotently, with a deterministic id', async () => {
    const { db, store } = await setup();
    await store.init();
    await store.init();
    const s = await store.snapshot();
    const pid = s.profiles[0].id;
    expect(s.features.wallets.wallets).toHaveLength(1);
    expect(s.features.wallets.wallets[0]).toMatchObject({ id: defaultWalletId(pid), name: 'Cash', kind: 'cash', is_default: true, is_archived: false, opening_balance: 0 });
    expect(await queued(db, 'wallets')).toBe(1);
  });

  test('a profile created later gets its default wallet lazily from snapshot()', async () => {
    const { store } = await setup();
    const p = await store.addProfile({ name: 'Trip' });
    const s = await store.snapshot();
    expect(s.features.wallets.wallets.find((w) => w.profile_id === p.id)?.id).toBe(defaultWalletId(p.id));
    expect((await store.snapshot()).features.wallets.wallets).toHaveLength(2);
  });

  test('add / update / archive / delete; default wallet is protected', async () => {
    const { db, store } = await setup();
    const api = store.features.wallets;
    const w = await api.addWallet({ name: 'bKash', kind: 'bkash', opening_balance: '250.50', fee_pct: 1.85 });
    expect(w).toMatchObject({ opening_balance_minor: 25050, opening_balance: 250.5, fee_pct: 1.85, is_default: false });
    await api.updateWallet(w.id, { name: 'bKash Personal', fee_pct: 1.5 });
    expect(await api.archiveWallet(w.id)).toBe(true);
    let s = await store.snapshot();
    expect(s.features.wallets.wallets.find((x) => x.id === w.id)).toMatchObject({ name: 'bKash Personal', is_archived: true, fee_pct: 1.5 });
    const def = s.features.wallets.wallets.find((x) => x.is_default);
    expect(await api.deleteWallet(def.id)).toBe(false);
    expect(await api.archiveWallet(def.id)).toBe(false);
    expect(await api.deleteWallet(w.id)).toBe(true);
    s = await store.snapshot();
    expect(s.features.wallets.wallets).toHaveLength(1);
    const ops = await db.all("SELECT op FROM outbox WHERE table_name = 'wallets' AND record_id = ?", [w.id]);
    expect(ops.map((o) => o.op)).toContain('delete');
  });

  test('a wallet with transactions cannot be deleted', async () => {
    const { store } = await setup();
    const api = store.features.wallets;
    const w = await api.addWallet({ name: 'Bank', kind: 'bank' });
    await store.addTransaction({ type: 'expense', amount: 5, wallet_id: w.id });
    expect(await api.deleteWallet(w.id)).toBe(false);
  });

  test('balances follow transactions and transfers; transfer rows are queued', async () => {
    const { db, store } = await setup();
    const api = store.features.wallets;
    const bank = await api.addWallet({ name: 'Bank', kind: 'bank', opening_balance: 100 });
    let s = await store.snapshot();
    const cash = s.features.wallets.wallets.find((w) => w.is_default);
    await store.addTransaction({ type: 'income', amount: 500, title: 'Salary' });
    const t = await store.addTransaction({ type: 'transfer', amount: 200, wallet_id: cash.id, to_wallet_id: bank.id });
    expect(t).toMatchObject({ type: 'transfer', wallet_id: cash.id, to_wallet_id: bank.id });
    await store.addTransaction({ type: 'expense', amount: 4, title: 'Cash-out charge', wallet_id: cash.id });
    s = await store.snapshot();
    expect(s.features.wallets.balances[cash.id]).toBe(29600);
    expect(s.features.wallets.balances[bank.id]).toBe(30000);
    const q = await db.all("SELECT payload FROM outbox WHERE table_name = 'transactions' AND record_id = ?", [t.id]);
    expect(q).toHaveLength(1);
  });

  test('debt entries with a wallet affect its balance (read straight from the table)', async () => {
    const { db, store } = await setup();
    const cash = (await store.snapshot()).features.wallets.wallets[0];
    await db.run("INSERT INTO debt_entries (id, person_id, wallet_id, kind, amount_minor) VALUES ('d1','p',?,'lent',1500)", [cash.id]);
    expect((await store.snapshot()).features.wallets.balances[cash.id]).toBe(-1500);
  });

  test('adjustBalance sets the opening balance so balance equals the target', async () => {
    const { store } = await setup();
    const cash = (await store.snapshot()).features.wallets.wallets[0];
    await store.addTransaction({ type: 'expense', amount: 30 });
    await store.features.wallets.adjustBalance(cash.id, 100000);
    const s = await store.snapshot();
    expect(s.features.wallets.balances[cash.id]).toBe(100000);
    expect(s.features.wallets.wallets[0].opening_balance_minor).toBe(103000);
  });

  test('transfers do not affect monthly stats', async () => {
    const { store } = await setup();
    const bank = await store.features.wallets.addWallet({ name: 'Bank', kind: 'bank' });
    await store.addTransaction({ type: 'income', amount: 1000 });
    await store.addTransaction({ type: 'expense', amount: 100 });
    const before = computeMonthlyStats((await store.snapshot()).transactions, []);
    await store.addTransaction({ type: 'transfer', amount: 400, to_wallet_id: bank.id });
    const after = computeMonthlyStats((await store.snapshot()).transactions, []);
    expect(after.income).toBe(before.income);
    expect(after.expense).toBe(before.expense);
    expect(after.net).toBe(before.net);
    expect(after.byCategory).toEqual(before.byCategory);
  });
});
