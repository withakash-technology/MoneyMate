import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { KEYS, getJSON, setJSON } from '../lib/storage';
import { restoreAfterLogin, RestoreError } from '../lib/authFlow';
import { syncNow } from '../lib/sync';
import { saveRow } from '../lib/db/write';
import { makeTestDb } from './helpers/sqliteTestAdapter';

let mockDb;
jest.mock('../lib/db/expo', () => ({
  getDb: async () => mockDb,
  resetDb: async () => {
    await mockDb.exec(`DELETE FROM outbox; DELETE FROM debt_entries; DELETE FROM people; DELETE FROM wallets; DELETE FROM transactions; DELETE FROM recurring_transactions;
      DELETE FROM categories; DELETE FROM profiles; DELETE FROM user_settings; DELETE FROM meta;`);
  },
}));
jest.mock('../lib/sync', () => ({ syncNow: jest.fn().mockResolvedValue({}) }));

const USER_A = 'user-a';
const USER_B = 'user-b';
const sessionFor = (id) => ({ user: { id, email: `${id}@example.com` } });

// supabase.from('profiles').select('*').eq('user_id', id) -> { data, error }
const mockCloudProfiles = (result) => {
  const eq = jest.fn().mockResolvedValue(result);
  supabase.from.mockReturnValue({ select: () => ({ eq }) });
  return eq;
};

const cloudDefault = (owner) => ({
  id: `${owner}-cloud-def`, user_id: owner, name: 'Personal', is_default: true, monthly_budget: '0.00',
  alert_threshold: 80, mode: 'salary', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
});
const tx = (id) => ({ id, user_id: USER_A, profile_id: 'p', type: 'expense', amount_minor: 100, title: id, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
const ids = async (table) => (await mockDb.all(`SELECT id FROM ${table} ORDER BY id`)).map((r) => r.id);
const queued = async () => (await mockDb.get('SELECT COUNT(*) AS n FROM outbox')).n;

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  mockDb = await makeTestDb();
});

describe('restoreAfterLogin', () => {
  test('brand-new account: leaves local data alone so the app can seed and upload it', async () => {
    mockCloudProfiles({ data: [], error: null });
    await saveRow(mockDb, 'transactions', tx('t1'));

    await restoreAfterLogin(sessionFor(USER_A));

    expect(await ids('transactions')).toEqual(['t1']);
    expect(await getJSON(KEYS.LAST_USER_ID)).toBe(USER_A);
    expect(await getJSON(KEYS.AUTH_USER)).toEqual({ id: USER_A, email: 'user-a@example.com' });
    expect(syncNow).toHaveBeenCalledTimes(1);
  });

  test('existing account on a fresh install: starts from the cloud profiles (no second default is ever seeded)', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_A)], error: null });

    await restoreAfterLogin(sessionFor(USER_A));

    expect(await ids('profiles')).toEqual([`${USER_A}-cloud-def`]);
    expect(await queued()).toBe(0); // restored rows are not re-uploaded
  });

  test('a different account logging in wipes the previous account\'s data and queue', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_B)], error: null });
    await setJSON(KEYS.LAST_USER_ID, USER_A);
    await saveRow(mockDb, 'transactions', tx('a-tx'));

    await restoreAfterLogin(sessionFor(USER_B));

    expect(await ids('transactions')).toEqual([]);
    expect(await queued()).toBe(0);
    expect(await ids('profiles')).toEqual([`${USER_B}-cloud-def`]);
    expect(await getJSON(KEYS.LAST_USER_ID)).toBe(USER_B);
  });

  test('account switch is detected from the pre-login cached user too', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_B)], error: null });
    await saveRow(mockDb, 'transactions', tx('a-tx'));

    await restoreAfterLogin(sessionFor(USER_B), { priorUserId: USER_A });

    expect(await ids('transactions')).toEqual([]);
    expect(await queued()).toBe(0); // A's rows must never be uploaded into B
  });

  test('a brand-new account never inherits the previous account\'s data', async () => {
    mockCloudProfiles({ data: [], error: null });
    await setJSON(KEYS.LAST_USER_ID, USER_A);
    await saveRow(mockDb, 'profiles', { id: 'a-profile', user_id: USER_A, name: 'A', is_default: 1, monthly_budget_minor: 0, alert_threshold: 80, mode: 'salary', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
    await saveRow(mockDb, 'transactions', tx('a-tx'));

    await restoreAfterLogin(sessionFor(USER_B));

    expect(await ids('profiles')).toEqual([]);
    expect(await ids('transactions')).toEqual([]);
    expect(await queued()).toBe(0);
  });

  test('the same account signing back in keeps unsynced local data and its queue', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_A)], error: null });
    await setJSON(KEYS.LAST_USER_ID, USER_A);
    await saveRow(mockDb, 'transactions', tx('unsynced'));

    await restoreAfterLogin(sessionFor(USER_A));

    expect(await ids('transactions')).toEqual(['unsynced']);
    expect(await queued()).toBe(1);
  });

  test('cloud unreachable: fails closed instead of risking a duplicate default profile', async () => {
    const eq = mockCloudProfiles({ data: null, error: { message: 'network down' } });
    await saveRow(mockDb, 'transactions', tx('keep-me'));

    await expect(restoreAfterLogin(sessionFor(USER_A))).rejects.toBeInstanceOf(RestoreError);

    expect(eq).toHaveBeenCalledTimes(2); // one retry
    expect(await ids('transactions')).toEqual(['keep-me']);
    expect(syncNow).not.toHaveBeenCalled();
  });

  test('a thrown request is treated like an error response', async () => {
    const eq = jest.fn().mockRejectedValue(new Error('boom'));
    supabase.from.mockReturnValue({ select: () => ({ eq }) });

    await expect(restoreAfterLogin(sessionFor(USER_A))).rejects.toBeInstanceOf(RestoreError);
    expect(eq).toHaveBeenCalledTimes(2);
  });

  test('a slow initial sync does not fail the login', async () => {
    jest.useFakeTimers();
    try {
      mockCloudProfiles({ data: [], error: null });
      syncNow.mockReturnValueOnce(new Promise(() => {})); // never resolves

      const done = restoreAfterLogin(sessionFor(USER_A));
      await jest.advanceTimersByTimeAsync(10001);
      await expect(done).resolves.toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });

  test('no session user: does nothing', async () => {
    await restoreAfterLogin(null);
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
