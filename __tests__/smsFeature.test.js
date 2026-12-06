import { makeTestDb } from './helpers/sqliteTestAdapter';
import { createDataStore } from '../lib/data/store';
import { createSmsFeature } from '../lib/data/features/sms';
import { uuidFrom } from '../utils/uuid';

// SYNTHETIC - replace with a real masked SMS
const MSGS = {
  send: { id: '1', address: 'bKash', date: 1000, body: 'You have sent Tk 500.00 to 01712XXXXXX. Fee Tk 5.00. Balance Tk 90.00. TrxID 9AB12CD34E at 12/12/2026 10:30' },
  cashout: { id: '2', address: 'bKash', date: 2000, body: 'Cash Out Tk 2,000.00 to 01819XXXXXX successful. Fee Tk 37.00. Balance Tk 100.00. TrxID 7CO11OUT22 at 03/03/2026 12:00' },
  recv: { id: '3', address: 'NAGAD', date: 3000, body: 'Money Received. Amount: Tk 1,000.00 Sender: 01512XXXXXX TxnID: 7NG98RCVD1 Balance: Tk 1,100.00 12/12/2026 11:00' },
};

const setup = async (inbox) => {
  const db = await makeTestDb();
  const readInbox = jest.fn(async () => inbox.messages);
  const sms = createSmsFeature({ readInbox, now: () => 10 * 86400000 });
  const store = createDataStore({ db, getUserId: () => 'u1' });
  await store.init();
  const ctx = {
    db, getUserId: () => 'u1', withOwner: (r) => ({ ...r, user_id: r.user_id ?? 'u1' }),
    nowISO: () => new Date().toISOString(), changed: jest.fn(), activeProfileId: async () => (await store.snapshot()).activeProfileId,
  };
  return { db, f: sms.create(ctx), ctx, readInbox, store };
};
const txs = (db) => db.all('SELECT * FROM transactions ORDER BY amount_minor');
const outboxCount = async (db) => (await db.get("SELECT COUNT(*) AS n FROM outbox WHERE table_name = 'transactions'")).n;

