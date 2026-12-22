import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useAuth } from '../../../context/AuthContext';
import { useData } from '../../../context/data/DataProvider';
import { syncWidget } from '../../../lib/widget';
import { buildSnapshot } from '../../../lib/widget/snapshot';
import { getWidgetPrefs, showsAmounts, subscribeWidgetPrefs } from '../../../lib/widget/prefs';
import useNextPrayer from './useNextPrayer';
import useWidgetLaunch from './useWidgetLaunch';

// Keeps the home screen widget in step with the app. Renders nothing.
export default function WidgetSync() {
  const { isAuthenticated, bootstrapping, user } = useAuth();
  const { hydrated, transactions, settings, activeProfile } = useData();
  const [prefs, setPrefs] = useState(null);
  const [foreground, setForeground] = useState(0);
  const nextPrayer = useNextPrayer(foreground);
  const prayerName = nextPrayer?.name;
  const prayerTime = nextPrayer?.time ? new Date(nextPrayer.time).getTime() : null;
  useWidgetLaunch();

  useEffect(() => {
    let live = true;
    getWidgetPrefs().then((p) => { if (live) setPrefs(p); });
    const unsubscribe = subscribeWidgetPrefs(setPrefs);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setForeground((n) => n + 1); });
    return () => { live = false; unsubscribe(); sub.remove(); };
  }, []);

  const currency = settings?.currency;
  const expenseOnly = activeProfile?.mode === 'expense_only';
  useEffect(() => {
    if (Platform.OS !== 'android' || bootstrapping || !prefs) return;
    // Signed out blanks at once; signed in waits for the data to load.
    if (isAuthenticated && !hydrated) return;
    syncWidget(buildSnapshot({
      signedIn: isAuthenticated,
      showAmounts: showsAmounts(prefs, user?.id),
      transactions,
      currency,
      expenseOnly,
      nextPrayer: prayerName ? { name: prayerName, time: prayerTime } : null,
    }));
  }, [bootstrapping, prefs, isAuthenticated, hydrated, user?.id, transactions, currency, expenseOnly, prayerName, prayerTime, foreground]);

  return null;
}
