import { differenceInCalendarDays } from 'date-fns';
import { dayKey, parseDay, atTime } from './documents';
import { parseAmountInput } from '../money';

// Pure logic for Medicine. A medicine's data:
//   { dose, times: ['08:00'], start: 'YYYY-MM-DD', end: 'YYYY-MM-DD'|null,
//     stock: number|null, per_dose: number, low_since: ISO|null,
//     taken: [{ k: 'YYYY-MM-DD HH:mm', n: deducted }] }
// Stock can be fractional (half a tablet, 2.5 ml); it is kept to 2 decimals.

export const MAX_TIMES = 8;
export const LOG_DAYS = 7; // how long a "Taken" mark is kept
export const LOW_STOCK_DAYS = 5;
export const PLAN_DAYS = 7;
export const LOW_STOCK_HOUR = 10;

const round2 = (n) => Math.round(n * 100) / 100;

// Typed count -> number with at most two decimals, or null.
export const parseCount = (text) => {
  const minor = parseAmountInput(text);
  return minor == null ? null : minor / 100;
};

export const normalizeTimes = (times) => [...new Set((Array.isArray(times) ? times : [])
  .filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].sort();

export const timeOf = (date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

export const doseKey = (day, time) => `${day} ${time}`;

export const perDose = (data) => (Number(data?.per_dose) > 0 ? Number(data.per_dose) : 1);

export const isActiveOn = (data, day) => !!data?.start && day >= data.start && (!data.end || day <= data.end);

const takenList = (data) => (Array.isArray(data?.taken) ? data.taken : []);

export const isTaken = (data, key) => takenList(data).some((e) => e.k === key);

const tracksStock = (data) => data?.stock != null && Number.isFinite(Number(data.stock));

// Doses still to take from today to the end date. null = no end date.
export const dosesLeft = (data, now = new Date()) => {
  if (!data?.end) return null;
  const times = normalizeTimes(data.times);
  const today = dayKey(now);
  const from = data.start > today ? data.start : today;
  const first = parseDay(from);
  const last = parseDay(data.end);
  if (!first || !last || from > data.end) return 0;
  const total = (differenceInCalendarDays(last, first) + 1) * times.length;
  const done = takenList(data).filter((e) => {
    const [day, time] = String(e.k).split(' ');
    return day >= from && day <= data.end && times.includes(time);
  }).length;
  return Math.max(0, total - done);
};

// Low when the stock covers less than LOW_STOCK_DAYS days, unless it is enough
// to finish the course.
export const isLowStock = (data, now = new Date()) => {
  if (!tracksStock(data)) return false;
  const times = normalizeTimes(data.times);
  let need = perDose(data) * times.length * LOW_STOCK_DAYS;
  const left = dosesLeft(data, now);
  if (left != null) need = Math.min(need, perDose(data) * left);
  return Number(data.stock) < round2(need);
};

// low_since marks when the stock first ran low, so only one reminder is sent
// per low spell. It is cleared once the stock is fine again.
export const lowSince = (data, now = new Date()) => (
  isLowStock(data, now) ? (data.low_since || now.toISOString()) : null
);

const pruneLog = (entries, now) => {
  const cutoff = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (LOG_DAYS - 1)));
  return entries.filter((e) => String(e.k).slice(0, 10) >= cutoff);
};

// Both return the data patch to save, or null when there is nothing to change
// (so a double tap never moves the stock twice).
export const markTaken = (data, key, now = new Date()) => {
  if (isTaken(data, key)) return null;
  let stock = null;
  let used = 0;
  if (tracksStock(data)) {
    used = round2(Math.min(perDose(data), Math.max(0, Number(data.stock))));
    stock = round2(Math.max(0, Number(data.stock)) - used);
  }
  const taken = pruneLog([...takenList(data), { k: key, n: used }], now);
  return { taken, stock, low_since: lowSince({ ...data, taken, stock }, now) };
};

export const undoTaken = (data, key, now = new Date()) => {
  const entry = takenList(data).find((e) => e.k === key);
  if (!entry) return null;
  const stock = tracksStock(data) ? round2(Number(data.stock) + (Number(entry.n) || 0)) : null;
  const taken = takenList(data).filter((e) => e.k !== key);
  return { taken, stock, low_since: lowSince({ ...data, taken, stock }, now) };
};

// Every dose of one day across all medicines, earliest first.
export const dosesForDay = (items, date = new Date()) => {
  const day = dayKey(date);
  const out = [];
  for (const item of items) {
    const data = item.data || {};
    if (!isActiveOn(data, day)) continue;
    for (const time of normalizeTimes(data.times)) {
      const key = doseKey(day, time);
      const [h, m] = time.split(':').map(Number);
      out.push({ item, time, key, at: atTime(day, h, m), taken: isTaken(data, key) });
    }
  }
  return out.sort((a, b) => a.at - b.at || String(a.item.title).localeCompare(String(b.item.title)));
};
