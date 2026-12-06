import { supabase } from '../lib/supabase';

const mockGoogle = {
  configure: jest.fn(),
  hasPlayServices: jest.fn().mockResolvedValue(true),
  signOut: jest.fn().mockResolvedValue(null),
  signIn: jest.fn(),
};
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: mockGoogle,
  statusCodes: { SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED', IN_PROGRESS: 'IN_PROGRESS' },
}));

const load = () => {
  let mod;
  jest.isolateModules(() => {
    mod = require('../lib/googleAuth');
  });
  return mod;
};

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-client-id.apps.googleusercontent.com';
  mockGoogle.hasPlayServices.mockResolvedValue(true);
  mockGoogle.signOut.mockResolvedValue(null);
  supabase.auth.signInWithIdToken = jest.fn().mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });
});

describe('signInWithGoogle (native)', () => {
  test('happy path: trades Google\'s ID token for a Supabase session', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 'google-id-token' } });
    const { signInWithGoogle } = load();

    const r = await signInWithGoogle();

    expect(mockGoogle.configure).toHaveBeenCalledWith({ webClientId: 'web-client-id.apps.googleusercontent.com' });
    expect(supabase.auth.signInWithIdToken).toHaveBeenCalledWith({ provider: 'google', token: 'google-id-token' });
    expect(r).toEqual({ ok: true, session: { user: { id: 'u1' } } });
  });

  test('always shows the account chooser by clearing the previous choice first', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 't' } });
    await load().signInWithGoogle();
    expect(mockGoogle.signOut.mock.invocationCallOrder[0]).toBeLessThan(mockGoogle.signIn.mock.invocationCallOrder[0]);
  });

  test('dismissing the Google sheet is a cancel, not an error', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'cancelled', data: null });
    expect(await load().signInWithGoogle()).toEqual({ ok: false, cancelled: true });
    expect(supabase.auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  test('a cancel reported as a thrown status code is also a cancel', async () => {
    mockGoogle.signIn.mockRejectedValue({ code: 'SIGN_IN_CANCELLED', message: 'x' });
    expect(await load().signInWithGoogle()).toEqual({ ok: false, cancelled: true });
  });

  test('no ID token returned: fails cleanly', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: null } });
    const { signInWithGoogle, GOOGLE_FAILED_MESSAGE } = load();
    expect(await signInWithGoogle()).toEqual({ ok: false, error: GOOGLE_FAILED_MESSAGE });
  });

  test('Supabase rejecting the token (e.g. Google not enabled on the server) is surfaced', async () => {
    mockGoogle.signIn.mockResolvedValue({ type: 'success', data: { idToken: 't' } });
    supabase.auth.signInWithIdToken.mockResolvedValue({ data: {}, error: { message: 'Unsupported provider: provider is not enabled' } });
    expect(await load().signInWithGoogle()).toEqual({ ok: false, error: 'Unsupported provider: provider is not enabled' });
  });

  test('missing web client id: explains the build is not configured, never opens Google', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    const { signInWithGoogle, GOOGLE_NOT_CONFIGURED_MESSAGE } = load();
    expect(await signInWithGoogle()).toEqual({ ok: false, error: GOOGLE_NOT_CONFIGURED_MESSAGE });
    expect(mockGoogle.signIn).not.toHaveBeenCalled();
  });

  test('never throws', async () => {
    mockGoogle.signIn.mockRejectedValue(new Error('DEVELOPER_ERROR'));
    expect(await load().signInWithGoogle()).toEqual({ ok: false, error: 'DEVELOPER_ERROR' });
  });
});
