import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { KEYS, getJSON, setJSON } from '../lib/storage';
import { restoreAfterLogin } from '../lib/authFlow';
import {
  createEmailAuth, mapOtpError, sanitizeCode, isValidEmail,
  RATE_LIMIT_MESSAGE, INVALID_CODE_MESSAGE, EXPIRED_CODE_MESSAGE,
  SEND_FAILED_MESSAGE, VERIFY_FAILED_MESSAGE,
} from '../lib/emailAuth';
import { OFFLINE_AUTH_MESSAGE } from '../lib/network';
import { saveRow } from '../lib/db/write';
import { makeTestDb } from './helpers/sqliteTestAdapter';

let mockDb;
jest.mock('../lib/db/expo', () => ({
  getDb: async () => mockDb,
  resetDb: async () => {
    await mockDb.exec(`DELETE FROM outbox; DELETE FROM debt_entries; DELETE FROM people; DELETE FROM wallets;
      DELETE FROM transactions; DELETE FROM recurring_transactions; DELETE FROM categories; DELETE FROM profiles;
      DELETE FROM user_settings; DELETE FROM meta;`);
  },
}));
jest.mock('../lib/sync', () => ({ syncNow: jest.fn().mockResolvedValue({}) }));

const session = { user: { id: 'user-a', email: 'a@example.com' } };

let events;
let setRestoring;
let completeLogin;
let online;

const build = () => createEmailAuth({
  auth: () => supabase.auth,
  online,
  setRestoring,
  completeLogin,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  events = [];
  online = jest.fn().mockResolvedValue(true);
  setRestoring = jest.fn((v) => events.push(`restoring:${v}`));
  completeLogin = jest.fn(async (data, prior) => { events.push(`complete:${prior}`); return { ok: true, data }; });
  supabase.auth.signInWithOtp = jest.fn().mockResolvedValue({ data: {}, error: null });
  supabase.auth.verifyOtp = jest.fn(async () => { events.push('verify'); return { data: { session }, error: null }; });
});

