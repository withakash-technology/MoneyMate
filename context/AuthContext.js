import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { KEYS, LEGACY_KEYS, getJSON, setJSON, remove, clearAllAppData, clearLocalDataTables } from '../lib/storage';
import { startAutoSync, stopAutoSync } from '../lib/syncManager';
import { restoreAfterLogin } from '../lib/authFlow';
import { isOnline, OFFLINE_AUTH_MESSAGE } from '../lib/network';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [restoring, setRestoring] = useState(false);
  // True when we still remember who the user is but Supabase no longer holds
  // a session for them (refresh token revoked/expired). Their data is intact
  // locally; it just can't sync until they sign in again.
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    let mounted = true;

    // Bootstrap is LOCAL-ONLY by design. No supabase calls, no network.
    //
    // Architecture rule: token refresh + cloud sync only happen AFTER the
    // app is open and the network listener says we're online. App-open
    // itself should never reach for the server — that was the root cause
    // of the "open after 2 days offline → spinner → welcome screen" bug.
    //
    // The Supabase session is mirrored into our state by the
    // onAuthStateChange listener below, which fires INITIAL_SESSION with
    // whatever's already in supabase's storage. Our AUTH_USER cache is the
    // durable identity that survives offline refresh failures.
    (async () => {
      try {
        const cachedUser = await getJSON(KEYS.AUTH_USER, null);
        // Guest mode ("Continue without account") no longer exists — drop
        // the flag older versions left behind.
        await remove(LEGACY_KEYS.OFFLINE_MODE);

        if (!mounted) return;
        if (cachedUser) setUser(cachedUser);
      } catch {
        // Local read failed — fall through. Worst case the user lands on
        // welcome; they can sign in again.
      } finally {
        if (mounted) setBootstrapping(false);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      // Real session present — adopt it, refresh the AUTH_USER cache so
      // future cold starts have the latest email/id.
      if (sess) {
        setSession(sess);
        setSessionExpired(false);
        setUser(sess.user || null);
        if (sess.user) {
          setJSON(KEYS.AUTH_USER, { id: sess.user.id, email: sess.user.email }).catch(() => {});
        }
        return;
      }
      // No session. Drop session state but DO NOT clear `user` — supabase
      // fires SIGNED_OUT both for explicit logouts and for transient
      // refresh failures. Only an explicit signOut() removes AUTH_USER.
      setSession(null);
      getJSON(KEYS.AUTH_USER, null).then((cached) => {
        if (!cached) {
          setUser(null);
        } else if (event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') {
          // Still "logged in" by identity, but the server session is gone.
          setSessionExpired(true);
        }
      }).catch(() => {});
    });

    startAutoSync();

    return () => {
      mounted = false;
      try { sub?.subscription?.unsubscribe?.(); } catch {}
      stopAutoSync();
    };
  }, []);

  const signUp = useCallback(async (email, password) => {
    if (!(await isOnline())) return { ok: false, error: OFFLINE_AUTH_MESSAGE, offline: true };
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { ok: false, error: error.message };
    return { ok: true, data };
  }, []);

  // Runs the shared post-login safety work. If it can't complete we sign the
  // session out again rather than let the app carry on without knowing what
  // the account already holds. Local tables are left alone: when the same
  // person is signing back in, they may hold unsynced changes.
  const completeLogin = useCallback(async (data, priorUserId) => {
    try {
      await restoreAfterLogin(data?.session, { priorUserId });
      return { ok: true, data };
    } catch (e) {
      await remove(KEYS.AUTH_USER);
      try { await supabase.auth.signOut(); } catch {}
      setSession(null);
      setUser(null);
      return { ok: false, error: e?.message || 'Could not load your data. Please try again.' };
    }
  }, []);

  const signIn = useCallback(async (email, password) => {
    if (!(await isOnline())) return { ok: false, error: OFFLINE_AUTH_MESSAGE, offline: true };

    // Read BEFORE signing in — the auth listener overwrites AUTH_USER the
    // moment the session is set (see restoreAfterLogin).
    const priorUserId = (await getJSON(KEYS.AUTH_USER, null))?.id || null;

    // IMPORTANT: flip `restoring` BEFORE signInWithPassword. Supabase's
    // auth listener fires synchronously when the session is set, which
    // triggers DataContext's effect via user.id change. If `restoring` is
    // still false at that moment, DataContext reads a half-cleared cache
    // (no cats yet) and seeds fresh UUIDs which then get pushed to cloud
    // alongside the cats that fullSync is about to pull — causing dupes.
    setRestoring(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, error: error.message };
      return await completeLogin(data, priorUserId);
    } finally {
      setRestoring(false);
    }
  }, [completeLogin]);

  // Confirms a 6-digit email code: `type` is 'signup' (new account) or
  // 'recovery' (forgot password). Both mint a session just like a password
  // login does, so they get exactly the same post-login treatment — before
  // this existed the OTP screens skipped it, and a password reset on a fresh
  // phone seeded a second default profile into an account that had one.
  const verifyOtp = useCallback(async ({ email, token, type }) => {
    if (!(await isOnline())) return { ok: false, error: OFFLINE_AUTH_MESSAGE, offline: true };

    const priorUserId = (await getJSON(KEYS.AUTH_USER, null))?.id || null;
    setRestoring(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email, token, type });
      if (error) return { ok: false, error: error.message };
      return await completeLogin(data, priorUserId);
    } finally {
      setRestoring(false);
    }
  }, [completeLogin]);

  const signOut = useCallback(async () => {
    // Drop AUTH_USER FIRST so the onAuthStateChange listener (which fires
    // synchronously when supabase signs out) can tell this is an explicit
    // logout rather than a refresh failure, and won't preserve the shadow
    // user state.
    await remove(KEYS.AUTH_USER);
    try { await supabase.auth.signOut(); } catch {}
    // Clear local cache so the next login starts fresh from cloud and we
    // never mix data across accounts.
    await clearLocalDataTables();
    await remove(KEYS.LAST_USER_ID);
    setSession(null);
    setSessionExpired(false);
    setUser(null);
  }, []);

  const resetPassword = useCallback(async (email) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, []);

  const deleteAllLocalData = useCallback(async () => {
    await clearAllAppData();
  }, []);

  const value = {
    session,
    user,
    bootstrapping,
    restoring,
    // "Logged in" from the user's perspective is governed by the cached
    // user identity, not the (volatile) Supabase session — sessions are
    // wiped by the supabase SDK on any refresh failure, including transient
    // ones like "offline for 2 days". The cached user only goes away when
    // signOut() is explicitly called. Cloud writes are still gated on a
    // real session via syncManager, so this stays safe.
    isAuthenticated: !!user,
    // Surfaces whether we have a real, server-validated session right now.
    // Use this when you specifically need to know if cloud calls are
    // possible (sync UI hints, for example).
    hasActiveSession: !!session,
    // See state comment: signed-in identity kept, server session lost.
    sessionExpired,
    signUp,
    signIn,
    verifyOtp,
    signOut,
    resetPassword,
    deleteAllLocalData,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
