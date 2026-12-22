import { dayDiff, daysLabel, nextOccurrence, parseDay, sortCountdowns, toDay } from '../../lib/tools/countdown';
import plan from '../../lib/tools/planners/countdown';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const item = (id, date, yearly = false, title = id) => ({ id, kind: 'countdown', title, data: { date, yearly } });

describe('dates', () => {
  test('parse rejects impossible days', () => {
    expect(parseDay('2027-02-29')).toBeNull();
    expect(parseDay('')).toBeNull();
    expect(toDay(parseDay('2028-02-29'))).toBe('2028-02-29');
  });

  test('day difference ignores the time of day', () => {
    expect(dayDiff(at(2026, 12, 22, 23), at(2026, 12, 23, 1))).toBe(1);
    expect(daysLabel(0)).toBe('Today');
    expect(daysLabel(1)).toBe('Tomorrow');
    expect(daysLabel(12)).toBe('12 days');
    expect(daysLabel(-3)).toBe('3 days ago');
  });
});

describe('next occurrence', () => {
  const next = (day, yearly, now) => toDay(nextOccurrence(day, yearly, now));

  test('one-time stays put', () => {
    expect(next('2020-05-01', false, at(2026, 1, 1))).toBe('2020-05-01');
  });

  test('yearly: today counts, afterwards it moves a year', () => {
    expect(next('1990-12-22', true, at(2026, 12, 22, 23))).toBe('2026-12-22');
    expect(next('1990-12-22', true, at(2026, 12, 23, 0))).toBe('2027-12-22');
    expect(next('1990-01-02', true, at(2026, 12, 30))).toBe('2027-01-02');
  });

  test('yearly never starts before the first date', () => {
    expect(next('2030-06-01', true, at(2026, 1, 1))).toBe('2030-06-01');
  });

  test('29 February', () => {
    expect(next('2024-02-29', true, at(2027, 1, 1))).toBe('2027-02-28');
    expect(next('2024-02-29', true, at(2027, 2, 28))).toBe('2027-02-28');
    expect(next('2024-02-29', true, at(2027, 3, 1))).toBe('2028-02-29');
  });
});

describe('sorting', () => {
  test('soonest first, passed one-time dates last', () => {
    const rows = sortCountdowns([
      item('old', '2026-01-01'), item('far', '2027-05-01'), item('recent', '2026-12-20'),
      item('birthday', '2000-12-25', true), item('today', '2026-12-22'), item('broken', 'x'),
    ], at(2026, 12, 22));
    expect(rows.map((r) => r.id)).toEqual(['today', 'birthday', 'far', 'recent', 'old']);
    expect(rows[1].days).toBe(3);
  });
});

describe('planner', () => {
  const now = at(2026, 12, 22, 8);
  const windowEnd = at(2027, 1, 21, 0);
  const run = (items, from = now) => plan({ items, now: from, windowEnd });

  test('day before and on the day at 9:00', () => {
    const out = run([item('a', '2026-12-30')]);
    expect(out.map((r) => r.date)).toEqual([at(2026, 12, 29, 9), at(2026, 12, 30, 9)]);
    expect(out.map((r) => r.id)).toEqual(['countdown-a-2026-12-30-before', 'countdown-a-2026-12-30-day']);
  });

  test('skips what has passed or is outside the window, and other tools', () => {
    expect(run([item('a', '2026-12-23')], at(2026, 12, 22, 10)).map((r) => r.id)).toEqual(['countdown-a-2026-12-23-day']);
    expect(run([item('a', '2026-12-01')])).toEqual([]);
    expect(run([item('a', '2027-06-01')])).toEqual([]);
    expect(run([{ ...item('a', '2026-12-30'), kind: 'note' }])).toEqual([]);
  });

  test('yearly reminder lands on the coming anniversary', () => {
    const out = run([item('b', '1995-01-05', true)]);
    expect(out.map((r) => r.date)).toEqual([at(2027, 1, 4, 9), at(2027, 1, 5, 9)]);
  });
});
