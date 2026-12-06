import { Platform } from 'react-native';
import { logError } from './log';

// Call on app foreground with the sms feature api (store.features.sms).
// A cooldown keeps quick app switches from rescanning the inbox every time.
let lastRun = 0;

export const maybeScan = async (api, { cooldownMs = 60 * 1000, now = Date.now, force = false } = {}) => {
  if (Platform.OS !== 'android' || !api || typeof api.scan !== 'function') return null;
  const t = now();
  if (!force && t - lastRun < cooldownMs) return null;
  lastRun = t;
  try {
    return await api.scan();
  } catch (e) {
    logError('smsScan.maybeScan', e);
    return null;
  }
};

export const resetScanCooldown = () => { lastRun = 0; };
