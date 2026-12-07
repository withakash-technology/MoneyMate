import React, { createContext, useContext, useEffect, useMemo, useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../AuthContext';
import { getDb } from '../../lib/db/expo';
import { createDataStore } from '../../lib/data/store';
import { computeMonthlyStats, computeMultiMonthStats } from '../../lib/data/stats';
import { getEngine, startAutoSync, syncSoon, syncNow } from '../../lib/sync';
import { maybeAlertBudget } from '../../lib/notifications';
import { maybeScan } from '../../lib/smsScan';
import { logError } from '../../lib/log';

const EMPTY = {
  transactions: [], categories: [], recurring: [], profiles: [], activeProfileId: null,
  settings: { currency: 'BDT', monthly_budget: 0, alert_threshold: 80, notifications_enabled: true },
};
const EMPTY_SYNC = { phase: 'idle', pending: 0, dead: 0, lastSyncAt: null, error: null, revision: 0 };

// Separate contexts per domain: a screen that only reads sync status does not
// re-render when a transaction changes, and vice versa.
const TransactionsCtx = createContext([]);
const CategoriesCtx = createContext([]);
const RecurringCtx = createContext([]);
const ProfilesCtx = createContext({ profiles: [], activeProfileId: null });
const SettingsCtx = createContext(EMPTY.settings);
const SyncCtx = createContext(EMPTY_SYNC);
const ActionsCtx = createContext(null);
const ReadyCtx = createContext(false);
const FeaturesCtx = createContext({ slices: {}, apis: {} });

// Keep the previous array when a reload brought nothing new, so unchanged
// slices don't re-render their consumers.
const RELOAD_COALESCE_MS = 40;

const sameRows = (a, b) => a.length === b.length && a.every((r, i) => r.id === b[i].id && r.updated_at === b[i].updated_at);
const keep = (prev, next) => (sameRows(prev, next) ? prev : next);

export const DataProvider = ({ children }) => {
  const { user, bootstrapping, restoring } = useAuth();
  const userId = user?.id || null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const [snap, setSnap] = useState(EMPTY);
  const [syncState, setSyncState] = useState(EMPTY_SYNC);
  const [ready, setReady] = useState(false);
  const [featureApis, setFeatureApis] = useState({});
  const storeRef = useRef(null);
  const revisionRef = useRef(0);

  const reload = useCallback(async () => {
    const store = storeRef.current;
    if (!store) return;
    const next = await store.snapshot();
    setSnap((prev) => ({
      ...next,
      transactions: keep(prev.transactions, next.transactions),
      categories: keep(prev.categories, next.categories),
      recurring: keep(prev.recurring, next.recurring),
      profiles: keep(prev.profiles, next.profiles),
      features: next.features || {},
    }));
  }, []);

  // Writes often come in bursts (recurring posts, a sync pulling many rows,
  // SMS import). Each one used to trigger a full snapshot; now a burst is
  // coalesced into one reload shortly after the last change.
  const reloadTimer = useRef(null);
  const scheduleReload = useCallback(() => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(() => {
      reloadTimer.current = null;
      reload().catch((e) => logError('DataProvider.reload', e));
    }, RELOAD_COALESCE_MS);
  }, [reload]);
  useEffect(() => () => clearTimeout(reloadTimer.current), []);

  // Open the database and seed once the login flow has settled (waiting for
  // `restoring` so we never seed from a half-cleared database mid-login).
  useEffect(() => {
    if (bootstrapping || restoring) return undefined;
    if (!userId) {
      storeRef.current = null;
      setFeatureApis({});
      setSnap(EMPTY);
      setReady(false);
      return undefined;
    }
    let cancelled = false;
    let stopAuto = null;
    let unsubEngine = null;
    let appSub = null;

    (async () => {
      try {
        const db = await getDb();
        const store = createDataStore({
          db,
          getUserId: () => userIdRef.current,
          onChange: (what) => { scheduleReload(); if (what !== 'init') syncSoon(); },
          onBudgetCheck: (args) => { maybeAlertBudget(args).catch((e) => logError('budgetAlert', e)); },
        });
        await store.init();
        if (cancelled) return;
        storeRef.current = store;
        setFeatureApis(store.features);
        await reload();
        setReady(true);

        const engine = await getEngine();
        setSyncState(engine.getState());
        unsubEngine = engine.subscribe((s) => {
          setSyncState(s);
          if (s.revision !== revisionRef.current) { revisionRef.current = s.revision; scheduleReload(); }
        });
        await engine.refreshState();
        stopAuto = startAutoSync();

        store.processRecurringDue().catch((e) => logError('recurring', e));
        appSub = AppState.addEventListener('change', (next) => {
          if (next === 'active') {
            store.processRecurringDue().catch((e) => logError('recurring', e));
            maybeScan(store.features.sms);
          }
        });
      } catch (e) {
        logError('DataProvider.init', e);
      }
    })();

    return () => {
      cancelled = true;
      if (stopAuto) stopAuto();
      if (unsubEngine) unsubEngine();
      if (appSub) appSub.remove();
    };
  }, [userId, bootstrapping, restoring, reload, scheduleReload]);

  const refresh = useCallback(async () => {
    await syncNow({ manual: true });
    await reload();
  }, [reload]);

  // Stable action functions: they read the store through the ref.
  const actions = useMemo(() => {
    const call = (name) => (...args) => {
      const store = storeRef.current;
      if (!store) throw new Error('Data is not ready yet');
      return store[name](...args);
    };
    return {
      addTransaction: call('addTransaction'), updateTransaction: call('updateTransaction'), deleteTransaction: call('deleteTransaction'),
      addCategory: call('addCategory'), updateCategory: call('updateCategory'), deleteCategory: call('deleteCategory'),
      addRecurring: call('addRecurring'), updateRecurring: call('updateRecurring'), deleteRecurring: call('deleteRecurring'),
      updateSettings: call('updateSettings'), addProfile: call('addProfile'), updateProfile: call('updateProfile'),
      deleteProfile: call('deleteProfile'), switchProfile: call('switchProfile'), processRecurringDue: call('processRecurringDue'),
      refresh,
    };
  }, [refresh]);

  const featuresValue = useMemo(() => ({ slices: snap.features || {}, apis: featureApis }), [snap.features, featureApis]);
  const profilesValue = useMemo(() => ({ profiles: snap.profiles, activeProfileId: snap.activeProfileId }), [snap.profiles, snap.activeProfileId]);

  return (
    <ReadyCtx.Provider value={ready}>
      <FeaturesCtx.Provider value={featuresValue}>
      <ActionsCtx.Provider value={actions}>
        <SyncCtx.Provider value={syncState}>
          <SettingsCtx.Provider value={snap.settings}>
            <ProfilesCtx.Provider value={profilesValue}>
              <RecurringCtx.Provider value={snap.recurring}>
                <CategoriesCtx.Provider value={snap.categories}>
                  <TransactionsCtx.Provider value={snap.transactions}>{children}</TransactionsCtx.Provider>
                </CategoriesCtx.Provider>
              </RecurringCtx.Provider>
            </ProfilesCtx.Provider>
          </SettingsCtx.Provider>
        </SyncCtx.Provider>
      </ActionsCtx.Provider>
      </FeaturesCtx.Provider>
    </ReadyCtx.Provider>
  );
};

