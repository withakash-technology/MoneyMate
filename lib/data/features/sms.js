import { uuid } from '../../../utils/uuid';
import { saveRow } from '../../db/write';
import { getMeta, setMeta } from '../../db/schema';
import { parseMany, SMS_CATEGORIES, DEFAULT_SENDERS } from '../../smsParser';
import { readSince, hasPermission } from '../../../modules/sms-inbox';
import { logError } from '../../log';

// SMS -> SUGGESTED transactions. Nothing is saved until the user approves a
// suggestion. SMS text never leaves the phone: only the parsed suggestion
// (amount, counterparty, ids) is kept in the local `meta` table, and only an
// approved transaction is written to `transactions` (and so synced).

const K = { enabled: 'sms_enabled', last: 'sms_last_scan', dismissed: 'sms_dismissed', pending: 'sms_pending', senders: 'sms_senders' };
const FIRST_SCAN_DAYS = 30;
const SCAN_LIMIT = 500;
const MAX_PENDING = 200;
const MAX_DISMISSED = 1000;
const OVERLAP_MS = 5 * 60 * 1000;

const defaultInbox = async (since, senders, limit) => {
  if (!(await hasPermission())) return null; // null = not allowed to read
  return readSince(since, senders, limit);
};

// `readInbox(sinceMs, senders, limit)` is injectable for tests. It may return
// null to say "no permission".
export const createSmsFeature = ({ readInbox = defaultInbox, now = () => Date.now() } = {}) => ({
  name: 'sms',
  create: (ctx) => {
    const { db } = ctx;
    const inflight = new Map();
    let scanning = null;

    const isEnabled = async () => (await getMeta(db, K.enabled, false)) === true;
    const getPending = async () => (await getMeta(db, K.pending, [])) || [];
    const setPending = async (list) => { await setMeta(db, K.pending, list.slice(0, MAX_PENDING)); };
    const getDismissed = async () => (await getMeta(db, K.dismissed, [])) || [];
    const addDismissed = async (refs) => {
      const cur = await getDismissed();
      const next = [...new Set([...cur, ...refs])].slice(-MAX_DISMISSED);
      await setMeta(db, K.dismissed, next);
    };

    const setEnabled = async (on) => {
      await setMeta(db, K.enabled, !!on);
      ctx.changed('sms');
    };

    const scan = () => {
      if (scanning) return scanning;
      scanning = (async () => {
        if (!(await isEnabled())) return { status: 'disabled', added: 0 };
        const started = now();
        const last = await getMeta(db, K.last, null);
        const since = last ? last - OVERLAP_MS : started - FIRST_SCAN_DAYS * 86400000;
        const senders = (await getMeta(db, K.senders, null)) || DEFAULT_SENDERS;

        let messages;
        try {
          messages = await readInbox(since, senders, SCAN_LIMIT);
        } catch (e) {
          logError('sms.scan', e);
          return { status: 'error', added: 0 };
        }
        if (messages == null) return { status: 'no_permission', added: 0 };

        const parsed = parseMany(messages);
        const existing = new Set(
          (await db.all('SELECT source_ref FROM transactions WHERE source_ref IS NOT NULL')).map((r) => r.source_ref)
        );
        const dismissed = new Set(await getDismissed());
        const pending = await getPending();
        const known = new Set(pending.map((p) => p.ref));

        const fresh = [];
        for (const s of parsed) {
          if (existing.has(s.ref) || dismissed.has(s.ref) || known.has(s.ref)) continue;
          fresh.push({ id: s.ref, ...s, found_at: new Date(started).toISOString() });
        }
        if (fresh.length) {
          const merged = [...pending, ...fresh].sort((a, b) => (a.date < b.date ? 1 : -1));
          await setPending(merged);
        }
        await setMeta(db, K.last, started);
        if (fresh.length) ctx.changed('sms');
        return { status: 'ok', added: fresh.length };
      })().finally(() => { scanning = null; });
      return scanning;
    };

    const walletFor = async (profileId, kind) => {
      const row = await db.get(
        `SELECT id FROM wallets WHERE kind = ? AND COALESCE(is_archived, 0) = 0
           AND (profile_id = ? OR profile_id IS NULL)
         ORDER BY is_default DESC, sort_order ASC, created_at ASC LIMIT 1`,
        [kind, profileId]
      );
      return row ? row.id : null;
    };

    const buildRows = async (s, { categoryId, walletId, title }) => {
      const profileId = await ctx.activeProfileId();
      const base = {
        profile_id: profileId || null,
        created_at: s.date, updated_at: new Date().toISOString(),
      };
      const own = (await walletFor(profileId, s.wallet_kind)) || null;
      const wallet = walletId || own;
      const rows = [];
      if (s.kind === 'transfer') {
        const cash = await walletFor(profileId, 'cash');
        const out = s.direction === 'in';
        rows.push({
          ...base, id: uuid(), type: 'transfer', amount_minor: s.amount_minor,
          title: title || s.title, note: null, category_id: null, recurring_id: null,
          wallet_id: out ? cash : wallet, to_wallet_id: out ? wallet : cash, source_ref: s.ref,
        });
      } else {
        rows.push({
          ...base, id: uuid(), type: s.kind, amount_minor: s.amount_minor,
          title: title || s.title, note: s.counterparty ? `${s.wallet_kind} ${s.counterparty}` : null,
          category_id: categoryId || s.category_hint || (s.kind === 'income' ? SMS_CATEGORIES.other_income : SMS_CATEGORIES.other_expense),
          recurring_id: null, wallet_id: wallet, to_wallet_id: null, source_ref: s.ref,
        });
      }
      if (s.fee_minor > 0) {
        rows.push({
          ...base, id: uuid(), type: 'expense', amount_minor: s.fee_minor,
          title: s.rule === 'cash_out' ? 'Cash-out charge' : 'Transaction fee', note: null,
          category_id: SMS_CATEGORIES.fees, recurring_id: null,
          wallet_id: s.direction === 'in' ? null : wallet, to_wallet_id: null, source_ref: `${s.ref}:fee`,
        });
      }
      return rows;
    };

    const approveOne = async (suggestionId, overrides = {}) => {
      const pending = await getPending();
      const s = pending.find((p) => p.id === suggestionId);
      if (!s) return null;
      const dup = await db.get('SELECT 1 AS x FROM transactions WHERE source_ref = ?', [s.ref]);
      if (!dup) {
        const rows = await buildRows(s, overrides);
        for (const r of rows) await saveRow(db, 'transactions', ctx.withOwner(r));
      }
      // Re-read: another approval may have changed the list meanwhile.
      await setPending((await getPending()).filter((p) => p.id !== suggestionId));
      ctx.changed('transactions');
      ctx.changed('sms');
      return dup ? null : { ref: s.ref };
    };

    // Two taps on the same suggestion share one run, so it is saved once.
    const approve = (suggestionId, overrides) => {
      if (inflight.has(suggestionId)) return inflight.get(suggestionId);
      const p = approveOne(suggestionId, overrides).finally(() => inflight.delete(suggestionId));
      inflight.set(suggestionId, p);
      return p;
    };

    const approveAll = async () => {
      let n = 0;
      for (const s of await getPending()) if (await approve(s.id)) n += 1;
      return n;
    };

    const dismiss = async (suggestionId) => {
      const pending = await getPending();
      const s = pending.find((p) => p.id === suggestionId);
      if (!s) return;
      await addDismissed([s.ref]);
      await setPending(pending.filter((p) => p.id !== suggestionId));
      ctx.changed('sms');
    };

    const dismissAll = async () => {
      const pending = await getPending();
      if (!pending.length) return;
      await addDismissed(pending.map((p) => p.ref));
      await setPending([]);
      ctx.changed('sms');
    };

    return {
      api: { setEnabled, scan, approve, approveAll, dismiss, dismissAll },
      snapshot: async () => ({ enabled: await isEnabled(), pending: await getPending() }),
    };
  },
});

export const smsFeature = createSmsFeature();
