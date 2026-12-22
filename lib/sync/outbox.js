import { PUSH_ORDER } from '../db/tables';

// The outbox holds every local change that has not reached the cloud yet.
// An entry is { seq, table_name, record_id, op: 'upsert'|'delete', payload,
// attempts, next_attempt_at, last_error, status: 'pending'|'dead' }.
export const MAX_ATTEMPTS = 8;
const BASE_DELAY_MS = 5000;
const MAX_DELAY_MS = 60 * 60 * 1000;

export const backoffMs = (attempts) => Math.min(BASE_DELAY_MS * 2 ** Math.max(attempts - 1, 0), MAX_DELAY_MS);

// The server does not have this table: its migration has not been run yet.
export const isMissingTable = (error) => ['PGRST205', '42P01'].includes(String(error?.code || ''));

// Keep a change queued without using up its attempts.
export const deferEntry = (db, entry, error, nowMs = Date.now()) =>
  db.run('UPDATE outbox SET last_error = ?, next_attempt_at = ? WHERE seq = ?', [
    String(error?.message || 'waiting for the server').slice(0, 300), nowMs + MAX_DELAY_MS, entry.seq,
  ]);

// 'ok'    the cloud already has it (duplicate) - drop the entry
// 'retry' try again later (network, server, expired token)
// 'dead'  will never succeed as written - needs the user
export const classifyError = (error) => {
  if (!error) return 'ok';
  const code = String(error.code || '');
  const status = Number(error.status || 0);
  const msg = String(error.message || '');
  if (code === '23505') return 'ok';
  if (/^23/.test(code) || /^22/.test(code) || code === '42501' || code === '42703' || code === 'PGRST204') return 'dead';
  if (status === 401 || code === 'PGRST301' || /jwt|token/i.test(msg)) return 'retry';
  if (status >= 500 || /network|fetch|timeout|failed to/i.test(msg) || !code) return 'retry';
  return 'retry';
};

// Must be called inside db.transaction (saveRow/removeRow do): the row change
// and its outbox entry commit together. Not wrapped here because the adapter's
// transactions do not nest.
export const enqueue = async (db, { table, recordId, op, payload = null, now = new Date() }) => {
  {
    const pendingSame = await db.all(
      `SELECT seq, op FROM outbox WHERE table_name = ? AND record_id = ? AND status = 'pending' AND attempts = 0`,
      [table, recordId]
    );
    if (op === 'delete') {
      // The row is going away: older not-yet-attempted changes are pointless.
      for (const e of pendingSame) await db.run('DELETE FROM outbox WHERE seq = ?', [e.seq]);
    } else {
      // Newest full row wins: fold into an untouched queued upsert.
      const upsert = pendingSame.find((e) => e.op === 'upsert');
      if (upsert) {
        await db.run('UPDATE outbox SET payload = ? WHERE seq = ?', [JSON.stringify(payload), upsert.seq]);
        return upsert.seq;
      }
    }
    const r = await db.run(
      `INSERT INTO outbox (table_name, record_id, op, payload, queued_at) VALUES (?, ?, ?, ?, ?)`,
      [table, recordId, op, payload ? JSON.stringify(payload) : null, now.toISOString()]
    );
    return r.lastInsertRowid;
  }
};

export const parseEntry = (row) => ({ ...row, payload: row.payload ? JSON.parse(row.payload) : null });

// Entries that may be sent now: per record only the oldest entry is eligible,
// and none while that record has a dead entry in front of it.
export const listDue = async (db, nowMs = Date.now()) => {
  const rows = await db.all(`SELECT * FROM outbox ORDER BY seq`);
  const seen = new Set();
  const due = [];
  for (const row of rows) {
    const key = `${row.table_name}:${row.record_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (row.status === 'dead' || row.next_attempt_at > nowMs) continue;
    due.push(parseEntry(row));
  }
  const rank = (t) => {
    const i = PUSH_ORDER.indexOf(t);
    return i === -1 ? 99 : i;
  };
  return due.sort((a, b) => rank(a.table_name) - rank(b.table_name) || a.seq - b.seq);
};

export const markDone = (db, seq) => db.run('DELETE FROM outbox WHERE seq = ?', [seq]);

export const markFailure = async (db, entry, error, kind, nowMs = Date.now()) => {
  const attempts = entry.attempts + 1;
  const dead = kind === 'dead' || attempts >= MAX_ATTEMPTS;
  await db.run(
    `UPDATE outbox SET attempts = ?, last_error = ?, status = ?, next_attempt_at = ? WHERE seq = ?`,
    [attempts, String(error?.message || error || 'unknown error').slice(0, 300), dead ? 'dead' : 'pending', dead ? 0 : nowMs + backoffMs(attempts), entry.seq]
  );
  return dead ? 'dead' : 'pending';
};

export const counts = async (db) => {
  const r = await db.get(
    `SELECT SUM(status = 'pending') AS pending, SUM(status = 'dead') AS dead FROM outbox`
  );
  return { pending: r?.pending || 0, dead: r?.dead || 0 };
};

export const listDead = async (db) =>
  (await db.all(`SELECT * FROM outbox WHERE status = 'dead' ORDER BY seq`)).map(parseEntry);

export const retryDead = (db, seq) =>
  db.run(`UPDATE outbox SET status = 'pending', attempts = 0, next_attempt_at = 0, last_error = NULL WHERE seq = ?`, [seq]);

// Retry everything that is waiting on backoff right now (manual "Sync now").
export const resetBackoff = (db) => db.run(`UPDATE outbox SET next_attempt_at = 0 WHERE status = 'pending'`);

export const hasPending = async (db, table, id) =>
  !!(await db.get('SELECT 1 AS x FROM outbox WHERE table_name = ? AND record_id = ? LIMIT 1', [table, id]));
