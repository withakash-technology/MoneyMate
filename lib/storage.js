import AsyncStorage from '@react-native-async-storage/async-storage';

export const KEYS = {
  TRANSACTIONS: '@moneymate:transactions',
  CATEGORIES: '@moneymate:categories',
  RECURRING: '@moneymate:recurring',
  SETTINGS: '@moneymate:settings',
  SYNC_QUEUE: '@moneymate:sync_queue',
  LAST_SYNC: '@moneymate:last_sync',
  ALERT_LAST_MONTH: '@moneymate:alert_last_month',
  RECURRING_LAST_RUN: '@moneymate:recurring_last_run',
  CLOUD_PUSHED: '@moneymate:cloud_pushed', // map of userId -> true
  LAST_USER_ID: '@moneymate:last_user_id', // detect account switch
  PROFILES: '@moneymate:profiles',
  ACTIVE_PROFILE_ID: '@moneymate:active_profile_id',
  // Persisted minimal user info ({ id, email }). Survives a refresh-token
  // failure when the device is offline so the UI keeps showing "logged in"
  // until the user explicitly signs out. Cleared by signOut().
  AUTH_USER: '@moneymate:auth_user',
  // True once we've prompted for notification permission. Stops us from
  // re-prompting on every cold launch — the user only sees the system
  // dialog the first time. They can flip it later from Settings.
  // 'system' | 'light' | 'dark'. A device preference, not account data, so
  // clearLocalDataTables() (logout / account switch) leaves it alone.
  THEME_MODE: '@moneymate:theme_mode',
  NOTIF_PERM_REQUESTED: '@moneymate:notif_perm_requested',
};

// Keys written by older app versions that nothing reads any more. Kept only
// so they can be cleaned up from devices that still carry them.
export const LEGACY_KEYS = {
  // "Continue without account" flag — guest mode was removed when login
  // became mandatory.
  OFFLINE_MODE: '@moneymate:offline_mode',
};

// Clear only data tables, keeping session-related preferences.
export const clearLocalDataTables = async () => {
  await Promise.all([
    AsyncStorage.removeItem(KEYS.TRANSACTIONS),
    AsyncStorage.removeItem(KEYS.CATEGORIES),
    AsyncStorage.removeItem(KEYS.RECURRING),
    AsyncStorage.removeItem(KEYS.SETTINGS),
    AsyncStorage.removeItem(KEYS.SYNC_QUEUE),
    AsyncStorage.removeItem(KEYS.LAST_SYNC),
    AsyncStorage.removeItem(KEYS.RECURRING_LAST_RUN),
    AsyncStorage.removeItem(KEYS.ALERT_LAST_MONTH),
    AsyncStorage.removeItem(KEYS.CLOUD_PUSHED),
    AsyncStorage.removeItem(KEYS.PROFILES),
    AsyncStorage.removeItem(KEYS.ACTIVE_PROFILE_ID),
  ]);
};

export const getJSON = async (key, fallback = null) => {
  try {
    const v = await AsyncStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
};

export const setJSON = async (key, value) => {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

// Per-key mutex. AsyncStorage has no transactions, so a "read, change, write"
// done by two callers at once silently loses one of the changes. Everything
// that rewrites a whole table (a user edit, a background pull merging cloud
// rows) goes through updateJSON so those steps run one after another.
const keyLocks = new Map();
export const withKeyLock = (key, fn) => {
  const prev = keyLocks.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  keyLocks.set(key, next.catch(() => {}));
  return next;
};

// Atomically: read the value, hand it to `updater`, write what it returns.
// Resolves with the value that was written.
export const updateJSON = (key, fallback, updater) =>
  withKeyLock(key, async () => {
    const current = await getJSON(key, fallback);
    const next = await updater(current ?? fallback);
    await setJSON(key, next);
    return next;
  });

export const remove = async (key) => {
  try { await AsyncStorage.removeItem(key); } catch {}
};

export const clearAllAppData = async () => {
  await Promise.all(
    Object.values(KEYS).map((k) => AsyncStorage.removeItem(k))
  );
};
