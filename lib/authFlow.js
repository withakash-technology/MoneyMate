// Everything that must happen right after Supabase hands us a session —
// whichever way it was obtained (password login, sign-up OTP, password-reset
// OTP). Keeping it in one place means every entry point gets the same data
// safety checks instead of only the password form having them.
import { supabase } from './supabase';
import { KEYS, getJSON, setJSON, clearLocalDataTables } from './storage';
import { fullSync } from './syncManager';
import { hasGuestData, readLocalTables, adoptGuestData } from './guestMigration';

// Flaky networks used to trap people on the "Restoring your data…" loader.
// The sync keeps running in the background after this; we just stop waiting.
const FULL_SYNC_TIMEOUT_MS = 10000;

export class RestoreError extends Error {
  constructor(message = "You're signed in, but we couldn't load your data. Check your connection and try again.") {
    super(message);
    this.name = 'RestoreError';
  }
}

// Which profiles does this account already have in the cloud? One retry —
// the sign-in request a moment ago just worked, so a failure here is most
// likely a blip. Returns null if the cloud could not be reached.
const fetchCloudProfiles = async (userId) => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('user_id', userId);
      if (!error) return data || [];
    } catch {
      // fall through to the retry
    }
  }
  return null;
};

const withTimeout = async (promise, ms) => {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('sync_timeout')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

// `priorUserId` is the cached user the app held BEFORE this login started.
// It has to be captured by the caller up front: supabase's auth listener
// overwrites the cached user with the new one the instant the session is
// set, so by the time we run here it can no longer tell us who came before.
//
// Throws RestoreError when we could not safely work out what the account
// already holds. The caller must then sign the session out again: carrying
// on blind is how an existing account ends up with two default profiles.
export const restoreAfterLogin = async (session, { priorUserId = null } = {}) => {
  const userId = session?.user?.id;
  if (!userId) return;

  const lastUserId = await getJSON(KEYS.LAST_USER_ID, null);
  // Who owns what's currently on the device? null = nobody we know of
  // (fresh install, or leftover guest data).
  const previousOwner = lastUserId || priorUserId || null;

  // 1. Account switch — what's on the device belongs to someone else.
  if (previousOwner && previousOwner !== userId) {
    await clearLocalDataTables();
  }

  // 2. What does this account already have in the cloud?
  const cloudProfiles = await fetchCloudProfiles(userId);
  if (cloudProfiles === null) throw new RestoreError();

  if (cloudProfiles.length > 0 && previousOwner !== userId) {
    // Existing account on a device that isn't (known to be) its own.
    const guest = previousOwner === null && hasGuestData(await readLocalTables());
    if (guest) {
      // Pre-login "guest" data: keep it, re-home it under this account.
      await adoptGuestData({ userId, cloudProfiles });
    } else {
      // Nothing worth keeping locally. The cloud is the source of truth:
      // start from its profiles so DataContext never seeds a second default.
      await clearLocalDataTables();
      await setJSON(KEYS.PROFILES, cloudProfiles);
      const pushed = (await getJSON(KEYS.CLOUD_PUSHED, {})) || {};
      pushed[userId] = true;
      await setJSON(KEYS.CLOUD_PUSHED, pushed);
    }
  }
  // else: a brand-new account (nothing in the cloud yet — DataContext seeds
  // and uploads), or the same account signing back in (local data is theirs
  // and may hold unsynced changes — never wipe it).

  await setJSON(KEYS.LAST_USER_ID, userId);
  await setJSON(KEYS.AUTH_USER, { id: userId, email: session.user.email });

  // 3. Pull the rest of the account's data. Not fatal if it's slow — auto-
  // sync continues in the background and the app re-reads storage afterwards.
  try {
    await withTimeout(fullSync(), FULL_SYNC_TIMEOUT_MS);
  } catch {
    // ignore — auto-sync will retry
  }
};
