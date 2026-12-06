import { computeDueRecurring, nextFutureDue } from '../lib/recurring';

// Local-time constructors so the tests behave the same in every timezone.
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

describe('computeDueRecurring', () => {
  test('a monthly rule started on the 31st does not drift to the 28th for good', () => {
    const { created, updated } = computeDueRecurring([rule()], at(2026, 4, 1));
    expect(created.map((t) => day(t.created_at))).toEqual(['1/31', '2/28', '3/31']);
    expect(day(updated[0].next_due_date)).toBe('4/30');
  });

  test('generated entries belong to the rule\'s profile', () => {
    const { created } = computeDueRecurring([rule()], at(2026, 2, 1));
    expect(created.every((t) => t.profile_id === 'p1' && t.recurring_id === 'rule-1')).toBe(true);
  });

  test('ids are deterministic, so two devices generating the same entry agree', () => {
    const a = computeDueRecurring([rule()], at(2026, 3, 15)).created.map((t) => t.id);
    const b = computeDueRecurring([rule()], at(2026, 3, 20)).created.map((t) => t.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
    const other = computeDueRecurring([rule({ id: 'rule-2' })], at(2026, 3, 15)).created.map((t) => t.id);
    expect(other).not.toEqual(a);
  });

  test('nothing is created before the due date', () => {
    const { created, updated } = computeDueRecurring([rule()], at(2026, 1, 30));
    expect(created).toHaveLength(0);
    expect(updated).toHaveLength(0);
  });

  test('inactive rules are skipped', () => {
    expect(computeDueRecurring([rule({ is_active: false })], at(2026, 6, 1)).created).toHaveLength(0);
  });

  test('daily and weekly steps', () => {
    const daily = computeDueRecurring(
      [rule({ frequency: 'daily', start_date: at(2026, 3, 1).toISOString(), next_due_date: at(2026, 3, 1).toISOString() })],
      at(2026, 3, 3, 12)
    );
    expect(daily.created).toHaveLength(3);
    const weekly = computeDueRecurring(
      [rule({ frequency: 'weekly', start_date: at(2026, 3, 1).toISOString(), next_due_date: at(2026, 3, 1).toISOString() })],
      at(2026, 3, 16)
    );
    expect(weekly.created.map((t) => day(t.created_at))).toEqual(['3/1', '3/8', '3/15']);
  });

  test('entries due before the end date are still created when the app was opened after it', () => {
    const { created, updated } = computeDueRecurring(
      [rule({ end_date: at(2026, 3, 15).toISOString() })],
      at(2026, 6, 1)
    );
    expect(created.map((t) => day(t.created_at))).toEqual(['1/31', '2/28']);
    expect(updated[0].is_active).toBe(false);
  });

  test('a rule whose end date has passed and has nothing owed is simply deactivated', () => {
    const { created, updated } = computeDueRecurring(
      [rule({ next_due_date: at(2026, 5, 1).toISOString(), end_date: at(2026, 3, 15).toISOString() })],
      at(2026, 6, 1)
    );
    expect(created).toHaveLength(0);
    expect(updated[0].is_active).toBe(false);
  });
});

describe('nextFutureDue', () => {
  test('resuming a paused rule skips the occurrences that fell during the pause', () => {
    const paused = rule({ next_due_date: at(2026, 1, 31).toISOString() });
    expect(day(nextFutureDue(paused, at(2026, 5, 10)).toISOString())).toBe('5/31');
  });

  test('a rule already scheduled in the future is left alone', () => {
    const r = rule({ next_due_date: at(2026, 8, 31).toISOString() });
    expect(day(nextFutureDue(r, at(2026, 5, 10)).toISOString())).toBe('8/31');
  });
});
