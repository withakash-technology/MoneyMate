import { getJSON, setJSON } from './storage';

// Device preference (not synced): whether the app lock is on and how long the
// app may sit in the background before it asks again.
export const APP_LOCK_KEY = '@moneymate:app_lock';
export const DEFAULT_TIMEOUT_MS = 30 * 1000;
export const TIMEOUT_OPTIONS = [
  { value: 0, label: 'Immediately' },
  { value: 30 * 1000, label: '30 seconds' },
  { value: 60 * 1000, label: '1 minute' },
  { value: 5 * 60 * 1000, label: '5 minutes' },
];
export const DEFAULT_APP_LOCK = { enabled: false, timeoutMs: DEFAULT_TIMEOUT_MS };
// After the system prompt closes the app gets an 'active' event; ignore
// AppState noise for this long so it can never re-lock itself in a loop.
export const PROMPT_GRACE_MS = 1500;

export const timeoutLabel = (ms) => (TIMEOUT_OPTIONS.find((o) => o.value === ms) || TIMEOUT_OPTIONS[1]).label;

const listeners = new Set();

export const getAppLockPrefs = async () => {
  const stored = await getJSON(APP_LOCK_KEY, null);
  const merged = { ...DEFAULT_APP_LOCK, ...(stored || {}) };
  if (!TIMEOUT_OPTIONS.some((o) => o.value === merged.timeoutMs)) merged.timeoutMs = DEFAULT_TIMEOUT_MS;
  return { enabled: !!merged.enabled, timeoutMs: merged.timeoutMs };
};

export const setAppLockPrefs = async (patch) => {
  const next = { ...(await getAppLockPrefs()), ...patch };
  await setJSON(APP_LOCK_KEY, next);
  listeners.forEach((fn) => fn(next));
  return next;
};

export const subscribeAppLockPrefs = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// ---- pure decisions

// Lock on a cold start when the lock is on and someone is signed in.
export const shouldLockOnStart = ({ enabled, isAuthenticated }) => !!enabled && !!isAuthenticated;

// Lock when the app returns to the foreground. `backgroundedAt` is when it
// really went to the background (null if we never saw that, e.g. only the
// system prompt flickered 'inactive').
export const shouldLockOnResume = ({ enabled, isAuthenticated, timeoutMs, backgroundedAt, now, promptActive = false, ignoreUntil = 0 }) => {
  if (!enabled || !isAuthenticated) return false;
  if (promptActive) return false;
  if (now < ignoreUntil) return false;
  if (backgroundedAt == null) return false;
  return now - backgroundedAt >= Math.max(0, timeoutMs || 0);
};

// ---- device capability / authentication (expo-local-authentication is
// required lazily so tests and web never load the native module)

let _LA;
const getLA = () => {
  if (_LA !== undefined) return _LA;
  try {
    _LA = require('expo-local-authentication');
  } catch {
    _LA = null;
  }
  return _LA;
};

// 'ready' | 'none' (no screen lock / biometrics set up) | 'unavailable'
export const getLockSupport = async () => {
  const LA = getLA();
  if (!LA) return 'unavailable';
  try {
    const level = await LA.getEnrolledLevelAsync();
    return level > (LA.SecurityLevel?.NONE ?? 0) ? 'ready' : 'none';
  } catch {
    return 'unavailable';
  }
};

// Biometric first, with the phone's PIN / pattern / password as the fallback.
// Resolves true only on success.
// Shared by every caller (lock screen and Settings) so the AppLockGate can
// ignore the AppState noise any system prompt causes.
let promptActive = false;
let ignoreUntil = 0;
export const getPromptState = () => ({ promptActive, ignoreUntil });

export const authenticate = async (promptMessage = 'Unlock MoneyMate') => {
  const LA = getLA();
  if (!LA) return false;
  if (promptActive) return false;
  promptActive = true;
  try {
    const r = await LA.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    return !!r.success;
  } finally {
    ignoreUntil = Date.now() + PROMPT_GRACE_MS;
    promptActive = false;
  }
};
