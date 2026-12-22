import {
  parseCount, normalizeTimes, markTaken, undoTaken, dosesForDay, dosesLeft, isLowStock, lowSince, doseKey,
} from '../../lib/tools/medicine';
import plan from '../../lib/tools/planners/medicine';
import { planToolReminders } from '../../lib/tools/reminders';

const now = new Date(2026, 11, 22, 12, 0);
const windowEnd = new Date(2027, 0, 21);
const base = { times: ['08:00', '20:00'], start: '2026-12-01', end: null, stock: 30, per_dose: 1, taken: [] };
const med = (over = {}, id = 'm1') => ({ id, kind: 'medicine', title: 'Napa', data: { ...base, ...over } });
const apply = (data, patch) => ({ ...data, ...patch });
const run = (items, at = now) => plan({ items, now: at, windowEnd });

describe('stock math', () => {
  test('taking a dose moves stock once and undo puts it back', () => {
    const key = doseKey('2026-12-22', '08:00');
    const taken = apply(base, markTaken(base, key, now));
    expect(taken.stock).toBe(29);
    expect(markTaken(taken, key, now)).toBeNull();
    const undone = apply(taken, undoTaken(taken, key, now));
    expect(undone.stock).toBe(30);
    expect(undone.taken).toEqual([]);
    expect(undoTaken(undone, key, now)).toBeNull();
  });

  test('fractions do not drift', () => {
    let data = { ...base, stock: 1, per_dose: 0.1 };
    for (let i = 0; i < 10; i += 1) data = apply(data, markTaken(data, doseKey('2026-12-22', `0${i}:00`), now));
    expect(data.stock).toBe(0);
  });

  test('stock never goes below zero and undo restores only what was used', () => {
    const data = { ...base, stock: 0.5 };
    const key = doseKey('2026-12-22', '08:00');
    const taken = apply(data, markTaken(data, key, now));
    expect(taken.stock).toBe(0);
    expect(apply(taken, undoTaken(taken, key, now)).stock).toBe(0.5);
  });

  test('no stock tracking stays null', () => {
    const data = { ...base, stock: null };
    const taken = apply(data, markTaken(data, doseKey('2026-12-22', '08:00'), now));
    expect(taken.stock).toBeNull();
    expect(isLowStock(taken, now)).toBe(false);
  });

  test('only a short log is kept', () => {
    const old = { ...base, taken: [{ k: '2026-12-01 08:00', n: 1 }, { k: '2026-12-16 08:00', n: 1 }] };
    const patch = markTaken(old, doseKey('2026-12-22', '08:00'), now);
    expect(patch.taken.map((e) => e.k)).toEqual(['2026-12-16 08:00', '2026-12-22 08:00']);
  });

  test('low stock is under five days of doses, unless it covers the course', () => {
    expect(isLowStock({ ...base, stock: 10 }, now)).toBe(false);
    expect(isLowStock({ ...base, stock: 9 }, now)).toBe(true);
    // two days of the course left = 4 doses
    expect(isLowStock({ ...base, stock: 4, end: '2026-12-23' }, now)).toBe(false);
    expect(isLowStock({ ...base, stock: 3, end: '2026-12-23' }, now)).toBe(true);
    expect(isLowStock({ ...base, stock: 0, end: '2026-12-01' }, now)).toBe(false);
  });

  test('doses left counts from today and skips taken ones', () => {
    const data = { ...base, end: '2026-12-23', taken: [{ k: '2026-12-22 08:00', n: 1 }] };
    expect(dosesLeft(data, now)).toBe(3);
    expect(dosesLeft({ ...data, start: '2026-12-24', end: '2026-12-25', taken: [] }, now)).toBe(4);
    expect(dosesLeft(base, now)).toBeNull();
  });

  test('low_since is set once and cleared on restock', () => {
    const first = lowSince({ ...base, stock: 2 }, now);
    expect(first).toBe(now.toISOString());
    expect(lowSince({ ...base, stock: 1, low_since: first }, new Date(2026, 11, 25))).toBe(first);
    expect(lowSince({ ...base, stock: 100, low_since: first }, now)).toBeNull();
  });

  test('typed counts and times', () => {
    expect(parseCount('0.5')).toBe(0.5);
    expect(parseCount('30')).toBe(30);
    expect(parseCount('-1')).toBeNull();
    expect(normalizeTimes(['20:00', '08:00', '20:00', '25:00'])).toEqual(['08:00', '20:00']);
  });
});

test('doses of the day respect start and end dates', () => {
  const items = [med(), med({ start: '2026-12-23' }, 'later'), med({ end: '2026-12-21' }, 'done')];
  expect(dosesForDay(items, now).map((d) => [d.item.id, d.time])).toEqual([['m1', '08:00'], ['m1', '20:00']]);
});

describe('planner', () => {
  test('seven days of doses, none in the past, unique stable ids', () => {
    const out = run([med(), med({}, 'm2')]);
    // today only 20:00 is left, then 6 full days, for two medicines
    expect(out).toHaveLength(26);
    expect(out.every((r) => r.date > now && r.url === '/tools/medicine')).toBe(true);
    expect(new Set(out.map((r) => r.id)).size).toBe(26);
    expect(out.map((r) => r.id)).toEqual(run([med(), med({}, 'm2')]).map((r) => r.id));
    expect(Math.max(...out.map((r) => r.date))).toBe(new Date(2026, 11, 28, 20).getTime());
  });

  test('skips taken doses and stops at the end date', () => {
    const out = run([med({ end: '2026-12-24', taken: [{ k: '2026-12-22 20:00', n: 1 }] })]);
    expect(out.map((r) => r.id)).toEqual([
      'medicine-m1-2026-12-23-08:00', 'medicine-m1-2026-12-23-20:00',
      'medicine-m1-2026-12-24-08:00', 'medicine-m1-2026-12-24-20:00',
    ]);
  });

  test('waits for the start date, across a month end', () => {
    const out = plan({ items: [med({ start: '2027-03-01', times: ['09:00'] })], now: new Date(2027, 1, 26, 12), windowEnd: new Date(2027, 2, 28) });
    expect(out.map((r) => r.date.getDate())).toEqual([1, 2, 3, 4]);
  });

  test('one low stock reminder, at the first 10:00 after running low', () => {
    const low = med({ stock: 2, low_since: now.toISOString(), times: ['08:00'] });
    const found = run([low]).filter((r) => r.id === 'medicine-low-m1');
    expect(found).toHaveLength(1);
    expect(found[0].date).toEqual(new Date(2026, 11, 23, 10));
    // once it has fired it is not scheduled again
    expect(run([low], new Date(2026, 11, 23, 11)).some((r) => r.id === 'medicine-low-m1')).toBe(false);
    expect(run([med({ stock: 50, low_since: null })]).some((r) => r.id === 'medicine-low-m1')).toBe(false);
  });

  test('ids carry the reminder prefix once combined', () => {
    expect(planToolReminders({ items: [med()], now }).every((r) => r.id.startsWith('mm-medicine-'))).toBe(true);
  });
});
