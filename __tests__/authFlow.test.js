import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { KEYS, getJSON, setJSON } from '../lib/storage';
import { restoreAfterLogin, RestoreError } from '../lib/authFlow';
import { fullSync, queueActions } from '../lib/syncManager';

jest.mock('../lib/syncManager', () => ({
  fullSync: jest.fn().mockResolvedValue({}),
  queueActions: jest.fn().mockResolvedValue(undefined),
}));

const USER_A = 'user-a';
const USER_B = 'user-b';
const sessionFor = (id) => ({ user: { id, email: `${id}@example.com` } });

// supabase.from('profiles').select('*').eq('user_id', id) -> { data, error }
const mockCloudProfiles = (result) => {
  const eq = jest.fn().mockResolvedValue(result);
  supabase.from.mockReturnValue({ select: () => ({ eq }) });
  return eq;
};

const cloudDefault = (owner) => ({ id: `${owner}-cloud-def`, user_id: owner, name: 'Personal', is_default: true });

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('restoreAfterLogin', () => {
  test('brand-new account: leaves local data alone so DataContext can seed and upload it', async () => {
    mockCloudProfiles({ data: [], error: null });
    await setJSON(KEYS.TRANSACTIONS, [{ id: 't1' }]);

    await restoreAfterLogin(sessionFor(USER_A));

    expect(await getJSON(KEYS.TRANSACTIONS)).toEqual([{ id: 't1' }]);
    expect(await getJSON(KEYS.LAST_USER_ID)).toBe(USER_A);
    expect(await getJSON(KEYS.AUTH_USER)).toEqual({ id: USER_A, email: 'user-a@example.com' });
    expect(fullSync).toHaveBeenCalledTimes(1);
  });

  test('existing account on a fresh install: starts from the cloud profiles and skips the blanket re-upload', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_A)], error: null });

    await restoreAfterLogin(sessionFor(USER_A));

    expect(await getJSON(KEYS.PROFILES)).toEqual([cloudDefault(USER_A)]);
    expect((await getJSON(KEYS.CLOUD_PUSHED))[USER_A]).toBe(true);
    expect(queueActions).not.toHaveBeenCalled();
  });

  test('existing account + leftover guest data: the data is adopted, not wiped', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_A)], error: null });
    await setJSON(KEYS.PROFILES, [{ id: 'g-def', user_id: null, is_default: true }]);
    await setJSON(KEYS.TRANSACTIONS, [{ id: 't1', profile_id: 'g-def', amount: 50 }]);
    await setJSON(KEYS.SETTINGS, { currency: 'USD' });

    await restoreAfterLogin(sessionFor(USER_A));

    const txs = await getJSON(KEYS.TRANSACTIONS);
    expect(txs).toEqual([{ id: 't1', profile_id: `${USER_A}-cloud-def`, amount: 50 }]);
    expect(queueActions).toHaveBeenCalledTimes(1);
    expect(queueActions.mock.calls[0][0]).toEqual([
      { type: 'upsert', table: 'transactions', data: txs[0] },
    ]);
    expect((await getJSON(KEYS.CLOUD_PUSHED))[USER_A]).toBe(true);
    // The account's own settings must not be clobbered by the guest's defaults.
    expect(await getJSON(KEYS.SETTINGS)).toBeNull();
  });

  test('guest who only saw seeded defaults has nothing to adopt', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_A)], error: null });
    await setJSON(KEYS.PROFILES, [{ id: 'g-def', is_default: true }]);
    await setJSON(KEYS.CATEGORIES, [{ id: 'cat-default', is_default: true }]);

    await restoreAfterLogin(sessionFor(USER_A));

    expect(queueActions).not.toHaveBeenCalled();
    expect(await getJSON(KEYS.PROFILES)).toEqual([cloudDefault(USER_A)]);
  });

  test('a different account logging in wipes the previous account\'s data', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_B)], error: null });
    await setJSON(KEYS.LAST_USER_ID, USER_A);
    await setJSON(KEYS.TRANSACTIONS, [{ id: 'a-tx' }]);
    await setJSON(KEYS.SYNC_QUEUE, [{ id: 'q1' }]);

    await restoreAfterLogin(sessionFor(USER_B));

    expect(await getJSON(KEYS.TRANSACTIONS)).toBeNull();
    expect(await getJSON(KEYS.SYNC_QUEUE)).toBeNull();
    expect(await getJSON(KEYS.PROFILES)).toEqual([cloudDefault(USER_B)]);
    expect(await getJSON(KEYS.LAST_USER_ID)).toBe(USER_B);
  });

  test('account switch is detected from the pre-login cached user too (legacy installs have no last-user marker)', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_B)], error: null });
    await setJSON(KEYS.TRANSACTIONS, [{ id: 'a-tx' }]);

    await restoreAfterLogin(sessionFor(USER_B), { priorUserId: USER_A });

    expect(await getJSON(KEYS.TRANSACTIONS)).toBeNull();
    expect(queueActions).not.toHaveBeenCalled(); // A's rows must never be adopted by B
  });

  test('a brand-new account never inherits the previous account\'s data', async () => {
    // No cloud profiles for B yet, so only the explicit account-switch wipe
    // stands between A's rows and DataContext uploading them into B.
    mockCloudProfiles({ data: [], error: null });
    await setJSON(KEYS.LAST_USER_ID, USER_A);
    await setJSON(KEYS.PROFILES, [{ id: 'a-profile', is_default: true }]);
    await setJSON(KEYS.TRANSACTIONS, [{ id: 'a-tx' }]);
    await setJSON(KEYS.SYNC_QUEUE, [{ id: 'a-queued' }]);

    await restoreAfterLogin(sessionFor(USER_B));

    expect(await getJSON(KEYS.PROFILES)).toBeNull();
    expect(await getJSON(KEYS.TRANSACTIONS)).toBeNull();
    expect(await getJSON(KEYS.SYNC_QUEUE)).toBeNull();
    expect(queueActions).not.toHaveBeenCalled();
  });

  test('the same account signing back in keeps unsynced local data and its queue', async () => {
    mockCloudProfiles({ data: [cloudDefault(USER_A)], error: null });
    await setJSON(KEYS.LAST_USER_ID, USER_A);
    await setJSON(KEYS.TRANSACTIONS, [{ id: 'unsynced' }]);
    await setJSON(KEYS.SYNC_QUEUE, [{ id: 'q1' }]);

    await restoreAfterLogin(sessionFor(USER_A));

    expect(await getJSON(KEYS.TRANSACTIONS)).toEqual([{ id: 'unsynced' }]);
    expect(await getJSON(KEYS.SYNC_QUEUE)).toEqual([{ id: 'q1' }]);
    expect(queueActions).not.toHaveBeenCalled();
  });

  test('cloud unreachable: fails closed instead of risking a duplicate default profile', async () => {
    const eq = mockCloudProfiles({ data: null, error: { message: 'network down' } });
    await setJSON(KEYS.TRANSACTIONS, [{ id: 'keep-me' }]);

    await expect(restoreAfterLogin(sessionFor(USER_A))).rejects.toBeInstanceOf(RestoreError);

    expect(eq).toHaveBeenCalledTimes(2); // one retry
    expect(await getJSON(KEYS.TRANSACTIONS)).toEqual([{ id: 'keep-me' }]);
    expect(fullSync).not.toHaveBeenCalled();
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
      fullSync.mockReturnValueOnce(new Promise(() => {})); // never resolves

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
