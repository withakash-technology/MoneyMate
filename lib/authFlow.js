// Everything that must happen right after Supabase hands us a session -
// whichever way it was obtained (Google, email code). One place means every
// entry point gets the same data-safety checks.
import { supabase } from './supabase';
import { KEYS, getJSON, setJSON, clearLocalDataTables } from './storage';
import { getDb } from './db/expo';
import { upsertRow, fromCloud } from './db/tables';
import { syncNow } from './sync';

// Flaky networks used to trap people on the "Restoring your data..." loader.
// The sync keeps running in the background after this; we just stop waiting.
const FULL_SYNC_TIMEOUT_MS = 10000;

export class RestoreError extends Error {
  constructor(message = "You're signed in, but we couldn't load your data. Check your connection and try again.") {
    super(message);
    this.name = 'RestoreError';
  }
}

// Which profiles does this account already have in the cloud? One retry -
// the sign-in request a moment ago just worked, so a failure here is most
// likely a blip. Returns null if the cloud could not be reached.
const fetchCloudProfiles = async (userId) => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('user_id', userId);
      if (!error) return data || [];
    } catch (e) {
      console.warn('[authFlow] profile fetch threw:', e?.message);
    }
  }
  return null;
};

const withTimeout = async (promise, ms) => {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('sync_timeout')), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

// `priorUserId` is the cached user the app held BEFORE this login started.
// The caller captures it up front: supabase's auth listener overwrites the
// cached user the instant the session is set.
//
// Throws RestoreError when we could not safely work out what the account
// already holds. The caller must then sign the session out again: carrying
// on blind is how an existing account ends up with two default profiles.
export const restoreAfterLogin = async (session, { priorUserId = null } = {}) => {
  const userId = session?.user?.id;
  if (!userId) return;

  const lastUserId = await getJSON(KEYS.LAST_USER_ID, null);
  const previousOwner = lastUserId || priorUserId || null;

  // 1. Account switch - what's on the device belongs to someone else.
  if (previousOwner && previousOwner !== userId) {
    await clearLocalDataTables();
    // Receipt photos are local files, not database rows. Required lazily so
    // this module does not pull the file system in for every import.
    try {
      await require('../components/tools/warranty/photoStore').deleteAllPhotos();
    } catch (e) {
      console.warn('[authFlow] could not remove receipt photos:', e?.message);
    }
  }

  // 2. What does this account already have in the cloud?
  const cloudProfiles = await fetchCloudProfiles(userId);
  if (cloudProfiles === null) throw new RestoreError();

  if (cloudProfiles.length > 0 && previousOwner !== userId) {
    // Existing account on a device that isn't (known to be) its own: the
    // cloud is the source of truth. Start from its profiles so the app never
    // seeds a second default.
    await clearLocalDataTables();
    const db = await getDb();
    for (const p of cloudProfiles) await upsertRow(db, 'profiles', fromCloud('profiles', p));
  }
  // else: a brand-new account (nothing in the cloud yet - the app seeds and
  // uploads), or the same account signing back in (local data is theirs and
  // may hold unsynced changes - never wipe it).

  await setJSON(KEYS.LAST_USER_ID, userId);
  await setJSON(KEYS.AUTH_USER, { id: userId, email: session.user.email });

  // 3. Pull the rest of the account's data. Not fatal if it's slow - sync
  // continues in the background and the app re-reads the database after.
  try {
    await withTimeout(syncNow({ manual: true }), FULL_SYNC_TIMEOUT_MS);
  } catch (e) {
    console.warn('[authFlow] initial sync did not finish:', e?.message);
  }
};
