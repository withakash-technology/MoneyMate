import { supabase } from '../lib/supabase';
import { signInWithGoogle, GOOGLE_FAILED_MESSAGE } from '../lib/googleAuth';

jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(),
}));
jest.mock('expo-linking', () => ({ createURL: (path) => `moneymate://${path}` }));

const WebBrowser = require('expo-web-browser');

beforeEach(() => {
  jest.clearAllMocks();
  supabase.auth.signInWithOAuth = jest.fn().mockResolvedValue({ data: { url: 'https://auth.example/google' }, error: null });
  supabase.auth.exchangeCodeForSession = jest.fn().mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });
});

describe('signInWithGoogle', () => {
  test('happy path: opens the consent URL, then trades the returned code for a session', async () => {
    WebBrowser.openAuthSessionAsync.mockResolvedValue({ type: 'success', url: 'moneymate://auth/callback?code=abc123' });

    const r = await signInWithGoogle();

    expect(supabase.auth.signInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'google',
        options: expect.objectContaining({ redirectTo: 'moneymate://auth/callback', skipBrowserRedirect: true }),
      })
    );
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith('https://auth.example/google', 'moneymate://auth/callback');
    expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledWith('abc123');
    expect(r).toEqual({ ok: true, session: { user: { id: 'u1' } } });
  });

  test('closing the browser is a cancel, not an error', async () => {
    WebBrowser.openAuthSessionAsync.mockResolvedValue({ type: 'cancel' });
    expect(await signInWithGoogle()).toEqual({ ok: false, cancelled: true });
    expect(supabase.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  test('a provider error on the redirect is surfaced', async () => {
    WebBrowser.openAuthSessionAsync.mockResolvedValue({
      type: 'success',
      url: 'moneymate://auth/callback?error=access_denied&error_description=User+denied+access',
    });
    expect(await signInWithGoogle()).toEqual({ ok: false, error: 'User denied access' });
  });

  test('a redirect without a code fails cleanly', async () => {
    WebBrowser.openAuthSessionAsync.mockResolvedValue({ type: 'success', url: 'moneymate://auth/callback' });
    expect(await signInWithGoogle()).toEqual({ ok: false, error: GOOGLE_FAILED_MESSAGE });
  });

  test('a failed code exchange fails cleanly', async () => {
    WebBrowser.openAuthSessionAsync.mockResolvedValue({ type: 'success', url: 'moneymate://auth/callback?code=bad' });
    supabase.auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: { message: 'invalid grant' } });
    expect(await signInWithGoogle()).toEqual({ ok: false, error: 'invalid grant' });
  });

  test('Google not enabled on the server: no browser is opened', async () => {
    supabase.auth.signInWithOAuth.mockResolvedValue({ data: {}, error: { message: 'provider is not enabled' } });
    expect(await signInWithGoogle()).toEqual({ ok: false, error: 'provider is not enabled' });
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });

  test('never throws', async () => {
    supabase.auth.signInWithOAuth.mockRejectedValue(new Error('network'));
    expect(await signInWithGoogle()).toEqual({ ok: false, error: 'network' });
  });
});
