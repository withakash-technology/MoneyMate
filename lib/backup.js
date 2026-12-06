import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { KEYS, getJSON } from './storage';
import { getCurrentVersion } from './updates';

// Full local backup: every table the app keeps on the device, as one JSON
// file the user can store anywhere. Written before the 2.0 reinstall so that
// changes that never reached the cloud are not lost with the old app's data.
// The 2.0 app can import it and adds only rows the cloud doesn't have.
export const BACKUP_FORMAT = 'moneymate-backup';
export const BACKUP_VERSION = 1;

// Pure: assemble the document from already-read tables (kept separate from
// storage so it can be tested).
export const buildBackup = ({ tables, userId = null, appVersion = '0.0.0', now = new Date() }) => ({
  format: BACKUP_FORMAT,
  format_version: BACKUP_VERSION,
  app_version: appVersion,
  exported_at: now.toISOString(),
  user_id: userId,
  tables: {
    profiles: tables.profiles || [],
    categories: (tables.categories || []).filter((c) => !c.is_default),
    recurring_transactions: tables.recurring_transactions || [],
    transactions: tables.transactions || [],
    user_settings: tables.user_settings || null,
  },
  // Changes still waiting to be uploaded when the backup was taken.
  pending_queue: tables.pending_queue || [],
});

export const backupFileName = (now = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `MoneyMate-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.json`;
};

export const readLocalBackup = async () => {
  const [profiles, categories, recurring, transactions, settings, queue, authUser] = await Promise.all([
    getJSON(KEYS.PROFILES, []),
    getJSON(KEYS.CATEGORIES, []),
    getJSON(KEYS.RECURRING, []),
    getJSON(KEYS.TRANSACTIONS, []),
    getJSON(KEYS.SETTINGS, null),
    getJSON(KEYS.SYNC_QUEUE, []),
    getJSON(KEYS.AUTH_USER, null),
  ]);
  return buildBackup({
    tables: {
      profiles,
      categories,
      recurring_transactions: recurring,
      transactions,
      user_settings: settings,
      pending_queue: queue,
    },
    userId: authUser?.id || null,
    appVersion: getCurrentVersion(),
  });
};

// Save to a folder the user picks (Android SAF) or the share sheet elsewhere.
// Returns { ok, fileName, counts } | { ok:false, reason:'cancelled' } | { ok:false, error }.
export const saveBackupToDevice = async () => {
  const backup = await readLocalBackup();
  const fileName = backupFileName();
  const json = JSON.stringify(backup);
  const counts = {
    transactions: backup.tables.transactions.length,
    profiles: backup.tables.profiles.length,
  };

  try {
    if (Platform.OS === 'android') {
      const SAF = FileSystem.StorageAccessFramework;
      if (!SAF) return { ok: false, error: 'Storage Access Framework unavailable.' };
      const perm = await SAF.requestDirectoryPermissionsAsync();
      if (!perm?.granted) return { ok: false, reason: 'cancelled' };
      const dest = await SAF.createFileAsync(perm.directoryUri, fileName.replace(/\.json$/, ''), 'application/json');
      await FileSystem.writeAsStringAsync(dest, json);
      return { ok: true, fileName, counts };
    }
    const cache = `${FileSystem.cacheDirectory}${fileName}`;
    await FileSystem.writeAsStringAsync(cache, json);
    if (!(await Sharing.isAvailableAsync())) return { ok: false, error: 'Sharing not available.' };
    await Sharing.shareAsync(cache, { mimeType: 'application/json', dialogTitle: 'Save backup' });
    return { ok: true, fileName, counts };
  } catch (e) {
    console.warn('[backup] save failed:', e?.message);
    return { ok: false, error: e?.message || 'Could not save the backup.' };
  }
};