// ---- narrow hooks (prefer these in new code)
export const useSyncState = () => useContext(SyncCtx);
export const useDataReady = () => useContext(ReadyCtx);
export const useDataActions = () => useContext(ActionsCtx);
// A feature module's snapshot slice and api: const { data, api } = useFeature('wallets').
export const useFeature = (name) => {
  const { slices, apis } = useContext(FeaturesCtx);
  return { data: slices[name], api: apis[name] };
};

// ---- compatibility facade: the API every screen already uses, now scoped to
// the active profile and backed by SQLite.
export const useData = () => {
  const allTx = useContext(TransactionsCtx);
  const allCat = useContext(CategoriesCtx);
  const allRec = useContext(RecurringCtx);
  const { profiles, activeProfileId } = useContext(ProfilesCtx);
  const rawSettings = useContext(SettingsCtx);
  const sync = useContext(SyncCtx);
  const actions = useContext(ActionsCtx);
  const hydrated = useContext(ReadyCtx);

  const transactions = useMemo(
    () => (activeProfileId ? allTx.filter((t) => !t.profile_id || t.profile_id === activeProfileId) : allTx),
    [allTx, activeProfileId]
  );
  const categories = useMemo(
    () => (activeProfileId ? allCat.filter((c) => c.is_default || !c.profile_id || c.profile_id === activeProfileId) : allCat),
    [allCat, activeProfileId]
  );
  const recurring = useMemo(
    () => (activeProfileId ? allRec.filter((r) => !r.profile_id || r.profile_id === activeProfileId) : allRec),
    [allRec, activeProfileId]
  );
  const activeProfile = useMemo(() => profiles.find((p) => p.id === activeProfileId) || null, [profiles, activeProfileId]);
  const settings = useMemo(() => ({
    ...rawSettings,
    // Budget and threshold live on the active profile.
    monthly_budget: activeProfile?.monthly_budget ?? 0,
    alert_threshold: activeProfile?.alert_threshold ?? 80,
  }), [rawSettings, activeProfile]);

  const getMonthlyStats = useCallback((month) => computeMonthlyStats(transactions, categories, month), [transactions, categories]);
  const getMultiMonthStats = useCallback((months, ref) => computeMultiMonthStats(transactions, months, ref), [transactions]);
  const syncStatus = useMemo(() => ({
    phase: sync.phase === 'syncing' ? 'syncing' : 'idle',
    queue: sync.pending,
    online: sync.phase !== 'offline',
    lastSync: sync.lastSyncAt,
  }), [sync]);

  // Budget and alert threshold live on the active profile.
  const updateBudget = useCallback((monthlyLimit, alertThreshold) => {
    if (!activeProfileId) return null;
    const patch = {};
    if (monthlyLimit !== undefined) patch.monthly_budget = monthlyLimit;
    if (alertThreshold !== undefined) patch.alert_threshold = Number(alertThreshold) || 80;
    return actions.updateProfile(activeProfileId, patch);
  }, [actions, activeProfileId]);

  return {
    updateBudget,
    hydrated, transactions, categories, recurring, settings, syncStatus,
    profiles, activeProfileId, activeProfile,
    getMonthlyStats, getMultiMonthStats,
    ...actions,
  };
};
