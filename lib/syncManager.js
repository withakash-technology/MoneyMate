import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { supabase } from './supabase';
import { KEYS, getJSON, setJSON, updateJSON } from './storage';
import { isOnline } from './network';

let isProcessing = false;
let intervalId = null;
let appStateSub = null;
let netSub = null;
let listeners = new Set();

const emit = (event, payload) => {
  listeners.forEach((cb) => {
    try { cb(event, payload); } catch {}
  });
};

export const subscribeSync = (cb) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

const getSession = async () => {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session || null;
  } catch {
    return null;
  }
};

// Serialize queue writes so concurrent callers don't clobber each other.
let _queueLock = Promise.resolve();
const withQueueLock = (fn) => {
  const next = _queueLock.then(fn, fn);
  _queueLock = next.catch(() => {});
  return next;
};

const buildEntry = (type, table, data) => ({
  id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
  type,
  table,
  data,
  queued_at: new Date().toISOString(),
});

export const queueAction = async (type, table, data) => {
  await withQueueLock(async () => {
    const queue = (await getJSON(KEYS.SYNC_QUEUE, [])) || [];
    queue.push(buildEntry(type, table, data));
    await setJSON(KEYS.SYNC_QUEUE, queue);
    emit('queue', { size: queue.length });
  });
  processSyncQueue().catch(() => {});
};

// Atomic batch: append many actions in one read-modify-write so they cannot
// race with each other or with a concurrent single queueAction.
export const queueActions = async (actions) => {
  if (!actions || actions.length === 0) return;
  await withQueueLock(async () => {
    const queue = (await getJSON(KEYS.SYNC_QUEUE, [])) || [];
    for (const a of actions) {
      queue.push(buildEntry(a.type, a.table, a.data));
    }
    await setJSON(KEYS.SYNC_QUEUE, queue);
    emit('queue', { size: queue.length });
  });
  processSyncQueue().catch(() => {});
};

let _lastError = null;
export const getLastSyncError = () => _lastError;

// Why sync is paused, if it is. Set when the access token can't be
// refreshed (revoked / expired refresh token); cleared by the next
// successful refresh. Surfaced so the UI can say "sign in again" instead of
// the app silently never syncing.
let _refreshError = null;
export const getRefreshError = () => _refreshError;

const logErr = (where, error) => {
  _lastError = {
    where,
    code: error?.code,
    message: error?.message,
    details: error?.details,
    hint: error?.hint,
    at: new Date().toISOString(),
  };
  // eslint-disable-next-line no-console
  console.warn('[sync]', where, 'failed', error?.code, '|', error?.message, '|', error?.details || '', '|', error?.hint || '');
};

// Strip the legacy `date` field from transactions before pushing to cloud.
// The column was retired in favour of `created_at`; keeping the field in
// the payload would cause PostgREST "column not found" errors once the
// drop_transaction_date_column.sql migration has been applied.
const stripLegacyFields = (table, data) => {
  if (!data) return data;
  if (table === 'transactions' && Object.prototype.hasOwnProperty.call(data, 'date')) {
    const { date: _legacy, ...rest } = data;
    return rest;
  }
  return data;
};

const executeAction = async (action, userId) => {
  const { type, table } = action;
  const data = stripLegacyFields(table, action.data);
  if (type === 'insert') {
    const payload = { ...data, user_id: userId };
    const { error } = await supabase.from(table).insert(payload);
    if (error && error.code !== '23505') {
      logErr(`insert ${table}`, error);
      throw error;
    }
  } else if (type === 'update') {
    // Keep the item's own `updated_at` (stamped when the user made the edit).
    // Overwriting it with "now" would make an edit made offline this morning
    // look newer than one made on another device this afternoon, and win the
    // last-write-wins merge wrongly. `user_id` is never rewritten — a row's
    // owner must not change through an edit.
    const { id, user_id: _owner, ...rest } = data;
    const { error } = await supabase
      .from(table)
      .update({ updated_at: new Date().toISOString(), ...rest })
      .eq('id', id)
      .eq('user_id', userId);
    if (error) {
      logErr(`update ${table}`, error);
      throw error;
    }
  } else if (type === 'upsert') {
    const payload = { ...data, user_id: userId };
    // user_settings uses user_id as PK (no `id` column); strip stale id and
    // any client-only fields (notifications_enabled lives only in local
    // state — the cloud schema doesn't have it).
    if (table === 'user_settings') {
      delete payload.id;
      delete payload.notifications_enabled;
      const { error } = await supabase.from(table).upsert(payload, { onConflict: 'user_id' });
      if (error) {
        logErr(`upsert ${table}`, error);
        throw error;
      }
    } else {
      const { error } = await supabase.from(table).upsert(payload);
      if (error) {
        logErr(`upsert ${table}`, error);
        throw error;
      }
    }
  } else if (type === 'delete') {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq('id', data.id)
      .eq('user_id', userId);
    if (error) {
      logErr(`delete ${table}`, error);
      throw error;
    }
  }
  _lastError = null;
};

