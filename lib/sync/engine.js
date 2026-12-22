import { TABLES, toCloud, fromCloud, upsertRow } from '../db/tables';
import { PULL_ORDER, pullTable, pullSettings } from './pull';
import {
  listDue, markDone, markFailure, classifyError, counts, resetBackoff, retryDead, isMissingTable, deferEntry,
} from './outbox';

// The sync state machine. Dependencies are injected so the same code runs
// in the app and in tests:
//   db, supabase, getSession(), isOnline(), refreshSession(), now()
//
// phase precedence: session_expired > offline > syncing > needs_attention > idle
export const createSyncEngine = ({ db, supabase, getSession, isOnline, refreshSession, now = () => Date.now(), log = () => {} }) => {
  const listeners = new Set();
  let state = { phase: 'idle', pending: 0, dead: 0, lastSyncAt: null, error: null, revision: 0 };
  let running = null;
  let sessionExpired = false;

  const publish = async (patch = {}) => {
    const c = await counts(db);
    let phase = patch.phase;
    if (!phase) {
      phase = sessionExpired ? 'session_expired' : c.dead > 0 ? 'needs_attention' : 'idle';
    }
    state = { ...state, ...patch, phase, pending: c.pending, dead: c.dead };
    listeners.forEach((cb) => { try { cb(state); } catch (e) { log('syncEngine.listener', e); } });
    return state;
  };

  const pushEntry = async (entry, userId) => {
    const table = entry.table_name;
    if (entry.op === 'delete') {
      return supabase.from(table).delete().eq('id', entry.record_id).eq('user_id', userId);
    }
    const payload = { ...entry.payload, user_id: userId };
    return table === 'user_settings'
      ? supabase.from(table).upsert(payload, { onConflict: 'user_id' })
      : supabase.from(table).upsert(payload);
  };

  const push = async (userId) => {
    let sent = 0;
    for (const entry of await listDue(db, now())) {
      let error = null;
      try {
        ({ error } = await pushEntry(entry, userId));
      } catch (e) {
        error = e; // thrown fetch failure: a network problem
      }
      const kind = classifyError(error);
      if (kind === 'ok') {
        await markDone(db, entry.seq);
        sent += 1;
      } else if (TABLES[entry.table_name]?.optional && isMissingTable(error)) {
        await deferEntry(db, entry, error, now());
      } else {
        await markFailure(db, entry, error, kind, now());
        log('syncEngine.push', error);
        if (error?.status === 401 || /jwt/i.test(error?.message || '')) break; // token problem: stop, retry later
      }
    }
    return sent;
  };

  const run = async ({ manual = false } = {}) => {
    const session = await getSession();
    if (!session) {
      sessionExpired = true;
      return publish();
    }
    if (!(await isOnline())) return publish({ phase: 'offline' });

    // Only refresh when the access token is (nearly) expired; the SDK also
    // refreshes on its own. Sessions without an expiry are refreshed to be safe.
    const expiresAt = session.expires_at ? session.expires_at * 1000 : 0;
    const refreshed = !expiresAt || expiresAt - now() < 120_000 ? await refreshSession() : null;
    if (refreshed?.error) {
      sessionExpired = true;
      return publish({ error: refreshed.error.message || 'Session could not be refreshed' });
    }
    sessionExpired = false;

    await publish({ phase: 'syncing', error: null });
    if (manual) await resetBackoff(db);
    const userId = session.user.id;
    try {
      await push(userId);
      let pulled = 0;
      for (const table of PULL_ORDER) {
        const r = await pullTable(db, supabase, table);
        pulled += r.applied + r.removed;
      }
      pulled += (await pullSettings(db, supabase, userId)).applied;
      // `revision` ticks when the pull changed local data, so the UI knows to reload.
      return publish({ lastSyncAt: new Date(now()).toISOString(), error: null, revision: state.revision + (pulled > 0 ? 1 : 0) });
    } catch (e) {
      log('syncEngine.run', e);
      return publish({ error: e?.message || 'Sync failed', phase: (await isOnline()) ? undefined : 'offline' });
    }
  };

  // One sync at a time; a call during a run joins it.
  const sync = (opts) => {
    if (!running) running = run(opts).finally(() => { running = null; });
    return running;
  };

  // "Retry" on a dead entry; "Discard" drops the change and restores the
  // cloud's version of that row (or removes it locally if the cloud has none).
  const retry = async (seq) => { await retryDead(db, seq); return sync({ manual: true }); };

  const discard = async (entry) => {
    await db.run('DELETE FROM outbox WHERE seq = ?', [entry.seq]);
    if (entry.table_name === 'user_settings') return publish();
    const { data } = await supabase.from(entry.table_name).select('*').eq('id', entry.record_id).maybeSingle();
    if (data) await upsertRow(db, entry.table_name, fromCloud(entry.table_name, data));
    else await db.run(`DELETE FROM ${entry.table_name} WHERE id = ?`, [entry.record_id]);
    return publish();
  };

  return {
    sync, retry, discard, toCloud,
    getState: () => state,
    subscribe: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    refreshState: () => publish(),
  };
};
