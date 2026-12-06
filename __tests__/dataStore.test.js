import { createDataStore } from '../lib/data/store';
import { computeMonthlyStats } from '../lib/data/stats';
import { counts } from '../lib/sync/outbox';
import { makeTestDb } from './helpers/sqliteTestAdapter';

const setup = async () => {
  const db = await makeTestDb();
  const onChange = jest.fn();
  const onBudgetCheck = jest.fn();
  const store = createDataStore({ db, getUserId: () => 'u1', onChange, onBudgetCheck });
  await store.init();
  return { db, store, onChange, onBudgetCheck };
};

describe('data store', () => {
  test('first boot seeds default categories and ONE default profile with a stable id', async () => {
    const { store } = await setup();
    const s = await store.snapshot();
    expect(s.categories.filter((c) => c.is_default)).toHaveLength(15);
    expect(s.profiles).toHaveLength(1);
    expect(s.profiles[0].is_default).toBe(true);
    expect(s.activeProfileId).toBe(s.profiles[0].id);

    // A second device seeding the same account produces the SAME id.
    const other = await setup();
    expect((await other.store.snapshot()).profiles[0].id).toBe(s.profiles[0].id);
  });

  test('seeding twice does not duplicate anything', async () => {
    const { store } = await setup();
    await store.init();
    const s = await store.snapshot();
    expect(s.profiles).toHaveLength(1);
    expect(s.categories).toHaveLength(15);
  });

  test('amounts are exact integers; display number derives from them', async () => {
    const { store } = await setup();
    const t = await store.addTransaction({ type: 'expense', amount: '19.99', title: 'x' });
    expect(t.amount_minor).toBe(1999);
    expect(t.amount).toBe(19.99);
    await expect(store.addTransaction({ type: 'expense', amount: '1.234' })).rejects.toThrow('Invalid amount');
  });

  test('every change is queued for the cloud in the same transaction', async () => {
    const { store, db } = await setup();
    const before = (await counts(db)).pending; // the seeded profile
    await store.addTransaction({ type: 'expense', amount: 5, title: 'a' });
    await store.addTransaction({ type: 'income', amount: 9, title: 'b' });
    expect((await counts(db)).pending).toBe(before + 2);
  });

  test('creating a profile then switching to it works straight away', async () => {
    const { store } = await setup();
    const p = await store.addProfile({ name: 'Office', monthly_budget: '500' });
    expect(p.monthly_budget).toBe(500);
    await store.switchProfile(p.id);
    expect((await store.snapshot()).activeProfileId).toBe(p.id);
  });

  test('two edits fired together are both kept', async () => {
    const { store } = await setup();
    await Promise.all([
      store.addTransaction({ type: 'expense', amount: 1, title: 'one' }),
      store.addTransaction({ type: 'expense', amount: 2, title: 'two' }),
    ]);
    expect((await store.snapshot()).transactions.map((t) => t.title).sort()).toEqual(['one', 'two']);
  });

  test('update and delete a transaction', async () => {
    const { store } = await setup();
    const t = await store.addTransaction({ type: 'expense', amount: 10, title: 'a' });
    const u = await store.updateTransaction(t.id, { amount: '12.50', title: 'b' });
    expect(u.amount_minor).toBe(1250);
    await store.deleteTransaction(t.id);
    expect((await store.snapshot()).transactions).toHaveLength(0);
  });

  test('default categories cannot be edited or deleted', async () => {
    const { store } = await setup();
    const def = (await store.snapshot()).categories.find((c) => c.is_default);
    await store.updateCategory(def.id, { name: 'hacked' });
    await store.deleteCategory(def.id);
    expect((await store.snapshot()).categories.find((c) => c.id === def.id).name).toBe(def.name);
  });

  test('deleting a profile removes its data and falls back to the default profile', async () => {
    const { store, db } = await setup();
    const office = await store.addProfile({ name: 'Office' });
    await store.switchProfile(office.id);
    await store.addTransaction({ type: 'expense', amount: 7, title: 'office lunch' });
    expect(await store.deleteProfile(office.id)).toBe(true);
    const s = await store.snapshot();
    expect(s.profiles.find((p) => p.id === office.id)).toBeUndefined();
    expect(s.activeProfileId).toBe(s.profiles.find((p) => p.is_default).id);
    expect(s.transactions.filter((t) => t.profile_id === office.id)).toHaveLength(0);
    // children are not pushed separately; only the profile delete goes up
    const ops = await db.all(`SELECT table_name, op FROM outbox WHERE record_id = ?`, [office.id]);
    expect(ops).toEqual([{ table_name: 'profiles', op: 'delete' }]);
  });

  test('the default profile cannot be deleted', async () => {
    const { store } = await setup();
    const def = (await store.snapshot()).profiles[0];
    await store.addProfile({ name: 'Second' });
    expect(await store.deleteProfile(def.id)).toBe(false);
  });

  test('recurring rules post due entries once, with exact amounts', async () => {
    const { store } = await setup();
    await store.addRecurring({ type: 'expense', amount: '15.25', title: 'Rent', frequency: 'monthly', start_date: '2026-01-05T09:00:00.000Z' });
    const r1 = await store.processRecurringDue(new Date('2026-03-06T10:00:00Z'));
    expect(r1.added).toBe(3);
    expect((await store.snapshot()).transactions.every((t) => t.amount_minor === 1525)).toBe(true);
    expect((await store.processRecurringDue(new Date('2026-03-06T12:00:00Z'))).added).toBe(0); // same day
  });

  test('budget alert gets the month total for the active profile', async () => {
    const { store, onBudgetCheck } = await setup();
    const p = (await store.snapshot()).profiles[0];
    await store.updateProfile(p.id, { monthly_budget: '100' });
    await store.addTransaction({ type: 'expense', amount: '85.5', title: 'big' });
    expect(onBudgetCheck).toHaveBeenLastCalledWith({ monthExpense: 85.5, budget: 100, alertThreshold: 80 });
  });

  test('settings: notifications flag stays local, currency is queued', async () => {
    const { store, db } = await setup();
    await store.updateSettings({ notifications_enabled: false, currency: 'USD' });
    const s = (await store.snapshot()).settings;
    expect(s.notifications_enabled).toBe(false);
    expect(s.currency).toBe('USD');
    const q = await db.all(`SELECT payload FROM outbox WHERE table_name = 'user_settings'`);
    expect(JSON.parse(q[0].payload).notifications_enabled).toBeUndefined();
  });

  test('monthly stats are exact', async () => {
    const { store } = await setup();
    const now = new Date();
    const iso = new Date(now.getFullYear(), now.getMonth(), 3, 12).toISOString();
    for (let i = 0; i < 3; i += 1) await store.addTransaction({ type: 'expense', amount: '0.10', created_at: iso });
    await store.addTransaction({ type: 'income', amount: '1000', created_at: iso });
    const s = await store.snapshot();
    const stats = computeMonthlyStats(s.transactions, s.categories, now);
    expect(stats.expense).toBe(0.3);
    expect(stats.net).toBe(999.7);
    expect(stats.dailyTrend[2].value).toBe(0.3);
  });
});
