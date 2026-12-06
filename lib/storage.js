import AsyncStorage from '@react-native-async-storage/async-storage';

// Device preferences only. Everything that syncs (transactions, categories,
// recurring rules, profiles, settings, the outbox) lives in SQLite - see
// lib/db. What remains here is small, per-device state that must survive a
// sign-out or is needed before the database opens.
export const KEYS = {
  // Persisted minimal user info ({ id, email }). Survives a refresh-token
  // failure when the device is offline so the UI keeps showing "logged in"
  // until the user explicitly signs out. Cleared by signOut().
  AUTH_USER: '@moneymate:auth_user',
  // Which account the data in SQLite belongs to (detects an account switch).
  LAST_USER_ID: '@moneymate:last_user_id',
  // 'system' | 'light' | 'dark'. A device preference, not account data.
  THEME_MODE: '@moneymate:theme_mode',
  // True once we've prompted for notification permission.
  NOTIF_PERM_REQUESTED: '@moneymate:notif_perm_requested',
  // Which budget alerts already fired this month.
  ALERT_LAST_MONTH: '@moneymate:alert_last_month',
};

// Keys written by older app versions that nothing reads any more.
export const LEGACY_KEYS = {
  OFFLINE_MODE: '@moneymate:offline_mode',
};

export const getJSON = async (key, fallback = null) => {
  try {
    const v = await AsyncStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) {
    console.warn('[storage] read failed', key, e?.message);
    return fallback;
  }
};

export const setJSON = async (key, value) => {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('[storage] write failed', key, e?.message);
  }
};

export const remove = async (key) => {
  try { await AsyncStorage.removeItem(key); } catch (e) { console.warn('[storage] remove failed', key, e?.message); }
};

// Wipe the signed-in account's local data (sign-out / account switch). The
// database is required lazily so this module stays importable without it.
export const clearLocalDataTables = async () => {
  const { resetDb } = require('./db/expo');
  await resetDb();
  await remove(KEYS.ALERT_LAST_MONTH);
};

export const clearAllAppData = async () => {
  await clearLocalDataTables();
  await Promise.all(Object.values(KEYS).map((k) => remove(k)));
};
