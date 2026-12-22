export const BILL_KIND = 'bills_vault_bill';

export const BILL_TYPES = [
  { value: 'electricity', label: 'Electricity', icon: 'flash-outline' },
  { value: 'gas', label: 'Gas', icon: 'flame-outline' },
  { value: 'water', label: 'Water', icon: 'water-outline' },
  { value: 'internet', label: 'Internet', icon: 'wifi-outline' },
  { value: 'phone', label: 'Phone', icon: 'call-outline' },
  { value: 'other', label: 'Other', icon: 'receipt-outline' },
];
export const billType = (value) => BILL_TYPES.find((t) => t.value === value) || BILL_TYPES[BILL_TYPES.length - 1];

export const DUE_SOON_DAYS = 5;
const MAX_PAID_MONTHS = 24;

const pad = (n) => String(n).padStart(2, '0');
export const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const shiftMonth = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
};
export const monthDate = (key) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1);
};

// The day of a month, pulled back to the last day in short months (31 -> 28 Feb).
export const dayInMonth = (key, day) => {
  const [y, m] = key.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return new Date(y, m - 1, Math.min(day, last));
};

// "1".."31" -> number, anything else -> null.
export const parseDay = (text) => {
  const s = String(text ?? '').trim();
  if (!/^\d{1,2}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 31 ? n : null;
};

export const isPaid = (bill, month) => (bill.data.paid || []).includes(month);
export const withPaid = (paid, month) => [...new Set([...(paid || []), month])].sort().slice(-MAX_PAID_MONTHS);
export const withoutPaid = (paid, month) => (paid || []).filter((m) => m !== month);

const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (from, to) => Math.round((dayStart(to) - dayStart(from)) / 86400000);

// Which month's bill needs attention, and how urgent it is.
//  - last month's, if it was never marked paid (and the bill was already saved by then),
//  - next month's, if this one is paid and the next falls due within a few days,
//  - otherwise this month's.
export const billStatus = (bill, now = new Date()) => {
  const day = bill.data.due_day;
  const current = monthKey(now);
  const previous = shiftMonth(current, -1);
  const next = shiftMonth(current, 1);
  let month = current;
  const saved = bill.created_at ? dayStart(new Date(bill.created_at)) : null;
  if (saved && !isPaid(bill, previous) && !isPaid(bill, current) && dayInMonth(previous, day) >= saved) {
    month = previous;
  } else if (isPaid(bill, current) && daysBetween(now, dayInMonth(next, day)) <= DUE_SOON_DAYS) {
    month = next;
  }
  const due = dayInMonth(month, day);
  const days = daysBetween(now, due);
  let state = 'upcoming';
  if (isPaid(bill, month)) state = 'paid';
  else if (days < 0) state = 'overdue';
  else if (days <= DUE_SOON_DAYS) state = 'soon';
  return { month, due, days, state };
};

const RANK = { overdue: 0, soon: 1, upcoming: 2, paid: 3 };
export const sortBills = (bills, now = new Date()) =>
  bills
    .map((bill) => ({ bill, status: billStatus(bill, now) }))
    .sort((a, b) => RANK[a.status.state] - RANK[b.status.state] || a.status.due - b.status.due || a.bill.title.localeCompare(b.bill.title));
