import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { KEYS, getJSON } from '../lib/storage';
import { queueAction, queueActions, processSyncQueue } from '../lib/syncManager';

let calls;
// failOn(call) -> true makes that request return an error. onCall runs when a request starts.
let failOn;
let onCall;

const chain = (result) => {
  const c = { eq: () => c, then: (res, rej) => Promise.resolve(result).then(res, rej) };
  return c;
};

const installFakeSupabase = () => {
  supabase.from.mockImplementation((table) => {
    const run = async (op, payload, extra) => {
      const call = { table, op, payload, ...extra };
      calls.push(call);
      if (onCall) await onCall(call);
      return failOn(call) ? { error: { code: '500', message: 'boom' } } : { error: null };
    };
    return {
      insert: (p) => run('insert', p),
      upsert: (p) => run('upsert', p),
      update: (p) => {
        const result = run('update', p);
        return chain(result);
      },
      delete: () => chain(run('delete', null)),
    };
  });
};

// `queueAction` also kicks processSyncQueue in the background; park the
// session so those kicks do nothing until a test explicitly processes.
const withSession = (on) =>
  supabase.auth.getSession.mockResolvedValue({ data: { session: on ? { user: { id: 'u1' } } : null } });

// Let the fire-and-forget processSyncQueue() that queueAction triggers finish.
const settle = () => new Promise((r) => setTimeout(r, 0));

const queueOf = async () => (await getJSON(KEYS.SYNC_QUEUE, [])) || [];

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  calls = [];
  failOn = () => false;
  onCall = null;
  installFakeSupabase();
  withSession(false);
});

describe('processSyncQueue', () => {
  test('profiles are sent before the rows that reference them', async () => {
    await queueActions([
      { type: 'insert', table: 'transactions', data: { id: 't1', profile_id: 'p1' } },
      { type: 'insert', table: 'categories', data: { id: 'c1' } },
      { type: 'insert', table: 'profiles', data: { id: 'p1' } },
    ]);
    await settle();
    withSession(true);
    await processSyncQueue();

    expect(calls.map((c) => c.table)).toEqual(['profiles', 'categories', 'transactions']);
  });

  test('same-table entries replay in the order they were queued', async () => {
    await queueAction('insert', 'transactions', { id: 't1', amount: 1 });
    await queueAction('update', 'transactions', { id: 't1', amount: 2 });
    await queueAction('delete', 'transactions', { id: 't1' });
    await settle();
    withSession(true);
    await processSyncQueue();

    expect(calls.map((c) => c.op)).toEqual(['insert', 'update', 'delete']);
    expect(await queueOf()).toEqual([]);
  });

  test('entries queued while a sync is running are not lost', async () => {
    await queueAction('insert', 'transactions', { id: 'early' });
    await settle();
    withSession(true);
    onCall = async (call) => {
      if (call.payload?.id === 'early') {
        await queueAction('insert', 'transactions', { id: 'late' });
      }
    };

    await processSyncQueue();

    const left = await queueOf();
    expect(left.map((e) => e.data.id)).toEqual(['late']);
  });

  test('a failed action stays queued, and later actions on the same record wait for it', async () => {
    await queueAction('insert', 'transactions', { id: 't1' });
    await queueAction('update', 'transactions', { id: 't1', amount: 5 });
    await queueAction('insert', 'transactions', { id: 't2' });
    await settle();
    withSession(true);
    failOn = (call) => call.op === 'insert' && call.payload.id === 't1';

    const result = await processSyncQueue();

    // t1 insert failed -> its update must NOT have been attempted; t2 still went through.
    expect(calls.map((c) => `${c.op}:${c.payload?.id}`)).toEqual(['insert:t1', 'insert:t2']);
    expect(result).toMatchObject({ ran: true, processed: 1, remaining: 2 });
    expect((await queueOf()).map((e) => `${e.type}:${e.data.id}`)).toEqual(['insert:t1', 'update:t1']);
  });

  test('two overlapping calls never process the queue twice', async () => {
    await queueAction('insert', 'transactions', { id: 't1' });
    await settle();
    withSession(true);

    const [a, b] = await Promise.all([processSyncQueue(), processSyncQueue()]);

    expect([a.ran, b.ran].sort()).toEqual([false, true]);
    expect(calls).toHaveLength(1);
  });

  test('the slot is released even if processing throws', async () => {
    await queueAction('insert', 'transactions', { id: 't1' });
    supabase.auth.getSession.mockRejectedValueOnce(new Error('storage exploded'));
    // getSession() swallows its own errors, so force a throw further in.
    await settle();
    withSession(true);
    onCall = async () => { throw new Error('network layer threw'); };

    await processSyncQueue();
    onCall = null;
    const again = await processSyncQueue();

    expect(again.ran).toBe(true);
  });

  test('no session -> nothing is sent and the queue is untouched', async () => {
    await queueAction('insert', 'transactions', { id: 't1' });
    await settle();
    const result = await processSyncQueue();

    expect(result).toEqual({ ran: false, reason: 'no_session' });
    expect(calls).toHaveLength(0);
    expect(await queueOf()).toHaveLength(1);
  });
});

describe('update payloads', () => {
  test('keep the edit\'s own updated_at and never rewrite the owner', async () => {
    const editedAt = '2026-01-01T10:00:00.000Z';
    await queueAction('update', 'profiles', { id: 'p1', user_id: null, name: 'X', updated_at: editedAt });
    await settle();
    withSession(true);
    await processSyncQueue();

    expect(calls[0].payload).toEqual({ name: 'X', updated_at: editedAt });
  });

  test('fall back to now when the edit carries no timestamp', async () => {
    await queueAction('update', 'transactions', { id: 't1', amount: 3 });
    await settle();
    withSession(true);
    await processSyncQueue();

    expect(calls[0].payload.updated_at).toEqual(expect.any(String));
  });
});