describe('sendEmailOtp', () => {
  test('calls signInWithOtp with shouldCreateUser and never touches restoring/data', async () => {
    const r = await build().sendEmailOtp('  A@Example.com ');
    expect(r).toEqual({ ok: true });
    expect(supabase.auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'a@example.com',
      options: { shouldCreateUser: true },
    });
    expect(setRestoring).not.toHaveBeenCalled();
    expect(completeLogin).not.toHaveBeenCalled();
  });

  test('offline short-circuits before any request', async () => {
    online.mockResolvedValue(false);
    const r = await build().sendEmailOtp('a@example.com');
    expect(r).toEqual({ ok: false, error: OFFLINE_AUTH_MESSAGE, offline: true });
    expect(supabase.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  test('rejects an invalid email without a request', async () => {
    const r = await build().sendEmailOtp('nope');
    expect(r.ok).toBe(false);
    expect(supabase.auth.signInWithOtp).not.toHaveBeenCalled();
  });

  test('rate limit and generic errors are mapped', async () => {
    supabase.auth.signInWithOtp.mockResolvedValueOnce({ error: { status: 429, message: 'x' } });
    expect(await build().sendEmailOtp('a@example.com')).toEqual({ ok: false, error: RATE_LIMIT_MESSAGE, rateLimited: true });
    supabase.auth.signInWithOtp.mockResolvedValueOnce({ error: { code: 'over_email_send_rate_limit' } });
    expect((await build().sendEmailOtp('a@example.com')).rateLimited).toBe(true);
    supabase.auth.signInWithOtp.mockRejectedValueOnce(new Error('boom'));
    expect(await build().sendEmailOtp('a@example.com')).toEqual({ ok: false, error: SEND_FAILED_MESSAGE });
  });
});

describe('verifyEmailOtp', () => {
  test('captures priorUserId first, sets restoring before verify, clears it last', async () => {
    await setJSON(KEYS.AUTH_USER, { id: 'user-prev', email: 'p@example.com' });
    const r = await build().verifyEmailOtp('A@Example.com', '123456');

    expect(r).toEqual({ ok: true, data: { session } });
    expect(supabase.auth.verifyOtp).toHaveBeenCalledWith({ email: 'a@example.com', token: '123456', type: 'email' });
    expect(events).toEqual(['restoring:true', 'verify', 'complete:user-prev', 'restoring:false']);
  });

  test('priorUserId is read before the session exists (listener overwrite cannot leak in)', async () => {
    await setJSON(KEYS.AUTH_USER, { id: 'user-prev' });
    // Simulate supabase's auth listener overwriting AUTH_USER when the session lands.
    supabase.auth.verifyOtp.mockImplementationOnce(async () => {
      await setJSON(KEYS.AUTH_USER, { id: 'user-a', email: 'a@example.com' });
      return { data: { session }, error: null };
    });
    await build().verifyEmailOtp('a@example.com', '123456');
    expect(completeLogin).toHaveBeenCalledWith({ session }, 'user-prev');
  });

  test('offline short-circuits without touching restoring', async () => {
    online.mockResolvedValue(false);
    const r = await build().verifyEmailOtp('a@example.com', '123456');
    expect(r).toEqual({ ok: false, error: OFFLINE_AUTH_MESSAGE, offline: true });
    expect(setRestoring).not.toHaveBeenCalled();
    expect(supabase.auth.verifyOtp).not.toHaveBeenCalled();
  });

  test('short code is rejected locally', async () => {
    const r = await build().verifyEmailOtp('a@example.com', '123');
    expect(r.invalidCode).toBe(true);
    expect(supabase.auth.verifyOtp).not.toHaveBeenCalled();
  });

  test('wrong, expired, rate-limited and generic errors map and reset restoring', async () => {
    supabase.auth.verifyOtp.mockResolvedValueOnce({ error: { code: 'invalid_otp', message: 'Token has expired or is invalid' } });
    // "expired" in message takes the expired path; pure invalid is below
    expect((await build().verifyEmailOtp('a@example.com', '111111')).expired).toBe(true);
    supabase.auth.verifyOtp.mockResolvedValueOnce({ error: { message: 'Invalid token' } });
    expect(await build().verifyEmailOtp('a@example.com', '111111')).toEqual({ ok: false, error: INVALID_CODE_MESSAGE, invalidCode: true });
    supabase.auth.verifyOtp.mockResolvedValueOnce({ error: { code: 'otp_expired' } });
    expect(await build().verifyEmailOtp('a@example.com', '111111')).toEqual({ ok: false, error: EXPIRED_CODE_MESSAGE, expired: true });
    supabase.auth.verifyOtp.mockResolvedValueOnce({ error: { status: 429 } });
    expect((await build().verifyEmailOtp('a@example.com', '111111')).rateLimited).toBe(true);
    supabase.auth.verifyOtp.mockRejectedValueOnce(new Error('network down'));
    expect(await build().verifyEmailOtp('a@example.com', '111111')).toEqual({ ok: false, error: VERIFY_FAILED_MESSAGE });

    expect(completeLogin).not.toHaveBeenCalled();
    expect(setRestoring).toHaveBeenLastCalledWith(false);
    expect(setRestoring.mock.calls.filter(([v]) => v === true)).toHaveLength(5);
  });

  test('missing session is a failure and restoring is cleared', async () => {
    supabase.auth.verifyOtp.mockResolvedValueOnce({ data: {}, error: null });
    const r = await build().verifyEmailOtp('a@example.com', '123456');
    expect(r).toEqual({ ok: false, error: VERIFY_FAILED_MESSAGE });
    expect(setRestoring).toHaveBeenLastCalledWith(false);
  });
});

describe('OTP login of the same user does not wipe local data', () => {
  test('restoreAfterLogin with priorUserId === new user keeps local tables', async () => {
    const eq = jest.fn().mockResolvedValue({ data: [{ id: 'p1', user_id: 'user-a', is_default: true }], error: null });
    supabase.from.mockReturnValue({ select: () => ({ eq }) });
    mockDb = await makeTestDb();
    await saveRow(mockDb, 'transactions', { id: 't1', user_id: 'user-a', profile_id: 'p1', type: 'expense', amount_minor: 500, title: 't', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
    await setJSON(KEYS.AUTH_USER, { id: 'user-a', email: 'a@example.com' });

    const real = createEmailAuth({
      auth: () => supabase.auth,
      online,
      setRestoring,
      completeLogin: async (data, prior) => {
        await restoreAfterLogin(data.session, { priorUserId: prior });
        return { ok: true, data };
      },
    });
    const r = await real.verifyEmailOtp('a@example.com', '123456');

    expect(r.ok).toBe(true);
    expect((await mockDb.all('SELECT id FROM transactions')).map((r) => r.id)).toEqual(['t1']);
  });
});

describe('helpers', () => {
  test('mapOtpError rate-limit by message', () => {
    expect(mapOtpError({ message: 'email rate limit exceeded' }, 'x').rateLimited).toBe(true);
  });
  test('sanitizeCode strips non-digits and caps at 6', () => {
    expect(sanitizeCode('12 34-56789')).toBe('123456');
  });
  test('isValidEmail', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
  });
});
