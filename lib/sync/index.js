import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { supabase } from '../supabase';
import { getDb } from '../db/expo';
import { isOnline } from '../network';
import { logError } from '../log';
import { createSyncEngine } from './engine';

let enginePromise = null;

// The one sync engine for the app, wired to the real database and Supabase.
export const getEngine = () => {
  if (!enginePromise) {
    enginePromise = getDb().then((db) => createSyncEngine({
      db,
      supabase,
      getSession: async () => (await supabase.auth.getSession()).data?.session || null,
      isOnline,
      refreshSession: () => supabase.auth.refreshSession(),
      log: logError,
    }));
  }
  return enginePromise;
};

export const syncNow = async (opts) => (await getEngine()).sync(opts);

// Sync shortly after a local change (several quick edits become one run).
let timer = null;
export const syncSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(() => { syncNow().catch((e) => logError('syncSoon', e)); }, 800);
};

// Reconnect, app foreground, and a 5-minute heartbeat.
export const startAutoSync = () => {
  const run = () => { syncNow().catch((e) => logError('autoSync', e)); };
  const netSub = NetInfo.addEventListener((s) => { if (s.isConnected) run(); });
  const appSub = AppState.addEventListener('change', (next) => { if (next === 'active') run(); });
  const interval = setInterval(run, 5 * 60 * 1000);
  run();
  return () => { netSub(); appSub.remove(); clearInterval(interval); clearTimeout(timer); };
};
