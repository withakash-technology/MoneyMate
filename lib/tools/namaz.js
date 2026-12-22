import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan';
import { DEFAULT_DISTRICT, findDistrict } from './namaz-districts';

// Prayer times, computed on the device: University of Islamic Sciences Karachi
// angles with Hanafi Asr. Pure functions, no clock access.

export const SETTINGS_KIND = 'namaz_settings';

export const PRAYERS = [
  { key: 'fajr', name: 'Fajr' },
  { key: 'dhuhr', name: 'Zuhr' },
  { key: 'asr', name: 'Asr' },
  { key: 'maghrib', name: 'Maghrib' },
  { key: 'isha', name: 'Isha' },
];

// The two fasting margins are on the safe side, like the Islamic Foundation
// Dhaka timetable: stop eating a little before the calculated Fajr, and break
// the fast a little after the calculated sunset.
export const DEFAULT_SETTINGS = {
  district: DEFAULT_DISTRICT,
  adjust: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 3, isha: 0 },
  remind: { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false },
  sehriMargin: 5,
  sehriRemind: false,
  sehriRemindBefore: 45,
  iftarRemind: false,
};

const clampMinutes = (value, min, max, fallback) => {
  const n = Math.round(Number(value));
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

// Accepts undefined, partial or damaged data and always returns a full object.
export const normalizeSettings = (data) => {
  const d = data || {};
  const d0 = DEFAULT_SETTINGS;
  const adjust = {};
  const remind = {};
  for (const { key } of PRAYERS) {
    adjust[key] = clampMinutes(d.adjust?.[key], -30, 30, d0.adjust[key]);
    remind[key] = !!d.remind?.[key];
  }
  return {
    district: findDistrict(d.district).name,
    adjust,
    remind,
    sehriMargin: clampMinutes(d.sehriMargin, 0, 30, d0.sehriMargin),
    sehriRemind: !!d.sehriRemind,
    sehriRemindBefore: clampMinutes(d.sehriRemindBefore, 5, 120, d0.sehriRemindBefore),
    iftarRemind: !!d.iftarRemind,
  };
};

// The settings record to use. Two devices may each have created one: the one
// changed last wins.
export const pickSettingsItem = (items = []) =>
  items
    .filter((i) => i.kind === SETTINGS_KIND)
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))[0] || null;

const addMinutes = (date, minutes) => new Date(date.getTime() + minutes * 60000);

export const shiftDay = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);

// All times for the calendar day of `date`, with the user's adjustments.
export const getDayTimes = (date, settingsData) => {
  const s = normalizeSettings(settingsData);
  const district = findDistrict(s.district);
  const params = CalculationMethod.Karachi();
  params.madhab = Madhab.Hanafi;
  const raw = new PrayerTimes(new Coordinates(district.lat, district.lng), shiftDay(date, 0), params);
  const times = { sunrise: raw.sunrise };
  for (const { key } of PRAYERS) times[key] = addMinutes(raw[key], s.adjust[key]);
  times.sehriEnd = addMinutes(times.fajr, -s.sehriMargin);
  times.iftar = times.maghrib;
  return times;
};

// The next of the five prayers strictly after `now`, today or tomorrow.
export const getNextPrayer = (now, settingsData) => {
  for (let offset = -1; offset <= 2; offset += 1) {
    const times = getDayTimes(shiftDay(now, offset), settingsData);
    for (const { key, name } of PRAYERS) {
      if (times[key].getTime() > now.getTime()) return { name, time: times[key] };
    }
  }
  return null;
};

export const formatRemaining = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 60000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
};
