import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { getDb } from './db/expo';
import { TABLES, toCloud, fromCloud } from './db/tables';
import { saveRow } from './db/write';
import { getCurrentVersion } from './updates';

// A backup is one JSON file with every table in the same shape the cloud API
// uses (amounts as decimals). The 1.6.2 bridge release wrote this same shape,
// so one reader restores both. Importing only ADDS rows this device does not
// have - run a sync first and "missing" means "the cloud doesn't have it".
export const BACKUP_FORMAT = 'moneymate-backup';
export const BACKUP_VERSION = 1;
const ORDER = ['profiles', 'categories', 'recurring_transactions', 'transactions'];

export const backupFileName = (now = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `MoneyMate-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.json`;
};

// Pure: assemble the document from cloud-shaped tables.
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
});

export const readLocalBackup = async (userId) => {
  const db = await getDb();
  const tables = {};
  for (const t of ORDER) tables[t] = (await db.all(`SELECT * FROM ${t}`)).map((r) => toCloud(t, r));
  const settings = await db.get('SELECT * FROM user_settings LIMIT 1');
  tables.user_settings = settings ? toCloud('user_settings', settings) : null;
  return buildBackup({ tables, userId, appVersion: getCurrentVersion() });
};

// Add what is missing. With { dryRun: true } nothing is written - used to
// show "N transactions will be restored" before the user confirms.
export const importBackup = async (db, backup, { userId, dryRun = false } = {}) => {
  if (!backup || backup.format !== BACKUP_FORMAT || !backup.tables) throw new Error('This is not a MoneyMate backup file.');
  if (backup.user_id && userId && backup.user_id !== userId) throw new Error('This backup belongs to a different account.');

  const added = { profiles: 0, categories: 0, recurring_transactions: 0, transactions: 0 };
  let skipped = 0;
  const known = async (table, id) => !!(await db.get(`SELECT 1 AS x FROM ${table} WHERE id = ?`, [id]));
  const pending = {}; // ids that will exist once the dry run's rows are "added"
  const will = (table, id) => (pending[table] ||= new Set()).add(id);
  const exists = async (table, id) => (pending[table]?.has(id)) || known(table, id);

  for (const table of ORDER) {
    for (const cloudRow of backup.tables[table] || []) {
      const row = { ...fromCloud(table, cloudRow), user_id: userId || cloudRow.user_id, server_seq: null };
      if (await exists(table, row.id)) continue;
      // Children of something that no longer exists would be rejected by the
      // cloud (foreign key), so leave them out rather than create sync issues.
      if (table !== 'profiles' && row.profile_id && !(await exists('profiles', row.profile_id))) { skipped += 1; continue; }
      if (row.category_id && !(await exists('categories', row.category_id))) row.category_id = null;
      if (row.recurring_id && !(await exists('recurring_transactions', row.recurring_id))) row.recurring_id = null;
      will(table, row.id);
      added[table] += 1;
      if (!dryRun) await saveRow(db, table, row);
    }
  }
  return { added, skipped };
};

// Pick a backup file and parse it. Returns null when the picker is cancelled.
export const pickBackupFile = async () => {
  const DocumentPicker = require('expo-document-picker');
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  const text = await FileSystem.readAsStringAsync(res.assets[0].uri);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('This file is not a valid backup.');
  }
};

// Save to a folder the user picks (Android SAF) or the share sheet elsewhere.
export const saveBackupToDevice = async (userId) => {
  const backup = await readLocalBackup(userId);
  const fileName = backupFileName();
  const json = JSON.stringify(backup);
  const counts = { transactions: backup.tables.transactions.length, profiles: backup.tables.profiles.length };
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

export { TABLES };
