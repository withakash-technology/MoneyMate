import AsyncStorage from '@react-native-async-storage/async-storage';
import { logError } from '../log';

// "Show amounts on widget". Off by default, and remembered for one account
// only, so the next person to sign in on this phone starts hidden.
const KEY = '@moneymate:widget_prefs';
const listeners = new Set();

export const getWidgetPrefs = async () => {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return { showAmountsFor: (raw && JSON.parse(raw).showAmountsFor) || null };
  } catch (e) {
    logError('widget.prefs', e);
    return { showAmountsFor: null };
  }
};

export const setShowAmounts = async (userId, show) => {
  const prefs = { showAmountsFor: show && userId ? userId : null };
  await AsyncStorage.setItem(KEY, JSON.stringify(prefs));
  listeners.forEach((listener) => listener(prefs));
  return prefs;
};

export const subscribeWidgetPrefs = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const showsAmounts = (prefs, userId) => !!userId && prefs?.showAmountsFor === userId;
