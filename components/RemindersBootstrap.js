import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useData, useFeature } from '../context/data/DataProvider';
import { dueDebtsForReminders } from '../lib/debts';
import { useAppLocked } from './AppLockGate';
import { getNotifications } from '../lib/notifications';
import {
  getReminderPrefs,
  cancelReminders,
  planReminders,
  rescheduleReminders,
  subscribeReminderPrefs,
} from '../lib/reminders';
import { planToolReminders } from '../lib/tools/reminders';
import { toDisplayNumber } from '../lib/money';
import { formatAmount } from '../utils/currency';
import { safeParse, isSameDay } from '../utils/date';
import { logError } from '../lib/log';

const DEBOUNCE_MS = 1500;

// Keeps the scheduled reminders in step with the data, and sends the user to
// the right screen when they tap one. Renders nothing.
const RemindersBootstrap = () => {
  const router = useRouter();
  const { isAuthenticated, bootstrapping } = useAuth();
  const locked = useAppLocked();
  const { hydrated, transactions, recurring, settings } = useData();
  const [prefs, setPrefs] = useState(null);
  const [foregroundTick, setForegroundTick] = useState(0);
  // Debts feed in here once the debts module exposes due dates:
  // [{ id, person_name, due_date, amount_minor, direction: 'pabo' | 'dibo' }]
  const { data: debtsData } = useFeature('debts');
  const { data: toolsData } = useFeature('tools');
  const toolItems = toolsData?.items;
  const debts = useMemo(() => (debtsData && debtsData.people ? dueDebtsForReminders(debtsData) : []), [debtsData]);

  useEffect(() => {
    let alive = true;
    getReminderPrefs().then((p) => { if (alive) setPrefs(p); }).catch((e) => logError('reminders.prefs', e));
    const unsub = subscribeReminderPrefs((p) => setPrefs(p));
    return () => { alive = false; unsub(); };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setForegroundTick((n) => n + 1); });
    return () => sub.remove();
  }, []);

  // Only a transaction the user logged counts for "already logged today";
  // auto-posted recurring ones should not silence the evening nudge.
  const loggedToday = useMemo(() => {
    const now = new Date();
    return transactions.some((t) => !t.recurring_id && isSameDay(safeParse(t.created_at), now));
  }, [transactions]);

  // Signed out: nothing already scheduled (bills, medicine names) may fire.
  useEffect(() => {
    if (bootstrapping || isAuthenticated) return;
    cancelReminders().catch((e) => logError('reminders.cancel', e));
  }, [bootstrapping, isAuthenticated]);

  const currency = settings?.currency;
  useEffect(() => {
    if (!hydrated || !isAuthenticated || !prefs) return undefined;
    const t = setTimeout(() => {
      const plan = planReminders({
        now: new Date(),
        daily: { enabled: prefs.dailyEnabled, hour: prefs.hour, minute: prefs.minute },
        billsEnabled: prefs.billsEnabled,
        monthlySummary: prefs.monthlyEnabled !== false,
        recurring,
        debts,
        loggedToday,
        formatAmount: (minor) => formatAmount(toDisplayNumber(minor), currency),
      });
      const all = plan.concat(planToolReminders({ items: toolItems || [], now: new Date() }));
      rescheduleReminders(all).catch((e) => logError('reminders.reschedule', e));
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [hydrated, isAuthenticated, prefs, recurring, debts, loggedToday, currency, foregroundTick, toolItems]);

  // ---- notification taps: route only once signed in and unlocked
  const [pendingUrl, setPendingUrl] = useState(null);
  const handled = useRef(new Set());

  useEffect(() => {
    const N = getNotifications();
    if (!N) return undefined;
    const take = (response) => {
      const id = response?.notification?.request?.identifier;
      const url = response?.notification?.request?.content?.data?.url;
      if (!url || typeof url !== 'string' || !url.startsWith('/')) return;
      if (id) {
        if (handled.current.has(id)) return;
        handled.current.add(id);
      }
      setPendingUrl(url);
    };
    N.getLastNotificationResponseAsync?.().then(take).catch((e) => logError('reminders.lastResponse', e));
    const sub = N.addNotificationResponseReceivedListener(take);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!pendingUrl || !isAuthenticated || locked) return;
    const url = pendingUrl;
    setPendingUrl(null);
    try {
      router.push(url);
    } catch (e) {
      logError('reminders.route', e);
    }
  }, [pendingUrl, isAuthenticated, locked, router]);

  return null;
};

export default RemindersBootstrap;
