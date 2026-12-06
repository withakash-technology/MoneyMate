import { createDataStore } from '../lib/data/store';
import { computeMonthlyStats } from '../lib/data/stats';
import { counts } from '../lib/sync/outbox';
import { saveRow } from '../lib/db/write';
import { makeTestDb } from './helpers/sqliteTestAdapter';
import {
  reminderMessage, normalizeBdPhone, whatsappUrl, sortPeople, dueDebtsForReminders, settlementFor, balanceDelta,
} from '../lib/debts';

const setup = async () => {
  const db = await makeTestDb();
  const store = createDataStore({ db, getUserId: () => 'u1' });
  await store.init();
  return { db, store, debts: store.features.debts };
};
const slice = async (store) => (await store.snapshot()).features.debts;

describe('debts feature', () => {
  test('balance signs for each kind', async () => {
    const { store, debts } = await setup();
    const p = await debts.addPerson({ name: 'Rahim' });
    await debts.addEntry({ personId: p.id, kind: 'lent', amountText: '1000' });
    expect((await slice(store)).balances[p.id]).toBe(100000);
    await debts.addEntry({ personId: p.id, kind: 'got_back', amountText: '250.50' });
    expect((await slice(store)).balances[p.id]).toBe(74950);
    await debts.addEntry({ personId: p.id, kind: 'borrowed', amountText: '2000' });
    let s = await slice(store);
    expect(s.balances[p.id]).toBe(74950 - 200000);
    expect(s.pabo).toBe(0);
    expect(s.dibo).toBe(125050);
    await debts.addEntry({ personId: p.id, kind: 'paid_back', amount_minor: 5050 });
    s = await slice(store);
    expect(s.balances[p.id]).toBe(-120000);
  });

  test('totals sum Pabo and Dibo across people', async () => {
    const { store, debts } = await setup();
    const a = await debts.addPerson({ name: 'A' });
    const b = await debts.addPerson({ name: 'B' });
    await debts.addEntry({ personId: a.id, kind: 'lent', amountText: '300' });
    await debts.addEntry({ personId: b.id, kind: 'borrowed', amountText: '120' });
    const s = await slice(store);
    expect(s.pabo).toBe(30000);
    expect(s.dibo).toBe(12000);
  });

  test('settle adds the balancing entry in the right direction', async () => {
    const { store, debts } = await setup();
    const a = await debts.addPerson({ name: 'A' });
    const b = await debts.addPerson({ name: 'B' });
    await debts.addEntry({ personId: a.id, kind: 'lent', amountText: '300' });
    await debts.addEntry({ personId: b.id, kind: 'borrowed', amountText: '120' });
    const ea = await debts.settle(a.id);
    const eb = await debts.settle(b.id);
    expect(ea.kind).toBe('got_back');
    expect(eb.kind).toBe('paid_back');
    const s = await slice(store);
    expect(s.balances[a.id]).toBe(0);
    expect(s.balances[b.id]).toBe(0);
    expect(await debts.settle(a.id)).toBeNull();
  });

  test('delete person removes their entries and queues deletes', async () => {
    const { store, db, debts } = await setup();
    const a = await debts.addPerson({ name: 'A' });
    await debts.addEntry({ personId: a.id, kind: 'lent', amountText: '10' });
    await debts.addEntry({ personId: a.id, kind: 'lent', amountText: '20' });
    await debts.deletePerson(a.id);
    const s = await slice(store);
    expect(s.people).toHaveLength(0);
    expect(s.entries).toHaveLength(0);
    expect((await db.get('SELECT COUNT(*) AS n FROM debt_entries')).n).toBe(0);
    const del = await db.all("SELECT * FROM outbox WHERE op = 'delete'");
    expect(del.length).toBe(3);
  });

  test('snapshot is scoped to the active profile', async () => {
    const { store, debts } = await setup();
    const personal = (await store.snapshot()).activeProfileId;
    const other = await store.addProfile({ name: 'Shop' });
    const a = await debts.addPerson({ name: 'InPersonal' });
    await store.switchProfile(other.id);
    const b = await debts.addPerson({ name: 'InShop' });
    await debts.addEntry({ personId: b.id, kind: 'lent', amountText: '5' });
    let s = await slice(store);
    expect(s.people.map((p) => p.name)).toEqual(['InShop']);
    expect(s.pabo).toBe(500);
    await store.switchProfile(personal);
    s = await slice(store);
    expect(s.people.map((p) => p.id)).toEqual([a.id]);
    expect(s.pabo).toBe(0);
  });

  test('every change is queued in the outbox; invalid input is rejected', async () => {
    const { db, debts } = await setup();
    const before = (await counts(db)).pending;
    const p = await debts.addPerson({ name: 'A', phone: '01712345678' });
    const e = await debts.addEntry({ personId: p.id, kind: 'lent', amountText: '10' });
    await debts.updateEntry(e.id, { amountText: '15', dueDate: '2030-01-01' });
    expect((await counts(db)).pending).toBe(before + 2); // outbox coalesces per record
    expect((await db.get('SELECT amount_minor, due_date FROM debt_entries WHERE id = ?', [e.id]))).toEqual({ amount_minor: 1500, due_date: '2030-01-01' });
    await expect(debts.addEntry({ personId: p.id, kind: 'lent', amountText: '1.234' })).rejects.toThrow('Invalid amount');
    await expect(debts.addEntry({ personId: p.id, kind: 'lent', amountText: '0' })).rejects.toThrow('Invalid amount');
    await expect(debts.addEntry({ personId: p.id, kind: 'weird', amountText: '1' })).rejects.toThrow();
    await debts.deleteEntry(e.id);
    expect((await db.get('SELECT COUNT(*) AS n FROM debt_entries')).n).toBe(0);
  });

  test('debt entries never appear in transactions or stats', async () => {
    const { store, debts } = await setup();
    const p = await debts.addPerson({ name: 'A' });
    await debts.addEntry({ personId: p.id, kind: 'lent', amountText: '500' });
    await debts.addEntry({ personId: p.id, kind: 'borrowed', amountText: '900' });
    const snap = await store.snapshot();
    expect(snap.transactions).toHaveLength(0);
    const st = computeMonthlyStats(snap.transactions, snap.categories, new Date());
    expect(st.income).toBe(0);
    expect(st.expense).toBe(0);
  });

  test('update person validates name', async () => {
    const { debts, store } = await setup();
    const p = await debts.addPerson({ name: 'A' });
    await debts.updatePerson(p.id, { name: ' Karim ', phone: '017' });
    expect((await slice(store)).people[0].name).toBe('Karim');
    await expect(debts.updatePerson(p.id, { name: '  ' })).rejects.toThrow();
    await expect(debts.addPerson({ name: ' ' })).rejects.toThrow();
  });
});