describe('sms feature', () => {
  test('scan only suggests: nothing is created before approval', async () => {
    const { db, f } = await setup({ messages: [MSGS.send, MSGS.cashout, MSGS.recv] });
    expect(await f.api.scan()).toEqual({ status: 'disabled', added: 0 });
    await f.api.setEnabled(true);
    expect(await f.api.scan()).toEqual({ status: 'ok', added: 3 });
    const snap = await f.snapshot();
    expect(snap.enabled).toBe(true);
    expect(snap.pending.map((p) => p.ref).sort()).toEqual(['7CO11OUT22', '7NG98RCVD1', '9AB12CD34E']);
    expect(await txs(db)).toHaveLength(0);
    expect(await outboxCount(db)).toBe(0);
    // The stored suggestion never keeps the SMS text.
    expect(JSON.stringify(snap.pending)).not.toMatch(/Balance/);
  });

  test('first scan reads 30 days back, the next one since the last scan', async () => {
    const { f, readInbox } = await setup({ messages: [] });
    await f.api.setEnabled(true);
    await f.api.scan();
    expect(readInbox.mock.calls[0][0]).toBe(10 * 86400000 - 30 * 86400000);
    await f.api.scan();
    expect(readInbox.mock.calls[1][0]).toBe(10 * 86400000 - 5 * 60 * 1000);
  });

  test('scan skips refs already saved, dismissed or pending', async () => {
    const { db, f, store } = await setup({ messages: [MSGS.send, MSGS.cashout, MSGS.recv] });
    await store.addTransaction({ type: 'expense', amount: 500, title: 'x', source_ref: '9AB12CD34E' });
    await f.api.setEnabled(true);
    await f.api.scan();
    expect((await f.snapshot()).pending.map((p) => p.ref).sort()).toEqual(['7CO11OUT22', '7NG98RCVD1']);
    await f.api.dismiss('7NG98RCVD1');
    expect(await f.api.scan()).toEqual({ status: 'ok', added: 0 });
    expect((await f.snapshot()).pending.map((p) => p.ref)).toEqual(['7CO11OUT22']);
    expect(await txs(db)).toHaveLength(1);
  });

  test('no permission -> nothing happens', async () => {
    const { f } = await setup({ messages: null });
    await f.api.setEnabled(true);
    expect((await f.api.scan()).status).toBe('no_permission');
    expect((await f.snapshot()).pending).toEqual([]);
  });

  test('approve cash out creates a transfer + separate Cash-out charge, queued for sync', async () => {
    const { db, f, store } = await setup({ messages: [MSGS.cashout] });
    const profileId = (await store.snapshot()).activeProfileId;
    const cashId = uuidFrom(`${profileId}:cash`);
    const bkashId = uuidFrom(`${profileId}:bk`);
    const now = new Date().toISOString();
    const sql = 'INSERT INTO wallets (id,user_id,profile_id,name,kind,is_default,is_archived,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)';
    await db.run(sql, [cashId, 'u1', profileId, 'Cash', 'cash', 1, 0, 0, now, now]);
    await db.run(sql, [bkashId, 'u1', profileId, 'bKash', 'bkash', 0, 0, 1, now, now]);
    await f.api.setEnabled(true);
    await f.api.scan();
    const before = await outboxCount(db);
    await f.api.approve('7CO11OUT22', { title: 'Cash out' });
    const rows = await txs(db);
    expect(rows).toHaveLength(2);
    const fee = rows.find((r) => r.type === 'expense');
    const tr = rows.find((r) => r.type === 'transfer');
    expect(tr).toMatchObject({ amount_minor: 200000, wallet_id: bkashId, to_wallet_id: cashId, source_ref: '7CO11OUT22', user_id: 'u1', profile_id: profileId });
    expect(fee).toMatchObject({ amount_minor: 3700, title: 'Cash-out charge', category_id: '00000000-0000-0000-0001-000000000010', source_ref: '7CO11OUT22:fee', wallet_id: bkashId });
    expect(await outboxCount(db)).toBe(before + 2);
    expect((await f.snapshot()).pending).toHaveLength(0);
  });

  test('approve expense/income uses overrides and a null wallet when none matches', async () => {
    const { db, f } = await setup({ messages: [MSGS.send, MSGS.recv] });
    await f.api.setEnabled(true);
    await f.api.scan();
    await f.api.approve('9AB12CD34E', { categoryId: '00000000-0000-0000-0001-000000000004', title: 'Gift shop' });
    await f.api.approve('7NG98RCVD1', {});
    const rows = await txs(db);
    expect(rows.find((r) => r.source_ref === '9AB12CD34E')).toMatchObject({ type: 'expense', amount_minor: 50000, title: 'Gift shop', category_id: '00000000-0000-0000-0001-000000000004', wallet_id: null });
    expect(rows.find((r) => r.source_ref === '9AB12CD34E:fee')).toMatchObject({ amount_minor: 500, title: 'Transaction fee' });
    expect(rows.find((r) => r.source_ref === '7NG98RCVD1')).toMatchObject({ type: 'income', amount_minor: 100000 });
  });

  test('approving the same suggestion twice (even at once) saves it once', async () => {
    const { db, f } = await setup({ messages: [MSGS.recv] });
    await f.api.setEnabled(true);
    await f.api.scan();
    const [a, b] = await Promise.all([f.api.approve('7NG98RCVD1'), f.api.approve('7NG98RCVD1')]);
    expect(a).toBe(b);
    expect(await f.api.approve('7NG98RCVD1')).toBeNull();
    expect(await txs(db)).toHaveLength(1);
  });

  test('dismissAll keeps them away on later scans; approveAll saves everything pending', async () => {
    const { db, f } = await setup({ messages: [MSGS.send, MSGS.recv] });
    await f.api.setEnabled(true);
    await f.api.scan();
    await f.api.dismissAll();
    await f.api.scan();
    expect((await f.snapshot()).pending).toEqual([]);
    expect(await txs(db)).toHaveLength(0);

    const other = await setup({ messages: [MSGS.send, MSGS.recv] });
    await other.f.api.setEnabled(true);
    await other.f.api.scan();
    expect(await other.f.api.approveAll()).toBe(2);
    expect((await txs(other.db)).filter((r) => !r.source_ref.endsWith(':fee'))).toHaveLength(2);
  });
});
