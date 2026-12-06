import { computeDueRecurring, isRemindOnly, nextDueAfter } from '../lib/recurring';
import { advanceRecurring } from '../utils/date';

const at = (y, m, d, h = 9) => new Date(y, m - 1, d, h, 0, 0);
const rule = (over = {}) => ({
  id: 'rule-1',
  type: 'expense',
  amount_minor: 10000,
  title: 'Rent',
  frequency: 'monthly',
  profile_id: 'p1',
  is_active: true,
  start_date: at(2026, 1, 31).toISOString(),
  next_due_date: at(2026, 1, 31).toISOString(),
  end_date: null,
  ...over,
});
const day = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
const ymd = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

describe('yearly rules', () => {
  test('yearly advances 12 months and keeps the Feb 29 anchor', () => {
    const a = advanceRecurring(at(2028, 2, 29), 'yearly', 29);
    expect(ymd(a)).toEqual([2029, 2, 28]);
    expect(ymd(advanceRecurring(a, 'yearly', 29))).toEqual([2030, 2, 28]);
    expect(ymd(advanceRecurring(at(2031, 2, 28), 'yearly', 29))).toEqual([2032, 2, 29]);
  });

  test('a yearly rule creates one entry per year', () => {
    const r = rule({ frequency: 'yearly', start_date: at(2024, 3, 10).toISOString(), next_due_date: at(2024, 3, 10).toISOString() });
    const { created, updated } = computeDueRecurring([r], at(2026, 4, 1));
    expect(created.map((t) => new Date(t.created_at).getFullYear())).toEqual([2024, 2025, 2026]);
    expect(new Date(updated[0].next_due_date).getFullYear()).toBe(2027);
  });
});

describe('remind-only rules', () => {
  test('auto_post 0 or false creates nothing and keeps next_due_date', () => {
    for (const auto_post of [0, false]) {
      const { created, updated } = computeDueRecurring([rule({ auto_post })], at(2026, 6, 1));
      expect(created).toHaveLength(0);
      expect(updated).toHaveLength(0);
    }
  });

  test('isRemindOnly treats 1, true, null and undefined as automatic', () => {
    expect(isRemindOnly(rule({ auto_post: 0 }))).toBe(true);
    expect(isRemindOnly(rule({ auto_post: false }))).toBe(true);
    for (const auto_post of [1, true, null, undefined]) expect(isRemindOnly(rule({ auto_post }))).toBe(false);
  });

  test('auto_post 1 rules still post', () => {
    expect(computeDueRecurring([rule({ auto_post: 1 })], at(2026, 2, 1)).created).toHaveLength(1);
  });

  test('nextDueAfter (Skip) advances once and keeps the series anchor day', () => {
    const r = rule({ next_due_date: at(2026, 2, 28).toISOString() });
    expect(day(nextDueAfter(r).toISOString())).toBe('3/31');
  });
});
