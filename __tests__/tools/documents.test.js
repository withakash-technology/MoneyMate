import {
  dayKey, parseDay, dateFromParts, daysUntil, daysLabel, expiryStatus, documentRows,
} from '../../lib/tools/documents';
import plan from '../../lib/tools/planners/documents';
import { planToolReminders } from '../../lib/tools/reminders';

const now = new Date(2026, 11, 22, 12, 0);
const windowEnd = new Date(2027, 0, 21);
const doc = (id, expiry, over = {}) => ({ id, kind: 'documents', title: 'Passport', data: { type: 'passport', expiry }, ...over });

describe('calendar days', () => {
  test('parseDay rejects dates that do not exist', () => {
    expect(parseDay('2027-02-28')).toEqual(new Date(2027, 1, 28));
    expect(parseDay('2027-02-29')).toBeNull();
    expect(parseDay('2028-02-29')).not.toBeNull();
    expect(parseDay('')).toBeNull();
    expect(dayKey(new Date(2027, 0, 5, 23))).toBe('2027-01-05');
  });

  test('typed day, month and year', () => {
    expect(dateFromParts('5', '3', '2031')).toBe('2031-03-05');
    expect(dateFromParts('31', '4', '2031')).toBeNull();
    expect(dateFromParts('5', '13', '2031')).toBeNull();
    expect(dateFromParts('5', '3', '31')).toBeNull();
    expect(dateFromParts('', '3', '2031')).toBeNull();
  });

  test('days left and status', () => {
    expect(daysUntil('2026-12-22', now)).toBe(0);
    expect(daysUntil('2026-12-21', now)).toBe(-1);
    expect(expiryStatus(-1)).toBe('expired');
    expect(expiryStatus(0)).toBe('soon');
    expect(expiryStatus(30)).toBe('soon');
    expect(expiryStatus(31)).toBe('ok');
    expect(daysLabel(1)).toBe('1 day left');
  });

  test('soonest first, expired on top', () => {
    const rows = documentRows([doc('c', '2030-01-01'), doc('b', '2027-01-01'), doc('a', '2026-01-01')], now);
    expect(rows.map((r) => r.item.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('planner', () => {
  test('reminds 30, 7 and 1 days before, at 9:00, only in the future', () => {
    const out = plan({ items: [doc('d1', '2027-01-25')], now, windowEnd });
    // 30 days before is Dec 26, 7 before is Jan 18, 1 before is past the window.
    expect(out.map((r) => r.id)).toEqual(['documents-d1-30', 'documents-d1-7']);
    expect(out[0].date).toEqual(new Date(2026, 11, 26, 9));
    expect(out[0].url).toBe('/tools/documents');
  });

  test('nothing in the past, nothing for expired or broken records', () => {
    const items = [doc('d1', '2026-12-23'), doc('old', '2025-01-01'), doc('bad', 'soon'), { id: 'x', kind: 'notes', data: {} }];
    // 1 day before is today 09:00, already passed at noon.
    expect(plan({ items, now, windowEnd })).toEqual([]);
  });

  test('ids are unique across documents and stable across runs', () => {
    const items = [doc('d1', '2027-01-15'), doc('d2', '2027-01-15')];
    const ids = plan({ items, now, windowEnd }).map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(plan({ items, now, windowEnd }).map((r) => r.id)).toEqual(ids);
    expect(planToolReminders({ items, now }).every((r) => r.id.startsWith('mm-documents-'))).toBe(true);
  });
});