describe('lib/debts helpers', () => {
  test('reminder message and phone normalisation', () => {
    expect(reminderMessage('Rahim', 150000)).toBe('Assalamu alaikum Rahim, apnar kache amar 1,500 taka pabo. Doya kore ferot din.');
    expect(reminderMessage('Rahim', 150050)).toContain('1,500.50 taka');
    expect(normalizeBdPhone('01712-345678')).toBe('8801712345678');
    expect(normalizeBdPhone('+8801712345678')).toBe('8801712345678');
    expect(normalizeBdPhone('1712345678')).toBe('8801712345678');
    expect(normalizeBdPhone('12345')).toBeNull();
    expect(whatsappUrl('01712345678', 'a b')).toBe('whatsapp://send?phone=8801712345678&text=a%20b');
    expect(whatsappUrl('abc', 'x')).toBeNull();
  });

  test('sort puts biggest balances first and settled last', () => {
    const people = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
    expect(sortPeople(people, { a: 0, b: -500, c: 100 }).map((p) => p.id)).toEqual(['b', 'c', 'a']);
  });

  test('settlementFor and balanceDelta', () => {
    expect(settlementFor(0)).toBeNull();
    expect(settlementFor(50)).toEqual({ kind: 'got_back', amount_minor: 50 });
    expect(settlementFor(-50)).toEqual({ kind: 'paid_back', amount_minor: 50 });
    expect(balanceDelta('lent', 5)).toBe(5);
    expect(balanceDelta('borrowed', 5)).toBe(-5);
  });

  test('dueDebtsForReminders lists only outstanding dated debts', async () => {
    const { store, debts } = await setup();
    const a = await debts.addPerson({ name: 'A' });
    const b = await debts.addPerson({ name: 'B' });
    const c = await debts.addPerson({ name: 'C' });
    await debts.addEntry({ personId: a.id, kind: 'lent', amountText: '100', dueDate: '2030-02-01' });
    await debts.addEntry({ personId: b.id, kind: 'borrowed', amountText: '70', dueDate: '2030-01-01' });
    await debts.addEntry({ personId: c.id, kind: 'lent', amountText: '40', dueDate: '2030-03-01' });
    await debts.settle(c.id);
    await debts.addEntry({ personId: a.id, kind: 'got_back', amountText: '30' });
    const due = dueDebtsForReminders(await slice(store));
    expect(due.map((d) => [d.person_name, d.direction, d.amount_minor, d.due_date])).toEqual([
      ['B', 'dibo', 7000, '2030-01-01'],
      ['A', 'pabo', 7000, '2030-02-01'],
    ]);
  });
});
