import {
  ABSENCE_KIND, ADVANCE_KIND, PAYMENT_KIND, PERSON_KIND, defaultMonth, monthSummary, payDateFor, salaryMonthFor,
} from '../../lib/tools/household';
import plan from '../../lib/tools/planners/household';

const at = (y, m, d, h = 9) => new Date(y, m - 1, d, h, 0, 0);
const person = (data = {}, over = {}) => ({
  id: 'p1', kind: PERSON_KIND, title: 'Rahima', created_at: at(2026, 1, 1).toISOString(),
  data: { salary_minor: 500000, pay_day: 5, deduct_absence: false, ...data }, ...over,
});
const absence = (date, id = date) => ({ id, kind: ABSENCE_KIND, data: { person_id: 'p1', date } });
const advance = (amount, month = '2026-03', id = String(amount)) => ({
  id, kind: ADVANCE_KIND, data: { person_id: 'p1', month, amount_minor: amount, date: `${month}-10` },
});
const payment = (month) => ({ id: `pay-${month}`, kind: PAYMENT_KIND, data: { person_id: 'p1', month, amount_minor: 500000 } });

const summary = (p, extra = {}) => monthSummary({ person: p, month: '2026-03', ...extra });

test('salary minus this month\'s advances', () => {
  const s = summary(person(), { advances: [advance(100000), advance(50050), advance(99900, '2026-02')] });
  expect(s).toMatchObject({ salary: 500000, advanceTotal: 150050, payable: 349950, excess: 0 });
});

test('absent days cost nothing unless turned on', () => {
  const s = summary(person(), { absences: [absence('2026-03-02'), absence('2026-03-03')] });
  expect(s).toMatchObject({ absentCount: 2, deduction: 0, payable: 500000 });
});

test('per day is salary over 30, rounded once on the total; duplicates and other months are ignored', () => {
  const absences = [absence('2026-03-02'), absence('2026-03-02', 'dup'), absence('2026-03-03'), absence('2026-03-04'), absence('2026-02-04')];
  const s = summary(person({ salary_minor: 100000, deduct_absence: true }), { absences });
  expect(s).toMatchObject({ absentCount: 3, deduction: 10000, payable: 90000 });
  const one = summary(person({ salary_minor: 100000, deduct_absence: true }), { absences: [absence('2026-03-02')] });
  expect(one.deduction).toBe(3333);
});

test('a fixed amount per day is used when set, never more than the salary', () => {
  const p = person({ deduct_absence: true, per_day_minor: 20000 });
  expect(summary(p, { absences: [absence('2026-03-02')] }).payable).toBe(480000);
  const many = Array.from({ length: 31 }, (_, i) => absence(`2026-03-${String(i + 1).padStart(2, '0')}`));
  expect(summary(p, { absences: many })).toMatchObject({ deduction: 500000, payable: 0 });
});

test('advances above what is owed give zero to pay and show the excess', () => {
  expect(summary(person(), { advances: [advance(600000)] })).toMatchObject({ payable: 0, excess: 100000 });
});

test('early pay days pay the month before, late ones their own month', () => {
  expect(salaryMonthFor('2026-01', 5)).toBe('2025-12');
  expect(salaryMonthFor('2026-01', 28)).toBe('2026-01');
  expect(payDateFor('2025-12', 5)).toEqual(new Date(2026, 0, 5));
  expect(payDateFor('2026-02', 30)).toEqual(new Date(2026, 1, 28));
});

test('opens on last month while it is unpaid, then on this month', () => {
  expect(defaultMonth(person(), [], at(2026, 4, 3))).toBe('2026-03');
  expect(defaultMonth(person(), [payment('2026-03')], at(2026, 4, 3))).toBe('2026-04');
  const fresh = person({}, { created_at: at(2026, 4, 10).toISOString() });
  expect(defaultMonth(fresh, [], at(2026, 4, 12))).toBe('2026-04');
});

test('reminds on pay day unless that month is already paid', () => {
  const now = at(2026, 4, 1);
  const windowEnd = new Date(2026, 4, 1);
  const out = plan({ items: [person()], now, windowEnd });
  expect(out).toEqual([expect.objectContaining({
    id: 'salary-p1-2026-03', date: at(2026, 4, 5), title: 'Pay day: Rahima', body: 'March salary is due today.', url: '/tools/household',
  })]);
  expect(plan({ items: [person(), payment('2026-03')], now, windowEnd })).toEqual([]);
});

test('pay day 31 reminds on the last day of a short month', () => {
  const out = plan({ items: [person({ pay_day: 31 })], now: at(2026, 2, 1), windowEnd: new Date(2026, 2, 3) });
  expect(out.map((r) => r.date)).toEqual([at(2026, 2, 28)]);
});
