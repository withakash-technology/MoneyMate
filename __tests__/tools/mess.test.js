import { allocate, groupSummary, memberInUse, settle, shareText } from '../../lib/tools/mess';

const group = (names, data = {}) => ({
  id: 'g', title: 'Green house', data: { type: 'mess', members: names.map((n) => ({ id: n, name: n })), ...data },
});
const spend = (id, payer, amount, split, extra = {}) => ({
  id, title: id, created_at: `2026-03-${id.padStart(2, '0')}`,
  data: { group_id: 'g', payer_id: payer, amount_minor: amount, split_ids: split, by_meals: false, ...extra },
});
const balances = (s) => Object.fromEntries(s.rows.map((r) => [r.id, r.balance]));
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// After the transfers every balance must be zero.
const settles = (rows) => {
  const left = Object.fromEntries(rows.map((r) => [r.id, r.balance]));
  for (const t of settle(rows)) {
    expect(t.amount).toBeGreaterThan(0);
    left[t.from] += t.amount;
    left[t.to] -= t.amount;
  }
  expect(Object.values(left).every((v) => v === 0)).toBe(true);
};

test('allocate never loses a paisa, and rotates the extra one', () => {
  expect(allocate(10000, [1, 1, 1])).toEqual([3334, 3333, 3333]);
  expect(allocate(10000, [1, 1, 1], 1)).toEqual([3333, 3334, 3333]);
  expect(sum(allocate(99999, [3, 7, 0, 11]))).toBe(99999);
  expect(allocate(500, [0, 0])).toEqual([0, 0]);
});

test('equal split among chosen members only', () => {
  const s = groupSummary(group(['a', 'b', 'c']), [spend('1', 'a', 30000, ['a', 'b', 'c']), spend('2', 'b', 1000, ['b', 'c'])]);
  expect(balances(s)).toEqual({ a: 20000, b: -9500, c: -10500 });
  expect(sum(s.rows.map((r) => r.balance))).toBe(0);
});

test('repeated uneven splits spread the leftover paisa', () => {
  const expenses = ['1', '2', '3'].map((i) => spend(i, 'a', 10000, ['a', 'b', 'c']));
  const s = groupSummary(group(['a', 'b', 'c']), expenses);
  expect(s.rows.map((r) => r.share)).toEqual([10000, 10000, 10000]);
});

test('meal cost is pooled and shared by meals eaten', () => {
  const g = group(['a', 'b', 'c'], { meals: { a: 3000, b: 1550, c: 0 } });
  const s = groupSummary(g, [spend('1', 'c', 200000, [], { by_meals: true }), spend('2', 'c', 100000, [], { by_meals: true })]);
  expect(s.totalMeals).toBe(4550);
  expect(s.mealPool).toBe(300000);
  expect(sum(s.rows.map((r) => r.share))).toBe(300000);
  expect(balances(s)).toEqual({ a: -197802, b: -102198, c: 300000 });
  expect(s.mealRate).toBe(6593);
});

test('meal cost waits until there are meal counts', () => {
  const s = groupSummary(group(['a', 'b']), [spend('1', 'a', 5000, [], { by_meals: true })]);
  expect(s).toMatchObject({ total: 5000, unsplitMeal: 5000 });
  expect(balances(s)).toEqual({ a: 0, b: 0 });
});

test('an expense of a missing member is left out instead of unbalancing the group', () => {
  const s = groupSummary(group(['a', 'b']), [spend('1', 'gone', 5000, ['a', 'b'])]);
  expect(s.skipped).toBe(1);
  expect(balances(s)).toEqual({ a: 0, b: 0 });
});

test('settlement finds independent pairs instead of chaining them', () => {
  // Matching the largest first takes 4 transfers here; 3 are enough.
  const rows = [['a', 600], ['b', 400], ['c', -400], ['d', -300], ['e', -300]].map(([id, balance]) => ({ id, balance }));
  expect(settle(rows)).toHaveLength(3);
  settles(rows);
});

test('settlement handles big groups and rounding', () => {
  const names = Array.from({ length: 20 }, (_, i) => `m${i}`);
  const s = groupSummary(group(names), [spend('1', 'm0', 100001, names), spend('2', 'm7', 333, names.slice(0, 3))]);
  settles(s.rows);
  expect(settle(s.rows).length).toBeLessThan(20);
  expect(settle([{ id: 'a', balance: 0 }])).toEqual([]);
});

test('a member with expenses or meals is in use', () => {
  const g = group(['a', 'b', 'c'], { meals: { c: 100 } });
  const expenses = [spend('1', 'a', 100, ['a'])];
  expect(memberInUse(g, expenses, 'a')).toBe(true);
  expect(memberInUse(g, expenses, 'b')).toBe(false);
  expect(memberInUse(g, expenses, 'c')).toBe(true);
});

test('share text lists balances and who pays whom', () => {
  const text = shareText(group(['Akash', 'Rafi']), [spend('1', 'Akash', 100000, ['Akash', 'Rafi'])], 'BDT');
  expect(text).toContain('Total spent: ৳1,000');
  expect(text).toContain('Rafi pays Akash ৳500');
});
