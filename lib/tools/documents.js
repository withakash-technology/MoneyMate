import { differenceInCalendarDays } from 'date-fns';

// Pure logic for Document expiry. The calendar-day helpers at the top are also
// used by Warranty box and Medicine. Days are stored as local 'YYYY-MM-DD'
// text, so a synced record means the same day in every timezone.

const pad = (n) => String(n).padStart(2, '0');

export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 'YYYY-MM-DD' -> local midnight, or null when it is not a real date.
export const parseDay = (key) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dayKey(date) === key ? date : null;
};

export const atTime = (key, hour, minute = 0) => {
  const day = parseDay(key);
  return day ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute) : null;
};

// For the due_date column: noon, so the day survives a timezone change.
export const noonISO = (key) => {
  const date = atTime(key, 12);
  return date ? date.toISOString() : null;
};

export const daysUntil = (key, now = new Date()) => {
  const day = parseDay(key);
  return day ? differenceInCalendarDays(day, now) : null;
};

// Typed day, month and year -> 'YYYY-MM-DD', or null.
export const dateFromParts = (day, month, year) => {
  const d = String(day || '').trim();
  const m = String(month || '').trim();
  const y = String(year || '').trim();
  if (!/^\d{1,2}$/.test(d) || !/^\d{1,2}$/.test(m) || !/^(19|20)\d{2}$/.test(y)) return null;
  const key = `${y}-${pad(Number(m))}-${pad(Number(d))}`;
  return parseDay(key) ? key : null;
};

export const SOON_DAYS = 30;

export const expiryStatus = (days) => {
  if (days == null) return 'ok';
  if (days < 0) return 'expired';
  return days <= SOON_DAYS ? 'soon' : 'ok';
};

export const daysLabel = (days) => {
  if (days == null) return '';
  if (days < 0) return 'Expired';
  if (days === 0) return 'Today';
  return `${days} ${days === 1 ? 'day' : 'days'} left`;
};

export const REMIND_HOUR = 9;

// When to remind before an expiry day: [{ before, date }] inside (now, windowEnd).
export const expiryReminders = ({ expiry, offsets, now, windowEnd }) => {
  const day = parseDay(expiry);
  if (!day) return [];
  return offsets
    .map((before) => ({
      before,
      date: new Date(day.getFullYear(), day.getMonth(), day.getDate() - before, REMIND_HOUR),
    }))
    .filter((r) => r.date > now && r.date < windowEnd);
};

export const DOC_TYPES = [
  { value: 'passport', label: 'Passport' },
  { value: 'license', label: 'Driving license' },
  { value: 'nid', label: 'NID' },
  { value: 'tax_token', label: 'Tax token' },
  { value: 'fitness', label: 'Fitness' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'other', label: 'Other' },
];

export const DOC_REMIND_DAYS = [30, 7, 1];

export const typeLabel = (type) => (DOC_TYPES.find((t) => t.value === type) || DOC_TYPES[DOC_TYPES.length - 1]).label;

// Soonest expiry first, so expired ones come at the top.
export const documentRows = (items, now = new Date()) => items
  .map((item) => ({ item, expiry: item.data?.expiry || null, days: daysUntil(item.data?.expiry, now) }))
  .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || String(a.item.title).localeCompare(String(b.item.title)));
