// Pure: what the home screen widget may show. The widget is visible without the
// app lock, so an amount only enters the snapshot when the user asked for it.
import { format, isSameDay } from 'date-fns';
import { toDisplayNumber } from '../money';
import { formatAmount } from '../../utils/currency';
import { safeParse } from '../../utils/date';

const dayKey = (date) => format(date, 'yyyy-MM-dd');

const toPrayer = (nextPrayer) => {
  if (!nextPrayer?.name || !nextPrayer?.time) return null;
  const time = new Date(nextPrayer.time);
  if (Number.isNaN(time.getTime())) return null;
  return { name: String(nextPrayer.name), at: time.toISOString() };
};

// nextPrayer (optional): { name: 'Asr', time: Date | ISO string }
export const buildSnapshot = ({
  now = new Date(), signedIn, showAmounts, transactions = [], currency, expenseOnly = false, nextPrayer = null,
}) => {
  const snapshot = { signedIn: !!signedIn, day: dayKey(now), spent: null, expenseOnly: false, prayer: null };
  if (!signedIn) return snapshot;
  snapshot.expenseOnly = !!expenseOnly;
  snapshot.prayer = toPrayer(nextPrayer);
  if (showAmounts) {
    const spent = transactions
      .filter((t) => t.type === 'expense' && isSameDay(safeParse(t.created_at), now))
      .reduce((sum, t) => sum + (t.amount_minor || 0), 0);
    snapshot.spent = formatAmount(toDisplayNumber(spent), currency, { decimals: spent % 100 ? 2 : 0 });
  }
  return snapshot;
};

// Snapshot -> the words on the widget, at the moment it is drawn (which can be
// long after the snapshot was taken).
export const describeSnapshot = (snapshot, now = new Date()) => {
  const view = { label: 'MoneyMate', value: 'Open to update', note: null, showIncome: true };
  if (!snapshot) return view;
  if (!snapshot.signedIn) return { ...view, value: 'Sign in' };
  const prayer = snapshot.prayer;
  const at = prayer ? new Date(prayer.at) : null;
  view.label = 'Spent today';
  view.showIncome = !snapshot.expenseOnly;
  view.note = at && at > now ? `${prayer.name} ${format(at, 'h:mm a')}` : null;
  if (snapshot.spent == null) view.value = 'Hidden';
  // Yesterday's total must not pass as today's.
  else view.value = snapshot.day === dayKey(now) ? snapshot.spent : 'Open to update';
  return view;
};