// Parents before children so foreign keys resolve (everything references
// profiles; transactions reference categories / recurring items).
const TABLE_ORDER = { profiles: 0, categories: 1, user_settings: 2, recurring_transactions: 3, transactions: 4 };

// Same-table entries keep their queued order (insert -> update -> delete of a
// record must replay as written), so sort on (table rank, original index)
// instead of trusting the engine's sort to be stable. `??` not `||`:
// profiles' rank is 0, which `||` would treat as missing and push to the end.
const orderForProcessing = (queue) =>
  queue
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (TABLE_ORDER[a.entry.table] ?? 99) - (TABLE_ORDER[b.entry.table] ?? 99) || a.index - b.index)
    .map(({ entry }) => entry);

const recordKey = (action) => `${action.table}:${action.data?.id ?? action.data?.user_id ?? ''}`;

export const processSyncQueue = async () => {
  // Claim the slot before the first await. Previously this flag was set only
  // after several awaits, so two callers arriving together (e.g. saving a
  // transaction + a recurring rule) both passed the check and ran at once.
  if (isProcessing) return { ran: false };
  isProcessing = true;
  try {
    const session = await getSession();
    if (!session) return { ran: false, reason: 'no_session' };
    if (!(await isOnline())) return { ran: false, reason: 'offline' };

    // Snapshot only. Entries queued while we talk to the network must survive.
    const snapshot = await withQueueLock(async () => (await getJSON(KEYS.SYNC_QUEUE, [])) || []);
    if (snapshot.length === 0) return { ran: false, reason: 'empty' };

    emit('start', { size: snapshot.length });

    const userId = session.user.id;
    const done = new Set();
    // Once a record's action fails, its later actions must wait: replaying an
    // update/delete before the insert that failed would be wrong.
    const blocked = new Set();
    for (const action of orderForProcessing(snapshot)) {
      const key = recordKey(action);
      if (blocked.has(key)) continue;
      try {
        await executeAction(action, userId);
        done.add(action.id);
      } catch (e) {
        blocked.add(key);
      }
    }

    // Remove only what we actually sent. Re-read under the lock: anything
    // queued during the loop above is in the fresh read and stays queued.
    const remaining = await withQueueLock(async () => {
      const current = (await getJSON(KEYS.SYNC_QUEUE, [])) || [];
      const next = current.filter((entry) => !done.has(entry.id));
      await setJSON(KEYS.SYNC_QUEUE, next);
      return next;
    });
    await setJSON(KEYS.LAST_SYNC, new Date().toISOString());
    emit('done', { processed: done.size, remaining: remaining.length });
    return { ran: true, processed: done.size, remaining: remaining.length };
  } finally {
    isProcessing = false;
  }
};

const fetchAll = async (table, userId) => {
  // For categories we want both shared globals (user_id IS NULL) and the
  // user's own customs. RLS already filters down to those two visibility
  // sets, so we don't add a .eq filter — that would hide globals.
  if (table === 'categories') {
    const { data, error } = await supabase.from(table).select('*');
    if (error) throw error;
    return data || [];
  }
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('user_id', userId);
  if (error) throw error;
  return data || [];
};

// True when the string carries a time-of-day (i.e. is a real ISO timestamp,
// not a date-only "YYYY-MM-DD"). Defends against legacy rows where a Postgres
// `date` column stripped the time on round-trip.
const hasTimeComponent = (s) => typeof s === 'string' && /T\d{2}:\d{2}/.test(s);

const mergeByUpdatedAt = (local = [], cloud = []) => {
  const map = new Map();
  for (const item of local) map.set(item.id, item);
  for (const item of cloud) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const lUpd = new Date(existing.updated_at || 0).getTime();
      const cUpd = new Date(item.updated_at || 0).getTime();
      const winner = cUpd >= lUpd ? item : existing;
      // Preserve the richer time-of-day from whichever side has one.
      // After the `date` column drop this only matters during the
      // transition window: existing local rows may still carry a `date`
      // field that was richer than the cloud's `created_at`.
      const localTime = existing.created_at || existing.date;
      const cloudTime = item.created_at || item.date;
      if (
        winner === item &&
        localTime &&
        hasTimeComponent(localTime) &&
        !hasTimeComponent(cloudTime)
      ) {
        map.set(item.id, { ...item, created_at: localTime });
      } else {
        map.set(item.id, winner);
      }
    }
  }
  return Array.from(map.values());
};

