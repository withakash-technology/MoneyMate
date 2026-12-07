import { planReminders } from '../lib/reminders';

const at = (y, m, d, h = 9, min = 0) => new Date(y, m - 1, d, h, min, 0);
const NOW = at(2026, 5, 10, 8, 0); // Sun 10 May 2026, 08:00
const daily = { enabled: true, hour: 21, minute: 30 };
const bill = (over = {}) => ({
  id: 'b1', type: 'expense', title: 'Internet', amount_minor: 120000, frequency: 'monthly',
  is_active: true, auto_post: 1, remind_days_before: 2,
  start_date: at(2026, 5, 1).toISOString(), next_due_date: at(2026, 5, 13).toISOString(), end_date: null,
  ...over,
});
const plan = (over = {}) => planReminders({ now: NOW, daily: { enabled: false }, billsEnabled: true, recurring: [], ...over });

describe('daily reminder', () => {
  test('one per day for the next 7 days at the chosen time', () => {
    const p = plan({ daily });
    expect(p).toHaveLength(7);
    expect(p[0].date).toEqual(at(2026, 5, 10, 21, 30));
    expect(p[6].date).toEqual(at(2026, 5, 16, 21, 30));
    expect(p[0].title).toBe("Log today's spending");
  });

  test('today is skipped once something was logged, other days are kept', () => {
    const p = plan({ daily, loggedToday: true });
    expect(p).toHaveLength(6);
    expect(p[0].date).toEqual(at(2026, 5, 11, 21, 30));
  });

  test("today's slot is dropped when its time has already passed", () => {
    const p = planReminders({ now: at(2026, 5, 10, 22, 0), daily, billsEnabled: false, recurring: [] });
    expect(p).toHaveLength(6);
    expect(p[0].date).toEqual(at(2026, 5, 11, 21, 30));
  });

  test('disabled -> nothing', () => {
    expect(plan({ daily: { enabled: false } })).toHaveLength(0);
  });
});

describe('bill reminders', () => {
  test('fires remind_days_before days ahead at 09:00', () => {
    const p = plan({ recurring: [bill()] });
    expect(p).toHaveLength(1);
    expect(p[0].date).toEqual(at(2026, 5, 11, 9, 0));
    expect(p[0].url).toBe('/bills');
    expect(p[0].body).toMatch(/Internet/);
    expect(p[0].body).toMatch(/2 days/);
  });

  test('0 days before means the morning of the due date', () => {
    const p = plan({ recurring: [bill({ remind_days_before: 0 })] });
    expect(p[0].date).toEqual(at(2026, 5, 13, 9, 0));
    expect(p[0].body).toMatch(/due today/);
  });

  test('null remind_days_before, inactive rules and disabled bills are ignored', () => {
    expect(plan({ recurring: [bill({ remind_days_before: null })] })).toHaveLength(0);
    expect(plan({ recurring: [bill({ is_active: false })] })).toHaveLength(0);
    expect(plan({ recurring: [bill()], billsEnabled: false })).toHaveLength(0);
  });

  test('due dates beyond the 7-day window are not planned', () => {
    expect(plan({ recurring: [bill({ next_due_date: at(2026, 5, 30).toISOString() })] })).toHaveLength(0);
  });

  test('a daily rule yields one reminder per upcoming due date', () => {
    const p = plan({ recurring: [bill({ frequency: 'daily', remind_days_before: 0, next_due_date: at(2026, 5, 10).toISOString() })] });
    expect(p.length).toBeGreaterThanOrEqual(6);
    expect(new Set(p.map((x) => x.id)).size).toBe(p.length);
  });

  test('yearly rule: next occurrence is a year away so nothing is planned', () => {
    const r = bill({ frequency: 'yearly', next_due_date: at(2026, 5, 11).toISOString(), remind_days_before: 1 });
    // due 11 May, remind 10 May 09:00 has passed (now 08:00 is before it -> still planned)
    const p = plan({ recurring: [r] });
    expect(p).toHaveLength(1);
    expect(p[0].date).toEqual(at(2026, 5, 10, 9, 0));
    const far = plan({ recurring: [bill({ frequency: 'yearly', next_due_date: at(2026, 5, 9).toISOString() })] });
    expect(far).toHaveLength(0);
  });

  test('end date stops later occurrences', () => {
    const r = bill({ frequency: 'daily', remind_days_before: 0, next_due_date: at(2026, 5, 10).toISOString(), end_date: at(2026, 5, 12, 23).toISOString() });
    expect(plan({ recurring: [r] })).toHaveLength(3); // 10th, 11th, 12th
  });
});

