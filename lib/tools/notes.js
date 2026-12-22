export const TITLE_MAX = 100;
export const TEXT_MAX = 10000; // keeps one record well under the sync size limit
export const DEFAULT_REMIND_HOUR = 9;

export const firstLine = (text) => String(text || '').split('\n').map((l) => l.trim()).find(Boolean) || '';

// A note without a title takes its first line.
export const noteTitle = (title, text) => String(title || '').trim() || firstLine(text).slice(0, 60);

export const searchNotes = (items, query) => {
  const q = String(query || '').trim().toLowerCase();
  const found = q
    ? items.filter((i) => `${i.title || ''}\n${i.data?.text || ''}`.toLowerCase().includes(q))
    : items.slice();
  return found.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
};

export const reminderDate = (item) => {
  const date = item?.data?.remind_at ? new Date(item.data.remind_at) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

// Picking a day keeps the chosen time. A new reminder starts at 9:00, or at
// the next full hour when that has already passed.
export const pickDay = (current, picked, now = new Date()) => {
  const y = picked.getFullYear();
  const m = picked.getMonth();
  const d = picked.getDate();
  if (current) return new Date(y, m, d, current.getHours(), current.getMinutes());
  const morning = new Date(y, m, d, DEFAULT_REMIND_HOUR);
  const isToday = y === now.getFullYear() && m === now.getMonth() && d === now.getDate();
  if (!isToday || morning > now) return morning;
  return now.getHours() < 23 ? new Date(y, m, d, now.getHours() + 1) : new Date(y, m, d, 23, 59);
};

export const pickTime = (current, picked) => new Date(
  current.getFullYear(), current.getMonth(), current.getDate(), picked.getHours(), picked.getMinutes(),
);
