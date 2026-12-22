import { BILL_KIND, billStatus, dayInMonth, parseDay, sortBills, withPaid, withoutPaid } from '../../lib/tools/bills-vault';
import plan from '../../lib/tools/planners/bills-vault';

const at = (y, m, d, h = 9, min = 0) => new Date(y, m - 1, d, h, min, 0);
const bill = (data = {}, over = {}) => ({
  id: 'b1', kind: BILL_KIND, title: 'DESCO', created_at: at(2026, 1, 1).toISOString(),
  data: { due_day: 15, paid: [], ...data }, ...over,
});
const run = (bills, now, days = 30) => plan({ items: bills, now, windowEnd: new Date(now.getFullYear(), now.getMonth(), now.getDate() + days) });

test('days 29 to 31 fall on the last day of short months', () => {
  expect(dayInMonth('2026-02', 31)).toEqual(new Date(2026, 1, 28));
  expect(dayInMonth('2028-02', 30)).toEqual(new Date(2028, 1, 29));
  expect(dayInMonth('2026-04', 31)).toEqual(new Date(2026, 3, 30));
});

test('due day text', () => {
  expect(parseDay('31')).toBe(31);
  expect(parseDay('0')).toBeNull();
  expect(parseDay('32')).toBeNull();
  expect(parseDay('5.5')).toBeNull();
});

test('status moves from upcoming to due soon to overdue, and paid wins', () => {
  const paidLast = bill({ paid: ['2026-02'] });
  expect(billStatus(paidLast, at(2026, 3, 1)).state).toBe('upcoming');
  expect(billStatus(paidLast, at(2026, 3, 12))).toMatchObject({ state: 'soon', days: 3 });
  expect(billStatus(paidLast, at(2026, 3, 15, 23))).toMatchObject({ state: 'soon', days: 0 });
  expect(billStatus(paidLast, at(2026, 3, 18))).toMatchObject({ state: 'overdue', days: -3 });
  expect(billStatus(bill({ paid: ['2026-03'] }), at(2026, 3, 18)).state).toBe('paid');
});

test('an unpaid bill stays overdue after the month turns', () => {
  const s = billStatus(bill({ due_day: 30 }), at(2026, 4, 2));
  expect(s).toMatchObject({ month: '2026-03', state: 'overdue' });
});

test('a bill saved after last month\'s due day is not shown as overdue', () => {
  const fresh = bill({}, { created_at: at(2026, 3, 1).toISOString() });
  expect(billStatus(fresh, at(2026, 3, 2))).toMatchObject({ month: '2026-03', state: 'upcoming' });
});

test('once paid, next month shows up when it is nearly due', () => {
  const s = billStatus(bill({ due_day: 2, paid: ['2026-03'] }), at(2026, 3, 30));
  expect(s).toMatchObject({ month: '2026-04', state: 'soon' });
});

test('marking paid keeps one entry per month', () => {
  expect(withPaid(['2026-03'], '2026-03')).toEqual(['2026-03']);
  expect(withoutPaid(['2026-02', '2026-03'], '2026-03')).toEqual(['2026-02']);
});

test('overdue bills sort above paid ones', () => {
  const list = [bill({ paid: ['2026-03'] }, { id: 'p' }), bill({ due_day: 1, paid: ['2026-02'] }, { id: 'o' })];
  expect(sortBills(list, at(2026, 3, 10)).map((x) => x.bill.id)).toEqual(['o', 'p']);
});

test('reminds the day before and on the day at 9:00', () => {
  const out = run([bill()], at(2026, 3, 1));
  expect(out.map((r) => r.date)).toEqual([at(2026, 3, 14), at(2026, 3, 15)]);
  expect(out[0]).toMatchObject({ url: '/tools/bills-vault', title: 'DESCO bill is due tomorrow' });
});

test('a paid month gets no reminder, the next month still does', () => {
  const out = run([bill({ paid: ['2026-03'] })], at(2026, 3, 1), 60);
  expect(out.map((r) => r.date)).toEqual([at(2026, 4, 14), at(2026, 4, 15)]);
});

test('due on the 1st reminds on the last day of the month before', () => {
  const out = run([bill({ due_day: 1 })], at(2026, 2, 20));
  expect(out.map((r) => r.date)).toEqual([at(2026, 2, 28), at(2026, 3, 1)]);
});

test('due on the 31st reminds on 27 and 28 February', () => {
  const out = run([bill({ due_day: 31 })], at(2026, 2, 1));
  expect(out.map((r) => r.date)).toEqual([at(2026, 2, 27), at(2026, 2, 28)]);
});

test('ids are unique and stable, past slots and other kinds are ignored', () => {
  const now = at(2026, 3, 15, 10);
  const items = [bill(), { id: 'x', kind: 'bazar_item', title: 'Rice', data: {} }];
  const a = run(items, now, 45);
  expect(a.every((r) => r.date > now)).toBe(true);
  expect(new Set(a.map((r) => r.id)).size).toBe(a.length);
  expect(run(items, now, 45).map((r) => r.id)).toEqual(a.map((r) => r.id));
});
