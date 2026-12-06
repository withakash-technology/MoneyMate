import { differenceInCalendarDays, fmt, safeParse } from '../../utils/date';

export const FREQUENCIES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

export const frequencyLabel = (f) => (FREQUENCIES.find((o) => o.value === f) || FREQUENCIES[2]).label;

export const REMIND_OPTIONS = [
  { value: null, label: 'Off' },
  { value: 0, label: 'On the day' },
  { value: 1, label: '1 day before' },
  { value: 2, label: '2 days before' },
  { value: 3, label: '3 days before' },
  { value: 7, label: '1 week before' },
];

export const isRemindOnlyRule = (r) => r.auto_post === false || r.auto_post === 0;

// Days until the rule is next due (negative = overdue), by calendar day.
export const daysUntilDue = (r, now = new Date()) =>
  differenceInCalendarDays(safeParse(r.next_due_date || r.start_date), now);

// A remind-only bill is "due" (shows Pay now / Skip) once its date arrives.
export const isDueNow = (r, now = new Date()) => r.is_active && isRemindOnlyRule(r) && daysUntilDue(r, now) <= 0;

export const dueLabel = (r, now = new Date()) => {
  const n = daysUntilDue(r, now);
  if (n < 0) return `Overdue by ${-n} day${n === -1 ? '' : 's'}`;
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  if (n < 7) return `Due in ${n} days`;
  return `Due ${fmt(r.next_due_date, 'MMM d')}`;
};

// Active first, soonest due first; paused rules last.
export const sortBills = (list) =>
  [...list].sort((a, b) => {
    if (!!a.is_active !== !!b.is_active) return a.is_active ? -1 : 1;
    return safeParse(a.next_due_date || a.start_date) - safeParse(b.next_due_date || b.start_date);
  });
