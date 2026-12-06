import { supabase } from './supabase';

export const GOOGLE_FAILED_MESSAGE = "Couldn't sign in with Google. Please try again.";
export const GOOGLE_NOT_CONFIGURED_MESSAGE =
  "Google sign-in isn't set up in this build (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is missing).";
export const GOOGLE_UNAVAILABLE_MESSAGE =
  'Google sign-in needs the installed MoneyMate app. It does not run in Expo Go.';

// The native module only exists in a development / release build, so load it
// lazily: Expo Go and tests must not crash just by importing this file.
let native; // undefined = not tried, null = unavailable
const loadNative = () => {
  if (native !== undefined) return native;
  try {
    native = require('@react-native-google-signin/google-signin');
  } catch {
    native = null;
  }
  return native;
};

let configured = false;
const configure = (mod) => {
  if (configured) return true;
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  if (!webClientId) return false;
  // The *web* client id is the token's audience: Google issues the ID token
  // for it and Supabase checks it against GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID.
  mod.GoogleSignin.configure({ webClientId });
  configured = true;
  return true;
};

// Native Google Sign-In: Google's account sheet appears inside the app and
// hands back an ID token, which Supabase exchanges for a session. No browser
// redirect, so there is no callback URL or redirect allow-list to maintain.
//
// Resolves to { ok: true, session } | { ok: false, cancelled: true } |
// { ok: false, error }. Never throws.
export const signInWithGoogle = async () => {
  const mod = loadNative();
  if (!mod?.GoogleSignin) return { ok: false, error: GOOGLE_UNAVAILABLE_MESSAGE };
  if (!configure(mod)) return { ok: false, error: GOOGLE_NOT_CONFIGURED_MESSAGE };

  const { GoogleSignin, statusCodes } = mod;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

    // Forget any previous choice so the account chooser always appears (lets
    // someone sign out and back in with a different Google account).
    try { await GoogleSignin.signOut(); } catch { /* nothing to clear */ }

    const result = await GoogleSignin.signIn();
    if (result?.type === 'cancelled') return { ok: false, cancelled: true };

    const idToken = result?.data?.idToken;
    if (!idToken) return { ok: false, error: GOOGLE_FAILED_MESSAGE };

    const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
    if (error || !data?.session) return { ok: false, error: error?.message || GOOGLE_FAILED_MESSAGE };
    return { ok: true, session: data.session };
  } catch (e) {
    if (e?.code === statusCodes?.SIGN_IN_CANCELLED) return { ok: false, cancelled: true };
    if (e?.code === statusCodes?.IN_PROGRESS) return { ok: false, cancelled: true };
    return { ok: false, error: e?.message || GOOGLE_FAILED_MESSAGE };
  }
};
