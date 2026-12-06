import { uuid, uuidFrom } from '../../utils/uuid';
import { DEFAULT_CATEGORIES } from '../../constants/defaultCategories';
import { parseAmountInput } from '../money';
import { saveRow, removeRow } from '../db/write';
import { upsertRow } from '../db/tables';
import { getMeta, setMeta } from '../db/schema';
import { computeDueRecurring, nextFutureDue } from '../recurring';
import { monthRange, isSameDay, safeParse } from '../../utils/date';
import { FEATURES } from './features';

const nowISO = () => new Date().toISOString();

const DEFAULT_SETTINGS = {
  currency: 'BDT', monthly_budget_minor: 0, alert_threshold: 80,
  name: null, birth_date: null, mobile_number: null,
};

// Row -> object the screens use. `amount` / `monthly_budget` are the major-unit
// display numbers derived from the integer truth (`*_minor`).
const bool = (v) => v === true || v === 1;
export const toTx = (r) => ({ ...r, amount: r.amount_minor / 100 });
export const toRecurring = (r) => ({ ...r, is_active: bool(r.is_active), auto_post: r.auto_post == null ? true : bool(r.auto_post), amount: r.amount_minor / 100 });
export const toProfile = (r) => ({ ...r, is_default: bool(r.is_default), monthly_budget: r.monthly_budget_minor / 100 });
export const toCategory = (r) => ({ ...r, is_default: bool(r.is_default) });

const minorFrom = (input) => {
  if (input.amount_minor != null) return Math.round(Number(input.amount_minor));
  const m = parseAmountInput(input.amount == null ? '' : String(input.amount));
  if (m == null) throw new Error('Invalid amount');
  return m;
};
const budgetMinor = (v) => (v === undefined ? undefined : parseAmountInput(String(v ?? '')) ?? 0);

