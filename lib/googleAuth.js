import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from './supabase';

// Lets the auth popup/tab close itself when it lands back in the app (web).
WebBrowser.maybeCompleteAuthSession();

export const GOOGLE_FAILED_MESSAGE = "Couldn't sign in with Google. Please try again.";

// Google sign-in through Supabase's OAuth (PKCE) flow:
//   1. ask Supabase for the Google consent URL
//   2. open it in the system browser; Google -> Supabase -> back to the app
//      at `redirectTo` carrying a one-time `code`
//   3. exchange that code for a session
//
// Resolves to { ok: true, session } | { ok: false, cancelled: true } |
// { ok: false, error }. Never throws.
export const signInWithGoogle = async () => {
  try {
    // moneymate://auth/callback on a built app. This URL must be in the
    // Supabase redirect allow-list (see README → Google sign-in).
    const redirectTo = Linking.createURL('auth/callback');

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        // Always show the account chooser, so signing out and in again lets
        // a person pick a different Google account.
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error || !data?.url) return { ok: false, error: error?.message || GOOGLE_FAILED_MESSAGE };

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success' || !result.url) return { ok: false, cancelled: true };

    const params = new URL(result.url).searchParams;
    const providerError = params.get('error_description') || params.get('error');
    if (providerError) return { ok: false, error: providerError };

    const code = params.get('code');
    if (!code) return { ok: false, error: GOOGLE_FAILED_MESSAGE };

    const { data: exchanged, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError || !exchanged?.session) {
      return { ok: false, error: exchangeError?.message || GOOGLE_FAILED_MESSAGE };
    }
    return { ok: true, session: exchanged.session };
  } catch (e) {
    return { ok: false, error: e?.message || GOOGLE_FAILED_MESSAGE };
  }
};
