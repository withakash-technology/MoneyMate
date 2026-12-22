import { addMonths } from 'date-fns';
import { dayKey, parseDay, daysUntil } from './documents';
import { parseAmountInput } from '../money';

export const WARRANTY_REMIND_DAYS = [30, 7];
export const MAX_MONTHS = 600;

// Purchase day + N months. Short months clamp: Jan 31 + 1 month = Feb 28.
export const warrantyExpiry = (purchase, months) => {
  const day = parseDay(purchase);
  const n = Number(months);
  if (!day || !Number.isInteger(n) || n < 1 || n > MAX_MONTHS) return null;
  return dayKey(addMonths(day, n));
};

export const parseMonths = (text) => {
  const s = String(text || '').trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= MAX_MONTHS ? n : null;
};

// Optional price: null = left empty, undefined = not a valid amount.
export const parsePrice = (text) => {
  if (!String(text || '').trim()) return null;
  const minor = parseAmountInput(text);
  return minor == null ? undefined : minor;
};

// Running warranties first (soonest to end), then ended ones (latest first).
export const warrantyRows = (items, now = new Date()) => items
  .map((item) => {
    const expiry = warrantyExpiry(item.data?.purchase, item.data?.months);
    const days = daysUntil(expiry, now);
    return { item, expiry, days, ended: days != null && days < 0 };
  })
  .sort((a, b) => {
    if (a.ended !== b.ended) return a.ended ? 1 : -1;
    const diff = (a.days ?? Infinity) - (b.days ?? Infinity);
    return (a.ended ? -diff : diff) || String(a.item.title).localeCompare(String(b.item.title));
  });