// All data logic, with no React: every mutation is one atomic SQLite
// transaction (row + outbox entry) and then calls onChange so the UI reloads.
export const createDataStore = ({ db, getUserId, onChange = () => {}, onBudgetCheck = () => {} }) => {
  const owner = () => getUserId() || null;
  const withOwner = (row) => ({ ...row, user_id: row.user_id ?? owner() });
  const changed = (what) => { try { onChange(what); } catch { /* UI listener errors must not break a write */ } };

  const activeProfileId = async () => getMeta(db, 'active_profile_id', null);

  // Feature modules (wallets, debts, ...) register in ./features. Each gets the
  // same helpers and contributes a snapshot slice plus an api object.
  const featureCtx = { db, getUserId: owner, withOwner, nowISO, changed, activeProfileId };
  const features = FEATURES.map((f) => ({ name: f.name, ...f.create(featureCtx) }));

  const snapshot = async () => {
    const [tx, cat, rec, prof, settingsRow, active, notif] = await Promise.all([
      db.all('SELECT * FROM transactions ORDER BY created_at DESC'),
      db.all('SELECT * FROM categories'),
      db.all('SELECT * FROM recurring_transactions'),
      db.all('SELECT * FROM profiles ORDER BY created_at'),
      db.get('SELECT * FROM user_settings LIMIT 1'),
      activeProfileId(),
      getMeta(db, 'notifications_enabled', true),
    ]);
    const profiles = prof.map(toProfile);
    const activeId = profiles.find((p) => p.id === active)?.id
      || profiles.find((p) => p.is_default)?.id || profiles[0]?.id || null;
    const s = settingsRow || DEFAULT_SETTINGS;
    const featureSlices = {};
    for (const f of features) featureSlices[f.name] = await f.snapshot();
    return {
      features: featureSlices,
      transactions: tx.map(toTx),
      categories: cat.map(toCategory),
      recurring: rec.map(toRecurring),
      profiles,
      activeProfileId: activeId,
      settings: { ...s, monthly_budget: (s.monthly_budget_minor || 0) / 100, notifications_enabled: notif !== false },
    };
  };

  // Seed once per install/account. Defaults are local-only (shared in the
  // cloud); the default profile gets a DETERMINISTIC id so two devices that
  // both seed it offline end up with one row, not two.
  const init = async () => {
    const { n } = await db.get('SELECT COUNT(*) AS n FROM categories WHERE is_default = 1');
    if (n === 0) {
      for (const c of DEFAULT_CATEGORIES) {
        await upsertRow(db, 'categories', { ...c, user_id: null, profile_id: null, created_at: nowISO(), updated_at: nowISO(), server_seq: null });
      }
    }
    const { p } = await db.get('SELECT COUNT(*) AS p FROM profiles');
    if (p === 0 && owner()) {
      await saveRow(db, 'profiles', {
        id: uuidFrom(`${owner()}:default-profile`), user_id: owner(), name: 'Personal', icon: 'person-circle-outline',
        color: '#F32716', monthly_budget_minor: 0, alert_threshold: 80, is_default: 1, mode: 'salary',
        created_at: nowISO(), updated_at: nowISO(),
      });
    }
    for (const f of features) if (f.init) await f.init();
    changed('init');
  };

  // ---- transactions
  const addTransaction = async (input) => {
    const active = await activeProfileId();
    const item = withOwner({
      id: uuid(), type: input.type, amount_minor: minorFrom(input), title: input.title || '', note: input.note || null,
      category_id: input.category_id || null, profile_id: input.profile_id || active || null, recurring_id: input.recurring_id || null,
      wallet_id: input.wallet_id || null, to_wallet_id: input.to_wallet_id || null, source_ref: input.source_ref || null,
      created_at: input.created_at || input.date || nowISO(), updated_at: nowISO(),
    });
    await saveRow(db, 'transactions', item);
    changed('transactions');
    try {
      const snap = await snapshot();
      const profile = snap.profiles.find((p) => p.id === snap.activeProfileId);
      if (snap.settings.notifications_enabled && profile) {
        const { start, end } = monthRange(new Date());
        const monthExpense = snap.transactions
          .filter((t) => t.type === 'expense' && (!t.profile_id || t.profile_id === profile.id) && safeParse(t.created_at) >= start && safeParse(t.created_at) <= end)
          .reduce((s, t) => s + t.amount_minor, 0) / 100;
        onBudgetCheck({ monthExpense, budget: profile.monthly_budget, alertThreshold: profile.alert_threshold });
      }
    } catch { /* an alert must never fail a save */ }
    return toTx(item);
  };

  const updateTransaction = async (id, patch) => {
    const cur = await db.get('SELECT * FROM transactions WHERE id = ?', [id]);
    if (!cur) return undefined;
    const { amount, amount_minor, ...rest } = patch;
    const next = { ...cur, ...rest, updated_at: nowISO() };
    if (amount !== undefined || amount_minor !== undefined) next.amount_minor = minorFrom({ amount, amount_minor });
    await saveRow(db, 'transactions', next);
    changed('transactions');
    return toTx(next);
  };

  const deleteTransaction = async (id) => { await removeRow(db, 'transactions', id); changed('transactions'); };

  // ---- categories (defaults are shared and read-only)
  const addCategory = async (input) => {
    const item = withOwner({
      id: uuid(), name: input.name, icon: input.icon || 'pricetag-outline', color: input.color || '#F32716', type: input.type || 'expense',
      is_default: 0, profile_id: input.profile_id || (await activeProfileId()) || null, created_at: nowISO(), updated_at: nowISO(),
    });
    await saveRow(db, 'categories', item);
    changed('categories');
    return toCategory(item);
  };

  const updateCategory = async (id, patch) => {
    const cur = await db.get('SELECT * FROM categories WHERE id = ?', [id]);
    if (!cur) return undefined;
    if (bool(cur.is_default)) return toCategory(cur);
    const { is_default, user_id, ...rest } = patch;
    const next = { ...cur, ...rest, updated_at: nowISO() };
    await saveRow(db, 'categories', next);
    changed('categories');
    return toCategory(next);
  };

  const deleteCategory = async (id) => {
    const cur = await db.get('SELECT * FROM categories WHERE id = ?', [id]);
    if (!cur || bool(cur.is_default)) return;
    await removeRow(db, 'categories', id);
    changed('categories');
  };

  // ---- recurring
  const addRecurring = async (input) => {
    const start = input.start_date || nowISO();
    const item = withOwner({
      id: uuid(), type: input.type, amount_minor: minorFrom(input), title: input.title || '', note: input.note || null,
      category_id: input.category_id || null, profile_id: input.profile_id || (await activeProfileId()) || null,
      frequency: input.frequency || 'monthly', start_date: start, next_due_date: input.next_due_date || start,
      end_date: input.end_date || null, is_active: input.is_active === false ? 0 : 1,
      remind_days_before: input.remind_days_before ?? null, auto_post: input.auto_post === false ? 0 : 1, created_at: nowISO(), updated_at: nowISO(),
    });
    await saveRow(db, 'recurring_transactions', item);
    changed('recurring');
    return toRecurring(item);
  };

  const updateRecurring = async (id, patch) => {
    const cur = await db.get('SELECT * FROM recurring_transactions WHERE id = ?', [id]);
    if (!cur) return undefined;
    const { amount, amount_minor, ...rest } = patch;
    let next = { ...cur, ...rest, updated_at: nowISO() };
    if (amount !== undefined || amount_minor !== undefined) next.amount_minor = minorFrom({ amount, amount_minor });
    if (patch.is_active !== undefined) next.is_active = patch.is_active ? 1 : 0;
    if (patch.auto_post !== undefined) next.auto_post = patch.auto_post ? 1 : 0;
    // Switching a paused rule back on: don't back-fill the pause.
    if (patch.is_active === true && !bool(cur.is_active)) next.next_due_date = nextFutureDue({ ...next, is_active: true }).toISOString();
    await saveRow(db, 'recurring_transactions', next);
    changed('recurring');
    return toRecurring(next);
  };

  const deleteRecurring = async (id) => { await removeRow(db, 'recurring_transactions', id); changed('recurring'); };

  // ---- settings
  const SETTING_COLS = ['currency', 'alert_threshold', 'name', 'birth_date', 'mobile_number'];
  const updateSettings = async (patch) => {
    if (patch.notifications_enabled !== undefined) await setMeta(db, 'notifications_enabled', !!patch.notifications_enabled);
    const cur = (await db.get('SELECT * FROM user_settings LIMIT 1')) || { ...DEFAULT_SETTINGS, user_id: owner() };
    const next = { ...cur, updated_at: nowISO() };
    for (const c of SETTING_COLS) if (patch[c] !== undefined) next[c] = patch[c];
    if (patch.monthly_budget_minor !== undefined) next.monthly_budget_minor = patch.monthly_budget_minor;
    if (next.user_id) await saveRow(db, 'user_settings', next);
    changed('settings');
    return next;
  };

  // ---- profiles
  const addProfile = async (input) => {
    const item = withOwner({
      id: uuid(), name: input.name?.trim() || 'Untitled', icon: input.icon || 'person-circle-outline', color: input.color || '#F32716',
      monthly_budget_minor: budgetMinor(input.monthly_budget) ?? 0, alert_threshold: Number(input.alert_threshold) || 80,
      is_default: 0, mode: input.mode === 'expense_only' ? 'expense_only' : 'salary', created_at: nowISO(), updated_at: nowISO(),
    });
    await saveRow(db, 'profiles', item);
    changed('profiles');
    return toProfile(item);
  };

  const updateProfile = async (id, patch) => {
    const cur = await db.get('SELECT * FROM profiles WHERE id = ?', [id]);
    if (!cur) return undefined;
    const { monthly_budget, is_default, ...rest } = patch;
    const next = { ...cur, ...rest, updated_at: nowISO() };
    if (monthly_budget !== undefined) next.monthly_budget_minor = budgetMinor(monthly_budget);
    await saveRow(db, 'profiles', next);
    changed('profiles');
    return toProfile(next);
  };

  const deleteProfile = async (id) => {
    const profiles = await db.all('SELECT * FROM profiles');
    const target = profiles.find((p) => p.id === id);
    if (profiles.length <= 1 || !target || bool(target.is_default)) return false;
    await db.transaction(async () => {
      // The cloud cascades via ON DELETE CASCADE (and tombstones the children),
      // so locally just drop the children and any changes still queued for them.
      for (const table of ['transactions', 'categories', 'recurring_transactions']) {
        const ids = (await db.all(`SELECT id FROM ${table} WHERE profile_id = ?`, [id])).map((r) => r.id);
        for (const rid of ids) await db.run('DELETE FROM outbox WHERE table_name = ? AND record_id = ?', [table, rid]);
        await db.run(`DELETE FROM ${table} WHERE profile_id = ?`, [id]);
      }
      await db.run('DELETE FROM profiles WHERE id = ?', [id]);
      await db.run('DELETE FROM outbox WHERE table_name = ? AND record_id = ?', ['profiles', id]);
      await db.run(`INSERT INTO outbox (table_name, record_id, op, payload, queued_at) VALUES ('profiles', ?, 'delete', NULL, ?)`, [id, nowISO()]);
    });
    if ((await activeProfileId()) === id) {
      const rest = profiles.filter((p) => p.id !== id);
      await setMeta(db, 'active_profile_id', (rest.find((p) => bool(p.is_default)) || rest[0])?.id || null);
    }
    changed('profiles');
    return true;
  };

  const switchProfile = async (id) => {
    if (!(await db.get('SELECT 1 AS x FROM profiles WHERE id = ?', [id]))) return;
    await setMeta(db, 'active_profile_id', id);
    changed('profiles');
  };

  // ---- recurring processor
  const processRecurringDue = async (today = new Date()) => {
    const lastRun = await getMeta(db, 'recurring_last_run', null);
    if (lastRun && isSameDay(safeParse(lastRun), today)) return { added: 0 };
    const rules = (await db.all('SELECT * FROM recurring_transactions')).map((r) => ({ ...r, is_active: bool(r.is_active) }));
    const { created, updated } = computeDueRecurring(rules, today);
    for (const t of created) await saveRow(db, 'transactions', withOwner(t));
    for (const r of updated) await saveRow(db, 'recurring_transactions', withOwner({ ...r, is_active: r.is_active ? 1 : 0 }));
    await setMeta(db, 'recurring_last_run', today.toISOString());
    if (created.length || updated.length) changed('transactions');
    return { added: created.length };
  };

  return {
    features: Object.fromEntries(features.map((f) => [f.name, f.api])),
    init, snapshot,
    addTransaction, updateTransaction, deleteTransaction,
    addCategory, updateCategory, deleteCategory,
    addRecurring, updateRecurring, deleteRecurring,
    updateSettings, addProfile, updateProfile, deleteProfile, switchProfile, processRecurringDue,
  };
};