export const pullFromCloud = async () => {
  const session = await getSession();
  if (!session) return { ran: false, reason: 'no_session' };
  const online = await isOnline();
  if (!online) return { ran: false, reason: 'offline' };

  emit('pull_start', null);
  const userId = session.user.id;
  try {
    const [cloudProfiles, cloudTx, cloudCat, cloudRec, cloudSet] = await Promise.all([
      fetchAll('profiles', userId),
      fetchAll('transactions', userId),
      fetchAll('categories', userId),
      fetchAll('recurring_transactions', userId),
      supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    ]);

    // Merge under the per-key lock so a user edit landing mid-pull is merged
    // with, not overwritten. `changed` lets the UI skip a pointless re-render
    // when the cloud had nothing new.
    let changed = false;
    const mergeInto = (key, cloud) =>
      updateJSON(key, [], (local) => {
        const merged = mergeByUpdatedAt(local || [], cloud);
        if (JSON.stringify(merged) !== JSON.stringify(local || [])) changed = true;
        return merged;
      });

    const mergedProfiles = await mergeInto(KEYS.PROFILES, cloudProfiles);
    const mergedTx = await mergeInto(KEYS.TRANSACTIONS, cloudTx);
    const mergedCat = await mergeInto(KEYS.CATEGORIES, cloudCat);
    const mergedRec = await mergeInto(KEYS.RECURRING, cloudRec);

    const cloudSettings = cloudSet?.data || null;
    if (cloudSettings) {
      await updateJSON(KEYS.SETTINGS, null, (localSet) => {
        const lUpd = new Date(localSet?.updated_at || 0).getTime();
        const cUpd = new Date(cloudSettings.updated_at || 0).getTime();
        const merged = cUpd >= lUpd ? cloudSettings : localSet;
        if (JSON.stringify(merged) !== JSON.stringify(localSet)) changed = true;
        return merged;
      });
    }
    await setJSON(KEYS.LAST_SYNC, new Date().toISOString());
    emit('pull_done', { changed });
    return { ran: true, counts: { profiles: mergedProfiles.length, tx: mergedTx.length, cat: mergedCat.length, rec: mergedRec.length } };
  } catch (e) {
    emit('pull_error', { message: e?.message });
    return { ran: false, error: e?.message };
  }
};

export const fullSync = async () => {
  const a = await processSyncQueue();
  const b = await pullFromCloud();
  return { queue: a, pull: b };
};

// Refresh the expired access token first, THEN sync. This is the
// explicit "network detected → refresh → sync" sequence — matches the
// user-facing mental model and avoids racing supabase's internal auto-
// refresh during the very first push call (which can produce 401s on
// the first request post-reconnect).
//
// If refreshSession fails (no stored refresh token, or refresh token
// truly expired), we bail without trying to sync. Auth state is updated
// by supabase's onAuthStateChange listener — we don't need to touch it
// here.
export const refreshThenSync = async () => {
  try {
    // Bail early if the device isn't actually online. AppState.active and
    // the 5-min timer fire regardless of connectivity, so this guard
    // keeps refreshSession() from making a doomed network round-trip
    // (which would otherwise hang for ~30 s before failing).
    const online = await isOnline();
    if (!online) return;

    const cached = await getSession();
    if (!cached) {
      // No session at all (e.g. offline-only user). Nothing to refresh
      // and nothing to sync — auto-sync is a no-op for them.
      return;
    }
    const { error } = await supabase.auth.refreshSession();
    if (error) {
      // Refresh token rejected by server (truly expired or revoked).
      // Sync stays paused; user will need to log in again before any new
      // data can leave the device. UI stays "logged in" via the AUTH_USER
      // cache — they just won't see cloud-synced changes until re-login.
      _refreshError = { message: error.message || 'Session could not be refreshed', at: new Date().toISOString() };
      console.warn('[sync] token refresh failed:', error.message);
      emit('refresh_error', _refreshError);
      return;
    }
    if (_refreshError) {
      _refreshError = null;
      emit('refresh_ok', null);
    }
    await fullSync();
  } catch (e) {
    // Network glitch or anything else — skip. The next NetInfo event /
    // AppState change / 5-min timer will retry.
    console.warn('[sync] refreshThenSync skipped:', e?.message);
  }
};

export const startAutoSync = () => {
  netSub = NetInfo.addEventListener((state) => {
    if (state.isConnected) refreshThenSync();
  });
  appStateSub = AppState.addEventListener('change', (next) => {
    if (next === 'active') refreshThenSync();
  });
  // NetInfo.addEventListener only fires on state CHANGES, not the
  // current state. If the device is already online at app launch, kick
  // off an initial refresh+sync so we don't sit idle until the next
  // connectivity blip.
  NetInfo.fetch()
    .then((state) => {
      if (state.isConnected && state.isInternetReachable !== false) {
        refreshThenSync();
      }
    })
    .catch(() => {});
  if (intervalId) clearInterval(intervalId);
  intervalId = setInterval(() => {
    refreshThenSync();
  }, 5 * 60 * 1000);
};

export const stopAutoSync = () => {
  try { netSub && netSub(); } catch {}
  try { appStateSub && appStateSub.remove(); } catch {}
  if (intervalId) clearInterval(intervalId);
  netSub = null;
  appStateSub = null;
  intervalId = null;
};

export const getLastSync = async () => getJSON(KEYS.LAST_SYNC, null);
export const getQueueSize = async () => {
  const q = (await getJSON(KEYS.SYNC_QUEUE, [])) || [];
  return q.length;
};
export const getIsOnline = isOnline;
