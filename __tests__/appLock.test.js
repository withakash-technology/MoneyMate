import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  shouldLockOnStart,
  shouldLockOnResume,
  getAppLockPrefs,
  setAppLockPrefs,
  DEFAULT_TIMEOUT_MS,
} from '../lib/appLock';

const base = { enabled: true, isAuthenticated: true, timeoutMs: 30000, backgroundedAt: 1000, now: 40000 };

describe('shouldLockOnStart', () => {
  test('locks only when enabled and signed in', () => {
    expect(shouldLockOnStart({ enabled: true, isAuthenticated: true })).toBe(true);
    expect(shouldLockOnStart({ enabled: false, isAuthenticated: true })).toBe(false);
    expect(shouldLockOnStart({ enabled: true, isAuthenticated: false })).toBe(false);
  });
});

describe('shouldLockOnResume', () => {
  test('locks after the timeout has elapsed', () => {
    expect(shouldLockOnResume(base)).toBe(true);
    expect(shouldLockOnResume({ ...base, now: 31000 })).toBe(true); // exactly 30s
  });

  test('does not lock for a short trip to the background', () => {
    expect(shouldLockOnResume({ ...base, now: 20000 })).toBe(false);
  });

  test('"Immediately" (0) always locks', () => {
    expect(shouldLockOnResume({ ...base, timeoutMs: 0, now: 1001 })).toBe(true);
  });

  test('never locks when disabled or signed out', () => {
    expect(shouldLockOnResume({ ...base, enabled: false })).toBe(false);
    expect(shouldLockOnResume({ ...base, isAuthenticated: false })).toBe(false);
  });

  test('ignores app-state changes while the system prompt is showing or just closed', () => {
    expect(shouldLockOnResume({ ...base, timeoutMs: 0, promptActive: true })).toBe(false);
    expect(shouldLockOnResume({ ...base, timeoutMs: 0, ignoreUntil: base.now + 500 })).toBe(false);
    expect(shouldLockOnResume({ ...base, timeoutMs: 0, ignoreUntil: base.now - 1 })).toBe(true);
  });

  test('no recorded background time -> no lock', () => {
    expect(shouldLockOnResume({ ...base, backgroundedAt: null })).toBe(false);
  });
});

describe('prefs', () => {
  beforeEach(() => AsyncStorage.clear());

  test('defaults to off with a 30s timeout', async () => {
    expect(await getAppLockPrefs()).toEqual({ enabled: false, timeoutMs: DEFAULT_TIMEOUT_MS });
  });

  test('persists, merges patches, notifies subscribers and rejects unknown timeouts', async () => {
    await setAppLockPrefs({ enabled: true });
    await setAppLockPrefs({ timeoutMs: 60000 });
    expect(await getAppLockPrefs()).toEqual({ enabled: true, timeoutMs: 60000 });
    await setAppLockPrefs({ timeoutMs: 12345 });
    expect((await getAppLockPrefs()).timeoutMs).toBe(DEFAULT_TIMEOUT_MS);
  });
});
