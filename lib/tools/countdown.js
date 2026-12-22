// Countdown logic. Dates are kept as 'YYYY-MM-DD' calendar days so a
// timezone change can never move a birthday.
export const KIND = 'countdown';

const pad = (n) => String(n).padStart(2, '0');

export const toDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// 'YYYY-MM-DD' -> local Date at noon, or null.
export const parseDay = (text) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return toDay(d) === text ? d : null;
};

// Whole calendar days from a to b (negative when b is earlier).
export const dayDiff = (a, b) =>
  Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

// The same month and day in another year. 29 February falls on 28 February
// in years that have no 29th.
const inYear = (date, year) => {
  const lastDay = new Date(year, date.getMonth() + 1, 0).getDate();
  return new Date(year, date.getMonth(), Math.min(date.getDate(), lastDay), 12);
};

// The date being counted down to. A yearly one is the first anniversary that
// is today or later (never before the original date).
export const nextOccurrence = (day, yearly, now = new Date()) => {
  const date = parseDay(day);
  if (!date) return null;
  if (!yearly || dayDiff(now, date) >= 0) return date;
  const thisYear = inYear(date, now.getFullYear());
  return dayDiff(now, thisYear) >= 0 ? thisYear : inYear(date, now.getFullYear() + 1);
};

export const daysLabel = (days) => {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `${days} days` : `${-days} days ago`;
};

// Upcoming soonest first, then finished one-time dates, most recent first.
export const sortCountdowns = (items = [], now = new Date()) =>
  items
    .map((item) => {
      const date = nextOccurrence(item.data?.date, item.data?.yearly, now);
      return date ? { ...item, date, days: dayDiff(now, date) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => {
      if ((a.days < 0) !== (b.days < 0)) return a.days < 0 ? 1 : -1;
      const order = a.days < 0 ? b.days - a.days : a.days - b.days;
      return order || String(a.title).localeCompare(String(b.title));
    });
