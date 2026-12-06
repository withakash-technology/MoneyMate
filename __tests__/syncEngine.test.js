import { createSyncEngine } from '../lib/sync/engine';
import { saveRow, removeRow } from '../lib/db/write';
import { listDead, counts, MAX_ATTEMPTS } from '../lib/sync/outbox';
import { makeTestDb } from './helpers/sqliteTestAdapter';
import { createFakeServer } from './helpers/fakeSupabase';

const T0 = Date.parse('2026-12-01T10:00:00Z');
const tx = (id, over = {}) => ({
  id, user_id: 'u1', profile_id: 'p1', category_id: null, recurring_id: null, type: 'expense',
  amount_minor: 1999, title: id, note: null, created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z', ...over,
});

const makeClient = async (server, opts = {}) => {
  const db = await makeTestDb();
  let clock = T0;
  const env = { online: true, session: { user: { id: 'u1' } }, refreshError: null };
  const engine = createSyncEngine({
    db, supabase: server.client,
    getSession: async () => env.session,
    isOnline: async () => env.online,
    refreshSession: async () => ({ error: env.refreshError }),
    now: () => clock,
    ...opts,
  });
  return { db, engine, env, tick: (ms) => { clock += ms; }, ids: async (t = 'transactions') => (await db.all(`SELECT id FROM ${t} ORDER BY id`)).map((r) => r.id) };
};

describe('sync engine', () => {
  test('a change made offline reaches the server and a second device, with exact money', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    const b = await makeClient(server);
    a.env.online = false;
    await saveRow(a.db, 'transactions', tx('t1'));
    expect((await a.engine.sync()).phase).toBe('offline');
    expect((await counts(a.db)).pending).toBe(1);

    a.env.online = true;
    expect((await a.engine.sync()).pending).toBe(0);
    expect(server.tables.transactions.get('t1').amount).toBe(19.99);

    await b.engine.sync();
    const row = await b.db.get('SELECT * FROM transactions WHERE id = ?', ['t1']);
    expect(row.amount_minor).toBe(1999);
  });

  test('a delete on one device removes the row on the other', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    const b = await makeClient(server);
    await saveRow(a.db, 'transactions', tx('t1'));
    await a.engine.sync();
    await b.engine.sync();
    expect(await b.ids()).toEqual(['t1']);

    await removeRow(a.db, 'transactions', 't1');
    await a.engine.sync();
    await b.engine.sync();
    expect(await b.ids()).toEqual([]);
  });

  test('a hard delete made directly on the server (old 1.6.x client) also propagates', async () => {
    const server = createFakeServer();
    const b = await makeClient(server);
    server.insertDirect('transactions', { ...tx('t9'), amount: 5 });
    await b.engine.sync();
    expect(await b.ids()).toEqual(['t9']);
    server.hardDelete('transactions', 't9');
    await b.engine.sync();
    expect(await b.ids()).toEqual([]);
  });

  test('a pull never overwrites a local change that has not been sent yet', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    server.insertDirect('transactions', { ...tx('t1', { title: 'cloud' }), amount: 5 });
    await saveRow(a.db, 'transactions', tx('t1', { title: 'local edit' }));
    a.env.online = false;
    a.env.online = true;
    await a.engine.sync();
    expect(server.tables.transactions.get('t1').title).toBe('local edit');
    expect((await a.db.get('SELECT title FROM transactions WHERE id = ?', ['t1'])).title).toBe('local edit');
  });

  test('pulls more than 1000 rows across pages', async () => {
    const server = createFakeServer();
    for (let i = 0; i < 1200; i += 1) server.insertDirect('transactions', { ...tx(`t${String(i).padStart(4, '0')}`), amount: 1 });
    const a = await makeClient(server);
    await a.engine.sync();
    expect((await a.ids()).length).toBe(1200);
    expect(server.calls.filter((c) => c.op === 'rpc' && c.table === 'transactions').length).toBeGreaterThan(2);
  });

  test('a cursor older than the purge horizon triggers a clean re-pull', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    server.insertDirect('transactions', { ...tx('t1'), amount: 5 });
    server.insertDirect('transactions', { ...tx('t2'), amount: 5 });
    await a.engine.sync();
    server.hardDelete('transactions', 't1');
    server.purgeHorizon = 999; // the tombstone was purged before a2 saw it
    server.tombstones.length = 0;
    await a.engine.sync();
    expect(await a.ids()).toEqual(['t2']);
  });
});

