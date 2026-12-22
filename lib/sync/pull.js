import { TABLES, SYNC_TABLES, fromCloud, upsertRow } from '../db/tables';
import { getMeta, setMeta } from '../db/schema';
import { hasPending } from './outbox';

const PAGE = 500;
const CURSOR = (table) => `cursor:${table}`;

// Pull one table via the sync_pull RPC: rows and tombstones after our cursor,
// in server order, page by page.
//
//  - A row/tombstone for a record with a local change still waiting in the
//    outbox is skipped: our change goes up next and wins on the server.
//  - reset_required (our cursor is older than the tombstone purge horizon)
//    means we may have missed deletes: drop the untouched local rows and
//    pull the table again from zero.
export const pullTable = async (db, supabase, table) => {
  let since = (await getMeta(db, CURSOR(table), 0)) || 0;
  let applied = 0;
  let removed = 0;
  let guard = 0;

  while (guard++ < 10000) {
    const { data, error } = await supabase.rpc('sync_pull', { p_table: table, p_since: since, p_limit: PAGE });
    if (error) {
      // An optional table the server does not know yet: nothing to pull.
      if (TABLES[table].optional && (String(error.code) === '22023' || /unknown table/i.test(error.message || ''))) break;
      throw error;
    }

    if (data.reset_required) {
      const rows = await db.all(`SELECT id FROM ${table}`);
      for (const r of rows) {
        if (!(await hasPending(db, table, r.id))) await db.run(`DELETE FROM ${table} WHERE id = ?`, [r.id]);
      }
      await setMeta(db, CURSOR(table), 0);
      since = 0;
      continue;
    }

    await db.transaction(async () => {
      for (const cloud of data.rows || []) {
        if (await hasPending(db, table, cloud.id)) continue;
        await upsertRow(db, table, fromCloud(table, cloud));
        applied += 1;
      }
      for (const t of data.tombstones || []) {
        if (await hasPending(db, table, t.row_id)) continue;
        const r = await db.run(`DELETE FROM ${table} WHERE id = ?`, [t.row_id]);
        removed += r.changes;
      }
      await setMeta(db, CURSOR(table), data.next_since);
    });
    since = data.next_since;
    if (!data.has_more) break;
  }
  return { applied, removed };
};

// user_settings is one row per user and not part of the cursor protocol.
export const pullSettings = async (db, supabase, userId) => {
  const { data, error } = await supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!data || (await hasPending(db, 'user_settings', userId))) return { applied: 0 };
  await upsertRow(db, 'user_settings', fromCloud('user_settings', data));
  return { applied: 1 };
};

export const PULL_ORDER = SYNC_TABLES;
export { TABLES };
