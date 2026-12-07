import { Platform } from 'react-native';
import { getJSON, setJSON } from './storage';
import { getNotifications } from './notifications';
import { advanceRecurring, safeParse } from '../utils/date';
import { toInputText } from './money';
import { logError } from './log';

// Notification identifiers all start with this so we can cancel exactly
// our own scheduled notifications and nothing else.
export const ID_PREFIX = 'mm-';
export const CHANNEL_ID = 'reminders';
export const WINDOW_DAYS = 7;
const BILL_HOUR = 9;
const DEBT_HOUR = 10;
const SUMMARY_HOUR = 9;
const MAX_STEPS = 400;

// Device preference (not synced).
export const REMINDER_PREFS_KEY = '@moneymate:reminder_prefs';
export const DEFAULT_REMINDER_PREFS = { dailyEnabled: true, hour: 21, minute: 30, billsEnabled: true, monthlyEnabled: true };

const listeners = new Set();

export const getReminderPrefs = async () => {
  const stored = await getJSON(REMINDER_PREFS_KEY, null);
  return { ...DEFAULT_REMINDER_PREFS, ...(stored || {}) };
};

export const setReminderPrefs = async (patch) => {
  const next = { ...(await getReminderPrefs()), ...patch };
  await setJSON(REMINDER_PREFS_KEY, next);
  listeners.forEach((fn) => fn(next));
  return next;
};

export const subscribeReminderPrefs = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// ---- pure planning

const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDaysLocal = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const atTime = (d, hour, minute = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute, 0, 0);
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const isRemindOnly = (r) => r.auto_post === 0 || r.auto_post === false;
const money = (fmt, minor) => (minor == null ? '' : (fmt ? fmt(minor) : toInputText(minor)));