describe('remind-only bills', () => {
  test('body says it is due and needs paying', () => {
    const p = plan({ recurring: [bill({ auto_post: 0, remind_days_before: 0, next_due_date: at(2026, 5, 12).toISOString() })] });
    expect(p).toHaveLength(1);
    expect(p[0].body).toMatch(/due and needs paying/);
  });

  test('only the current due date is planned, not the following ones', () => {
    const p = plan({ recurring: [bill({ auto_post: 0, frequency: 'daily', remind_days_before: 0, next_due_date: at(2026, 5, 11).toISOString() })] });
    expect(p).toHaveLength(1);
  });

  test('an overdue unpaid bill nudges at the next 09:00', () => {
    const p = plan({ recurring: [bill({ auto_post: 0, next_due_date: at(2026, 5, 5).toISOString() })] });
    expect(p).toHaveLength(1);
    expect(p[0].date).toEqual(at(2026, 5, 10, 9, 0));
    const late = planReminders({ now: at(2026, 5, 10, 12), billsEnabled: true, recurring: [bill({ auto_post: 0, next_due_date: at(2026, 5, 5).toISOString() })] });
    expect(late[0].date).toEqual(at(2026, 5, 11, 9, 0));
  });
});

describe('debts', () => {
  const debts = [
    { id: 'd1', person_name: 'Rahim', due_date: at(2026, 5, 12).toISOString(), amount_minor: 50000, direction: 'pabo' },
    { id: 'd2', person_name: 'Karim', due_date: at(2026, 5, 14).toISOString(), amount_minor: 20000, direction: 'dibo' },
    { id: 'd3', person_name: 'Far', due_date: at(2026, 6, 14).toISOString(), amount_minor: 1, direction: 'dibo' },
    { id: 'd4', person_name: 'Nodate', due_date: null, amount_minor: 1, direction: 'dibo' },
  ];

  test('due-date reminders at 10:00 with direction-specific text', () => {
    const p = plan({ debts });
    expect(p.map((x) => x.date)).toEqual([at(2026, 5, 12, 10), at(2026, 5, 14, 10)]);
    expect(p[0].body).toMatch(/Rahim owes you/);
    expect(p[1].body).toMatch(/You owe Karim/);
    expect(p[0].url).toBe('/debts');
  });

  test('debt reminders do not depend on the bills toggle', () => {
    expect(plan({ debts, billsEnabled: false })).toHaveLength(2);
  });
});

describe('plan shape', () => {
  test('ids are prefixed, stable across calls and unique; sorted by date', () => {
    const input = { daily, recurring: [bill(), bill({ id: 'b2', remind_days_before: 1 })] };
    const a = plan(input);
    const b = plan(input);
    expect(a.map((x) => x.id)).toEqual(b.map((x) => x.id));
    expect(a.every((x) => x.id.startsWith('mm-'))).toBe(true);
    expect(new Set(a.map((x) => x.id)).size).toBe(a.length);
    expect(a.map((x) => +x.date)).toEqual([...a.map((x) => +x.date)].sort((x, y) => x - y));
  });

  test('nothing falls outside the 7-day window', () => {
    const p = plan({ daily });
    expect(p.every((x) => x.date > NOW && x.date < at(2026, 5, 17, 0))).toBe(true);
  });
});

describe('monthly summary reminder', () => {
  // 30 Jun 2026 at 12:00 local: the 1st of July is inside the 7-day window.
  const now = new Date(2026, 5, 30, 12, 0, 0, 0);

  it('schedules one summary on the 1st at 09:00 for the month that just ended', () => {
    const p = planReminders({ now, monthlySummary: true, daily: { enabled: false }, billsEnabled: false });
    const s = p.filter((r) => r.id.startsWith('mm-summary-'));
    expect(s).toHaveLength(1);
    expect(s[0].date.getMonth()).toBe(6); // July
    expect(s[0].date.getDate()).toBe(1);
    expect(s[0].date.getHours()).toBe(9);
    expect(s[0].body).toContain('June');
    expect(s[0].url).toBe('/(tabs)/analytics');
  });

  it('is off unless asked for', () => {
    const p = planReminders({ now, daily: { enabled: false }, billsEnabled: false });
    expect(p.some((r) => r.id.startsWith('mm-summary-'))).toBe(false);
  });

  it('does not schedule when the 1st is outside the window', () => {
    const mid = new Date(2026, 5, 10, 12, 0, 0, 0);
    const p = planReminders({ now: mid, monthlySummary: true, daily: { enabled: false }, billsEnabled: false });
    expect(p.some((r) => r.id.startsWith('mm-summary-'))).toBe(false);
  });
});
