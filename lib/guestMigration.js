// Older versions had a "Continue without account" mode: everything lived in
// AsyncStorage only, with no account behind it. Login is mandatory now, but
// people who used that mode still have real data on their phone. When such a
// person signs in to an account that already has cloud data, the old code
// path wiped the local tables — their guest data would silently vanish.
//
// This module adopts that data instead: it is re-homed under the account and
// queued for upload.
import { KEYS, getJSON, setJSON, remove } from './storage';
import { queueActions } from './syncManager';

const asArray = (v) => (Array.isArray(v) ? v : []);

// "Meaningful" = something the user actually created. A guest who only ever
// saw the seeded default profile / default categories has nothing to keep.
export const hasGuestData = ({ transactions, categories, recurring, profiles }) =>
  asArray(transactions).length > 0 ||
  asArray(recurring).length > 0 ||
  asArray(categories).some((c) => !c.is_default) ||
  asArray(profiles).some((p) => !p.is_default);

export const readLocalTables = async () => {
  const [transactions, categories, recurring, profiles, activeProfileId] = await Promise.all([
    getJSON(KEYS.TRANSACTIONS, []),
    getJSON(KEYS.CATEGORIES, []),
    getJSON(KEYS.RECURRING, []),
    getJSON(KEYS.PROFILES, []),
    getJSON(KEYS.ACTIVE_PROFILE_ID, null),
  ]);
  return {
    transactions: asArray(transactions),
    categories: asArray(categories),
    recurring: asArray(recurring),
    profiles: asArray(profiles),
    activeProfileId: activeProfileId || null,
  };
};

// Pure: decides what the local tables and the upload queue should look like
// after adoption. No storage, no network — easy to unit test.
//
//  - The guest's default profile is merged into the account's default
//    profile (accounts must not end up with two defaults). Every row that
//    pointed at it is re-pointed.
//  - Any other guest profile survives as an extra profile of the account.
//  - Default categories are shared globals, so they are never uploaded.
export const buildAdoptionPlan = ({ local, cloudProfiles, userId }) => {
  const cloudDefault = cloudProfiles.find((p) => p.is_default) || cloudProfiles[0] || null;

  const idMap = new Map();
  const extraProfiles = [];
  for (const p of local.profiles) {
    if (p.is_default && cloudDefault) {
      idMap.set(p.id, cloudDefault.id);
    } else {
      // Guest profiles were created with user_id null; give them an owner
      // and make sure they can never compete for the "default" slot.
      extraProfiles.push({ ...p, user_id: userId, is_default: false });
    }
  }

  const remap = (profileId) => (profileId && idMap.has(profileId) ? idMap.get(profileId) : profileId);
  const rehome = (item) => ({ ...item, profile_id: remap(item.profile_id) });

  const transactions = local.transactions.map(rehome);
  const recurring = local.recurring.map(rehome);
  const defaultCategories = local.categories.filter((c) => c.is_default);
  const customCategories = local.categories.filter((c) => !c.is_default).map(rehome);

  return {
    profiles: [...cloudProfiles, ...extraProfiles],
    transactions,
    recurring,
    categories: [...defaultCategories, ...customCategories],
    activeProfileId: remap(local.activeProfileId),
    actions: [
      ...extraProfiles.map((data) => ({ type: 'upsert', table: 'profiles', data })),
      ...customCategories.map((data) => ({ type: 'upsert', table: 'categories', data })),
      ...recurring.map((data) => ({ type: 'upsert', table: 'recurring_transactions', data })),
      ...transactions.map((data) => ({ type: 'upsert', table: 'transactions', data })),
    ],
  };
};

// Adopt the on-device guest data into `userId`'s account, which already has
// `cloudProfiles` in the cloud (so wiping local data would lose the guest's
// work). Rewrites the local tables and queues the guest rows for upload.
export const adoptGuestData = async ({ userId, cloudProfiles }) => {
  const plan = buildAdoptionPlan({ local: await readLocalTables(), cloudProfiles, userId });

  // Queue first: if the app dies midway, the next login re-detects the same
  // guest data and queues the same ids again (uploads are upserts — safe).
  await queueActions(plan.actions);

  await Promise.all([
    setJSON(KEYS.PROFILES, plan.profiles),
    setJSON(KEYS.TRANSACTIONS, plan.transactions),
    setJSON(KEYS.CATEGORIES, plan.categories),
    setJSON(KEYS.RECURRING, plan.recurring),
    plan.activeProfileId ? setJSON(KEYS.ACTIVE_PROFILE_ID, plan.activeProfileId) : remove(KEYS.ACTIVE_PROFILE_ID),
    // The account already has settings in the cloud; the guest's defaults
    // must not overwrite them.
    remove(KEYS.SETTINGS),
  ]);

  // Everything worth uploading is queued above, so the first-boot "push
  // everything" pass in DataContext would only re-send the cloud's own rows.
  const pushed = (await getJSON(KEYS.CLOUD_PUSHED, {})) || {};
  pushed[userId] = true;
  await setJSON(KEYS.CLOUD_PUSHED, pushed);

  return plan;
};
