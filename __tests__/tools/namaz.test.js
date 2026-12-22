import { DISTRICTS, findDistrict } from '../../lib/tools/namaz-districts';
import {
  DEFAULT_SETTINGS, formatRemaining, getDayTimes, getNextPrayer, normalizeSettings, pickSettingsItem,
} from '../../lib/tools/namaz';
import plan from '../../lib/tools/planners/namaz';

// Dhaka is UTC+6: these instants are the same in any test timezone.
const dhaka = (y, m, d, h, min) => new Date(Date.UTC(y, m - 1, d, h - 6, min));
const local = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const noAdjust = { adjust: { maghrib: 0 } };

describe('districts', () => {
  test('all 64, unique, inside Bangladesh', () => {
    expect(DISTRICTS).toHaveLength(64);
    expect(new Set(DISTRICTS.map((d) => d.name)).size).toBe(64);
    for (const d of DISTRICTS) {
      expect(d.lat).toBeGreaterThan(20.5);
      expect(d.lat).toBeLessThan(26.7);
      expect(d.lng).toBeGreaterThan(88);
      expect(d.lng).toBeLessThan(92.7);
    }
    expect(findDistrict('nowhere').name).toBe('Dhaka');
  });
});

describe('day times', () => {
  test('Dhaka on 22 December 2026 (Karachi, Hanafi)', () => {
    const t = getDayTimes(local(2026, 12, 22), noAdjust);
    expect(t.fajr).toEqual(dhaka(2026, 12, 22, 5, 16));
    expect(t.sunrise).toEqual(dhaka(2026, 12, 22, 6, 37));
    expect(t.dhuhr).toEqual(dhaka(2026, 12, 22, 11, 58));
    expect(t.asr).toEqual(dhaka(2026, 12, 22, 15, 41));
    expect(t.maghrib).toEqual(dhaka(2026, 12, 22, 17, 17));
    expect(t.isha).toEqual(dhaka(2026, 12, 22, 18, 38));
  });

  test('prayers are in order all year in every corner of the country', () => {
    for (const district of ['Dhaka', 'Panchagarh', "Cox's Bazar", 'Sylhet', 'Satkhira']) {
      for (let month = 1; month <= 12; month += 1) {
        const t = getDayTimes(local(2027, month, 15), { district });
        const seq = [t.sehriEnd, t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha].map((d) => d.getTime());
        expect(seq).toEqual([...seq].sort((a, b) => a - b));
      }
    }
  });

  test('default margins and user adjustments', () => {
    const base = getDayTimes(local(2026, 12, 22));
    expect(base.iftar).toEqual(dhaka(2026, 12, 22, 17, 20));
    expect(base.sehriEnd).toEqual(dhaka(2026, 12, 22, 5, 11));
    const moved = getDayTimes(local(2026, 12, 22), { adjust: { fajr: 2, asr: -4 }, sehriMargin: 0 });
    expect(moved.fajr).toEqual(dhaka(2026, 12, 22, 5, 18));
    expect(moved.sehriEnd).toEqual(moved.fajr);
    expect(moved.asr).toEqual(dhaka(2026, 12, 22, 15, 37));
    expect(moved.iftar).toEqual(base.iftar);
  });
});

describe('getNextPrayer', () => {
  test('works without settings and picks the next one', () => {
    expect(getNextPrayer(dhaka(2026, 12, 22, 4, 0))).toEqual({ name: 'Fajr', time: dhaka(2026, 12, 22, 5, 16) });
    expect(getNextPrayer(dhaka(2026, 12, 22, 7, 0), undefined).name).toBe('Zuhr');
  });

  test('a prayer that starts now is no longer next', () => {
    expect(getNextPrayer(dhaka(2026, 12, 22, 5, 16)).name).toBe('Zuhr');
  });

  test('crosses midnight to tomorrow Fajr', () => {
    for (const now of [dhaka(2026, 12, 22, 23, 50), dhaka(2026, 12, 23, 0, 10)]) {
      const next = getNextPrayer(now);
      expect(next.name).toBe('Fajr');
      expect(next.time).toEqual(getDayTimes(local(2026, 12, 23)).fajr);
    }
  });

  test('crosses a year end', () => {
    const next = getNextPrayer(dhaka(2026, 12, 31, 22, 0));
    expect(next).toEqual({ name: 'Fajr', time: getDayTimes(local(2027, 1, 1)).fajr });
  });
});

describe('settings', () => {
  test('normalizes missing and bad values', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    const s = normalizeSettings({ district: 'x', adjust: { fajr: 500, asr: 'a' }, sehriRemindBefore: 0 });
    expect(s.district).toBe('Dhaka');
    expect(s.adjust.fajr).toBe(30);
    expect(s.adjust.asr).toBe(0);
    expect(s.sehriRemindBefore).toBe(5);
  });

  test('newest settings record wins', () => {
    const rec = (id, updated_at) => ({ id, kind: 'namaz_settings', updated_at, data: {} });
    expect(pickSettingsItem([rec('a', '2026-01-01'), rec('b', '2026-02-01'), { kind: 'countdown' }]).id).toBe('b');
  });

  test('remaining time', () => {
    expect(formatRemaining(61000)).toBe('2 min');
    expect(formatRemaining(3600000)).toBe('1 h');
    expect(formatRemaining(2 * 3600000 + 15 * 60000)).toBe('2 h 15 min');
  });
});

describe('planner', () => {
  const now = dhaka(2026, 12, 22, 0, 1);
  const windowEnd = local(2027, 1, 21, 0, 0);
  const item = (data) => ({ id: 's', kind: 'namaz_settings', updated_at: '1', data });

  test('nothing by default', () => {
    expect(plan({ items: [], now, windowEnd })).toEqual([]);
    expect(plan({ items: [item({})], now, windowEnd })).toEqual([]);
  });

  test('at most 7 days, unique stable ids', () => {
    const all = item({ remind: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }, sehriRemind: true, iftarRemind: true });
    const out = plan({ items: [all], now, windowEnd });
    // Iftar replaces the Maghrib reminder: 4 prayers + Sehri + Iftar.
    expect(out).toHaveLength(6 * 7);
    expect(new Set(out.map((r) => r.id)).size).toBe(out.length);
    const limit = now.getTime() + 7 * 86400000;
    expect(out.every((r) => r.date > now && r.date.getTime() < limit && r.url === '/tools/namaz')).toBe(true);
    expect(plan({ items: [all], now, windowEnd }).map((r) => r.id)).toEqual(out.map((r) => r.id));
  });

  test('Sehri reminder comes N minutes before Sehri ends', () => {
    const out = plan({ items: [item({ sehriRemind: true, sehriRemindBefore: 30 })], now, windowEnd });
    const first = out.find((r) => r.id === 'namaz-sehri-20261222');
    expect(first.date.getTime()).toBe(getDayTimes(local(2026, 12, 22)).sehriEnd.getTime() - 30 * 60000);
  });

  test('past times are skipped', () => {
    const late = getDayTimes(local(2026, 12, 22)).isha;
    const out = plan({ items: [item({ remind: { isha: true } })], now: late, windowEnd });
    expect(out.map((r) => r.id)).not.toContain('namaz-isha-20261222');
    expect(out[0].id).toBe('namaz-isha-20261223');
    expect(out.every((r) => r.date > late)).toBe(true);
  });
});