// What to schedule over the next 7 days. Pure: no clock, storage or
// notification access, so it is fully unit-testable.
//   daily:   { enabled, hour, minute }
//   recurring rows: remind_days_before (null = none), auto_post (0 = remind only)
//   debts:   [{ id, person_name, due_date, amount_minor, direction: 'pabo'|'dibo' }]
// Returns [{ id, date, title, body, url }] sorted by date; ids are stable for
// the same underlying thing so re-planning is idempotent.
export const planReminders = ({
  now = new Date(),
  daily = { enabled: false, hour: 21, minute: 30 },
  billsEnabled = false,
  monthlySummary = false,
  recurring = [],
  debts = [],
  loggedToday = false,
  formatAmount,
} = {}) => {
  const out = [];
  const today = dayStart(now);
  const windowEnd = atTime(addDaysLocal(today, WINDOW_DAYS), 0).getTime(); // exclusive
  const inWindow = (d) => d.getTime() > now.getTime() && d.getTime() < windowEnd;

  if (daily?.enabled) {
    for (let i = 0; i < WINDOW_DAYS; i += 1) {
      if (i === 0 && loggedToday) continue;
      const date = atTime(addDaysLocal(today, i), daily.hour ?? 21, daily.minute ?? 30);
      if (!inWindow(date)) continue;
      out.push({
        id: `${ID_PREFIX}daily-${dayKey(date)}`,
        date,
        title: "Log today's spending",
        body: 'Take a moment to add what you spent today.',
        url: '/add-transaction',
      });
    }
  }

  if (billsEnabled) {
    for (const r of recurring) {
      if (!r || !r.is_active) continue;
      if (r.remind_days_before == null || r.remind_days_before === '') continue;
      const before = Math.max(0, Number(r.remind_days_before) || 0);
      const endDate = r.end_date ? safeParse(r.end_date) : null;
      const remindOnly = isRemindOnly(r);
      const anchor = safeParse(r.start_date || r.next_due_date).getDate();
      let due = safeParse(r.next_due_date || r.start_date);
      const label = r.title || (r.type === 'income' ? 'Income' : 'Bill');
      const amt = money(formatAmount, r.amount_minor);

      for (let step = 0; step < MAX_STEPS; step += 1) {
        if (endDate && due.getTime() > endDate.getTime()) break;
        const dueDay = dayStart(due);
        // Nothing later can fall in the window once the due date is far out.
        if (addDaysLocal(dueDay, -before).getTime() >= windowEnd) break;

        const overdue = dueDay.getTime() <= today.getTime();
        let fire = atTime(addDaysLocal(dueDay, -before), BILL_HOUR);
        // A remind-only bill that is already due keeps waiting for the user:
        // nudge at the next 09:00 instead of silently dropping it.
        if (remindOnly && fire.getTime() <= now.getTime() && overdue) {
          fire = atTime(today, BILL_HOUR);
          if (fire.getTime() <= now.getTime()) fire = atTime(addDaysLocal(today, 1), BILL_HOUR);
        }

        if (inWindow(fire)) {
          const daysLeft = Math.round((dueDay.getTime() - dayStart(fire).getTime()) / 86400000);
          let body;
          if (remindOnly) {
            body = daysLeft <= 0
              ? `${label}${amt ? ` (${amt})` : ''} is due and needs paying.`
              : `${label}${amt ? ` (${amt})` : ''} is due in ${plural(daysLeft, 'day')}. Remember to pay it.`;
          } else {
            body = daysLeft <= 0
              ? `${label}${amt ? ` (${amt})` : ''} is due today.`
              : `${label}${amt ? ` (${amt})` : ''} will be added in ${plural(daysLeft, 'day')}.`;
          }
          out.push({
            id: `${ID_PREFIX}bill-${r.id}-${dayKey(dueDay)}`,
            date: fire,
            title: remindOnly ? 'Bill due' : 'Upcoming bill',
            body,
            url: '/bills',
          });
        }

        // A remind-only rule waits on the user, so only its current due date
        // matters; automatic rules keep their normal schedule.
        if (remindOnly) break;
        due = advanceRecurring(due, r.frequency, anchor);
      }
    }
  }

  if (monthlySummary) {
    // Fires on the 1st at 09:00 and points at Analytics. The text names the
    // month but no figures, so a scheduled notification never shows stale numbers.
    for (let i = 0; i < WINDOW_DAYS; i += 1) {
      const day = addDaysLocal(today, i);
      if (day.getDate() !== 1) continue;
      const fire = atTime(day, SUMMARY_HOUR);
      if (!inWindow(fire)) continue;
      const prev = new Date(day.getFullYear(), day.getMonth() - 1, 1);
      const monthName = prev.toLocaleString('en-US', { month: 'long' });
      out.push({
        id: `${ID_PREFIX}summary-${dayKey(day)}`,
        date: fire,
        title: 'Monthly summary',
        body: `${monthName} is wrapped up. Tap to see where your money went.`,
        url: '/(tabs)/analytics',
      });
    }
  }

  for (const d of debts || []) {
    if (!d || !d.due_date) continue;
    const dueDay = dayStart(safeParse(d.due_date));
    const fire = atTime(dueDay, DEBT_HOUR);
    if (!inWindow(fire)) continue;
    const amt = money(formatAmount, d.amount_minor);
    const who = d.person_name || 'Someone';
    out.push({
      id: `${ID_PREFIX}debt-${d.id}-${dayKey(dueDay)}`,
      date: fire,
      title: d.direction === 'pabo' ? 'Money to collect' : 'Money to pay back',
      body: d.direction === 'pabo'
        ? `${who} owes you${amt ? ` ${amt}` : ''}, due today.`
        : `You owe ${who}${amt ? ` ${amt}` : ''}, due today.`,
      url: '/debts',
    });
  }

  return out.sort((a, b) => a.date - b.date || (a.id < b.id ? -1 : 1));
};

// ---- adapter (expo-notifications)

let channelReady = false;
const ensureChannel = async (N) => {
  if (channelReady || Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Reminders',
    importance: N.AndroidImportance?.DEFAULT ?? 3,
  });
  channelReady = true;
};

export const cancelReminders = async () => {
  const N = getNotifications();
  if (!N) return;
  const scheduled = await N.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    if (String(n.identifier || '').startsWith(ID_PREFIX)) {
      await N.cancelScheduledNotificationAsync(n.identifier);
    }
  }
};

// Replace everything we scheduled before with `plan`. Returns how many were
// scheduled (0 when notifications are unavailable or not permitted).
export const rescheduleReminders = async (plan = []) => {
  const N = getNotifications();
  if (!N) return 0;
  try {
    const perm = await N.getPermissionsAsync();
    await cancelReminders();
    if (!perm.granted) return 0;
    await ensureChannel(N);
    const type = N.SchedulableTriggerInputTypes?.DATE || 'date';
    let n = 0;
    for (const item of plan) {
      await N.scheduleNotificationAsync({
        identifier: item.id,
        content: { title: item.title, body: item.body, sound: false, data: { url: item.url } },
        trigger: { type, date: item.date, channelId: CHANNEL_ID },
      });
      n += 1;
    }
    return n;
  } catch (e) {
    logError('reminders.reschedule', e);
    return 0;
  }
};
