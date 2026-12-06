import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { KEYS, getJSON, setJSON, updateJSON } from '../lib/storage';
import { queueAction, queueActions, subscribeSync, getQueueSize, getLastSync, fullSync, getIsOnline } from '../lib/syncManager';
import { uuid } from '../utils/uuid';
import { DEFAULT_CATEGORIES } from '../constants/defaultCategories';
import { monthRange, isSameDay, format, safeParse } from '../utils/date';
import { computeDueRecurring, nextFutureDue } from '../lib/recurring';
import { maybeAlertBudget } from '../lib/notifications';
import { useAuth } from './AuthContext';

const DataContext = createContext(null);

const DEFAULT_SETTINGS = {
  currency: 'BDT',
  monthly_budget: 0,
  alert_threshold: 80,
  notifications_enabled: true,
  name: null,
  birth_date: null,
  mobile_number: null,
  updated_at: new Date().toISOString(),
};

const nowISO = () => new Date().toISOString();

const DEFAULT_PROFILE = (userId) => ({
  id: uuid(),
  user_id: userId || null,
  name: 'Personal',
  icon: 'person-circle-outline',
  color: '#7F5AF0',
  monthly_budget: 0,
  alert_threshold: 80,
  is_default: true,
  // 'salary' = full income + expense + budget view (legacy default).
  // 'expense_only' = simplified mode for users who just want to track
  // what they spend each month — no income, no net balance.
  mode: 'salary',
  created_at: nowISO(),
  updated_at: nowISO(),
});

// Pick which profile is active: the stored choice if it still exists, else
// the default profile, else the first one.
const resolveActiveProfileId = (profiles, storedId) => {
  if (storedId && profiles.find((p) => p.id === storedId)) return storedId;
  return profiles.find((p) => p.is_default)?.id || profiles[0]?.id || null;
};

