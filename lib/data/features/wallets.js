import { uuid, uuidFrom } from '../../../utils/uuid';
import { parseAmountInput } from '../../money';
import { saveRow, removeRow } from '../../db/write';
import { computeBalances, openingForTarget } from '../../balances';

const truthy = (v) => v === true || v === 1;
export const WALLET_KINDS = ['cash', 'bkash', 'nagad', 'rocket', 'bank', 'card', 'other'];
export const defaultWalletId = (profileId) => uuidFrom(`${profileId}:cash`);

// Row -> app object: `opening_balance` is the major-unit display number.
export const toWallet = (r) => ({
  ...r,
  is_default: truthy(r.is_default),
  is_archived: truthy(r.is_archived),
  opening_balance: (r.opening_balance_minor || 0) / 100,
});

const minorFrom = (input, fallback = 0) => {
  if (input.opening_balance_minor != null) return Math.round(Number(input.opening_balance_minor));
  if (input.opening_balance == null || input.opening_balance === '') return fallback;
  const m = parseAmountInput(String(input.opening_balance));
  if (m == null) throw new Error('Invalid amount');
  return m;
};
const feeFrom = (v) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error('Invalid fee');
  return n;
};

const ICONS = { cash: 'cash-outline', bkash: 'phone-portrait-outline', nagad: 'phone-portrait-outline', rocket: 'phone-portrait-outline', bank: 'business-outline', card: 'card-outline', other: 'wallet-outline' };

export const walletsFeature = {
  name: 'wallets',
  create: ({ db, withOwner, nowISO, changed, activeProfileId }) => {
    // One default Cash wallet per profile, deterministic id so two devices
    // seeding offline collapse into one row. Idempotent.
    const ensureDefaults = async () => {
      const profiles = await db.all('SELECT id, user_id FROM profiles');
      if (!profiles.length) return;
      const have = new Set((await db.all('SELECT id FROM wallets')).map((w) => w.id));
      for (const p of profiles) {
        const id = defaultWalletId(p.id);
        if (have.has(id)) continue;
        await saveRow(db, 'wallets', withOwner({
          id, user_id: p.user_id ?? undefined, profile_id: p.id, name: 'Cash', kind: 'cash', icon: ICONS.cash, color: null,
          opening_balance_minor: 0, fee_pct: null, is_default: 1, is_archived: 0, sort_order: 0, currency: null,
          created_at: nowISO(), updated_at: nowISO(),
        }));
      }
    };

    const loadBalances = async () => {
      const [wallets, transactions, debts] = await Promise.all([
        db.all('SELECT * FROM wallets'),
        db.all("SELECT type, amount_minor, wallet_id, to_wallet_id, profile_id FROM transactions WHERE type IN ('income','expense','transfer')"),
        db.all('SELECT kind, amount_minor, wallet_id FROM debt_entries WHERE wallet_id IS NOT NULL'),
      ]);
      return { wallets, balances: computeBalances({ wallets, transactions, debts }) };
    };

    const snapshot = async () => {
      await ensureDefaults();
      const { wallets, balances } = await loadBalances();
      const list = wallets.map(toWallet).sort((a, b) => (b.is_default - a.is_default) || (a.sort_order - b.sort_order) || String(a.created_at).localeCompare(String(b.created_at)));
      return { wallets: list, balances };
    };

    const addWallet = async (input) => {
      const name = (input.name || '').trim();
      if (!name) throw new Error('Name is required');
      const kind = WALLET_KINDS.includes(input.kind) ? input.kind : 'other';
      const profileId = input.profile_id || (await activeProfileId()) || null;
      const { n } = await db.get('SELECT COUNT(*) AS n FROM wallets WHERE profile_id IS ?', [profileId]);
      const item = withOwner({
        id: uuid(), profile_id: profileId, name, kind, icon: input.icon || ICONS[kind], color: input.color || null,
        opening_balance_minor: minorFrom(input), fee_pct: feeFrom(input.fee_pct), is_default: 0, is_archived: 0,
        sort_order: input.sort_order ?? n, currency: input.currency || null, created_at: nowISO(), updated_at: nowISO(),
      });
      await saveRow(db, 'wallets', item);
      changed('wallets');
      return toWallet(item);
    };

    const updateWallet = async (id, patch) => {
      const cur = await db.get('SELECT * FROM wallets WHERE id = ?', [id]);
      if (!cur) return undefined;
      const next = { ...cur, updated_at: nowISO() };
      if (patch.name !== undefined) {
        const name = String(patch.name).trim();
        if (!name) throw new Error('Name is required');
        next.name = name;
      }
      if (patch.kind !== undefined && !truthy(cur.is_default) && WALLET_KINDS.includes(patch.kind)) next.kind = patch.kind;
      for (const k of ['icon', 'color', 'sort_order', 'currency']) if (patch[k] !== undefined) next[k] = patch[k];
      if (patch.fee_pct !== undefined) next.fee_pct = feeFrom(patch.fee_pct);
      if (patch.opening_balance !== undefined || patch.opening_balance_minor !== undefined) next.opening_balance_minor = minorFrom(patch);
      await saveRow(db, 'wallets', next);
      changed('wallets');
      return toWallet(next);
    };

    // The default Cash wallet cannot be archived.
    const archiveWallet = async (id, archived = true) => {
      const cur = await db.get('SELECT * FROM wallets WHERE id = ?', [id]);
      if (!cur || truthy(cur.is_default)) return false;
      await saveRow(db, 'wallets', { ...cur, is_archived: archived ? 1 : 0, updated_at: nowISO() });
      changed('wallets');
      return true;
    };

    // Refuses the default wallet and any wallet that money has moved through
    // (archive those instead) so no transaction is left pointing nowhere.
    const deleteWallet = async (id) => {
      const cur = await db.get('SELECT * FROM wallets WHERE id = ?', [id]);
      if (!cur || truthy(cur.is_default)) return false;
      const used = await db.get(
        `SELECT (SELECT COUNT(*) FROM transactions WHERE wallet_id = ? OR to_wallet_id = ?)
              + (SELECT COUNT(*) FROM debt_entries WHERE wallet_id = ?) AS n`, [id, id, id]);
      if (used.n > 0) return false;
      await removeRow(db, 'wallets', id);
      changed('wallets');
      return true;
    };

    // Sets the opening balance so the current balance equals targetMinor.
    const adjustBalance = async (walletId, targetMinor) => {
      const target = Math.round(Number(targetMinor));
      if (!Number.isFinite(target)) throw new Error('Invalid amount');
      const cur = await db.get('SELECT * FROM wallets WHERE id = ?', [walletId]);
      if (!cur) return undefined;
      const { balances } = await loadBalances();
      const next = { ...cur, opening_balance_minor: openingForTarget(cur, balances[walletId] || 0, target), updated_at: nowISO() };
      await saveRow(db, 'wallets', next);
      changed('wallets');
      return toWallet(next);
    };

    return {
      api: { addWallet, updateWallet, archiveWallet, deleteWallet, adjustBalance },
      snapshot,
      init: ensureDefaults,
    };
  },
};