describe('failing changes', () => {
  test('a constraint error goes to the dead-letter list, other changes still sync, retry and discard work', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    server.failWhen = (op, table, p) => (p.id === 'bad' ? { code: '23514', message: 'check violation' } : null);
    await saveRow(a.db, 'transactions', tx('bad'));
    await saveRow(a.db, 'transactions', tx('good'));
    const s = await a.engine.sync();
    expect(s.phase).toBe('needs_attention');
    expect(s.dead).toBe(1);
    expect(server.tables.transactions.has('good')).toBe(true);
    expect((await listDead(a.db))[0].record_id).toBe('bad');

    // Discard drops the change and removes the local row (cloud has none)
    await a.engine.discard((await listDead(a.db))[0]);
    expect(await a.ids()).toEqual(['good']);
    expect((await counts(a.db)).dead).toBe(0);
  });

  test('retry succeeds once the cause is fixed', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    server.failWhen = () => ({ code: '42501', message: 'rls' });
    await saveRow(a.db, 'transactions', tx('t1'));
    await a.engine.sync();
    expect((await counts(a.db)).dead).toBe(1);
    server.failWhen = null;
    const [dead] = await listDead(a.db);
    const s = await a.engine.retry(dead.seq);
    expect(s.dead).toBe(0);
    expect(server.tables.transactions.has('t1')).toBe(true);
  });

  test('network errors back off, are not retried early, and a manual sync forces a retry', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    server.failWhen = () => ({ message: 'Network request failed', status: 0 });
    await saveRow(a.db, 'transactions', tx('t1'));
    await a.engine.sync();
    const callsAfterFirst = server.calls.filter((c) => c.op === 'upsert').length;

    await a.engine.sync(); // too soon: backing off
    expect(server.calls.filter((c) => c.op === 'upsert').length).toBe(callsAfterFirst);

    server.failWhen = null;
    a.tick(10_000);
    expect((await a.engine.sync()).pending).toBe(0);
  });

  test('gives up after the retry limit instead of looping forever', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    server.failWhen = () => ({ code: 'XX000', message: 'weird server error', status: 500 });
    await saveRow(a.db, 'transactions', tx('t1'));
    for (let i = 0; i < MAX_ATTEMPTS + 2; i += 1) {
      await a.engine.sync({ manual: true });
    }
    expect((await counts(a.db)).dead).toBe(1);
  });

  test('later changes to a record wait behind a dead one', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    server.failWhen = (op, t, p) => (p.title === 'v1' ? { code: '23514', message: 'bad' } : null);
    await saveRow(a.db, 'transactions', tx('t1', { title: 'v1' }));
    await a.engine.sync();
    await saveRow(a.db, 'transactions', tx('t1', { title: 'v2' }));
    await a.engine.sync();
    expect(server.tables.transactions.has('t1')).toBe(false);
  });
});

describe('session handling', () => {
  test('a failed token refresh surfaces session_expired and pauses pushing', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    await saveRow(a.db, 'transactions', tx('t1'));
    a.env.refreshError = { message: 'Invalid Refresh Token' };
    const s = await a.engine.sync();
    expect(s.phase).toBe('session_expired');
    expect(s.pending).toBe(1);
    expect(server.calls.length).toBe(0);

    a.env.refreshError = null;
    expect((await a.engine.sync()).phase).toBe('idle');
  });

  test('no session at all is session_expired too', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    a.env.session = null;
    expect((await a.engine.sync()).phase).toBe('session_expired');
  });
});

describe('outbox coalescing', () => {
  test('repeated edits fold into one entry; delete cancels queued edits', async () => {
    const server = createFakeServer();
    const a = await makeClient(server);
    await saveRow(a.db, 'transactions', tx('t1', { title: 'a' }));
    await saveRow(a.db, 'transactions', tx('t1', { title: 'b' }));
    expect((await counts(a.db)).pending).toBe(1);
    await removeRow(a.db, 'transactions', 't1');
    expect((await a.db.all('SELECT op FROM outbox')).map((r) => r.op)).toEqual(['delete']);
  });
});