// DataContext design: AsyncStorage is the source of truth and React state is
// a mirror of it. Every change is an atomic read-modify-write on storage
// (updateJSON) and then publishes the result to state. Nothing computes
// "next" from a render-time closure any more, which is what used to let a
// background sync (or a second quick edit) be overwritten by stale data.
export const DataProvider = ({ children }) => {
  const { isAuthenticated, user, bootstrapping, restoring } = useAuth();
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [recurring, setRecurring] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [profiles, setProfiles] = useState([]);
  const [activeProfileId, setActiveProfileIdState] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  const [syncStatus, setSyncStatus] = useState({ phase: 'idle', queue: 0, online: true, lastSync: null });
  const initOnceRef = useRef(null);

  // Latest values for callbacks that must not go stale (and so can stay
  // referentially stable instead of being re-created on every data change).
  const profilesRef = useRef([]);
  const activeProfileIdRef = useRef(null);
  const settingsRef = useRef(DEFAULT_SETTINGS);
  const canSyncRef = useRef(false);
  const userIdRef = useRef(null);
  canSyncRef.current = isAuthenticated;
  userIdRef.current = user?.id || null;

  const applyProfiles = useCallback((next) => {
    profilesRef.current = next;
    setProfiles(next);
  }, []);
  const applySettings = useCallback((next) => {
    settingsRef.current = next;
    setSettings(next);
  }, []);
  const applyActiveProfileId = useCallback((id) => {
    activeProfileIdRef.current = id;
    setActiveProfileIdState(id);
  }, []);

  // Queue a change for the cloud (only meaningful while signed in).
  const enqueue = useCallback((type, table, data) => {
    if (canSyncRef.current) queueAction(type, table, data);
  }, []);

  const mutateTransactions = useCallback(async (updater) => {
    const next = await updateJSON(KEYS.TRANSACTIONS, [], updater);
    setTransactions(next);
    return next;
  }, []);
  const mutateCategories = useCallback(async (updater) => {
    const next = await updateJSON(KEYS.CATEGORIES, [], updater);
    setCategories(next);
    return next;
  }, []);
  const mutateRecurring = useCallback(async (updater) => {
    const next = await updateJSON(KEYS.RECURRING, [], updater);
    setRecurring(next);
    return next;
  }, []);
  const mutateProfiles = useCallback(async (updater) => {
    const next = await updateJSON(KEYS.PROFILES, [], updater);
    applyProfiles(next);
    return next;
  }, [applyProfiles]);

  const persistActiveProfileId = useCallback(async (id) => {
    applyActiveProfileId(id);
    if (id) await setJSON(KEYS.ACTIVE_PROFILE_ID, id);
  }, [applyActiveProfileId]);

  // Re-read everything from storage into state (after a background pull, a
  // manual refresh). Never seeds or uploads — that's hydration's job.
  const reloadFromStorage = useCallback(async () => {
    const [tx, cat, rec, set, profs, activeStored] = await Promise.all([
      getJSON(KEYS.TRANSACTIONS, []),
      getJSON(KEYS.CATEGORIES, []),
      getJSON(KEYS.RECURRING, []),
      getJSON(KEYS.SETTINGS, null),
      getJSON(KEYS.PROFILES, []),
      getJSON(KEYS.ACTIVE_PROFILE_ID, null),
    ]);
    const profileList = profs || [];
    const activeId = resolveActiveProfileId(profileList, activeStored);
    setTransactions(tx || []);
    setCategories(cat || []);
    setRecurring(rec || []);
    if (set) applySettings(set);
    applyProfiles(profileList);
    applyActiveProfileId(activeId);
    if (activeId && activeId !== activeStored) await setJSON(KEYS.ACTIVE_PROFILE_ID, activeId);
  }, [applyProfiles, applySettings, applyActiveProfileId]);

  // Single hydrate-and-sync effect: read local data, seed defaults if empty,
  // then push to cloud. Waits for `restoring` so we never read AsyncStorage
  // mid-login (cleared local + cloud not yet pulled = false-empty seed).
  useEffect(() => {
    if (bootstrapping || restoring) return;
    let mounted = true;
    (async () => {
      const hasOwner = !!user?.id;

      // Seed default category set with stable UUIDs (these match cloud globals
      // and are read-only). Only when an owner exists.
      if (hasOwner) {
        await updateJSON(KEYS.CATEGORIES, [], (cur) =>
          cur.length > 0
            ? cur
            : DEFAULT_CATEGORIES.map((c) => ({ ...c, created_at: nowISO(), updated_at: nowISO() }))
        );
        // Seed default profile if none yet.
        await updateJSON(KEYS.PROFILES, [], (cur) => (cur.length > 0 ? cur : [DEFAULT_PROFILE(user.id)]));
      }

      const [tx, cat, rec, set, qs, ls, online, pushedMap, profs, activeStored] = await Promise.all([
        getJSON(KEYS.TRANSACTIONS, []),
        getJSON(KEYS.CATEGORIES, []),
        getJSON(KEYS.RECURRING, []),
        getJSON(KEYS.SETTINGS, null),
        getQueueSize(),
        getLastSync(),
        getIsOnline(),
        getJSON(KEYS.CLOUD_PUSHED, {}),
        getJSON(KEYS.PROFILES, []),
        getJSON(KEYS.ACTIVE_PROFILE_ID, null),
      ]);
      const profileList = profs || [];
      const activeId = resolveActiveProfileId(profileList, activeStored);
      if (activeId && activeId !== activeStored) await setJSON(KEYS.ACTIVE_PROFILE_ID, activeId);

      if (!mounted) return;
      setTransactions(tx || []);
      setCategories(cat || []);
      setRecurring(rec || []);
      applySettings(set || DEFAULT_SETTINGS);
      applyProfiles(profileList);
      applyActiveProfileId(activeId);
      setSyncStatus((s) => ({ ...s, queue: qs, lastSync: ls, online }));
      setHydrated(true);

      // Push everything to cloud ONCE per user, on the first authed boot.
      //
      // Previously this block ran on every boot and re-upserted every
      // profile / category / recurring / settings row, even when nothing
      // had changed. Each boot added ~20-30 items to the sync queue and
      // the UI flashed "pending" for a few seconds while processSyncQueue
      // re-pushed them as no-ops. The CLOUD_PUSHED[user.id] flag now
      // gates the whole block — subsequent changes ride out through
      // individual queueAction calls in addTransaction/updateCategory/etc.
      // which is the correct dirty-tracking model.
      if (user?.id && !(pushedMap || {})[user.id]) {
        const actions = [];
        // Profiles must sync first (FK dependency).
        for (const p of profileList) actions.push({ type: 'upsert', table: 'profiles', data: p });
        // Skip is_default cats — they're shared globals (user_id NULL) in cloud.
        for (const c of cat || []) {
          if (c.is_default) continue;
          actions.push({ type: 'upsert', table: 'categories', data: c });
        }
        for (const r of rec || []) actions.push({ type: 'upsert', table: 'recurring_transactions', data: r });
        if (set) actions.push({ type: 'upsert', table: 'user_settings', data: set });
        for (const t of tx || []) actions.push({ type: 'upsert', table: 'transactions', data: t });
        await queueActions(actions);
        await updateJSON(KEYS.CLOUD_PUSHED, {}, (cur) => ({ ...cur, [user.id]: true }));
      }
    })();
    return () => { mounted = false; };
  }, [user?.id, bootstrapping, restoring, applyProfiles, applySettings, applyActiveProfileId]);

  useEffect(() => {
    const unsub = subscribeSync(async (event, payload) => {
      const queue = await getQueueSize();
      const lastSync = await getLastSync();
      const online = await getIsOnline();
      let phase = 'idle';
      if (event === 'start') phase = 'syncing';
      if (event === 'pull_start') phase = 'syncing';
      if (event === 'done' || event === 'pull_done') phase = 'idle';
      setSyncStatus({ phase, queue, lastSync, online });
      // A background pull merged new cloud rows into storage — show them
      // without waiting for the user to pull-to-refresh.
      if (event === 'pull_done' && payload?.changed) {
        reloadFromStorage().catch(() => {});
      }
    });
    return () => unsub();
  }, [reloadFromStorage]);

  // ---------- Transactions ----------
  const addTransaction = useCallback(
    async (input) => {
      // We collapsed `date` (user-pickable) and `created_at` (audit) into
      // a single `created_at` field. The picker writes through to
      // created_at directly so back-dating still works, just without the
      // redundant column.
      const item = {
        id: uuid(),
        type: input.type,
        amount: Number(input.amount),
        title: input.title || '',
        note: input.note || null,
        category_id: input.category_id || null,
        profile_id: input.profile_id || activeProfileIdRef.current || null,
        recurring_id: input.recurring_id || null,
        created_at: input.created_at || input.date || nowISO(),
        updated_at: nowISO(),
      };
      const next = await mutateTransactions((cur) => [item, ...cur]);
      enqueue('insert', 'transactions', item);
      // Budget alert (uses ACTIVE profile's budget)
      try {
        const activeId = activeProfileIdRef.current;
        const activeProfile = profilesRef.current.find((p) => p.id === activeId);
        const { start, end } = monthRange(new Date());
        const monthExpense = next
          .filter((t) =>
            t.type === 'expense' &&
            (!t.profile_id || t.profile_id === activeId) &&
            safeParse(t.created_at || t.date) >= start && safeParse(t.created_at || t.date) <= end
          )
          .reduce((s, t) => s + Number(t.amount), 0);
        if (settingsRef.current.notifications_enabled !== false && activeProfile) {
          maybeAlertBudget({
            monthExpense,
            budget: activeProfile.monthly_budget,
            alertThreshold: activeProfile.alert_threshold,
          }).catch(() => {});
        }
      } catch {}
      return item;
    },
    [mutateTransactions, enqueue]
  );

  const updateTransaction = useCallback(
    async (id, patch) => {
      let updated;
      await mutateTransactions((cur) =>
        cur.map((t) => {
          if (t.id !== id) return t;
          updated = { ...t, ...patch, amount: patch.amount !== undefined ? Number(patch.amount) : t.amount, updated_at: nowISO() };
          return updated;
        })
      );
      if (updated) enqueue('update', 'transactions', updated);
      return updated;
    },
    [mutateTransactions, enqueue]
  );

  const deleteTransaction = useCallback(
    async (id) => {
      await mutateTransactions((cur) => cur.filter((t) => t.id !== id));
      enqueue('delete', 'transactions', { id });
    },
    [mutateTransactions, enqueue]
  );

  // ---------- Categories ----------
  const addCategory = useCallback(
    async (input) => {
      const item = {
        id: uuid(),
        name: input.name,
        icon: input.icon || 'pricetag-outline',
        color: input.color || '#7F5AF0',
        type: input.type || 'expense',
        is_default: false,
        profile_id: input.profile_id || activeProfileIdRef.current || null,
        created_at: nowISO(),
        updated_at: nowISO(),
      };
      await mutateCategories((cur) => [item, ...cur]);
      enqueue('insert', 'categories', item);
      return item;
    },
    [mutateCategories, enqueue]
  );

  const updateCategory = useCallback(
    async (id, patch) => {
      let result;
      await mutateCategories((cur) =>
        cur.map((c) => {
          if (c.id !== id) return c;
          // Defaults are shared globals — never modify, never push to cloud.
          if (c.is_default) {
            result = c;
            return c;
          }
          result = { ...c, ...patch, updated_at: nowISO() };
          return result;
        })
      );
      if (result && !result.is_default) enqueue('update', 'categories', result);
      return result;
    },
    [mutateCategories, enqueue]
  );

  const deleteCategory = useCallback(
    async (id) => {
      let removed = false;
      await mutateCategories((cur) => {
        const target = cur.find((c) => c.id === id);
        // Defaults are shared globals — cannot be deleted by an end user.
        if (!target || target.is_default) return cur;
        removed = true;
        return cur.filter((c) => c.id !== id);
      });
      if (removed) enqueue('delete', 'categories', { id });
    },
    [mutateCategories, enqueue]
  );

  // ---------- Recurring ----------
  const addRecurring = useCallback(
    async (input) => {
      const item = {
        id: uuid(),
        type: input.type,
        amount: Number(input.amount),
        title: input.title || '',
        note: input.note || null,
        category_id: input.category_id || null,
        profile_id: input.profile_id || activeProfileIdRef.current || null,
        frequency: input.frequency || 'monthly',
        start_date: input.start_date || nowISO(),
        next_due_date: input.next_due_date || input.start_date || nowISO(),
        end_date: input.end_date || null,
        is_active: input.is_active !== false,
        created_at: nowISO(),
        updated_at: nowISO(),
      };
      await mutateRecurring((cur) => [item, ...cur]);
      enqueue('insert', 'recurring_transactions', item);
      return item;
    },
    [mutateRecurring, enqueue]
  );

  const updateRecurring = useCallback(
    async (id, patch) => {
      let updated;
      await mutateRecurring((cur) =>
        cur.map((r) => {
          if (r.id !== id) return r;
          updated = { ...r, ...patch, updated_at: nowISO() };
          // Switching a paused rule back on: don't back-fill the pause.
          if (patch.is_active === true && !r.is_active) {
            updated.next_due_date = nextFutureDue(updated).toISOString();
          }
          return updated;
        })
      );
      if (updated) enqueue('update', 'recurring_transactions', updated);
      return updated;
    },
    [mutateRecurring, enqueue]
  );

  const deleteRecurring = useCallback(
    async (id) => {
      await mutateRecurring((cur) => cur.filter((r) => r.id !== id));
      enqueue('delete', 'recurring_transactions', { id });
    },
    [mutateRecurring, enqueue]
  );

  // ---------- Settings ----------
  const updateSettings = useCallback(
    async (patch) => {
      const next = await updateJSON(KEYS.SETTINGS, null, (cur) => ({
        ...(cur || DEFAULT_SETTINGS),
        ...patch,
        updated_at: nowISO(),
      }));
      applySettings(next);
      enqueue('upsert', 'user_settings', next);
      return next;
    },
    [applySettings, enqueue]
  );

  // ---------- Profiles ----------
  const addProfile = useCallback(
    async (input) => {
      const item = {
        id: uuid(),
        user_id: userIdRef.current,
        name: input.name?.trim() || 'Untitled',
        icon: input.icon || 'person-circle-outline',
        color: input.color || '#7F5AF0',
        monthly_budget: Number(input.monthly_budget) || 0,
        alert_threshold: Number(input.alert_threshold) || 80,
        is_default: false,
        // Without this the mode picked in the editor was silently dropped
        // and every new profile came out as 'salary'.
        mode: input.mode === 'expense_only' ? 'expense_only' : 'salary',
        created_at: nowISO(),
        updated_at: nowISO(),
      };
      await mutateProfiles((cur) => [...cur, item]);
      enqueue('insert', 'profiles', item);
      return item;
    },
    [mutateProfiles, enqueue]
  );

  const updateProfile = useCallback(
    async (id, patch) => {
      let updated;
      await mutateProfiles((cur) =>
        cur.map((p) => {
          if (p.id !== id) return p;
          updated = { ...p, ...patch, updated_at: nowISO() };
          return updated;
        })
      );
      if (updated) enqueue('update', 'profiles', updated);
      return updated;
    },
    [mutateProfiles, enqueue]
  );

  const deleteProfile = useCallback(
    async (id) => {
      const current = profilesRef.current;
      // Don't allow deleting the last profile or the default one.
      if (current.length <= 1) return false;
      const target = current.find((p) => p.id === id);
      if (!target || target.is_default) return false;

      // Cascade-delete this profile's local data so it doesn't linger.
      await mutateTransactions((cur) => cur.filter((t) => t.profile_id !== id));
      await mutateCategories((cur) => cur.filter((c) => c.profile_id !== id));
      await mutateRecurring((cur) => cur.filter((r) => r.profile_id !== id));
      const next = await mutateProfiles((cur) => cur.filter((p) => p.id !== id));
      // Cloud cascade is handled server-side via ON DELETE CASCADE on profile_id FKs.
      enqueue('delete', 'profiles', { id });
      // If the active profile was just deleted, switch to default.
      if (activeProfileIdRef.current === id) {
        await persistActiveProfileId(next.find((p) => p.is_default)?.id || next[0]?.id || null);
      }
      return true;
    },
    [mutateTransactions, mutateCategories, mutateRecurring, mutateProfiles, enqueue, persistActiveProfileId]
  );

  const switchProfile = useCallback(
    async (id) => {
      // Reads the ref, not render-time state: right after addProfile() the
      // new profile is in the ref but this closure's `profiles` is stale, so
      // "create then switch to it" used to silently do nothing.
      if (!profilesRef.current.find((p) => p.id === id)) return;
      await persistActiveProfileId(id);
    },
    [persistActiveProfileId]
  );

  // Backwards-compat: updateBudget now writes to the active profile's budget.
  const updateBudget = useCallback(
    async (monthlyLimit, alertThreshold) => {
      const activeId = activeProfileIdRef.current;
      if (!activeId) return null;
      const patch = {};
      if (monthlyLimit !== undefined) patch.monthly_budget = Number(monthlyLimit) || 0;
      if (alertThreshold !== undefined) patch.alert_threshold = Number(alertThreshold) || 80;
      return updateProfile(activeId, patch);
    },
    [updateProfile]
  );

  // ---------- Recurring processor ----------
  const processRecurringDue = useCallback(async () => {
    const today = new Date();
    const lastRun = await getJSON(KEYS.RECURRING_LAST_RUN, null);
    if (lastRun) {
      const last = safeParse(lastRun);
      if (isSameDay(last, today)) return { added: 0 };
    }
    const recurringList = (await getJSON(KEYS.RECURRING, [])) || [];
    const { created, updated } = computeDueRecurring(recurringList, today);
    if (created.length === 0 && updated.length === 0) {
      await setJSON(KEYS.RECURRING_LAST_RUN, today.toISOString());
      return { added: 0 };
    }
    await mutateTransactions((cur) => [...created, ...cur]);
    if (updated.length) {
      const map = new Map(updated.map((u) => [u.id, u]));
      await mutateRecurring((cur) => cur.map((r) => (map.has(r.id) ? map.get(r.id) : r)));
      for (const r of updated) enqueue('update', 'recurring_transactions', r);
    }
    for (const t of created) enqueue('insert', 'transactions', t);
    await setJSON(KEYS.RECURRING_LAST_RUN, today.toISOString());
    return { added: created.length };
  }, [mutateTransactions, mutateRecurring, enqueue]);

  // Process recurring once per signed-in user after hydration — keyed by user
  // so logging into another account in the same session isn't skipped — and
  // again whenever the app returns to the foreground (a phone left open past
  // midnight would otherwise wait until the next cold start). The same-day
  // guard inside processRecurringDue makes the extra calls cheap.
  useEffect(() => {
    if (!hydrated || !user?.id) return;
    if (initOnceRef.current !== user.id) {
      initOnceRef.current = user.id;
      processRecurringDue().catch(() => {});
    }
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') processRecurringDue().catch(() => {});
    });
    return () => sub.remove();
  }, [hydrated, user?.id, processRecurringDue]);

  // ---------- Profile-scoped views ----------
  // The whole app should "see" only the active profile's data. CRUD methods
  // still operate on the full lists internally; consumers only get filtered.
  const scopedTransactions = useMemo(() => {
    if (!activeProfileId) return transactions;
    return transactions.filter((t) => !t.profile_id || t.profile_id === activeProfileId);
  }, [transactions, activeProfileId]);

  const scopedCategories = useMemo(() => {
    if (!activeProfileId) return categories;
    // Show globals (defaults) + cats belonging to this profile (or unscoped legacy).
    return categories.filter((c) => c.is_default || !c.profile_id || c.profile_id === activeProfileId);
  }, [categories, activeProfileId]);

  const scopedRecurring = useMemo(() => {
    if (!activeProfileId) return recurring;
    return recurring.filter((r) => !r.profile_id || r.profile_id === activeProfileId);
  }, [recurring, activeProfileId]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || null,
    [profiles, activeProfileId]
  );

  // ---------- Stats ----------
  const getMonthlyStats = useCallback(
    (month = new Date()) => {
      const { start, end } = monthRange(month);
      const inMonth = scopedTransactions.filter((t) => {
        const d = safeParse(t.created_at || t.date);
        return d >= start && d <= end;
      });
      const income = inMonth.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
      const expense = inMonth.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
      const byCategoryMap = new Map();
      for (const t of inMonth) {
        if (t.type !== 'expense') continue;
        const key = t.category_id || 'uncategorized';
        const prev = byCategoryMap.get(key) || 0;
        byCategoryMap.set(key, prev + Number(t.amount));
      }
      const byCategory = Array.from(byCategoryMap.entries()).map(([category_id, amount]) => {
        const cat = scopedCategories.find((c) => c.id === category_id);
        return {
          category_id,
          name: cat?.name || 'Uncategorized',
          color: cat?.color || '#6B7280',
          icon: cat?.icon || 'pricetag-outline',
          amount,
        };
      }).sort((a, b) => b.amount - a.amount);

      // daily trend
      const days = end.getDate();
      const dailyTrend = [];
      for (let i = 1; i <= days; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), i);
        const total = inMonth
          .filter((t) => t.type === 'expense' && safeParse(t.created_at || t.date).getDate() === i)
          .reduce((s, t) => s + Number(t.amount), 0);
        dailyTrend.push({ day: i, label: format(d, 'd'), value: total });
      }

      return { income, expense, net: income - expense, byCategory, dailyTrend, count: inMonth.length };
    },
    [scopedTransactions, scopedCategories]
  );

  const getMultiMonthStats = useCallback(
    (months = 6, ref = new Date()) => {
      const result = [];
      for (let i = months - 1; i >= 0; i--) {
        const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
        const { start, end } = monthRange(d);
        const inMonth = scopedTransactions.filter((t) => {
          const dt = safeParse(t.created_at || t.date);
          return dt >= start && dt <= end;
        });
        const income = inMonth.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
        const expense = inMonth.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
        result.push({ month: d, label: format(d, 'MMM'), income, expense });
      }
      return result;
    },
    [scopedTransactions]
  );

  const refresh = useCallback(async () => {
    await fullSync();
    await reloadFromStorage();
  }, [reloadFromStorage]);

  const value = useMemo(
    () => ({
      hydrated,
      // PUBLIC views — already filtered to active profile.
      transactions: scopedTransactions,
      categories: scopedCategories,
      recurring: scopedRecurring,
      // Settings remain user-level (currency, name, mobile, birth, notifications).
      // Budget/threshold now live on the active profile.
      settings: {
        ...settings,
        // Backwards-compat: expose the active profile's budget on settings so
        // existing screens that read settings.monthly_budget keep working.
        monthly_budget: activeProfile?.monthly_budget ?? 0,
        alert_threshold: activeProfile?.alert_threshold ?? 80,
      },
      syncStatus,
      // Profile-related
      profiles,
      activeProfileId,
      activeProfile,
      addProfile,
      updateProfile,
      deleteProfile,
      switchProfile,
      // CRUD
      addTransaction,
      updateTransaction,
      deleteTransaction,
      addCategory,
      updateCategory,
      deleteCategory,
      addRecurring,
      updateRecurring,
      deleteRecurring,
      updateSettings,
      updateBudget,
      processRecurringDue,
      getMonthlyStats,
      getMultiMonthStats,
      refresh,
    }),
    [
      hydrated,
      scopedTransactions,
      scopedCategories,
      scopedRecurring,
      settings,
      profiles,
      activeProfileId,
      activeProfile,
      syncStatus,
      addProfile,
      updateProfile,
      deleteProfile,
      switchProfile,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      addCategory,
      updateCategory,
      deleteCategory,
      addRecurring,
      updateRecurring,
      deleteRecurring,
      updateSettings,
      updateBudget,
      processRecurringDue,
      getMonthlyStats,
      getMultiMonthStats,
      refresh,
    ]
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

export const useData = () => {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
};
